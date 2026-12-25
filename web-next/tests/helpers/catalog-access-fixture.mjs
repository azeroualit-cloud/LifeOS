import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { randomUUID, generateKeyPairSync, sign, createHash } from 'node:crypto';
import { startStageWorker } from '../../../backend/finance-catalog/local/stage-worker.mjs';
import { initializeLegacySyntheticDB } from '../../../backend/finance-catalog/local/schema.mjs';
import { applySyntheticMigrations } from '../../../backend/finance-catalog/local/migrate-synthetic.mjs';
import { readLegacyMigrationSource } from '../../../backend/finance-catalog/infrastructure/legacy-source.mjs';
import { applyLegacyImport } from '../../../backend/finance-catalog/application/import-legacy.mjs';
import production from '../../../backend/production/worker.mjs';

const origin = 'https://catalog-access-fixture.invalid';

const audience = 'd'.repeat(64),
	owner = 'owner@example.invalid';
const path = '/api/v2/finance/catalog';
const dist = new URL('../../dist/', import.meta.url);

async function fixtureDataset(issuer) {
	const dataset = randomUUID(),
		principal = 'nas:' + dataset;
	const stage = await startStageWorker({
		seed: async (db) => {
			await initializeLegacySyntheticDB(db);
			await applySyntheticMigrations(db);
			const imported = await applyLegacyImport(db, principal, await readLegacyMigrationSource(db));
			if (imported.status !== 'applied') throw Error('Fixture import failed');
			await db.batch([
				db.prepare('DROP TABLE lifeos_stage_identity'),
				db.prepare('CREATE TABLE lifeos_release_identity(id TEXT PRIMARY KEY,kind TEXT NOT NULL,principal TEXT NOT NULL)'),
				db.prepare('INSERT INTO lifeos_release_identity VALUES(?,?,?)').bind(dataset, 'production', principal),
			]);
		},
	});
	return {
		stage,
		scope: createHash('sha256')
			.update('lifeos:v2:principal:' + principal)
			.digest('hex'),
		bindings: {
			DB: stage.DB,
			LIFEOS_RELEASE_MODE: 'production',
			LIFEOS_DATASET_ID: dataset,
			DATASET_PRINCIPAL: principal,
			LIFEOS_ALLOWED_ORIGINS: JSON.stringify([origin]),
			LIFEOS_RELEASE_ACCESS: 'normal',
			APP_PASSWORD: stage.password,
			LIFEOS_AUTH_MODE: 'cloudflare-access',
			ACCESS_EMAIL: owner,
			ACCESS_ISSUER: issuer,
			ACCESS_AUDIENCE: audience,
			AUTH_LIMITER: { limit: async () => ({ success: true }) },
			ASSETS: {
				fetch: async (request) => {
					const p = new URL(request.url).pathname;
					const f = p === '/' ? 'index.html' : /^\/assets\/[A-Za-z0-9._-]+\.(js|css)$/.test(p) ? p.slice(1) : null;
					if (!f) return new Response('Not found', { status: 404 });
					return new Response(await readFile(new URL(f, dist)), {
						headers: {
							'content-type': f.endsWith('.js') ? 'text/javascript' : f.endsWith('.css') ? 'text/css' : 'text/html; charset=utf-8',
						},
					});
				},
			},
		},
	};
}
export async function startCatalogAccessFixture() {
	const savedFetch = globalThis.fetch;
	const datasets = {};
	const issuer = 'https://catalog-' + randomUUID() + '.cloudflareaccess.com';
	let server;
	const control = { dataset: 'A', getMode: 'normal', postDataset: null, holdPost: null, holdRead: null };
	const calls = [];
	try {
		datasets.A = await fixtureDataset(issuer);
		datasets.B = await fixtureDataset(issuer);
		const keys = generateKeyPairSync('rsa', { modulusLength: 2048 });
		const jwk = { ...keys.publicKey.export({ format: 'jwk' }), kid: 'catalog-fixture', alg: 'RS256', use: 'sig' };
		globalThis.fetch = async (url, init) =>
			String(url) === issuer + '/cdn-cgi/access/certs' ? Response.json({ keys: [jwk] }) : savedFetch(url, init);
		function assertion() {
			const now = Math.floor(Date.now() / 1000),
				encode = (x) => Buffer.from(JSON.stringify(x)).toString('base64url');
			const input =
				encode({ alg: 'RS256', kid: 'catalog-fixture' }) +
				'.' +
				encode({ iss: issuer, aud: [audience], type: 'app', email: owner, sub: 'synthetic', iat: now, nbf: now - 5, exp: now + 300 });
			return input + '.' + sign('RSA-SHA256', Buffer.from(input), keys.privateKey).toString('base64url');
		}
		server = createServer(async (req, res) => {
			try {
				const host = req.headers.host ?? '';
				if (!/^127\.0\.0\.1:\d+$/.test(host)) {
					res.writeHead(403);
					res.end();
					return;
				}
				const requestURL = new URL(req.url ?? '/', origin);
				const isCatalog = requestURL.pathname === path;
				const key = isCatalog && req.method === 'POST' && control.postDataset ? control.postDataset : control.dataset;
				const fixture = datasets[key],
					mode = isCatalog && req.method === 'GET' ? control.getMode : 'normal';
				let env = fixture.bindings;
				const headers = new Headers(req.headers);
				// The loopback bridge simulates a single HTTPS origin. Real production
				// adapter validates it; arbitrary external Origin is not rewritten.
				if (headers.get('origin') === 'http://' + host) headers.set('origin', origin);
				headers.delete('authorization');
				headers.delete('cookie');
				headers.delete('cf-access-jwt-assertion');
				if (mode === 'session401') env = { ...env, LIFEOS_AUTH_MODE: 'password' };
				else if (mode !== 'session403') headers.set('cf-access-jwt-assertion', assertion());
				if (mode === 'transient') env = { ...env, DATASET_PRINCIPAL: 'unverified-fixture' };
				const parts = [];
				for await (const chunk of req) parts.push(chunk);
				const body = Buffer.concat(parts);
				const response = await production.fetch(
					new Request(requestURL, {
						method: req.method,
						headers,
						...(body.length ? { body } : {}),
					}),
					env,
				);
				const resultHeaders = new Headers(response.headers);
				const data = Buffer.from(await response.arrayBuffer());
				if (isCatalog)
					calls.push({
						method: req.method,
						dataset: key,
						status: response.status,
						denial: response.headers.get('x-lifeos-access-denial'),
						scope: response.headers.get('x-lifeos-verified-scope'),
						body: body.length ? JSON.parse(body.toString('utf8')) : null,
					});
				// Deliberately tamper only negative metadata test, never grant proof.
				if (mode === 'mismatch') resultHeaders.set('x-lifeos-verified-scope', datasets[key === 'A' ? 'B' : 'A'].scope);
				if (mode === 'noHeader') resultHeaders.delete('x-lifeos-verified-scope');
				if (isCatalog && req.method === 'POST' && control.holdPost) {
					const hold = control.holdPost;
					control.holdPost = null;
					hold.entered();
					await hold.wait;
				}
				if (isCatalog && req.method === 'GET' && control.holdRead) {
					const hold = control.holdRead;
					control.holdRead = null;
					res.once('close', hold.closed);
					if (hold.phase === 'body') {
						// Adapter response is already verified; hold actual HTTP body
						// after valid headers. No fabricated scope metadata.
						res.writeHead(response.status, Object.fromEntries(resultHeaders));
						res.write(data.subarray(0, 10));
					}
					hold.entered();
					await hold.wait;
					if (res.destroyed) return;
					if (hold.phase === 'body') {
						res.end(data.subarray(10));
						return;
					}
				}
				res.writeHead(response.status, Object.fromEntries(resultHeaders));
				res.end(data);
			} catch {
				res.writeHead(500);
				res.end('Fixture failed');
			}
		});
		await new Promise((resolve, reject) => {
			server.once('error', reject);
			server.listen(0, '127.0.0.1', resolve);
		});
		return {
			url: 'http://127.0.0.1:' + server.address().port,
			datasets,
			control,
			calls,
			async close() {
				globalThis.fetch = savedFetch;
				await new Promise((resolve) => server.close(resolve));
				await Promise.all(Object.values(datasets).map((d) => d.stage.close()));
			},
		};
	} catch (e) {
		globalThis.fetch = savedFetch;
		server?.close();
		await Promise.all(Object.values(datasets).map((d) => d.stage.close()));
		throw e;
	}
}
