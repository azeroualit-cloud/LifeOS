import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startStageWorker } from '../local/stage-worker.mjs';
test('Bloom preview only reads authenticated cached metadata, does not render active image or fetch unknown URL', async () => {
	const s = await startStageWorker();
	try {
		const base = 'http://localhost',
			headers = {
				authorization: 'Basic ' + Buffer.from('nas:' + s.password).toString('base64'),
				origin: base,
				'content-type': 'application/json',
			};
		const get = (path) => s.mf.dispatchFetch(base + path, { headers });
		const post = (args) => s.mf.dispatchFetch(base + '/api/getLinkPreview', { method: 'POST', headers, body: JSON.stringify(args) });
		await s.DB.prepare(
			'CREATE TABLE IF NOT EXISTS web_link_previews(url TEXT PRIMARY KEY,data TEXT NOT NULL,ok INTEGER NOT NULL DEFAULT 0,fetched_at INTEGER NOT NULL)',
		).run();
		await s.DB.prepare("UPDATE web_bloom_items SET url='https://example.com/note' WHERE id='note-existing'").run();
		await s.DB.prepare('INSERT INTO web_link_previews VALUES(?,?,1,?)')
			.bind(
				'https://example.com/note',
				JSON.stringify({ title: 'Cached title', description: '<img onerror=alert(1)>', image: 'javascript:alert(1)', site: 'Example' }),
				Math.floor(Date.now() / 1000),
			)
			.run();
		const r = await get('/api/v2/bloom/link-preview?id=note-existing');
		assert.equal(r.status, 200);
		const body = await r.json();
		assert.equal(body.title, 'Cached title');
		assert.equal(body.image, null);
		assert.equal(body.cached, true);
		assert.equal((await (await post(['https://example.com/note'])).json()).cached, true);
		const missing = await (await post(['https://example.com/unknown'])).json();
		assert.equal(missing.ok, false);
		assert.equal(missing.cached, false);
		assert.equal((await post(['http://127.0.0.1/secret'])).status, 409);
		assert.equal((await post(['https://example.com/note', true])).status, 409);
		assert.equal((await s.DB.prepare('SELECT COUNT(*) n FROM web_link_previews').first()).n, 1);
	} finally {
		await s.close();
	}
});
