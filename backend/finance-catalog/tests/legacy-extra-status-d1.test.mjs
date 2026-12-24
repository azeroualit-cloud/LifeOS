import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startStageWorker } from '../local/stage-worker.mjs';
test('legacy extraordinary status update is guarded against split source/cycle state, adopted plan, linked cash and late failure', async () => {
	const s = await startStageWorker();
	try {
		const base = 'http://localhost',
			headers = {
				authorization: 'Basic ' + Buffer.from('nas:' + s.password).toString('base64'),
				origin: base,
				'content-type': 'application/json',
			};
		const get = async () => {
			const r = await s.mf.dispatchFetch(base + '/api/v2/finance/legacy-extras', { headers });
			assert.equal(r.status, 200);
			return r.json();
		};
		const post = (path, input, scope) =>
			s.mf.dispatchFetch(base + path, {
				method: 'POST',
				headers: { ...headers, ...(scope ? { 'x-lifeos-scope': scope } : {}) },
				body: JSON.stringify(input),
			});
		await s.DB.prepare(
			"INSERT INTO extraordinary(source_row,name,total,start_month,end_month,status,repeat_rule,payment_account) VALUES(2,'Legacy Cost',100,'2026-10','2026-12','Programmato','No','Trade Republic')",
		).run();
		await s.DB.prepare(
			"INSERT INTO extraordinary_cycles(id,extraordinary_source_row,start_month,end_month,total_cents,kind,status) VALUES(2,2,'2026-10','2026-12',10000,'expense','Programmato')",
		).run();
		const first = await get();
		assert.equal(first.rows[0].editable, true);
		const cmd = (view, id) => ({ requestId: id, sourceRow: 2, expectedToken: view.rows[0].token, next: 'Annullato' });
		await s.DB.prepare("UPDATE extraordinary_cycles SET status='Previsto' WHERE id=2").run();
		assert.equal((await post('/api/v2/finance/legacy-extras', cmd(first, 'legacy-extra-stale'), first.clientScope)).status, 409);
		assert.equal((await s.DB.prepare('SELECT status FROM extraordinary WHERE source_row=2').first()).status, 'Programmato');
		await s.DB.prepare("UPDATE extraordinary_cycles SET status='Programmato' WHERE id=2").run();
		const view = await get(),
			safe = cmd(view, 'legacy-extra-fresh');
		assert.equal((await post('/api/setExtraStatus', [2, 'Programmato', 'Annullato', null])).status, 409);
		assert.equal((await post('/api/v2/finance/legacy-extras', { ...safe, next: 'Pagato' }, view.clientScope)).status, 400);
		await s.DB.prepare(
			"INSERT INTO extraordinary_movement_links(movement_source_row,cycle_id,attributed_cents,role) VALUES(1,2,3500,'payment')",
		).run();
		assert.equal((await post('/api/v2/finance/legacy-extras', safe, view.clientScope)).status, 409);
		await s.DB.prepare('DELETE FROM extraordinary_movement_links WHERE cycle_id=2').run();
		await s.DB.prepare('INSERT INTO finance_plans_v2_state(id,revision,document) VALUES(1,1,?)')
			.bind(JSON.stringify({ plans: { adopted: { legacy: { type: 'extra', sourceRow: 2 } } }, payments: {} }))
			.run();
		assert.equal((await get()).rows[0].editable, false);
		assert.equal((await post('/api/v2/finance/legacy-extras', safe, view.clientScope)).status, 409);
		await s.DB.prepare('DELETE FROM finance_plans_v2_state WHERE id=1').run();
		await s.DB.prepare(
			"CREATE TRIGGER fail_extra_update BEFORE UPDATE ON extraordinary_cycles BEGIN SELECT RAISE(ABORT,'synthetic failure'); END",
		).run();
		assert.equal((await post('/api/v2/finance/legacy-extras', safe, view.clientScope)).status, 503);
		assert.equal((await s.DB.prepare('SELECT status FROM extraordinary WHERE source_row=2').first()).status, 'Programmato');
		await s.DB.prepare('DROP TRIGGER fail_extra_update').run();
		assert.equal((await post('/api/v2/finance/legacy-extras', safe, view.clientScope)).status, 200);
		assert.equal((await post('/api/v2/finance/legacy-extras', safe, view.clientScope)).status, 200);
		assert.equal((await s.DB.prepare('SELECT status FROM extraordinary WHERE source_row=2').first()).status, 'Annullato');
		assert.equal((await s.DB.prepare('SELECT status FROM extraordinary_cycles WHERE id=2').first()).status, 'Annullato');
		const cancelled = await get();
		assert.equal(
			(
				await post(
					'/api/v2/finance/legacy-extras',
					{ requestId: 'legacy-extra-undo', sourceRow: 2, expectedToken: cancelled.rows[0].token, next: 'Programmato' },
					view.clientScope,
				)
			).status,
			200,
		);
		assert.equal(
			(await post('/api/v2/finance/legacy-extras', { ...safe, requestId: 'legacy-extra-old-token' }, view.clientScope)).status,
			409,
		);
	} finally {
		await s.close();
	}
});
