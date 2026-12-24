import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startStageWorker } from '../local/stage-worker.mjs';
test('task reorder changes only todo order; guarded delete cannot resurrect identity or lose intervening edit', async () => {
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
			"INSERT INTO os_tasks(title,list_kind,status,sort_order) VALUES('Seconda','action','todo',2),('In attesa','action','waiting',3)",
		).run();
		let a = await get();
		assert.equal(typeof a.taskOrderTokens.action, 'string');
		const reorder = {
			type: 'task_reorder',
			requestId: 'synthetic-task-order-1',
			category: 'action',
			ids: [2, 1],
			expectedToken: a.taskOrderTokens.action,
		};
		assert.equal((await post('/api/v2/activities', reorder, a.clientScope)).status, 200);
		assert.equal((await post('/api/v2/activities', reorder, a.clientScope)).status, 200);
		a = await get();
		assert.deepEqual(
			a.tasks.filter((t) => t.status === 'todo').map((t) => t.id),
			[2, 1],
		);
		assert.equal((await s.DB.prepare('SELECT sort_order FROM os_tasks WHERE id=3').first()).sort_order, 3);
		const t = a.tasks.find((t) => t.id === 1);
		await s.DB.prepare("UPDATE os_tasks SET notes='Intervening edit' WHERE id=1").run();
		const del = { type: 'task_delete', requestId: 'synthetic-task-remove-1', sourceId: t.id, uid: t.uid, expectedToken: t.token };
		assert.equal((await post('/api/v2/activities', del, a.clientScope)).status, 409);
		assert.equal((await post('/api/deleteTask', [1])).status, 409);
		const fresh = (await get()).tasks.find((t) => t.id === 1);
		const safe = { ...del, requestId: 'synthetic-task-remove-2', expectedToken: fresh.token };
		assert.equal((await post('/api/v2/activities', safe, a.clientScope)).status, 200);
		assert.equal((await post('/api/v2/activities', safe, a.clientScope)).status, 200);
		assert.equal((await post('/api/deleteTask', [1])).status, 409);
		assert.equal((await post('/api/deleteTask', [1, safe.expectedToken, safe.requestId])).status, 200);
		assert.equal((await post('/api/deleteTask', [1, safe.expectedToken, 'other-delete-request'])).status, 409);
		const resurrect = {
			uid: t.uid,
			source: 'task',
			sourceId: 0,
			requestId: 'synthetic-task-resurrect',
			title: 'Stale offline task',
			notes: '',
			list_kind: 'action',
		};
		assert.equal((await post('/api/saveActivity', [resurrect])).status, 409);
		assert.equal(
			(await get()).tasks.some((t) => t.uid === fresh.uid),
			false,
		);
	} finally {
		await s.close();
	}
});
