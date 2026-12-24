import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startStageWorker } from '../local/stage-worker.mjs';
test('admin data export is private, allowlisted, ordered, snapshot-versioned and excludes internal credentials/receipts', async () => {
	const s = await startStageWorker();
	try {
		const base = 'http://localhost',
			headers = {
				authorization: 'Basic ' + Buffer.from('nas:' + s.password).toString('base64'),
				origin: base,
				'content-type': 'application/json',
			};
		const get = (path) => s.mf.dispatchFetch(base + path, { headers });
		const post = (name, args) => s.mf.dispatchFetch(base + '/api/' + name, { method: 'POST', headers, body: JSON.stringify(args) });
		await s.DB.prepare(
			"WITH RECURSIVE seq(n) AS (SELECT 1 UNION ALL SELECT n+1 FROM seq WHERE n<200) INSERT INTO os_tasks(title,list_kind) SELECT 'Fixture '||n,'action' FROM seq",
		).run();
		const status = await post('getAdminStatus', []);
		assert.equal(status.status, 200);
		const summary = await status.json();
		assert.equal(summary.tables.find((x) => x.name === 'os_tasks').rows, 201);
		assert.ok(!summary.tables.some((x) => x.name === 'os_activity_requests' || x.name === 'lifeos_stage_identity'));
		assert.equal((await get('/api/v2/admin/export?table=lifeos_stage_identity')).status, 400);
		assert.equal((await s.mf.dispatchFetch(base + '/api/v2/admin/export?table=os_tasks')).status, 401);
		const response = await get('/api/v2/admin/export?table=os_tasks');
		assert.equal(response.status, 200);
		const whole = await response.json();
		assert.equal(whole.rows.length, 201);
		assert.equal(whole.rows[0].id, 1);
		assert.equal(whole.rows.at(-1).id, 201);
		assert.equal(whole.complete, true);
		const first = await (await post('getAdminExport', ['os_tasks', 0])).json();
		assert.equal(first.rows.length, 200);
		assert.equal(first.done, false);
		assert.equal(first.snapshotToken, whole.snapshotToken);
		assert.equal((await post('getAdminExport', ['os_tasks', 200])).status, 409);
		const last = await (await post('getAdminExport', ['os_tasks', 200, first.snapshotToken])).json();
		assert.equal(last.rows[0].id, 201);
		assert.equal(last.done, true);
		await s.DB.prepare("UPDATE os_tasks SET title='changed' WHERE id=1").run();
		assert.equal((await post('getAdminExport', ['os_tasks', 200, first.snapshotToken])).status, 409);
		assert.equal((await post('getAdminExport', ['os_activity_requests', 0])).status, 409);
	} finally {
		await s.close();
	}
});
