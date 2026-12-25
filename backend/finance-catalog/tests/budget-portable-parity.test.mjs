import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computeMonthlyBudget } from '../../finance-budget/domain/monthly.mjs';

// Inputs and explicit spent/committed assertions from b559d57's frozen
// comparison. Fixed expected values are independent of the current function:
// salary 180000; ordinary fuel 3051 less refund 500 = 2551 spent;
// rent 50000 (52000 from March), utility 5000 and recovery 334 committed.
// Remaining = 180000 - committed - spent. Saved expense is excluded.
const monthKey = (i) => '2026-' + String(i).padStart(2, '0');
const row = (row, date, categoryId, amountCents, type = 'Spesa', treatment = 'auto', recovery = []) => ({
	row,
	date,
	categoryId,
	amountCents,
	type,
	account: 'Trade Republic',
	status: 'Eseguito',
	description: 'Synthetic',
	policy: { treatment, recovery },
});
const ledger = Array.from({ length: 12 }, (_, i) => [
	row(i * 4 + 1, monthKey(i + 1) + '-03', 'fuel', -3051, 'Spesa', 'ordinary'),
	row(i * 4 + 2, monthKey(i + 1) + '-07', 'saved', -4000),
	row(i * 4 + 3, monthKey(i + 1) + '-10', 'refund', 500, 'Entrata'),
	row(i * 4 + 4, monthKey(i + 1) + '-12', 'fuel', -1001, 'Spesa', 'recovery', [{ month: monthKey(i + 1), amountCents: 334 }]),
]).flat();
const state = {
	plans: {
		rent: {
			id: 'rent',
			name: 'Fondo affitto',
			category: 'Affitto',
			categoryId: 'rent',
			kind: 'fund',
			status: 'active',
			startMonth: '2026-03',
			amountCents: 52000,
			legacy: { type: 'recurring', name: 'Affitto', fromMonth: '2026-03', categoryId: 'rent' },
		},
		water: {
			id: 'water',
			name: 'Acqua',
			category: 'Acqua',
			categoryId: 'water',
			kind: 'estimated',
			status: 'active',
			startMonth: '2026-06',
			amountCents: 5000,
		},
	},
	payments: {},
	expenseRoutingCommands: {},
};
const expected = [
	['2026-01', [55334, 2551, 122115]],
	['2026-02', [55334, 2551, 122115]],
	['2026-03', [57334, 2551, 120115]],
	['2026-04', [57334, 2551, 120115]],
	['2026-05', [57334, 2551, 120115]],
	['2026-06', [57334, 2551, 120115]],
	['2026-07', [57334, 2551, 120115]],
	['2026-08', [57334, 2551, 120115]],
	['2026-09', [57334, 2551, 120115]],
	['2026-10', [57334, 2551, 120115]],
	['2026-11', [57334, 2551, 120115]],
	['2026-12', [57334, 2551, 120115]],
];
function verify(actual, cents, month) {
	assert.deepEqual([actual.committedCents, actual.spentCents, actual.remainingCents], cents, month);
}
test('portable canonical budget keeps 12 fixed independent cent tuples for recurring adoption, savings, refund and recovery', () => {
	for (const [month, cents] of expected) {
		const result = computeMonthlyBudget({
			salary: { known: true, averageCents: 180000 },
			month,
			todayDay: '2026-12-24',
			roles: { utility: new Set(['water']), fuel: new Set(['fuel']), savings: new Set(['saved']), refund: new Set(['refund']) },
			fixed: [
				{ categoryId: 'rent', estimateCents: 50000 },
				{ categoryId: 'water', estimateCents: 5000 },
			],
			movements: ledger,
			allocations: [],
			links: [],
			utilityContext: { bills: [], profiles: [{ ...state.plans.water, category: 'water' }] },
			planState: state,
		});
		verify(result, cents, month);
	}
});
test('fixed budget oracle refuses deliberately wrong cent outputs in each independent metric', () => {
	const actual = { committedCents: 55334, spentCents: 2551, remainingCents: 122115 };
	verify(actual, expected[0][1], '2026-01');
	for (const key of ['committedCents', 'spentCents', 'remainingCents'])
		assert.throws(() => verify({ ...actual, [key]: actual[key] + 1 }, expected[0][1], '2026-01'), { name: 'AssertionError' });
});
