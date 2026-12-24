import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID, createHmac, createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { fileURLToPath } from 'node:url';
import { collectModules } from '../local/stage-worker.mjs';
import { startStageWorker } from '../local/stage-worker.mjs';
import { initializeLegacySyntheticDB } from '../local/schema.mjs';
import { applySyntheticMigrations } from '../local/migrate-synthetic.mjs';
import { readLegacyMigrationSource } from '../infrastructure/legacy-source.mjs';
import { applyLegacyImport } from '../application/import-legacy.mjs';
import production from '../../production/worker.mjs';
const dataset = randomUUID(),
	principal = 'nas:' + dataset,
	origin = 'https://production-shaped.invalid';
async function seed(db) {
	await initializeLegacySyntheticDB(db);
	await applySyntheticMigrations(db);
	assert.equal((await applyLegacyImport(db, principal, await readLegacyMigrationSource(db))).status, 'applied');
	// New in-memory synthetic fixture, exercise production-shaped identity only.
	await db.batch([
		db.prepare('DROP TABLE lifeos_stage_identity'),
		db.prepare('CREATE TABLE lifeos_release_identity(id TEXT PRIMARY KEY,kind TEXT NOT NULL,principal TEXT NOT NULL)'),
		db.prepare('INSERT INTO lifeos_release_identity VALUES(?,?,?)').bind(dataset, 'production', principal),
	]);
}
test('production adapter rejects unverified binding/origin and never issues shared marker before dataset identity; cookie login is rate-limited', async () => {
	const stage = await startStageWorker({ seed });
	try {
		let limited = false,
			attempts = 0;
		const env = {
			DB: stage.DB,
			LIFEOS_RELEASE_MODE: 'production',
			LIFEOS_DATASET_ID: dataset,
			DATASET_PRINCIPAL: principal,
			LIFEOS_ALLOWED_ORIGINS: JSON.stringify([origin]),
			LIFEOS_RELEASE_ACCESS: 'normal',
			APP_PASSWORD: stage.password,
			AUTH_LIMITER: {
				async limit() {
					attempts++;
					return { success: !limited };
				},
			},
		};
		const headers = { origin, 'content-type': 'application/json', 'cf-connecting-ip': '192.0.2.1', 'x-lifeos-plans-version': '2' };
		const login = (e = env, url = origin, password = stage.password) =>
			production.fetch(
				new Request(url + '/auth/login', {
					method: 'POST',
					headers: { ...headers, origin: url },
					body: JSON.stringify({ user: 'nas', password }),
				}),
				e,
			);
		assert.equal((await login({ ...env, AUTH_LIMITER: undefined })).status, 503);
		assert.equal((await login(env, 'https://different.invalid')).status, 503);
		const mismatch = await login({ ...env, LIFEOS_DATASET_ID: randomUUID() });
		assert.equal(mismatch.status, 503);
		assert.equal(mismatch.headers.get('x-lifeos-data-source'), null);
		assert.equal(mismatch.headers.get('set-cookie'), null);
		limited = true;
		const denied = await login();
		assert.equal(denied.status, 429);
		assert.equal(denied.headers.get('set-cookie'), null);
		limited = false;
		const ok = await login();
		assert.equal(ok.status, 200);
		assert.equal(ok.headers.get('x-lifeos-data-source'), 'shared');
		const cookie = ok.headers.get('set-cookie').split(';')[0];
		const get = (e = env) => production.fetch(new Request(origin + '/api/v2/finance/catalog', { headers: { cookie } }), e);
		const catalog = await get();
		assert.equal(catalog.status, 200);
		assert.equal(catalog.headers.get('x-lifeos-data-source'), 'shared');
		const payload = await catalog.json();
		assert.ok(payload.categories.some((x) => x.name === 'Benzina'));
		assert.ok(attempts >= 2);
		const bad = await get({ ...env, DATASET_PRINCIPAL: 'nas:' + randomUUID() });
		assert.equal(bad.status, 503);
		assert.equal(bad.headers.get('x-lifeos-data-source'), null);
		const stageMarker = await stage.DB.prepare('CREATE TABLE lifeos_stage_identity(id TEXT,kind TEXT)').run();
		const fail = await get();
		assert.equal(fail.status, 503);
		assert.equal(fail.headers.get('x-lifeos-data-source'), null);
	} finally {
		await stage.close();
	}
});

test('production-shaped Worker with real Workerd rate-limit binding accepts old signed cookie and rejects repeated login guesses', async () => {
	if (process.env.LIFEOS_PRODUCTION_SHAPE_BUNDLE)
		console.log(
			'production-shape dry-run bundle sha256',
			createHash('sha256')
				.update(await readFile(process.env.LIFEOS_PRODUCTION_SHAPE_BUNDLE))
				.digest('hex'),
		);
	const secret = 'synthetic-auth-' + randomUUID(),
		base = 'https://localhost';
	const mf = new Miniflare(
		convertV4MiniflareOptions({
			modulesRoot: fileURLToPath(new URL('../../../', import.meta.url)),
			modules: process.env.LIFEOS_PRODUCTION_SHAPE_BUNDLE
				? [
						{
							type: 'ESModule',
							path: fileURLToPath(new URL('../../production/worker.mjs', import.meta.url)),
							contents: await readFile(process.env.LIFEOS_PRODUCTION_SHAPE_BUNDLE, 'utf8'),
						},
					]
				: await collectModules(fileURLToPath(new URL('../../production/worker.mjs', import.meta.url))),
			compatibilityDate: '2026-12-01',
			d1Databases: { DB: 'production-shaped-' + randomUUID() },
			d1Persist: false,
			ratelimits: { AUTH_LIMITER: { namespace_id: '12345', simple: { limit: 2, period: 60 } } },
			bindings: {
				APP_PASSWORD: secret,
				LIFEOS_RELEASE_MODE: 'production',
				LIFEOS_DATASET_ID: dataset,
				DATASET_PRINCIPAL: principal,
				LIFEOS_ALLOWED_ORIGINS: JSON.stringify([base]),
				LIFEOS_RELEASE_ACCESS: 'normal',
			},
		}),
	);
	try {
		const db = await mf.getD1Database('DB');
		await seed(db);
		const headers = { origin: base, 'content-type': 'application/json', 'cf-connecting-ip': '192.0.2.2' };
		const guess = () =>
			mf.dispatchFetch(base + '/auth/login', { method: 'POST', headers, body: JSON.stringify({ user: 'nas', password: 'wrong' }) });
		assert.equal((await guess()).status, 401);
		assert.equal((await guess()).status, 401);
		assert.equal((await guess()).status, 429);
		// Frozen old Worker signs base64url({"exp":...}) with HMAC-SHA256(APP_PASSWORD),
		// verify using independently created legacy-format cookie, not new login helper.
		const body = Buffer.from(JSON.stringify({ exp: Date.now() + 86400000 })).toString('base64url');
		const cookie = 'liquidita_session=' + body + '.' + createHmac('sha256', secret).update(body).digest('base64url');
		const old = await mf.dispatchFetch(base + '/api/getSettings', {
			method: 'POST',
			headers: { ...headers, cookie },
			body: '["finance-categories"]',
		});
		assert.equal(old.status, 200);
		assert.equal(old.headers.get('x-lifeos-data-source'), 'shared');
		assert.ok((await old.json()).doc.groups.flatMap((g) => g.items).includes('Benzina'));
	} finally {
		await mf.dispose();
	}
});
test('production-shaped site writes while the old native origin is strictly read-only against the same D1', async () => {
	const stage = await startStageWorker({ seed });
	try {
		const webOrigin = 'https://website-verify.invalid',
			nativeOrigin = 'https://native-verify.invalid';
		const env = {
			DB: stage.DB,
			LIFEOS_RELEASE_MODE: 'production',
			LIFEOS_DATASET_ID: dataset,
			DATASET_PRINCIPAL: principal,
			LIFEOS_ALLOWED_ORIGINS: JSON.stringify([webOrigin, nativeOrigin]),
			LIFEOS_RELEASE_ACCESS: 'normal',
			APP_PASSWORD: stage.password,
			AUTH_LIMITER: {
				async limit() {
					return { success: true };
				},
			},
		};
		const request = (origin, path, body, access = 'normal', scope) =>
			production.fetch(
				new Request(origin + path, {
					method: body === undefined ? 'GET' : 'POST',
					headers: {
						authorization: 'Basic ' + Buffer.from('nas:' + stage.password).toString('base64'),
						origin,
						'content-type': 'application/json',
						'x-lifeos-plans-version': '2',
						...(scope ? { 'x-lifeos-scope': scope } : {}),
					},
					...(body === undefined ? {} : { body: JSON.stringify(body) }),
				}),
				{ ...env, LIFEOS_RELEASE_ACCESS: access },
			);
		const first = await (await request(webOrigin, '/api/v2/nutrition/stacks')).json();
		const stack = { id: 'synthetic-prod-stack', name: 'Morning', items: [{ foodID: 'fixture', name: 'Test', quantity: 3 }] };
		const save = await request(
			webOrigin,
			'/api/v2/nutrition/stacks',
			{ expectedToken: first.token, stacks: [stack] },
			'normal',
			first.clientScope,
		);
		assert.equal(save.status, 200);
		const old = await request(nativeOrigin, '/api/getSettings', ['supplement-stacks'], 'read-only');
		assert.equal(old.status, 200);
		assert.deepEqual((await old.json()).doc.stacks, [stack]);
		for (const path of [
			'saveSettings',
			'saveFood',
			'deleteFood',
			'importFoods',
			'saveTransaction',
			'applyEventOps',
			'saveBloomItem',
			'saveMovement',
			'importHealthSamples',
			'deleteHealthSamples',
			'importFoodDiary',
			'addAlertLog',
		]) {
			const rejected = await request(nativeOrigin, '/api/' + path, [], 'read-only');
			assert.equal(rejected.status, 503, path);
			assert.match((await rejected.json()).error, /read-only/);
		}
		const rejected = await request(
			nativeOrigin,
			'/api/v2/nutrition/stacks',
			{ expectedToken: first.token, stacks: [] },
			'read-only',
			first.clientScope,
		);
		assert.equal(rejected.status, 503);
		assert.deepEqual((await (await request(webOrigin, '/api/v2/nutrition/stacks')).json()).stacks, [stack]);
	} finally {
		await stage.close();
	}
});
test('identical setting snapshots on two datasets have different revision tokens', async () => {
	const stage = await startStageWorker({ seed });
	try {
		const { readVersionedSetting } = await import('../../common/versioned-setting.mjs');
		const { readGoalSettings } = await import('../../nutrition/application/goals.mjs');
		const other = 'nas:' + randomUUID();
		const second = await startStageWorker({
			seed: async (db) => {
				await initializeLegacySyntheticDB(db);
				await applySyntheticMigrations(db);
				assert.equal((await applyLegacyImport(db, other, await readLegacyMigrationSource(db))).status, 'applied');
			},
		});
		try {
			const a = await readVersionedSetting(stage.DB, principal, 'single-principal', 'supplement-stacks');
			const b = await readVersionedSetting(second.DB, other, 'single-principal', 'supplement-stacks');
			assert.deepEqual(a.doc, b.doc);
			assert.equal(a.modified, b.modified);
			assert.notEqual(a.token, b.token);
			const ga = await readGoalSettings(stage.DB, principal, 'single-principal'),
				gb = await readGoalSettings(second.DB, other, 'single-principal');
			assert.deepEqual(ga.goals, gb.goals);
			assert.notEqual(ga.token, gb.token);
		} finally {
			await second.close();
		}
	} finally {
		await stage.close();
	}
});
