import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { startStageWorker } from '../local/stage-worker.mjs';

test('isolated Worker login/cookie and native Basic verify principal; API does not accept forged scope or wrong Origin', async () => {
	const stage = await startStageWorker();
	try {
		const { mf, password, DB } = stage,
			base = 'http://localhost';
		const request = (path, init) => mf.dispatchFetch(base + path, init);
		const auth = 'Basic ' + Buffer.from('nas:' + password).toString('base64');
		const anonymous = await request('/api/v2/finance/catalog');
		assert.equal(anonymous.status, 401);
		assert.equal(anonymous.headers.get('x-lifeos-access-denial'), 'session');
		assert.equal(anonymous.headers.get('x-lifeos-verified-scope'), null);
		assert.equal(
			(await request('/api/v2/finance/catalog', { headers: { authorization: 'Basic ' + Buffer.from('nas:wrong').toString('base64') } }))
				.status,
			401,
		);
		assert.equal((await request('/api/v2/finance/catalog', { headers: { cookie: 'liquidita_session=e30.bad' } })).status, 401);
		const login = (origin, password) =>
			request('/auth/login', {
				method: 'POST',
				headers: { origin, 'content-type': 'application/json' },
				body: JSON.stringify({ user: 'nas', password }),
			});
		assert.equal((await login('http://other.test', password)).status, 403);
		assert.equal((await login(base, 'wrong')).status, 401);
		const ok = await login(base, password);
		assert.equal(ok.status, 200);
		const cookie = ok.headers.get('set-cookie').split(';')[0];
		assert.match(cookie, /^liquidita_session=/);
		assert.match(ok.headers.get('set-cookie'), /HttpOnly/);
		const ui = await request('/', { headers: { cookie } });
		assert.equal(ui.status, 200);
		assert.match(ui.headers.get('content-security-policy'), /script-src 'self'/);
		assert.match(await ui.text(), /<div id="root"><\/div>/);
		const result = await request('/api/v2/finance/catalog', { headers: { cookie } });
		assert.equal(result.status, 200);
		assert.equal(result.headers.get('x-lifeos-data-source'), 'synthetic-stage');
		const catalog = await result.json();
		assert.equal(result.headers.get('x-lifeos-verified-scope'), catalog.clientScope);
		assert.equal(result.headers.get('x-lifeos-access-denial'), null);
		assert.equal(ui.headers.get('x-lifeos-verified-scope'), null);
		assert.equal(ok.headers.get('x-lifeos-verified-scope'), null);
		const payload = {
			requestId: randomUUID(),
			expectedRevision: catalog.revision,
			operation: { type: 'renameCategory', id: 'fuel', name: 'Carburante' },
		};
		assert.equal(
			(
				await request('/api/v2/finance/catalog', {
					method: 'POST',
					headers: { cookie, origin: 'http://other.test', 'content-type': 'application/json', 'x-lifeos-scope': catalog.clientScope },
					body: JSON.stringify(payload),
				})
			).status,
			403,
		);
		assert.equal(
			(
				await request('/api/v2/finance/catalog', {
					method: 'POST',
					headers: { cookie, origin: base, 'content-type': 'application/json', 'x-lifeos-scope': 'forged' },
					body: JSON.stringify(payload),
				})
			).status,
			403,
		);
		const legacy = await request('/api/getSettings', {
			method: 'POST',
			headers: { authorization: auth, origin: base, 'content-type': 'application/json' },
			body: JSON.stringify(['finance-categories']),
		});
		assert.equal(legacy.status, 200);
		assert.equal(legacy.headers.get('x-lifeos-verified-scope'), catalog.clientScope);
		assert.equal((await legacy.json()).doc.groups[0].items.includes('Benzina'), true);
		assert.equal(
			(
				await request('/api/saveTransaction', {
					method: 'POST',
					headers: { authorization: auth, origin: base, 'content-type': 'application/json' },
					body: '[{}]',
				})
			).status,
			409,
		);
		assert.equal((await DB.prepare('SELECT count(*) n FROM movements').first()).n, 1);
		await DB.prepare('DELETE FROM lifeos_stage_identity').run();
		assert.equal((await request('/api/v2/finance/catalog', { headers: { cookie } })).status, 503);
	} finally {
		await stage.close();
	}
});

test('native legacy ordinary and plan transactions through authenticated Worker share stable categories and exact retries', async () => {
	const stage = await startStageWorker();
	try {
		const base = 'http://localhost',
			headers = {
				authorization: 'Basic ' + Buffer.from('nas:' + stage.password).toString('base64'),
				origin: base,
				'content-type': 'application/json',
			},
			post = (method, payload) =>
				stage.mf.dispatchFetch(base + '/api/' + method, { method: 'POST', headers, body: JSON.stringify([payload]) });
		const { changeCatalog } = await import('../application/mutate.mjs');
		const { mutatePlan } = await import('../../finance-plans/application/service.mjs');
		const { romeDay } = await import('../../common/civil-date.mjs');
		const today = romeDay(),
			month = today.slice(0, 7);
		await changeCatalog(stage.DB, 'synthetic', {
			requestId: 'native-rename-one',
			expectedRevision: 1,
			command: { type: 'rename', id: 'fuel', name: 'Carburante', aliasPreviousName: true },
		});
		const ordinary = {
			requestId: 'native-stage-ordinary',
			type: 'Spesa',
			account: 'Trade Republic',
			counterpart: 'Trade Republic',
			category: 'Benzina',
			name: 'Benzina da iPhone',
			date: today,
			amount: 20.01,
			months: 1,
			note: '',
			budgetTreatment: 'ordinary',
			includedInSnapshot: false,
			expenseRoutingVersion: 1,
			expenseDestination: 'ordinary',
			row: 0,
		};
		let res = await post('getExpenseRouting', { category: 'Benzina', date: today, amountCents: 2001 });
		assert.equal(res.status, 200);
		assert.deepEqual((await res.json()).plans, []);
		res = await post('saveTransaction', ordinary);
		assert.equal(res.status, 200);
		assert.equal(await res.json(), true);
		await changeCatalog(stage.DB, 'synthetic', {
			requestId: 'native-rename-two',
			expectedRevision: 2,
			command: { type: 'rename', id: 'fuel', name: 'Combustibile', aliasPreviousName: true },
		});
		assert.equal((await post('saveTransaction', ordinary)).status, 200);
		assert.equal((await post('saveTransaction', { ...ordinary, amount: 21 })).status, 409);
		assert.equal((await post('getExpenseRequestStatus', { requestId: ordinary.requestId })).status, 200);
		assert.equal((await (await post('getExpenseRequestStatus', { requestId: ordinary.requestId })).json()).complete, true);
		const created = await mutatePlan(
			stage.DB,
			'synthetic',
			{
				requestId: 'fund-native-stage',
				expectedRevision: 0,
				catalogRevision: 3,
				command: { type: 'create', kind: 'fund', categoryId: 'service', name: 'Fondo riparazioni', amountCents: 10000, startMonth: month },
			},
			'single-principal',
			today,
		);
		assert.equal(created.status, 'applied');
		await changeCatalog(stage.DB, 'synthetic', {
			requestId: 'native-rename-plan',
			expectedRevision: 3,
			command: { type: 'rename', id: 'service', name: 'Riparazioni', aliasPreviousName: true },
		});
		res = await post('getExpenseRouting', { category: 'Manutenzione', date: today, amountCents: 5001 });
		assert.equal(res.status, 200);
		const plan = (await res.json()).plans[0];
		assert.equal(plan.id, created.planId);
		assert.equal(plan.availableCents, 10000);
		const payment = {
			...ordinary,
			requestId: 'native-stage-payment',
			category: 'Manutenzione',
			name: 'Riparazione',
			amount: 50.01,
			expenseDestination: 'plan',
			planId: plan.id,
			expectedAvailableCents: 10000,
		};
		res = await post('saveTransaction', payment);
		assert.equal(res.status, 200);
		assert.equal(await res.json(), true);
		await changeCatalog(stage.DB, 'synthetic', {
			requestId: 'native-rename-plan-2',
			expectedRevision: 4,
			command: { type: 'rename', id: 'service', name: 'Manutenzioni', aliasPreviousName: true },
		});
		assert.equal((await post('saveTransaction', payment)).status, 200);
		assert.equal((await post('saveTransaction', { ...payment, amount: 51 })).status, 409);
		const rows = await stage.DB.prepare(
			"SELECT m.category,m.amount,l.category_id FROM movements m JOIN finance_movement_category_v2 l ON l.movement_source_row=m.source_row WHERE m.import_id IN ('APP-native-stage-ordinary','APP-native-stage-payment') ORDER BY m.source_row",
		).all();
		assert.deepEqual(rows.results, [
			{ category: 'Carburante', amount: -20.01, category_id: 'fuel' },
			{ category: 'Riparazioni', amount: -50.01, category_id: 'service' },
		]);
		assert.equal((await stage.DB.prepare('SELECT count(*) n FROM account_balance_events WHERE movement_source_row>1').first()).n, 2);
	} finally {
		await stage.close();
	}
});

test('native ordinary utility bill commits once with exact competence, savings and future budget shares without rewriting past month', async () => {
	const stage = await startStageWorker();
	try {
		const { romeDay } = await import('../../common/civil-date.mjs'),
			{ utilityCompetenceContext } = await import('../../utilities/competence.mjs'),
			today = romeDay(),
			month = today.slice(0, 7),
			next = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 1)).toISOString().slice(0, 7),
			previous = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 2, 1)).toISOString().slice(0, 7);
		const base = 'http://localhost',
			headers = {
				authorization: 'Basic ' + Buffer.from('nas:' + stage.password).toString('base64'),
				origin: base,
				'content-type': 'application/json',
			},
			post = (method, payload) =>
				stage.mf.dispatchFetch(base + '/api/' + method, { method: 'POST', headers, body: JSON.stringify([payload]) });
		const command = {
			requestId: 'native-utility-ordinary',
			type: 'Spesa',
			account: 'Trade Republic',
			category: 'Acqua',
			name: 'Bolletta acqua',
			date: today,
			amount: 221.79,
			months: 2,
			note: '',
			budgetTreatment: 'ordinary',
			expenseRoutingVersion: 1,
			expenseDestination: 'ordinary',
			competenceStartMonth: previous,
			competenceEndMonth: month,
			utilitySavingsCents: 5000,
			billBudgetMonths: [month, next],
		};
		let quote = await post('getExpenseRouting', {
			category: 'Acqua',
			date: today,
			amountCents: 22179,
			competenceStartMonth: previous,
			competenceEndMonth: month,
		});
		assert.equal(quote.status, 200);
		assert.equal((await quote.json()).billSavingsDestination, true);
		const r = await post('saveUtilityBill', command);
		assert.equal(r.status, 200);
		assert.equal(await r.json(), true);
		assert.equal((await post('saveUtilityBill', command)).status, 200);
		const row = await stage.DB.prepare("SELECT * FROM movements WHERE import_id='APP-native-utility-ordinary'").first();
		assert.equal(row.amount, -221.79);
		const state = JSON.parse((await stage.DB.prepare('SELECT document FROM finance_plans_v2_state WHERE id=1').first()).document);
		assert.equal(state.expenseRoutingCommands[command.requestId].movementId, row.source_row);
		assert.equal(state.expenseRoutingCommands[command.requestId].pending, false);
		const actual = utilityCompetenceContext(state, [row]).bills[0];
		assert.deepEqual(actual.shares, [
			{ month, amountCents: 8590 },
			{ month: next, amountCents: 8589 },
		]);
		assert.equal(actual.fromSavingsCents, 5000);
		assert.equal(actual.period.start, previous);
		assert.equal(
			(await stage.DB.prepare('SELECT count(*) n FROM account_balance_events WHERE movement_source_row=?').bind(row.source_row).first()).n,
			1,
		);
	} finally {
		await stage.close();
	}
});

test('native existing expense attaches to and detaches from plan without a second bank event; exact retry and stale destination rejected', async () => {
	const stage = await startStageWorker();
	try {
		const { romeDay } = await import('../../common/civil-date.mjs'),
			{ mutatePlan } = await import('../' + '../finance-plans/application/service.mjs'),
			today = romeDay(),
			month = today.slice(0, 7);
		const base = 'http://localhost',
			headers = {
				authorization: 'Basic ' + Buffer.from('nas:' + stage.password).toString('base64'),
				origin: base,
				'content-type': 'application/json',
			},
			post = (method, payload) =>
				stage.mf.dispatchFetch(base + '/api/' + method, { method: 'POST', headers, body: JSON.stringify([payload]) });
		const plan = await mutatePlan(
			stage.DB,
			'synthetic',
			{
				requestId: 'existing-attach-fund',
				expectedRevision: 0,
				catalogRevision: 1,
				command: { type: 'create', kind: 'fund', categoryId: 'service', name: 'Fondo', amountCents: 10000, startMonth: month },
			},
			'single-principal',
			today,
		);
		const expense = {
			requestId: 'existing-expense-1',
			type: 'Spesa',
			account: 'Trade Republic',
			category: 'Manutenzione',
			name: 'Spesa originale',
			amount: 50.01,
			date: today,
			months: 1,
			note: '',
			expenseRoutingVersion: 1,
			expenseDestination: 'ordinary',
			budgetTreatment: 'ordinary',
		};
		assert.equal((await post('saveTransaction', expense)).status, 200);
		const row = await stage.DB.prepare("SELECT source_row,amount FROM movements WHERE import_id='APP-existing-expense-1'").first();
		let res = await post('getMovement', row.source_row);
		assert.equal(res.status, 200);
		let record = await res.json();
		assert.equal(record.financePlanId ?? '', '');
		const change = {
			requestId: 'existing-attach-1',
			expenseRoutingVersion: 1,
			expenseDestination: 'plan',
			planId: plan.planId,
			movementId: row.source_row,
			expectedAmountCents: 5001,
			expectedCategory: 'Manutenzione',
			expectedDate: today,
			expectedPaymentId: '',
			expectedAvailableCents: 10000,
			competenceMonths: 1,
		};
		assert.equal((await post('changeExpenseDestination', change)).status, 200);
		assert.equal((await post('changeExpenseDestination', change)).status, 200);
		assert.equal((await post('changeExpenseDestination', { ...change, planId: 'wrong' })).status, 409);
		record = await (await post('getMovement', row.source_row)).json();
		assert.equal(record.financePlanId, plan.planId);
		assert.equal(record.financePlanPaymentId, 'existing-attach-1');
		const quote = await post('getExpenseRouting', { category: 'Manutenzione', date: today, amountCents: 5001, movementId: row.source_row });
		assert.equal(quote.status, 200);
		const retained = (await quote.json()).plans.find((p) => p.id === plan.planId);
		assert.equal(retained.retained, true);
		assert.equal(retained.availableCents, 10000);
		assert.equal(
			(await stage.DB.prepare('SELECT count(*) n FROM account_balance_events WHERE movement_source_row=?').bind(row.source_row).first()).n,
			1,
		);
		const detach = {
			...change,
			requestId: 'existing-detach-1',
			expenseDestination: 'ordinary',
			expectedPaymentId: record.financePlanPaymentId,
			planId: undefined,
		};
		assert.equal((await post('changeExpenseDestination', detach)).status, 200);
		assert.equal((await post('changeExpenseDestination', detach)).status, 200);
		record = await (await post('getMovement', row.source_row)).json();
		assert.equal(record.financePlanId ?? '', '');
		assert.equal(record.amount, -50.01);
		assert.equal(
			(await stage.DB.prepare('SELECT count(*) n FROM account_balance_events WHERE movement_source_row=?').bind(row.source_row).first()).n,
			1,
		);
		const state = JSON.parse((await stage.DB.prepare('SELECT document FROM finance_plans_v2_state WHERE id=1').first()).document);
		assert.equal(state.payments['existing-attach-1'].status, 'deleted');
	} finally {
		await stage.close();
	}
});
