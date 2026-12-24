import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startStageWorker } from '../local/stage-worker.mjs';
test('native delivered-alert log is atomic and idempotent, same ID cannot rewrite history, no notification dispatch', async () => {
	const stage = await startStageWorker();
	try {
		const base = 'http://localhost',
			headers = {
				authorization: 'Basic ' + Buffer.from('nas:' + stage.password).toString('base64'),
				origin: base,
				'content-type': 'application/json',
			};
		const post = (path, input) => stage.mf.dispatchFetch(base + path, { method: 'POST', headers, body: JSON.stringify(input) });
		const a = {
			id: 'hub95-test-1',
			rule: 'synthetic-rule',
			at: '2026-10-12T10:00:00Z',
			title: 'Synthetic alert',
			body: 'Original delivered text',
		};
		const first = await post('/api/addAlertLog', [[a]]);
		assert.equal(first.status, 200);
		assert.equal((await first.json()).saved, 1);
		assert.equal((await post('/api/addAlertLog', [[a]])).status, 200);
		assert.equal((await post('/api/addAlertLog', [[{ ...a, body: 'Fake replacement' }]])).status, 409);
		assert.equal(
			(
				await post('/api/addAlertLog', [
					[
						{ ...a, id: 'hub95-test-2' },
						{ ...a, id: 'hub95-test-3', at: 'invalid' },
					],
				])
			).status,
			409,
		);
		const list = await (await post('/api/listAlertLog', [100])).json();
		assert.equal(list.entries.length, 1);
		assert.equal(list.entries[0].body, a.body);
		const web = await (await stage.mf.dispatchFetch(base + '/api/v2/alerts?month=2026-10', { headers })).json();
		assert.equal(web.log[0].id, a.id);
		assert.equal(web.notificationWrites, false);
	} finally {
		await stage.close();
	}
});
