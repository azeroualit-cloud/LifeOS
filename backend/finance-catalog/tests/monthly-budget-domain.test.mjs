import { test } from 'node:test';
import assert from 'node:assert/strict';
import { contribution, balance, projectPlans } from '../../finance-budget/domain/plans.mjs';
import { computeMonthlyBudget } from '../../finance-budget/domain/monthly.mjs';
const plans = {
	water: {
		id: 'water',
		name: 'Fondo acqua',
		categoryId: 'water',
		kind: 'estimated',
		status: 'active',
		startMonth: '2026-10',
		amountCents: 5000,
		legacy: { type: 'recurring', categoryId: 'water', fromMonth: '2026-10' },
	},
	fixed: {
		id: 'fixed',
		name: 'Canone',
		categoryId: 'fixed',
		kind: 'fixed',
		status: 'active',
		startMonth: '2026-08',
		amountCents: 10001,
		intervalMonths: 3,
	},
};
const empty = { plans: {}, payments: {}, expenseRoutingCommands: {} };
const salary = { known: true, averageCents: 180000, months: 12 };
const base = {
	salary,
	month: '2026-10',
	todayDay: '2026-11-02',
	roles: { utility: new Set(['water']), savings: new Set(['saved']), fuel: new Set(['fuel']), refund: new Set(['refund']) },
	fixed: [
		{ categoryId: 'rent', estimateCents: 50000 },
		{ categoryId: 'water', estimateCents: 5000 },
	],
	movements: [],
	allocations: [],
	links: [],
	planState: empty,
	utilityContext: { version: 1, bills: [], profiles: [] },
};
test('plan contributions split cents, historical rates and independent funds exactly', () => {
	assert.deepEqual(
		['2026-08', '2026-09', '2026-10'].map((m) => contribution(plans.fixed, m)),
		[3334, 3334, 3333],
	);
	assert.equal(contribution({ ...plans.fixed, pastSchedule: { '2026-09': 1234 } }, '2026-09'), 1234);
	const state = {
		plans: { water: plans.water },
		payments: { bill: { id: 'bill', planId: 'water', status: 'posted', movementId: 2, date: '2026-11-02', amountCents: 22179 } },
	};
	assert.equal(balance(state, plans.water, '2026-10').fundCents, 5000);
	assert.equal(balance(state, plans.water, '2026-11').paidCents, 22179);
	assert.equal(projectPlans(state, '2026-10', new Set(['water'])).adjustmentCents, 0);
});
test('actual utility competence replaces past estimate and fund contribution is not double charged', () => {
	const state = {
		plans: { water: plans.water },
		payments: { bill: { id: 'bill', planId: 'water', status: 'posted', movementId: 2, date: '2026-11-02', amountCents: 22179 } },
	};
	const row = {
		row: 2,
		categoryId: 'water',
		amountCents: -22179,
		type: 'Spesa',
		account: 'Trade Republic',
		status: 'Eseguito',
		date: '2026-11-02',
		policy: { treatment: 'ordinary', recovery: [] },
	};
	const context = {
		version: 1,
		bills: [{ movementId: 2, category: 'water', shares: ['2026-08', '2026-09', '2026-10'].map((month) => ({ month, amountCents: 7393 })) }],
		profiles: [{ ...plans.water, category: 'water' }],
	};
	for (const month of ['2026-08', '2026-09', '2026-10']) {
		const r = computeMonthlyBudget({ ...base, month, movements: [row], utilityContext: context, planState: state });
		assert.equal(r.committedCents, 57393);
		assert.equal(r.spentCents, 0);
		assert.equal(r.remainingCents, 122607);
	}
	const nov = computeMonthlyBudget({ ...base, month: '2026-11', movements: [row], utilityContext: context, planState: state });
	assert.equal(nov.committedCents, 55000);
	assert.equal(nov.remainingCents, 125000);
});
test('ordinary, linked, refund, savings and recovery use one signed-cent ledger; plan replacing fixed not double charged', () => {
	const m = (row, categoryId, amountCents, mode = 'ordinary', recovery = []) => ({
		row,
		categoryId,
		amountCents,
		type: amountCents > 0 ? 'Entrata' : 'Spesa',
		description: '',
		account: 'Trade Republic',
		status: 'Eseguito',
		date: '2026-10-10',
		policy: { treatment: mode, recovery },
	});
	const state = {
		plans: {
			adopted: {
				id: 'adopted',
				name: 'Fondo',
				categoryId: 'rent',
				kind: 'fund',
				status: 'active',
				startMonth: '2026-10',
				amountCents: 52000,
				legacy: { type: 'recurring', categoryId: 'rent', fromMonth: '2026-10' },
			},
		},
		payments: {},
	};
	const r = computeMonthlyBudget({
		...base,
		planState: state,
		movements: [
			m(1, 'fuel', -3000),
			m(2, 'fuel', -1000),
			m(3, 'refund', 500),
			m(4, 'saved', -4000, 'auto'),
			m(5, 'fuel', -1001, 'recovery', [{ month: '2026-10', amountCents: 334 }]),
		],
		links: [{ movement_source_row: 1, attributed_cents: 1000, role: 'payment' }],
	});
	assert.equal(r.spentCents, 2500);
	assert.equal(r.committedCents, 57334);
	assert.equal(r.recoveryCents, 334);
	assert.equal(r.remainingCents, 120166);
	assert.equal(computeMonthlyBudget({ ...base, salary: { known: false, averageCents: 0 } }).remainingCents, null);
});
test('refund descriptions cannot change budget semantics for an unrelated income category', () => {
	const row = (id, categoryId, description) => ({
		row: id,
		categoryId,
		amountCents: 500,
		type: 'Entrata',
		description,
		account: 'Trade Republic',
		status: 'Eseguito',
		date: '2026-10-10',
		policy: { treatment: 'auto', recovery: [] },
	});
	const value = computeMonthlyBudget({
		...base,
		movements: [row(1, 'other-income', 'Rimborso per prova'), row(2, 'refund', 'Restituzione')],
	});
	assert.equal(value.spentCents, -500);
	assert.equal(value.remainingCents, 125500);
});
test('migrated historical budget intent survives display recategorization without applying to new or changed movements', () => {
	const row = {
		row: 7,
		categoryId: 'rent',
		historicalCategory: 'legacy-other',
		amountCents: -925,
		type: 'Spesa',
		account: 'Trade Republic',
		status: 'Eseguito',
		date: '2026-10-10',
		policy: { treatment: 'auto', recovery: [] },
	};
	const refund = { ...row, row: 8, categoryId: 'car', historicalCategory: 'legacy-refund', amountCents: 300, type: 'Entrata' };
	const legacyBudget = [
		{
			row: 7,
			categoryId: row.categoryId,
			historicalCategory: row.historicalCategory,
			amountCents: row.amountCents,
			type: row.type,
			account: row.account,
			date: row.date,
			treatment: 'ordinary',
		},
		{
			row: 8,
			categoryId: refund.categoryId,
			historicalCategory: refund.historicalCategory,
			amountCents: refund.amountCents,
			type: refund.type,
			account: refund.account,
			date: refund.date,
			treatment: 'refund',
		},
	];
	const calculate = (movements) => computeMonthlyBudget({ ...base, movements, privateRules: { legacyBudget } });
	assert.equal(calculate([row, refund]).spentCents, 625);
	assert.equal(
		calculate([
			{ ...row, row: 17 },
			{ ...refund, row: 18 },
		]).spentCents,
		0,
	);
	assert.equal(
		calculate([
			{ ...row, amountCents: -1000 },
			{ ...refund, categoryId: 'other' },
		]).spentCents,
		0,
	);
	assert.equal(calculate([{ ...row, policy: { treatment: 'planned', recovery: [] } }]).spentCents, 0);
});
