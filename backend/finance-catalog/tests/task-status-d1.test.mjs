import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startStageWorker } from '../local/stage-worker.mjs';

test('web task status uses CAS with a persistent retry receipt, native reads same completed/reopened task', async () => {
	const stage = await startStageWorker();
	try {
		const base = 'http://localhost',
			headers = {
				authorization: 'Basic ' + Buffer.from('nas:' + stage.password).toString('base64'),
				origin: base,
				'content-type': 'application/json',
			};
		const get = () => stage.mf.dispatchFetch(base + '/api/v2/activities?month=2026-10', { headers });
		const post = (path, input, scope) =>
			stage.mf.dispatchFetch(base + path, {
				method: 'POST',
				headers: { ...headers, ...(scope ? { 'x-lifeos-scope': scope } : {}) },
				body: JSON.stringify(input),
			});
		const view = await (await get()).json(),
			t = view.tasks[0];
		const cmd = { type: 'task_status', requestId: 'status-command-01', sourceId: t.id, expectedToken: t.token, status: 'done' };
		assert.equal((await post('/api/v2/activities', cmd, view.clientScope)).status, 200);
		assert.equal((await post('/api/v2/activities', cmd, view.clientScope)).status, 200);
		assert.equal(
			(await post('/api/v2/activities', { ...cmd, requestId: 'status-stale-02', status: 'waiting' }, view.clientScope)).status,
			409,
		);
		const completed = await (await post('/api/getLifeData', ['2026-10'])).json();
		const row = completed.tasks.find((x) => x.id === t.id);
		assert.equal(row.status, 'done');
		assert.ok(row.completed_at);
		assert.equal(row.section_status, 'todo');
		assert.equal((await post('/api/setTaskStatus', [{ id: t.id, status: 'waiting' }])).status, 409);
		assert.equal(
			(await post('/api/setTaskStatus', [{ id: t.id, status: 'waiting', requestId: 'native-status-old', expectedToken: t.token }])).status,
			409,
		);
		const native = { id: t.id, status: 'waiting', requestId: 'native-status-new', expectedToken: row.activity_revision };
		assert.equal((await post('/api/setTaskStatus', [native])).status, 200);
		assert.equal((await post('/api/setTaskStatus', [native])).status, 200);
		const fresh = await (await get()).json();
		assert.equal(fresh.tasks.find((x) => x.id === t.id).status, 'waiting');
		assert.equal((await stage.DB.prepare('SELECT completed_at FROM os_tasks WHERE id=?').bind(t.id).first()).completed_at, null);
		assert.equal((await post('/api/v2/activities', cmd, view.clientScope)).status, 200);
		assert.equal((await stage.DB.prepare('SELECT status FROM os_tasks WHERE id=?').bind(t.id).first()).status, 'waiting');
	} finally {
		await stage.close();
	}
});
