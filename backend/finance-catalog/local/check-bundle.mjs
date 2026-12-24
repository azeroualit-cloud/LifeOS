import { startStageWorker } from './stage-worker.mjs';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
const bundlePath = process.argv[2];
if (!bundlePath) throw Error('Provide verified local Wrangler dry-run worker.js');
const bytes = await readFile(bundlePath),
	hash = createHash('sha256').update(bytes).digest('hex');
const s = await startStageWorker({ bundlePath });
try {
	const origin = 'https://localhost',
		headers = { origin, 'content-type': 'application/json', 'x-lifeos-plans-version': '2' };
	const request = (path, init) => s.mf.dispatchFetch(origin + path, init);
	assert.equal((await request('/api/v2/finance/catalog')).status, 401);
	const login = await request('/auth/login', { method: 'POST', headers, body: JSON.stringify({ user: 'nas', password: s.password }) });
	assert.equal(login.status, 200);
	assert.match(login.headers.get('set-cookie'), /; Secure;/);
	const cookie = login.headers.get('set-cookie').split(';')[0],
		auth = { ...headers, cookie };
	const home = await request('/', { headers: auth });
	assert.equal(home.status, 200);
	assert.match(home.headers.get('content-security-policy'), /script-src 'self'/);
	const html = await home.text();
	assert.match(html, /<div id="root"><\/div>/);
	const paths = [...html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)].map((m) => m[1]);
	assert.ok(paths.length >= 2);
	for (const path of paths) assert.equal((await request(path, { headers: auth })).status, 200, path);
	const get = async (path) => {
		const r = await request(path, { headers: auth });
		assert.equal(r.status, 200, path);
		return r.json();
	};
	const catalog = await get('/api/v2/finance/catalog');
	assert.ok(catalog.categories.some((c) => c.id === 'fuel'));
	const native = await request('/api/getSettings', { method: 'POST', headers: auth, body: JSON.stringify(['finance-categories']) });
	assert.equal(native.status, 200);
	assert.ok((await native.json()).doc.groups.flatMap((g) => g.items).includes('Benzina'));
	const denied = await request('/api/v2/finance/catalog', {
		method: 'POST',
		headers: { ...auth, origin: 'https://other.invalid', 'x-lifeos-scope': catalog.clientScope },
		body: '{}',
	});
	assert.equal(denied.status, 403);
	assert.equal((await s.DB.prepare('SELECT amount FROM movements WHERE source_row=1').first()).amount, -35);
	console.log(
		JSON.stringify(
			{
				kind: 'synthetic bundled Workerd smoke',
				sha256: hash,
				bytes: bytes.length,
				auth: true,
				assets: paths.length,
				canonicalAndLegacyRead: true,
				csrfDenied: true,
			},
			null,
			2,
		),
	);
} finally {
	await s.close();
}
