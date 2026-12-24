import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startStageWorker } from '../local/stage-worker.mjs';
test('direct legacy task save uses unified identity and explicit receipt, rejects unversioned edit', async () => {
	const s = await startStageWorker();
	try {
		const base = 'http://localhost',
			headers = {
				authorization: 'Basic ' + Buffer.from('nas:' + s.password).toString('base64'),
				origin: base,
				'content-type': 'application/json',
			};
		const post = (path, input) => s.mf.dispatchFetch(base + path, { method: 'POST', headers, body: JSON.stringify(input) });
		const input = {
			id: 0,
			requestId: 'synthetic-direct-task-01',
			title: 'Task direct',
			list_kind: 'action',
			notes: 'Preserve me',
			due_date: null,
			scheduled_date: null,
			scheduled_time: null,
		};
		assert.equal((await post('/api/saveTask', [input])).status, 200);
		assert.equal((await post('/api/saveTask', [input])).status, 200);
		let life = await (await post('/api/getLifeData', ['2026-10'])).json();
		const task = life.tasks.find((t) => t.title === 'Task direct');
		assert.equal(life.tasks.filter((t) => t.title === 'Task direct').length, 1);
		assert.equal((await post('/api/saveTask', [{ id: task.id, title: 'Unsafe' }])).status, 409);
		assert.equal(
			(
				await post('/api/saveTask', [
					{ id: task.id, requestId: 'synthetic-direct-task-02', expectedToken: task.activity_revision, title: 'Edited' },
				])
			).status,
			200,
		);
		assert.equal(
			(
				await post('/api/saveTask', [
					{ id: task.id, requestId: 'synthetic-direct-task-02', expectedToken: task.activity_revision, title: 'Edited' },
				])
			).status,
			200,
		);
		life = await (await post('/api/getLifeData', ['2026-10'])).json();
		const after = life.tasks.find((t) => t.id === task.id);
		assert.equal(after.title, 'Edited');
		assert.equal(after.notes, 'Preserve me');
		assert.equal(after.activity_uid, task.activity_uid);
	} finally {
		await s.close();
	}
});
