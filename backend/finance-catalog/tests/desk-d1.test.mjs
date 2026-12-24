import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startStageWorker } from '../local/stage-worker.mjs';
test('Desk reads stable categories and shifts from same D1; bulk reclassification is all-or-nothing and exact replay', async () => {
	const s = await startStageWorker();
	try {
		const base = 'http://localhost',
			headers = {
				authorization: 'Basic ' + Buffer.from('nas:' + s.password).toString('base64'),
				origin: base,
				'content-type': 'application/json',
			};
		const post = (path, input, scope) =>
			s.mf.dispatchFetch(base + path, {
				method: 'POST',
				headers: { ...headers, ...(scope ? { 'x-lifeos-scope': scope } : {}) },
				body: JSON.stringify(input),
			});
		const get = async () =>
			await (await s.mf.dispatchFetch(base + '/api/v2/finance/desk?from=2026-10-01&to=2026-10-31', { headers })).json();
		await s.DB.prepare("UPDATE finance_categories_v2 SET name='Carburante',normalized_name='carburante' WHERE id='fuel'").run();
		await s.DB.prepare(
			"INSERT INTO movements(source_row,category,amount,actual_date,account,status,movement_type,description) VALUES(2,'Benzina',-25,'2026-10-16','Trade Republic','Eseguito','Spesa','Other fuel')",
		).run();
		const r = await post('/api/getDeskRows', ['2026-10-01', '2026-10-31', 0]);
		assert.equal(r.status, 200);
		const legacy = await r.json();
		assert.equal(legacy.rows[0].category, 'Carburante');
		assert.equal(legacy.rows[0].historicalCategory, 'Benzina');
		assert.equal(legacy.rows[0].categoryId, 'fuel');
		const shifts = await post('/api/getDeskShifts', ['2026-10-01', '2026-10-31']);
		assert.equal(shifts.status, 200);
		assert.ok(Array.isArray((await shifts.json()).rows));
		assert.equal((await post('/api/getDeskRows', ['2026-02-31', '2026-10-31', 0])).status, 409);
		const view = await get();
		const make = (v, requestId) => ({
			requestId,
			expectedRevision: v.revision,
			items: v.rows.map((row) => ({ row: row.source_row, categoryId: 'service', expectedToken: row.versionToken })),
		});
		const first = make(view, 'desk-batch-stale-1');
		await s.DB.prepare("UPDATE movements SET description='Edited elsewhere' WHERE source_row=2").run();
		assert.equal((await post('/api/v2/finance/desk', first, view.clientScope)).status, 409);
		assert.equal((await s.DB.prepare('SELECT category FROM movements WHERE source_row=1').first()).category, 'Benzina');
		const current = await get(),
			safe = make(current, 'desk-batch-fresh-1');
		await s.DB.prepare(
			"CREATE TRIGGER fail_second_desk BEFORE UPDATE ON movements WHEN old.source_row=2 BEGIN SELECT RAISE(ABORT,'synthetic failure'); END",
		).run();
		assert.equal((await post('/api/v2/finance/desk', safe, current.clientScope)).status, 503);
		assert.equal((await s.DB.prepare('SELECT category FROM movements WHERE source_row=1').first()).category, 'Benzina');
		await s.DB.prepare('DROP TRIGGER fail_second_desk').run();
		assert.equal((await post('/api/v2/finance/desk', safe, current.clientScope)).status, 200);
		assert.equal((await post('/api/v2/finance/desk', safe, current.clientScope)).status, 200);
		const after = await get();
		assert.deepEqual(
			after.rows.map((row) => [row.categoryId, row.amount]),
			[
				['service', -35],
				['service', -25],
			],
		);
		assert.equal((await s.DB.prepare('SELECT COUNT(*) n FROM finance_classification_receipts_v2').first()).n, 2);
		assert.equal((await post('/api/setDeskCategories', [[{ source_row: 1, next: 'Oggetti' }]])).status, 409);
	} finally {
		await s.close();
	}
});
