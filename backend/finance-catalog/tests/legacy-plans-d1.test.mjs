import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startStageWorker } from '../local/stage-worker.mjs';
import { romeDay } from '../../common/civil-date.mjs';
import { changeCatalog } from '../application/mutate.mjs';

test('legacy plan commands and web view share state; retries retain request identity across category renames and payment reversal', async () => {
	const stage = await startStageWorker();
	try {
		const base = 'http://localhost',
			headers = {
				authorization: 'Basic ' + Buffer.from('nas:' + stage.password).toString('base64'),
				origin: base,
				'content-type': 'application/json',
			};
		const post = (method, payload) =>
			stage.mf.dispatchFetch(base + '/api/' + method, { method: 'POST', headers, body: JSON.stringify([payload]) });
		const today = romeDay(),
			month = today.slice(0, 7);
		const create = {
			requestId: 'native-plan-create',
			kind: 'fund',
			category: 'Manutenzione',
			name: 'Fondo',
			amountCents: 10000,
			startMonth: month,
		};
		assert.equal((await post('saveFinancePlan', create)).status, 200);
		await changeCatalog(stage.DB, 'synthetic', {
			requestId: 'native-plan-rename-cat',
			expectedRevision: 1,
			command: { type: 'rename', id: 'service', name: 'Riparazioni', aliasPreviousName: true },
		});
		assert.equal((await post('saveFinancePlan', create)).status, 200);
		assert.equal((await post('saveFinancePlan', { ...create, amountCents: 15000 })).status, 409);
		const read = await post('getFinancePlans', month);
		assert.equal(read.status, 200);
		const plan = (await read.json()).plans[0];
		assert.equal(plan.category, 'Riparazioni');
		assert.equal(plan.categoryId, 'service');
		assert.equal(plan.fundCents, 10000);
		const pay = {
			requestId: 'native-plan-payment',
			planId: plan.id,
			amountCents: 4001,
			date: today,
			cycleMonth: month,
			competenceMonths: 1,
		};
		assert.equal((await post('recordFinancePlanPayment', pay)).status, 200);
		assert.equal((await post('recordFinancePlanPayment', pay)).status, 200);
		assert.equal((await post('recordFinancePlanPayment', { ...pay, amountCents: 4002 })).status, 409);
		const newPlan = (await (await post('getFinancePlans', month)).json()).plans[0];
		assert.equal(newPlan.fundCents, 5999);
		const payment = await stage.DB.prepare(
			"SELECT source_row,amount,category FROM movements WHERE import_id='APP-native-plan-payment'",
		).first();
		assert.equal(payment.amount, -40.01);
		assert.equal(payment.category, 'Riparazioni');
		assert.equal(
			(await stage.DB.prepare('SELECT count(*) n FROM account_balance_events WHERE movement_source_row=?').bind(payment.source_row).first())
				.n,
			1,
		);
		const del = { requestId: 'native-plan-delete', planId: plan.id, paymentId: pay.requestId };
		assert.equal((await post('deleteFinancePlanPayment', del)).status, 200);
		assert.equal((await post('deleteFinancePlanPayment', del)).status, 200);
		assert.equal((await (await post('getFinancePlans', month)).json()).plans[0].fundCents, 10000);
		assert.equal((await stage.DB.prepare("SELECT count(*) n FROM movements WHERE import_id='APP-native-plan-payment'").first()).n, 0);
	} finally {
		await stage.close();
	}
});
test('legacy positional rename and extending a fund preserve historical zero after an old end', async () => {
	const stage = await startStageWorker();
	try {
		const base = 'http://localhost',
			headers = {
				authorization: 'Basic ' + Buffer.from('nas:' + stage.password).toString('base64'),
				origin: base,
				'content-type': 'application/json',
			};
		const post = (method, args) => stage.mf.dispatchFetch(base + '/api/' + method, { method: 'POST', headers, body: JSON.stringify(args) });
		await stage.DB.prepare('INSERT INTO finance_plans_v2_state VALUES(1,1,?)')
			.bind(
				JSON.stringify({
					plans: {
						old: {
							id: 'old',
							name: 'Old',
							category: 'Manutenzione',
							categoryId: 'service',
							kind: 'fund',
							status: 'active',
							startMonth: '2026-09',
							endMonth: '2026-10',
							amountCents: 10000,
							intervalMonths: 1,
							rateChanges: [],
						},
					},
					payments: {},
					commands: {},
				}),
			)
			.run();
		assert.equal((await post('renameFinancePlan', ['old', 'New name'])).status, 200);
		assert.equal((await post('setFinanceFundEnd', ['old', null])).status, 200);
		const november = (await (await post('getFinancePlans', ['2026-11'])).json()).plans[0];
		assert.equal(november.name, 'New name');
		assert.equal(november.contributionCents, 0);
		assert.equal(november.fundCents, 20000);
		const current = romeDay().slice(0, 7);
		const active = (await (await post('getFinancePlans', [current])).json()).plans[0];
		assert.equal(active.contributionCents, 10000);
		assert.equal((await post('setFinanceFundEnd', ['old', '2026-10'])).status, 409);
	} finally {
		await stage.close();
	}
});
test('native plan picker and attaching existing movement share canonical category, do not debit twice, retain exact replay', async () => {
	const stage = await startStageWorker();
	try {
		const base = 'http://localhost',
			headers = {
				authorization: 'Basic ' + Buffer.from('nas:' + stage.password).toString('base64'),
				origin: base,
				'content-type': 'application/json',
			};
		const post = (method, payload) =>
			stage.mf.dispatchFetch(base + '/api/' + method, { method: 'POST', headers, body: JSON.stringify([payload]) });
		const today = romeDay(),
			month = today.slice(0, 7);
		assert.equal(
			(
				await post('saveFinancePlan', {
					requestId: 'native-attach-plan',
					kind: 'fund',
					category: 'Manutenzione',
					name: 'Fondo',
					amountCents: 10000,
					startMonth: month,
				})
			).status,
			200,
		);
		assert.equal(
			(
				await post('saveTransaction', {
					requestId: 'native-attach-expense',
					type: 'Spesa',
					account: 'Trade Republic',
					category: 'Manutenzione',
					name: 'Existing',
					amount: 40,
					date: today,
					months: 1,
					note: '',
					expenseRoutingVersion: 1,
					expenseDestination: 'ordinary',
					budgetTreatment: 'ordinary',
				})
			).status,
			200,
		);
		const p = await post('getFinancePlanMovements', month);
		assert.equal(p.status, 200);
		const row = (await p.json()).movements.find((x) => x.name === 'Existing');
		const attach = {
			requestId: 'native-direct-attach',
			planId: 'native-attach-plan',
			movementId: row.row,
			amountCents: 4000,
			date: today,
			cycleMonth: month,
			competenceMonths: 1,
		};
		assert.equal((await post('recordFinancePlanPayment', attach)).status, 200);
		assert.equal((await post('recordFinancePlanPayment', attach)).status, 200);
		assert.equal((await post('recordFinancePlanPayment', { ...attach, amountCents: 4001 })).status, 409);
		assert.equal(
			(await stage.DB.prepare('SELECT count(*) n FROM account_balance_events WHERE movement_source_row=?').bind(row.row).first()).n,
			1,
		);
		assert.ok(!(await (await post('getFinancePlanMovements', month)).json()).movements.some((x) => x.row === row.row));
		const read = (await (await post('getFinancePlans', month)).json()).plans[0];
		assert.equal(read.fundCents, 6000);
	} finally {
		await stage.close();
	}
});
