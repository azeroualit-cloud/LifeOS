import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startStageWorker } from '../local/stage-worker.mjs';
import { romeDay } from '../../common/civil-date.mjs';

test('legacy finance refresh shares current assets, selected budget, canonical label and plan reserves, no fabricated zero', async () => {
	const stage = await startStageWorker();
	try {
		const base = 'http://localhost',
			headers = {
				authorization: 'Basic ' + Buffer.from('nas:' + stage.password).toString('base64'),
				origin: base,
				'content-type': 'application/json',
			};
		const post = (method, args) => stage.mf.dispatchFetch(base + '/api/' + method, { method: 'POST', headers, body: JSON.stringify(args) });
		const today = romeDay(),
			month = today.slice(0, 7);
		assert.equal((await post('getFinanceOverview', [2026, 10])).status, 503);
		await stage.DB.batch([
			stage.DB.prepare("UPDATE movements SET description='Fuel' WHERE source_row=1"),
			stage.DB.prepare(
				"INSERT INTO movements(source_row,category,amount,actual_date,account,status,movement_type,description) VALUES(2,'Stipendio',1200,'2026-10-10','Trade Republic','Eseguito','Entrata','October pay')",
			),
			stage.DB.prepare("INSERT INTO finance_movement_category_v2 VALUES('synthetic',2,'salary','Stipendio','manual',1)"),
			stage.DB.prepare("INSERT INTO account_balance_snapshots VALUES(1,'Trade Republic',?,100000,0),(2,'Revolut',?,20000,0)").bind(
				today,
				today,
			),
			stage.DB.prepare("INSERT INTO account_balance_events VALUES(1,'Trade Republic',?,1234,2,NULL)").bind(today),
			stage.DB.prepare("UPDATE finance_categories_v2 SET name='Carburante',normalized_name='carburante' WHERE id='fuel'"),
		]);
		const plan = await import('../../finance-plans/application/service.mjs');
		await plan.mutatePlan(
			stage.DB,
			'synthetic',
			{
				requestId: 'native-overview-fund',
				expectedRevision: 0,
				catalogRevision: 1,
				command: { type: 'create', kind: 'fund', categoryId: 'service', name: 'Fondo', amountCents: 10000, startMonth: month },
			},
			'single-principal',
			today,
		);
		const answer = await post('getFinanceOverview', [2026, 10]);
		assert.equal(answer.status, 200);
		const payload = await answer.json();
		assert.equal(payload.key, '2026-10');
		assert.equal(payload.summary.monthlySalary, 1200);
		assert.equal(payload.summary.monthlyCommitted, 550);
		assert.equal(payload.summary.monthlySpent, 35);
		assert.equal(payload.summary.monthlyRemaining, 615);
		const canonical = await (await stage.mf.dispatchFetch(base + '/api/v2/finance/budget?month=2026-10', { headers })).json();
		assert.deepEqual(payload.summary.salaryAllocation, canonical.salaryAllocation);
		assert.equal(payload.summary.salaryAllocation.spentCents, 3500);
		assert.deepEqual(payload.summary.salaryAllocation.spending.map(({categoryId,categoryName,cents})=>({categoryId,categoryName,cents})), [{categoryId:'fuel',categoryName:'Carburante',cents:3500}]);
		assert.equal(payload.summary.budget, 1012.34);
		assert.equal(payload.summary.revolutBalance, 200);
		assert.equal(payload.summary.committedCurrent, 650);
		assert.equal(payload.summary.remainingFree, 362.34);
		const web = await (await stage.mf.dispatchFetch(base + '/api/v2/finance/overview?day=' + today, { headers })).json();
		assert.equal(web.position.tradeRepublicCents, 101234);
		assert.equal(web.position.committedCents, 65000);
		assert.equal(web.position.freeCents, 36234);
		assert.equal(payload.transactions.find((x) => x.row === 1).category, 'Carburante');
		assert.equal(payload.transactions.find((x) => x.row === 1).historicalCategory, 'Benzina');
		assert.deepEqual(payload.extraPlan.allocations, []);
		assert.equal(payload.plansV2.plans[0].name, 'Fondo');
		assert.equal((await stage.DB.prepare('SELECT category FROM movements WHERE source_row=1').first()).category, 'Benzina');
	} finally {
		await stage.close();
	}
});
test('full native analysis uses observed flows, stable categories, payslip competence and only stored historical adjustment', async () => {
	const stage = await startStageWorker();
	try {
		const base = 'http://localhost',
			headers = {
				authorization: 'Basic ' + Buffer.from('nas:' + stage.password).toString('base64'),
				origin: base,
				'content-type': 'application/json',
			};
		const post = (method, args) => stage.mf.dispatchFetch(base + '/api/' + method, { method: 'POST', headers, body: JSON.stringify(args) });
		const today = romeDay();
		await stage.DB.batch([
			stage.DB.prepare("UPDATE movements SET description='Fuel' WHERE source_row=1"),
			stage.DB.prepare(
				"INSERT INTO movements(source_row,category,amount,actual_date,account,status,movement_type,description) VALUES(2,'Stipendio',1200,'2026-10-10','Trade Republic','Eseguito','Entrata','October pay'),(3,'',-100,'2026-10-11','Trade Republic','Eseguito','Trasferimento','Transfer'),(4,'',100,'2026-10-11','Revolut','Eseguito','Trasferimento','Transfer'),(5,'Benzina',-10,'2026-11-15','Trade Republic','Eseguito','Spesa','Fuel 2')",
			),
			stage.DB.prepare(
				"INSERT INTO finance_movement_category_v2 VALUES('synthetic',2,'salary','Stipendio','manual',1),('synthetic',5,'fuel','Benzina','manual',1)",
			),
			stage.DB.prepare("INSERT INTO account_balance_snapshots VALUES(1,'Trade Republic',?,100000,0),(2,'Revolut',?,20000,0)").bind(
				today,
				today,
			),
			stage.DB.prepare("UPDATE finance_categories_v2 SET name='Carburante',normalized_name='carburante' WHERE id='fuel'"),
			stage.DB.prepare("INSERT INTO source_rows VALUES('Cedolini',1,?),('Budget',13,?),('LifeOS Settings',1,?)").bind(
				JSON.stringify(['ott 26', 1200, 0, 0, 0, 100]),
				JSON.stringify(Array.from({ length: 15 }, (_, i) => (i === 14 ? 500 : null))),
				JSON.stringify([2500]),
			),
			stage.DB.prepare(
				"INSERT INTO financial_reporting_adjustments VALUES('legacy_spending','Historical expense',1000,?,'authorized synthetic fixture')",
			).bind(today),
		]);
		const r = await post('getFinanceData', [2026, 10]);
		assert.equal(r.status, 200);
		const v = await r.json();
		assert.equal(v.lifetime.income, 1200);
		assert.equal(v.lifetime.recordedSpent, 45);
		assert.equal(v.lifetime.spent, 55);
		assert.equal(v.lifetime.historicalSpendingEstimate.amount, 10);
		assert.equal(v.yearly.find((x) => x.month === '2026-10').income, 1200);
		assert.equal(v.yearly.find((x) => x.month === '2026-10').spent, 35);
		assert.equal(v.yearly.find((x) => x.month === '2026-09').hasRecords, false);
		assert.deepEqual(v.categories, [{ name: 'Carburante', amount: 35, categoryId: 'fuel' }]);
		const canonical = await (await stage.mf.dispatchFetch(base + '/api/v2/finance/budget?month=2026-10', { headers })).json();
		assert.deepEqual(v.summary.salaryAllocation, canonical.salaryAllocation);
		assert.deepEqual(v.lifetime.salaryHistory, [{ month: '2026-10', base: 1200, additional: 100, gross: 1300 }]);
		assert.equal(v.planning.goal, 500);
		assert.equal(v.planning.savingsTarget, 2500);
		assert.equal(v.wealthHistory.find((x) => x.month === '2026-10').estimated, null);
		assert.equal(v.wealthHistory.find((x) => x.month === today.slice(0, 7)).measured, 1000);
		assert.equal((await stage.DB.prepare('SELECT count(*) n FROM financial_reporting_adjustments').first()).n, 1);
	} finally {
		await stage.close();
	}
});
test('legacy finance export retains historical source labels and fails invalid page offsets', async () => {
	const stage = await startStageWorker();
	try {
		const base = 'http://localhost',
			headers = {
				authorization: 'Basic ' + Buffer.from('nas:' + stage.password).toString('base64'),
				origin: base,
				'content-type': 'application/json',
			};
		const post = (method, args) => stage.mf.dispatchFetch(base + '/api/' + method, { method: 'POST', headers, body: JSON.stringify(args) });
		await stage.DB.prepare("UPDATE finance_categories_v2 SET name='Carburante',normalized_name='carburante' WHERE id='fuel'").run();
		assert.equal((await post('getFinanceRaw', [1])).status, 409);
		const p = await post('getFinanceRaw', [0]);
		assert.equal(p.status, 200);
		assert.equal((await p.json()).movements[0].category, 'Benzina');
		const m = await post('getFinanceMeta', []);
		assert.equal(m.status, 200);
		const meta = await m.json();
		assert.equal(meta.total, 1);
		assert.deepEqual(meta.bankEvents, []);
		assert.deepEqual(meta.bankSnapshots, []);
	} finally {
		await stage.close();
	}
});
test('native reported spending is paged by period in one request, stable labels and never fake movement identity', async () => {
	const stage = await startStageWorker();
	try {
		const base = 'http://localhost',
			headers = {
				authorization: 'Basic ' + Buffer.from('nas:' + stage.password).toString('base64'),
				origin: base,
				'content-type': 'application/json',
			};
		const post = (method, args) => stage.mf.dispatchFetch(base + '/api/' + method, { method: 'POST', headers, body: JSON.stringify(args) });
		await stage.DB.prepare("UPDATE movements SET description='Fuel' WHERE source_row=1").run();
		await stage.DB.prepare("UPDATE finance_categories_v2 SET name='Carburante',normalized_name='carburante' WHERE id='fuel'").run();
		const r = await post('getReportSpending110', ['2026-09', '2026-11']);
		assert.equal(r.status, 200);
		assert.deepEqual((await r.json()).transactions, [{ date: '2026-10-15', amount: -35, type: 'Spesa', displayCategory: 'Carburante' }]);
		assert.equal((await post('getReportSpending110', ['2026-11', '2026-09'])).status, 409);
		const id = '00000000-0000-4000-8000-000000000033';
		assert.equal((await (await post('getMovementIdentity110', [{ id }])).json()).row, 0);
		await stage.DB.prepare(
			"INSERT INTO movements(source_row,import_id,category,amount,actual_date,account,status,movement_type,description) VALUES(2,?,'Benzina',-10,'2026-10-12','Trade Republic','Eseguito','Spesa','Fuel 2')",
		)
			.bind('APP-' + id)
			.run();
		assert.equal((await (await post('getMovementIdentity110', [{ id }])).json()).row, 2);
		assert.equal((await (await post('getMovementIdentity110', [{ row: 999 }])).json()).row, 0);
	} finally {
		await stage.close();
	}
});
test('reference revision stamps advance on actual storage mutations and roll back failed transaction', async () => {
	const stage = await startStageWorker();
	try {
		const base = 'http://localhost',
			headers = {
				authorization: 'Basic ' + Buffer.from('nas:' + stage.password).toString('base64'),
				origin: base,
				'content-type': 'application/json',
			};
		const rev = async () => {
			const r = await stage.mf.dispatchFetch(base + '/api/getRevisions110', { method: 'POST', headers, body: '[]' });
			assert.equal(r.status, 200);
			return r.json();
		};
		const first = await rev();
		assert.match(first.scope, /^[a-f0-9]{64}$/);
		assert.equal(first.food, 1);
		assert.equal(first.bloom, 1);
		await stage.DB.prepare("UPDATE web_bloom_items SET title='Changed' WHERE id='note-existing'").run();
		const second = await rev();
		assert.equal(second.bloom, 2);
		assert.equal(second.food, 1);
		assert.equal(second.scope, first.scope);
		await assert.rejects(
			stage.DB.batch([
				stage.DB.prepare("UPDATE web_bloom_items SET title='Should rollback' WHERE id='note-existing'"),
				stage.DB.prepare("INSERT INTO web_bloom_items(id) VALUES('note-existing')"),
			]),
		);
		assert.deepEqual(await rev(), second);
		await stage.DB.prepare(
			"INSERT INTO web_food_diary(id,day,at,name) VALUES('revision-food','2026-10-10','2026-10-10T10:00:00Z','Test')",
		).run();
		const last = await rev();
		assert.equal(last.food, 2);
		assert.equal(last.bloom, 2);
	} finally {
		await stage.close();
	}
});
test('legacy history remains accessible before the first observed income; v2 keeps missing salary unknown', async () => {
	const stage = await startStageWorker();
	try {
		const today = romeDay();
		await stage.DB.batch([
			stage.DB.prepare("UPDATE movements SET description='Fuel' WHERE source_row=1"),
			stage.DB.prepare(
				"INSERT INTO movements(source_row,category,amount,actual_date,account,status,movement_type,description) VALUES(2,'Stipendio',1200,'2026-10-10','Trade Republic','Eseguito','Entrata','October pay'),(3,'Benzina',-10,'2026-09-10','Trade Republic','Eseguito','Spesa','Historical fuel')",
			),
			stage.DB.prepare(
				"INSERT INTO finance_movement_category_v2 VALUES('synthetic',2,'salary','Stipendio','manual',1),('synthetic',3,'fuel','Benzina','manual',1)",
			),
			stage.DB.prepare("INSERT INTO account_balance_snapshots VALUES(1,'Trade Republic',?,100000,0),(2,'Revolut',?,20000,0)").bind(
				today,
				today,
			),
		]);
		const base = 'http://localhost',
			headers = {
				authorization: 'Basic ' + Buffer.from('nas:' + stage.password).toString('base64'),
				origin: base,
				'content-type': 'application/json',
			};
		const v2 = await (await stage.mf.dispatchFetch(base + '/api/v2/finance/budget?month=2026-09', { headers })).json();
		assert.equal(v2.salaryCents, null);
		assert.equal(v2.remainingCents, null);
		assert.equal(v2.spentCents, 1000);
		const old = await stage.mf.dispatchFetch(base + '/api/getFinanceOverview', {
			method: 'POST',
			headers,
			body: JSON.stringify([2026, 9]),
		});
		assert.equal(old.status, 200);
		const response = await old.json();
		assert.equal(response.summary.salaryObservationAvailable, false);
		assert.equal(response.summary.monthlySalary, 0);
		assert.equal(response.summary.monthlySpent, 10);
		assert.equal(response.summary.monthlyRemaining, -560);
		assert.deepEqual(response.summary.salaryAllocation, v2.salaryAllocation);
		assert.equal(response.summary.salaryAllocation.salaryCents, null);
		assert.equal(response.summary.salaryAllocation.remainingCents, null);
		assert.equal(response.transactions[0].row, 3);
	} finally {
		await stage.close();
	}
});
