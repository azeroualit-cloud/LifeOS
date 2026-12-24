import { resolve, dirname, relative, isAbsolute } from 'node:path';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { fileURLToPath } from 'node:url';
import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { initializeSyntheticDB } from './schema.mjs';
const root = fileURLToPath(new URL('../../../', import.meta.url)),
	scriptPath = fileURLToPath(new URL('../../stage/worker.mjs', import.meta.url)),
	dist = new URL('../../../web-next/dist/', import.meta.url);
export async function collectModules(entry) {
	const seen = new Set(),
		out = [];
	async function visit(file) {
		if (seen.has(file)) return;
		const rel = relative(root, file);
		if (rel.startsWith('..') || isAbsolute(rel)) throw Error('Stage imports outside repository');
		seen.add(file);
		const contents = await readFile(file, 'utf8');
		out.push({ type: 'ESModule', path: file, contents });
		for (const m of contents.matchAll(/(?:from\s+|import\s*(?:\(\s*)?)["'](\.[^"']+)["']/g)) await visit(resolve(dirname(file), m[1]));
	}
	await visit(entry);
	return out;
}
export async function startStageWorker({ seed, bundlePath } = {}) {
	const password = 'synthetic-' + randomUUID();
	const mf = new Miniflare(
		convertV4MiniflareOptions({
			modules: bundlePath
				? [{ type: 'ESModule', path: scriptPath, contents: await readFile(bundlePath, 'utf8') }]
				: await collectModules(scriptPath),
			modulesRoot: root,
			compatibilityDate: '2026-12-01',
			bindings: { APP_PASSWORD: password, LIFEOS_STAGE_MODE: 'synthetic', DATASET_PRINCIPAL: 'synthetic' },
			d1Databases: { DB: 'rework-stage-synthetic-' + randomUUID() },
			d1Persist: false,
			serviceBindings: {
				ASSETS: async (request) => {
					const pathname = new URL(request.url).pathname,
						asset = pathname === '/' ? 'index.html' : /^\/assets\/[A-Za-z0-9._-]+\.(js|css)$/.test(pathname) ? pathname.slice(1) : null;
					if (!asset) return new Response('Not found', { status: 404 });
					try {
						return new Response(await readFile(new URL(asset, dist)), {
							headers: {
								'content-type': asset.endsWith('.js')
									? 'text/javascript'
									: asset.endsWith('.css')
										? 'text/css'
										: 'text/html; charset=utf-8',
							},
						});
					} catch {
						return new Response('Not found', { status: 404 });
					}
				},
			},
		}),
	);
	try {
		const DB = await mf.getD1Database('DB');
		if (seed) await seed(DB);
		else {
			await initializeSyntheticDB(DB);
			await DB.batch([
				DB.prepare('CREATE TABLE lifeos_stage_identity(id TEXT PRIMARY KEY,kind TEXT NOT NULL)'),
				DB.prepare("INSERT INTO lifeos_stage_identity VALUES('lifeos-rework-1224-synthetic','synthetic')"),
			]);
		}
		return {
			mf,
			DB,
			password,
			async close() {
				await mf.dispose();
			},
		};
	} catch (error) {
		await mf.dispose();
		throw error;
	}
}
