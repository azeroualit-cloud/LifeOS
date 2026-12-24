import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startStageWorker } from '../local/stage-worker.mjs';
test('legacy ISO dates are projected as civil days and keyset pagination remains exact across mixed stored formats', async () => {
	const s = await startStageWorker();
	try {
		await s.DB.batch([
			s.DB.prepare("UPDATE movements SET actual_date='2026-10-15T00:00:00' WHERE source_row=1"),
			s.DB.prepare(
				"INSERT INTO movements(source_row,category,amount,actual_date,account,status,movement_type,description) VALUES(2,'Benzina',-10,'2026-10-15','Trade Republic','Eseguito','Spesa','fixture'),(3,'Benzina',-5,'2026-10-15T23:59:00Z','Trade Republic','Eseguito','Spesa','fixture')",
			),
			s.DB.prepare(
				"INSERT INTO finance_movement_category_v2 VALUES('synthetic',2,'fuel','Benzina','manual',1),('synthetic',3,'fuel','Benzina','manual',1)",
			),
		]);
		const base = 'http://localhost',
			headers = { authorization: 'Basic ' + Buffer.from('nas:' + s.password).toString('base64') };
		const get = async (path) => {
			const r = await s.mf.dispatchFetch(base + path, { headers });
			assert.equal(r.status, 200);
			return r.json();
		};
		const path = '/api/v2/finance/movements?from=2026-10-01&to=2026-11-01&limit=2';
		const first = await get(path);
		assert.deepEqual(
			first.rows.map((r) => [r.row, r.date]),
			[
				[3, '2026-10-15'],
				[2, '2026-10-15'],
			],
		);
		assert.equal(first.nextCursor, '2026-10-15:2');
		const second = await get(path + '&cursor=' + encodeURIComponent(first.nextCursor));
		assert.deepEqual(
			second.rows.map((r) => [r.row, r.date]),
			[[1, '2026-10-15']],
		);
		assert.equal(second.nextCursor, null);
		assert.equal((await s.DB.prepare('SELECT actual_date FROM movements WHERE source_row=1').first()).actual_date, '2026-10-15T00:00:00');
		const overview = await get('/api/v2/finance/overview?day=2026-10-15');
		assert.equal(overview.cashflow.expenseCents, 5000);
	} finally {
		await s.close();
	}
});
