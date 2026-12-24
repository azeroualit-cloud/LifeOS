import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startStageWorker } from '../local/stage-worker.mjs';
import { romeDay } from '../../common/civil-date.mjs';
test('financial history matches recorded native analytics without requiring today balance, missing months and measured wealth stay distinct', async () => {
	const s = await startStageWorker();
	try {
		const base = 'http://localhost',
			headers = { authorization: 'Basic ' + Buffer.from('nas:' + s.password).toString('base64') };
		await s.DB.prepare("UPDATE movements SET description='Fuel' WHERE source_row=1").run();
		await s.DB.prepare(
			"INSERT INTO movements(source_row,category,amount,actual_date,account,status,movement_type,description) VALUES(2,'Stipendio',1200,'2026-10-10','Trade Republic','Eseguito','Entrata','October pay'),(3,'',-100,'2026-10-11','Trade Republic','Eseguito','Trasferimento','Transfer'),(4,'',100,'2026-10-11','Revolut','Eseguito','Trasferimento','Transfer'),(5,'Benzina',-10,'2026-11-15','Trade Republic','Eseguito','Spesa','Fuel 2')",
		).run();
		await s.DB.prepare(
			"INSERT INTO finance_movement_category_v2 VALUES('synthetic',2,'salary','Stipendio','manual',1),('synthetic',5,'fuel','Benzina','manual',1)",
		).run();
		await s.DB.prepare("INSERT INTO source_rows VALUES('Cedolini',1,?)")
			.bind(JSON.stringify(['ott 26', 1200, 0, 0, 0, 100]))
			.run();
		await s.DB.prepare(
			"INSERT INTO financial_reporting_adjustments VALUES('legacy_spending','Historical expense',1000,?,'authorized synthetic fixture')",
		)
			.bind(romeDay())
			.run();
		const get = () => s.mf.dispatchFetch(base + '/api/v2/finance/history?year=2026', { headers });
		const response = await get();
		assert.equal(response.status, 200);
		const r = await response.json();
		const oct = r.months.find((m) => m.month === '2026-10'),
			sep = r.months.find((m) => m.month === '2026-09');
		assert.equal(oct.incomeCents, 120000);
		assert.equal(oct.spentCents, 3500);
		assert.equal(oct.tradeRepublicCents, null);
		assert.equal(sep.incomeCents, null);
		assert.equal(r.lifetime.recordedSpentCents, 4500);
		assert.equal(r.lifetime.historicalAdjustmentCents, 1000);
		assert.equal(r.lifetime.recordedIncomeCents, 120000);
		assert.equal(r.salary[0].grossCents, 130000);
		assert.equal(r.unresolvedTransfers, 0);
		await s.DB.prepare("INSERT INTO account_balance_snapshots VALUES(1,'Trade Republic',?,100000,0)").bind(romeDay()).run();
		const v = await (await get()).json();
		const measured = v.months.find((m) => m.month === romeDay().slice(0, 7));
		assert.equal(measured.measuredCents, 100000);
		assert.equal(measured.liquidWealthCents, null);
	} finally {
		await s.close();
	}
});
