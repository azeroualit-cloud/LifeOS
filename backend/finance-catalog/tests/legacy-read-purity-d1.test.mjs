import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startStageWorker } from '../local/stage-worker.mjs';
test('stage legacy reads never bootstrap schema, create revive triggers or alter Bloom history', async () => {
	const s = await startStageWorker();
	try {
		// Legacy reference-epoch value must be inventoried, not rewritten during a nutrition GET.
		await s.DB.prepare("UPDATE web_bloom_items SET trashed_at=700000000 WHERE id='note-existing'").run();
		const schema = async () =>
			(await s.DB.prepare("SELECT name,sql FROM sqlite_schema WHERE name NOT LIKE 'sqlite_%' ORDER BY name").all()).results;
		const before = await schema(),
			note = await s.DB.prepare("SELECT * FROM web_bloom_items WHERE id='note-existing'").first();
		const origin = 'http://localhost',
			headers = {
				authorization: 'Basic ' + Buffer.from('nas:' + s.password).toString('base64'),
				origin,
				'content-type': 'application/json',
			};
		for (const [method, args] of [
			['listFoodDiaryDays', ['2026-10-01', '2026-10-20']],
			['listFoodChanges', [null]],
			['getSettings', ['private-log']],
			['listHealthDays', ['2026-10-01', '2026-10-20']],
		]) {
			const r = await s.mf.dispatchFetch(origin + '/api/' + method, { method: 'POST', headers, body: JSON.stringify(args) });
			assert.equal(r.status, 200, method);
		}
		assert.deepEqual(await schema(), before);
		assert.deepEqual(await s.DB.prepare("SELECT * FROM web_bloom_items WHERE id='note-existing'").first(), note);
	} finally {
		await s.close();
	}
});
