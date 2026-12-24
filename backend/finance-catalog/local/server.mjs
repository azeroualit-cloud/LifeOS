import { handleBloom } from '../../bloom/http/controller.mjs';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { handleFinance } from '../http/finance.mjs';
import { handleActivities } from '../../activities/http/controller.mjs';
import { handleNutrition } from '../../nutrition/http/controller.mjs';
const dist = new URL('../../../web-next/dist/', import.meta.url);
const scripts = [
	'./ledger.sql',
	'../infrastructure/001-catalog.sql',
	'../infrastructure/003-classification.sql',
	'../../finance-ledger/infrastructure/004-create-receipts.sql',
	'../../finance-ledger/infrastructure/005-edit-receipts.sql',
	'../../finance-budget/infrastructure/006-budget-profile.sql',
	'./fixture.sql',
	'../../activities/infrastructure/local.sql',
	'../../nutrition/infrastructure/local.sql',
	'../../nutrition/infrastructure/007-diary-receipts.sql',
	'../../bloom/infrastructure/local.sql',
	'../../bloom/infrastructure/008-bloom-receipts.sql',
];
// Dev-only, synthetic in-memory Workerd D1, loopback listener. No real auth/data/bindings.
export async function startLocal(port = 0) {
	const mf = new Miniflare(
		convertV4MiniflareOptions({
			modules: true,
			script: 'export default { fetch(){return new Response("synthetic")}}',
			compatibilityDate: '2026-12-01',
			d1Databases: { DB: 'rework-catalog-synthetic' },
			d1Persist: false,
		}),
	);
	let server;
	try {
		const DB = await mf.getD1Database('DB');
		for (const name of scripts) {
			const source = (await readFile(new URL(name, import.meta.url), 'utf8')).replace(/^\s*--.*$/gm, '');
			await DB.batch(
				source
					.split(';')
					.map((s) => s.trim())
					.filter(Boolean)
					.map((s) => DB.prepare(s)),
			);
		}
		server = createServer(async (req, res) => {
			try {
				const host = req.headers.host ?? '';
				if (!/^(127\.0\.0\.1|localhost):\d+$/.test(host)) {
					res.writeHead(403);
					res.end();
					return;
				}
				const url = new URL(req.url ?? '/', `http://${host}`);
				if (url.pathname.startsWith('/api/')) {
					const parts = [];
					let size = 0;
					for await (const chunk of req) {
						size += chunk.length;
						if (size > (url.pathname === '/api/v2/bloom/item' ? 1500000 : 16 * 1024)) {
							res.writeHead(413);
							res.end();
							return;
						}
						parts.push(chunk);
					}
					const request = new Request(url, {
						method: req.method,
						headers: req.headers,
						...(parts.length ? { body: Buffer.concat(parts) } : {}),
					});
					const context = { DB, principal: 'synthetic', ledgerScope: 'single-principal' };
					const reply = await (
						url.pathname === '/api/v2/activities'
							? handleActivities
							: url.pathname.startsWith('/api/v2/nutrition/')
								? handleNutrition
								: url.pathname.startsWith('/api/v2/bloom')
									? handleBloom
									: handleFinance
					)(request, context);
					res.writeHead(reply.status, Object.fromEntries(reply.headers));
					res.end(Buffer.from(await reply.arrayBuffer()));
					return;
				}
				const path =
					url.pathname === '/' ? 'index.html' : /^\/assets\/[A-Za-z0-9._-]+\.(js|css)$/.test(url.pathname) ? url.pathname.slice(1) : null;
				if (!path) {
					res.writeHead(404);
					res.end();
					return;
				}
				const bytes = await readFile(new URL(path, dist));
				res.writeHead(200, {
					'content-type': path.endsWith('.js') ? 'text/javascript' : path.endsWith('.css') ? 'text/css' : 'text/html; charset=utf-8',
					'cache-control': 'no-store',
					'x-content-type-options': 'nosniff',
				});
				res.end(bytes);
			} catch {
				res.writeHead(500);
				res.end('Stress test server error');
			}
		});
		await new Promise((resolve, reject) => {
			server.once('error', reject);
			server.listen(port, '127.0.0.1', resolve);
		});
		return {
			url: `http://127.0.0.1:${server.address().port}`,
			DB,
			async close() {
				await new Promise((resolve) => server.close(resolve));
				await mf.dispose();
			},
		};
	} catch (error) {
		server?.close();
		await mf.dispose();
		throw error;
	}
}
