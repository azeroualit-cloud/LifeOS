import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startStageWorker } from '../local/stage-worker.mjs';
test('Bloom collection deletion detaches only that tag, guards old native writes, and keeps notes and metadata', async () => {
	const s = await startStageWorker();
	try {
		const base = 'http://localhost',
			headers = {
				authorization: 'Basic ' + Buffer.from('nas:' + s.password).toString('base64'),
				origin: base,
				'content-type': 'application/json',
			};
		const get = async (path) => (await s.mf.dispatchFetch(base + path, { headers })).json();
		const post = (path, input, scope) =>
			s.mf.dispatchFetch(base + path, {
				method: 'POST',
				headers: { ...headers, ...(scope ? { 'x-lifeos-scope': scope } : {}) },
				body: JSON.stringify(input),
			});
		const native = { id: 'native-collection', name: 'Nuova categoria', color: 'red', customField: 'keep' };
		assert.equal((await post('/api/saveBloomCollection', [native])).status, 200);
		assert.equal((await post('/api/saveBloomCollection', [native])).status, 200);
		const a = await get('/api/v2/bloom');
		const c = a.collections.find((c) => c.id === native.id);
		const rename = {
			requestId: '00000000-0000-4000-8000-000000000501',
			type: 'rename',
			id: c.id,
			name: 'Rinominata',
			expectedToken: c.token,
		};
		assert.equal((await post('/api/v2/bloom/collection', rename, a.clientScope)).status, 200);
		assert.equal((await post('/api/saveBloomCollection', [native])).status, 409);
		await s.DB.prepare("UPDATE web_bloom_items SET tags=? WHERE id='note-existing'")
			.bind(JSON.stringify(['personal', 'unknown-tag', native.id]))
			.run();
		const before = await get('/api/v2/bloom/item?id=note-existing'),
			current = (await get('/api/v2/bloom')).collections.find((c) => c.id === native.id);
		const legacy = await (await post('/api/getBloom', [])).json();
		assert.equal(legacy.collections.find((c) => c.id === native.id).doc.customField, 'keep');
		assert.equal(legacy.collections.find((c) => c.id === native.id).token, current.token);
		assert.equal((await post('/api/deleteBloomCollection', [c.id])).status, 409);
		const del = { requestId: '00000000-0000-4000-8000-000000000502', type: 'delete', id: c.id, expectedToken: current.token };
		assert.equal((await post('/api/v2/bloom/collection', del, a.clientScope)).status, 200);
		assert.equal((await post('/api/v2/bloom/collection', del, a.clientScope)).status, 200);
		const after = await get('/api/v2/bloom/item?id=note-existing');
		assert.deepEqual(after.item.tags, ['personal', 'unknown-tag']);
		assert.equal(after.item.body, before.item.body);
		assert.equal(after.item.notes, before.item.notes);
		assert.ok(after.item.modifiedAt > before.item.modifiedAt);
		assert.equal((await post('/api/saveBloomCollection', [native])).status, 409);
		assert.equal((await post('/api/importBloom', [{ collections: [native], items: [] }])).status, 409);
		const staleNote = {
			id: 'note-existing',
			kind: 'note',
			title: 'Stale',
			text: 'Old text',
			tagIDs: [native.id],
			modifiedAt: Date.now() / 1000 + 1,
		};
		assert.equal((await post('/api/saveBloomItem', [staleNote])).status, 409);
		assert.equal((await get('/api/v2/bloom/item?id=note-existing')).item.body, before.item.body);
	} finally {
		await s.close();
	}
});
test('native initial Bloom import is atomic and never replaces an existing newer note or extra', async () => {
	const s = await startStageWorker();
	try {
		const base = 'http://localhost',
			headers = {
				authorization: 'Basic ' + Buffer.from('nas:' + s.password).toString('base64'),
				origin: base,
				'content-type': 'application/json',
			};
		const post = (input) => s.mf.dispatchFetch(base + '/api/importBloom', { method: 'POST', headers, body: JSON.stringify([input]) });
		const item = {
			id: 'import-fresh',
			kind: 'note',
			title: 'Fresh',
			text: 'Body',
			notes: 'Never lose',
			tagIDs: ['personal'],
			modifiedAt: 1797900000,
			unknownMeta: 'keep',
		};
		const conflicting = { ...item, id: 'note-existing', title: 'Overwrite', modifiedAt: Date.now() / 1000 };
		assert.equal((await post({ items: [conflicting, item], collections: [] })).status, 409);
		assert.equal(await s.DB.prepare("SELECT id FROM web_bloom_items WHERE id='import-fresh'").first(), null);
		assert.equal((await post({ items: [item], collections: [] })).status, 200);
		assert.equal((await post({ items: [item], collections: [] })).status, 200);
		assert.equal(JSON.parse((await s.DB.prepare("SELECT app FROM web_bloom_app WHERE id='import-fresh'").first()).app).unknownMeta, 'keep');
		await s.DB.prepare(
			"CREATE TRIGGER fail_bloom_import_extra BEFORE INSERT ON web_bloom_app WHEN NEW.id='import-fail' BEGIN SELECT RAISE(ABORT,'Synthetic failure'); END",
		).run();
		assert.equal(
			(await post({ items: [{ ...item, id: 'import-fail' }], collections: [{ id: 'import-col', name: 'Import category' }] })).status,
			409,
		);
		assert.equal(await s.DB.prepare("SELECT id FROM web_bloom_collections WHERE id='import-col'").first(), null);
		assert.equal(await s.DB.prepare("SELECT id FROM web_bloom_items WHERE id='import-fail'").first(), null);
	} finally {
		await s.close();
	}
});
