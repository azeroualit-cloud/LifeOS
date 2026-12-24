import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startStageWorker } from '../local/stage-worker.mjs';
test('Bloom tools export only valid active geo locations and purge an exact selected trash snapshot atomically', async () => {
	const s = await startStageWorker();
	try {
		const base = 'http://localhost',
			headers = {
				authorization: 'Basic ' + Buffer.from('nas:' + s.password).toString('base64'),
				origin: base,
				'content-type': 'application/json',
			};
		const get = (path) => s.mf.dispatchFetch(base + path, { headers });
		const post = (input, scope) =>
			s.mf.dispatchFetch(base + '/api/v2/bloom/purge', {
				method: 'POST',
				headers: { ...headers, 'x-lifeos-scope': scope },
				body: JSON.stringify(input),
			});
		await s.DB.prepare("UPDATE web_bloom_items SET title='A & B',place=? WHERE id='note-existing'")
			.bind(JSON.stringify({ name: '<Place>', latitude: 43.123456, longitude: 10.123456 }))
			.run();
		await s.DB.prepare(
			"INSERT INTO web_bloom_items(id,title,place,archived,trashed_at,modified_at) VALUES('place2','Second',?,0,NULL,1),('unknown-place','Unknown',?,0,NULL,1),('archived','Archive',?,1,NULL,1),('trash-a','Trash A','',0,2,2),('trash-b','Trash B','',0,3,3)",
		)
			.bind(
				JSON.stringify({ name: 'Same', latitude: 43.123457, longitude: 10.123457 }),
				JSON.stringify({ name: 'Unknown', latitude: null, longitude: null }),
				JSON.stringify({ name: 'Hidden', latitude: 45, longitude: 12 }),
			)
			.run();
		const exp = await get('/api/v2/bloom/places');
		assert.equal(exp.status, 200);
		const kml = await exp.json();
		assert.equal(kml.count, 1);
		assert.match(kml.kml, /&lt;Place&gt;/);
		assert.match(kml.kml, /A &amp; B/);
		assert.doesNotMatch(kml.kml, /Hidden|Unknown/);
		assert.match(kml.kml, /10\.12346,43\.12346,0/);
		const view = async () => await (await get('/api/v2/bloom/purge')).json(),
			first = await view();
		assert.equal(first.trash.length, 2);
		assert.equal(first.archive.length, 1);
		const command = (v, id) => ({
			requestId: id,
			includeArchive: false,
			items: v.trash.map((r) => ({ id: r.id, expectedToken: r.token })),
		});
		const stale = command(first, '00000000-0000-4000-8000-000000000201');
		await s.DB.prepare("UPDATE web_bloom_items SET title='Changed' WHERE id='trash-b'").run();
		assert.equal((await post(stale, first.clientScope)).status, 409);
		const fresh = await view(),
			safe = command(fresh, '00000000-0000-4000-8000-000000000202');
		await s.DB.prepare(
			"CREATE TRIGGER fail_purge BEFORE DELETE ON web_bloom_items WHEN old.id='trash-b' BEGIN SELECT RAISE(ABORT,'synthetic failure'); END",
		).run();
		assert.equal((await post(safe, fresh.clientScope)).status, 503);
		assert.equal((await view()).trash.length, 2);
		await s.DB.prepare('DROP TRIGGER fail_purge').run();
		assert.equal((await post(safe, fresh.clientScope)).status, 200);
		assert.equal((await post(safe, fresh.clientScope)).status, 200);
		assert.equal((await view()).archive.length, 1);
		assert.equal((await view()).trash.length, 0);
		assert.equal((await s.DB.prepare('SELECT COUNT(*) n FROM web_bloom_v2_tombstones').first()).n, 2);
		const only = await (await get('/api/v2/bloom?view=active&uncategorized=1')).json();
		assert.ok(only.items.every((i) => i.tags.length === 0));
	} finally {
		await s.close();
	}
});
