import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startStageWorker } from '../local/stage-worker.mjs';
test('bulk completed deletion requires exact confirmation, rejects intervening task, tombstones atomically and replays once', async () => {
	const s = await startStageWorker();
	try {
		const base = 'http://localhost',
			headers = {
				authorization: 'Basic ' + Buffer.from('nas:' + s.password).toString('base64'),
				origin: base,
				'content-type': 'application/json',
			};
		const get = async () => (await s.mf.dispatchFetch(base + '/api/v2/activities?month=2026-10', { headers })).json();
		const post = (path, input, scope) =>
			s.mf.dispatchFetch(base + path, {
				method: 'POST',
				headers: { ...headers, ...(scope ? { 'x-lifeos-scope': scope } : {}) },
				body: JSON.stringify(input),
			});
		await s.DB.prepare(
			"INSERT INTO os_tasks(title,list_kind,status,sort_order) VALUES('Done A','action','done',2),('Done B','action','done',3),('Open','action','todo',4)",
		).run();
		const snapshot = await get();
		const command = (view, requestId) => ({
			type: 'task_delete_completed',
			requestId,
			category: 'action',
			items: view.tasks
				.filter((t) => t.category === 'action' && t.status === 'done')
				.map((t) => ({ sourceId: t.id, uid: t.uid, expectedToken: t.token })),
		});
		const cmd = command(snapshot, 'bulk-delete-stale-1');
		await s.DB.prepare("UPDATE os_tasks SET status='done' WHERE title='Open'").run();
		assert.equal((await post('/api/v2/activities', cmd, snapshot.clientScope)).status, 409);
		assert.equal((await s.DB.prepare("SELECT COUNT(*) n FROM os_tasks WHERE list_kind='action' AND status='done'").first()).n, 3);
		assert.equal((await post('/api/deleteCompletedTasks', [{ category: 'action' }])).status, 409);
		const fresh = await get(),
			safe = command(fresh, 'bulk-delete-fresh-1');
		await s.DB.prepare(
			"CREATE TRIGGER fail_second_bulk BEFORE DELETE ON os_tasks WHEN old.title='Done B' BEGIN SELECT RAISE(ABORT,'synthetic failure'); END",
		).run();
		assert.equal((await post('/api/v2/activities', safe, fresh.clientScope)).status, 503);
		assert.equal((await s.DB.prepare("SELECT COUNT(*) n FROM os_tasks WHERE list_kind='action' AND status='done'").first()).n, 3);
		assert.equal((await s.DB.prepare("SELECT COUNT(*) n FROM os_activity_tombstones WHERE kind='task'").first()).n, 0);
		await s.DB.prepare('DROP TRIGGER fail_second_bulk').run();
		assert.equal((await post('/api/v2/activities', safe, fresh.clientScope)).status, 200);
		assert.equal((await post('/api/v2/activities', safe, fresh.clientScope)).status, 200);
		assert.equal((await s.DB.prepare("SELECT COUNT(*) n FROM os_tasks WHERE list_kind='action' AND status='done'").first()).n, 0);
		assert.equal((await s.DB.prepare("SELECT COUNT(*) n FROM os_activity_tombstones WHERE kind='task'").first()).n, 3);
		assert.ok((await get()).tasks.some((t) => t.status === 'todo'));
	} finally {
		await s.close();
	}
});
