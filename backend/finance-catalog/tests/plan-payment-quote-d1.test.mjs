import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startStageWorker } from '../local/stage-worker.mjs';
import { romeDay } from '../../common/civil-date.mjs';
import { changeCatalog } from '../application/mutate.mjs';
const day = romeDay(),
	month = day.slice(0, 7);
const shiftMonth = (n) => new Date(Date.UTC(+month.slice(0, 4), +month.slice(5, 7) - 1 + n, 1)).toISOString().slice(0, 7);
const prev = shiftMonth(-1),
	next = shiftMonth(1),
	older = shiftMonth(-2);
const base = 'http://localhost';
function client(stage) {
	const headers = {
		authorization: 'Basic ' + Buffer.from('nas:' + stage.password).toString('base64'),
		origin: base,
		'content-type': 'application/json',
	};
	const get = (path, more = {}) => stage.mf.dispatchFetch(base + path, { headers: { ...headers, ...more } });
	const rpc = (method, input) =>
		stage.mf.dispatchFetch(base + '/api/' + method, { method: 'POST', headers, body: JSON.stringify([input]) });
	const quote = (input) => get('/api/v2/finance/plans/quote?' + new URLSearchParams(input));
	const pay = (input, scope) =>
		stage.mf.dispatchFetch(base + '/api/v2/finance/plans', {
			method: 'POST',
			headers: { ...headers, 'x-lifeos-scope': scope },
			body: JSON.stringify(input),
		});
	return { get, rpc, quote, pay };
}
async function snapshot(db) {
	const tables = [
		'finance_plans_v2_state',
		'movements',
		'account_balance_events',
		'movement_budget_policies',
		'finance_ledger_create_receipts_v2',
		'finance_write_requests',
		'finance_catalog_revision',
		'finance_legacy_route_v2',
	];
	return Object.fromEntries(
		await Promise.all(tables.map(async (name) => [name, (await db.prepare(`SELECT * FROM ${name} ORDER BY 1`).all()).results])),
	);
}
async function create(c, db, id, category, kind, start, amountCents = 10000) {
	assert.equal(
		(await c.rpc('saveFinancePlan', { requestId: id, name: id, category, kind, startMonth: month, amountCents, intervalMonths: 1 })).status,
		200,
	);
	// Represent an existing historically created plan; new user-facing create correctly disallows past start.
	if (start !== month) {
		const row = await db.prepare('SELECT document FROM finance_plans_v2_state WHERE id=1').first(),
			state = JSON.parse(row.document);
		Object.assign(state.plans[id], { startMonth: start, intervalAnchor: start, createdDay: start + '-01' });
		await db.prepare('UPDATE finance_plans_v2_state SET document=? WHERE id=1').bind(JSON.stringify(state)).run();
	}
}
test('direct plan quote separates cycle from payment date and uses same atomic typed payment; legacy expense quote cannot serve selected cycle', async () => {
	const stage = await startStageWorker();
	try {
		const c = client(stage),
			db = stage.DB,
			planId = 'direct-fixed-quote';
		await create(c, db, planId, 'Manutenzione', 'fixed', prev);
		assert.equal(
			(
				await c.rpc('recordFinancePlanPayment', {
					requestId: 'direct-current-paid',
					planId,
					amountCents: 4000,
					date: day,
					cycleMonth: month,
					competenceMonths: 1,
				})
			).status,
			200,
		);
		const expense = await c.rpc('getExpenseRouting', { category: 'Manutenzione', date: day, amountCents: 17001 });
		assert.equal(expense.status, 200);
		assert.equal(
			(await expense.json()).plans.some((p) => p.id === planId),
			false,
			'existing date-based route excludes already-paid current cycle',
		);
		const before = await snapshot(db),
			input = { planId, date: day, cycleMonth: prev, amountCents: 17001, competenceMonths: 1 };
		const response = await c.quote(input);
		assert.equal(response.status, 200);
		assert.equal(response.headers.get('cache-control'), 'no-store');
		const q = await response.json();
		assert.deepEqual(
			[
				q.version,
				q.planId,
				q.categoryId,
				q.utilityCostFund,
				q.date,
				q.cycleMonth,
				q.amountCents,
				q.availableCents,
				q.fromFundCents,
				q.uncoveredCents,
				q.firstOpenMonth,
				q.planRevision,
				q.catalogRevision,
			],
			[1, planId, 'service', false, day, prev, 17001, 16000, 16000, 1001, month, 2, 1],
		);
		const native = await c.rpc('getFinancePlanPaymentQuote', input);
		assert.equal(native.status, 200);
		assert.deepEqual(await native.json(), q);
		assert.equal((await c.quote({ ...input, cycleMonth: month })).status, 400);
		assert.equal((await c.quote({ ...input, cycleMonth: next })).status, 400);
		assert.equal((await c.quote({ ...input, date: '2026-02-30' })).status, 400);
		assert.equal((await c.quote({ ...input, competenceStartMonth: prev, competenceEndMonth: month })).status, 400);
		assert.equal((await c.rpc('getFinancePlanPaymentQuote', { ...input, amountCents: '17001' })).status, 409);
		assert.equal((await stage.mf.dispatchFetch(base + '/api/v2/finance/plans/quote?' + new URLSearchParams(input))).status, 401);
		assert.deepEqual(await snapshot(db), before, 'reads never change plan or ledger');
		const command = {
			type: 'pay',
			...input,
			expectedAvailableCents: q.availableCents,
			recoveryAmountCents: 1001,
			recoveryMonths: [month, next],
		};
		const request = { requestId: 'direct-prior-cycle-paid', expectedRevision: q.planRevision, catalogRevision: q.catalogRevision, command };
		const bad = { ...request, requestId: 'direct-excess-split', command: { ...command, recoveryAmountCents: 1002 } };
		assert.equal((await c.pay(bad, q.clientScope)).status, 400);
		assert.deepEqual(await snapshot(db), before);
		const stale = { ...request, requestId: 'direct-stale-amount', command: { ...command, expectedAvailableCents: 15999 } };
		assert.equal((await c.pay(stale, q.clientScope)).status, 400);
		assert.deepEqual(await snapshot(db), before);
		assert.equal(
			(await c.pay({ ...request, requestId: 'direct-stale-plan-revision', expectedRevision: q.planRevision - 1 }, q.clientScope)).status,
			409,
		);
		assert.equal(
			(await c.pay({ ...request, requestId: 'direct-stale-cat-revision', catalogRevision: q.catalogRevision - 1 }, q.clientScope)).status,
			409,
		);
		assert.deepEqual(await snapshot(db), before);
		const pay = await c.pay(request, q.clientScope);
		assert.equal(pay.status, 200);
		const receipt = await pay.json();
		assert.equal(receipt.status, 'applied');
		const replay = await c.pay(request, q.clientScope);
		assert.equal(replay.status, 200);
		assert.deepEqual(await replay.json(), receipt);
		assert.equal((await c.pay({ ...request, command: { ...command, amountCents: 17002 } }, q.clientScope)).status, 409);
		const row = await db
			.prepare('SELECT source_row,amount FROM movements WHERE import_id=?')
			.bind('APP-' + request.requestId)
			.first();
		assert.equal(row.amount, -170.01);
		const policy = await db
			.prepare('SELECT treatment,recovery_json FROM movement_budget_policies WHERE movement_source_row=?')
			.bind(row.source_row)
			.first();
		assert.equal(policy.treatment, 'recovery');
		assert.deepEqual(JSON.parse(policy.recovery_json), [
			{ month, amount_cents: 501 },
			{ month: next, amount_cents: 500 },
		]);
		assert.deepEqual(
			await db
				.prepare('SELECT COUNT(*) n,sum(delta_cents) cents FROM account_balance_events WHERE movement_source_row=?')
				.bind(row.source_row)
				.first(),
			{ n: 1, cents: -17001 },
		);
		assert.equal(
			(await db.prepare('SELECT COUNT(*) n FROM finance_ledger_create_receipts_v2 WHERE request_id=?').bind(request.requestId).first()).n,
			1,
		);
		assert.equal((await c.quote(input)).status, 400, 'selected prior cycle now paid');
	} finally {
		await stage.close();
	}
});
test('canonical role, pending reservations, known zero and unknown quote are distinct; native one-call bill payment exact retry', async () => {
	const stage = await startStageWorker();
	try {
		const c = client(stage),
			db = stage.DB,
			planId = 'direct-water-quote';
		await create(c, db, planId, 'Acqua', 'fund', prev, 5000);
		await changeCatalog(db, 'synthetic', {
			requestId: 'water-quote-rename',
			expectedRevision: 1,
			command: { type: 'rename', id: 'water', name: 'Idrico', aliasPreviousName: true },
		});
		// Synthetic legacy pending entries at the previous month and a future month. Only as-of reservations count.
		const row = await db.prepare('SELECT revision,document FROM finance_plans_v2_state WHERE id=1').first(),
			state = JSON.parse(row.document);
		state.payments['pending-asof'] = {
			id: 'pending-asof',
			planId,
			status: 'pending',
			amountCents: 5000,
			date: prev + '-01',
			settlementKey: 'pending-asof',
		};
		state.payments['pending-future'] = {
			id: 'pending-future',
			planId,
			status: 'pending',
			amountCents: 9000,
			date: next + '-01',
			settlementKey: 'pending-future',
		};
		await db.prepare('UPDATE finance_plans_v2_state SET revision=revision+1,document=? WHERE id=1').bind(JSON.stringify(state)).run();
		const input = { planId, date: day, cycleMonth: month, amountCents: 22179, competenceStartMonth: older, competenceEndMonth: prev };
		const before = await snapshot(db);
		const response = await c.rpc('getFinancePlanPaymentQuote', input);
		assert.equal(response.status, 200);
		const q = await response.json();
		assert.deepEqual(
			[q.categoryId, q.utilityCostFund, q.availableCents, q.fromFundCents, q.uncoveredCents, q.planRevision, q.catalogRevision],
			['water', true, 5000, 5000, 17179, 2, 2],
		);
		const knownZero = await c.quote({ ...input, date: prev + '-01', cycleMonth: prev });
		assert.equal(knownZero.status, 200);
		const zeroTyped = await knownZero.json();
		assert.deepEqual([zeroTyped.availableCents, zeroTyped.fromFundCents, zeroTyped.uncoveredCents], [0, 0, 22179]);
		const zero = await c.rpc('getFinancePlanPaymentQuote', { ...input, date: prev + '-01', cycleMonth: prev });
		assert.equal(zero.status, 200);
		const z = await zero.json();
		assert.deepEqual([z.availableCents, z.fromFundCents, z.uncoveredCents], [0, 0, 22179]);
		assert.equal((await c.quote({ ...input, planId: 'missing-plan' })).status, 400);
		assert.equal((await c.rpc('getFinancePlanPaymentQuote', { ...input, planId: 'missing-plan' })).status, 409);
		assert.equal((await c.quote({ ...input, amountCents: 0 })).status, 400);
		assert.deepEqual(await snapshot(db), before);
		// A known quote is invalidated when another reservation reduces funds, not silently reallocated.
		state.payments['pending-late'] = {
			id: 'pending-late',
			planId,
			status: 'pending',
			amountCents: 1000,
			date: day,
			settlementKey: 'pending-late',
		};
		await db.prepare('UPDATE finance_plans_v2_state SET revision=revision+1,document=? WHERE id=1').bind(JSON.stringify(state)).run();
		const changed = await snapshot(db),
			payload = {
				...input,
				requestId: 'direct-water-old-quote',
				utilityCompetenceVersion: 1,
				expectedAvailableCents: q.availableCents,
				utilitySavingsCents: 5000,
				billBudgetMonths: [month, next],
			};
		assert.equal((await c.rpc('recordUtilityPlanPayment', payload)).status, 409);
		assert.deepEqual(await snapshot(db), changed);
		const refreshed = await (await c.rpc('getFinancePlanPaymentQuote', input)).json();
		assert.deepEqual([refreshed.availableCents, refreshed.uncoveredCents, refreshed.planRevision], [4000, 18179, 3]);
		const final = { ...payload, requestId: 'direct-water-paid', expectedAvailableCents: 4000 };
		assert.equal((await c.rpc('recordUtilityPlanPayment', final)).status, 200);
		assert.equal((await c.rpc('recordUtilityPlanPayment', final)).status, 200);
		const doc = JSON.parse((await db.prepare('SELECT document FROM finance_plans_v2_state WHERE id=1').first()).document).payments[
			final.requestId
		];
		assert.deepEqual(
			[doc.coveredCents, doc.utilitySavingsCents, doc.billBudgetMonths, doc.utilityPeriod],
			[4000, 5000, [month, next], { start: older, end: prev, count: 2 }],
		);
		assert.deepEqual(
			await db
				.prepare('SELECT COUNT(*) n,sum(delta_cents) cents FROM account_balance_events WHERE movement_source_row=?')
				.bind(doc.movementId)
				.first(),
			{ n: 1, cents: -22179 },
		);
		assert.equal(
			(await db.prepare('SELECT COUNT(*) n FROM finance_ledger_create_receipts_v2 WHERE request_id=?').bind(final.requestId).first()).n,
			1,
		);
	} finally {
		await stage.close();
	}
});
