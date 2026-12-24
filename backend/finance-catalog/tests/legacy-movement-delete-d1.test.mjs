import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startStageWorker } from '../local/stage-worker.mjs';
test('native delete movement requires exact identity and revision, reversal once and no stale deletes', async () => {
	const s = await startStageWorker();
	try {
		const base = 'http://localhost',
			headers = {
				authorization: 'Basic ' + Buffer.from('nas:' + s.password).toString('base64'),
				origin: base,
				'content-type': 'application/json',
			};
		const post = (path, input) => s.mf.dispatchFetch(base + path, { method: 'POST', headers, body: JSON.stringify(input) });
		const d = await (await post('/api/getMovement', [1])).json();
		assert.equal(typeof d.ledgerToken, 'string');
		assert.equal((await post('/api/deleteMovement', [1])).status, 409);
		assert.ok(await s.DB.prepare('SELECT source_row FROM movements WHERE source_row=1').first());
		await s.DB.prepare("UPDATE movements SET description='New description' WHERE source_row=1").run();
		const old = { requestId: 'synthetic-delete-old', expectedRevision: d.catalogRevision, expectedToken: d.ledgerToken };
		assert.equal((await post('/api/deleteMovement', [1, old])).status, 409);
		const fresh = await (await post('/api/getMovement', [1])).json();
		const cmd = { requestId: 'synthetic-delete-new', expectedRevision: fresh.catalogRevision, expectedToken: fresh.ledgerToken };
		assert.equal((await post('/api/deleteMovement', [1, cmd])).status, 200);
		assert.equal((await post('/api/deleteMovement', [1, cmd])).status, 200);
		assert.equal(await s.DB.prepare('SELECT source_row FROM movements WHERE source_row=1').first(), null);
		assert.equal((await s.DB.prepare('SELECT COUNT(*) AS n FROM account_balance_events WHERE movement_source_row=1').first()).n, 1);
		assert.equal(
			(await s.DB.prepare('SELECT delta_cents FROM account_balance_events WHERE movement_source_row=1').first()).delta_cents,
			3500,
		);
	} finally {
		await s.close();
	}
});
