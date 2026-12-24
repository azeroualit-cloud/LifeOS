import { test } from 'node:test';
import assert from 'node:assert/strict';
import { scenarioHistory } from '../../finance-overview/forecast-history.mjs';
test('ordinary monthly fixed costs stay in cash history while one linked extraordinary payment is added back once', () => {
	const data = {
		roles: { utility: new Set(['utility']) },
		overview: {
			cycles: [{ id: 7, kind: 'expense' }],
			links: [{ cycle_id: 7, movement_source_row: 3, role: 'payment', attributed_cents: 5000 }],
		},
		planState: {
			plans: {
				monthly: { id: 'monthly', kind: 'fixed', intervalMonths: 1 },
				goal: { id: 'goal', kind: 'goal' },
				utility: { id: 'utility', kind: 'goal', categoryId: 'utility' },
			},
			payments: {
				a: { planId: 'monthly', status: 'posted', movementId: 2, amountCents: 10000 },
				b: { planId: 'goal', status: 'posted', movementId: 3, amountCents: 5000 },
				c: { planId: 'utility', status: 'posted', movementId: 4, amountCents: 3000 },
			},
		},
		movements: [
			{ row: 1, date: '2026-09-01', amountCents: 100000 },
			{ row: 2, date: '2026-09-02', amountCents: -10000 },
			{ row: 3, date: '2026-09-03', amountCents: -5000 },
			{ row: 4, date: '2026-09-04', amountCents: -3000 },
		].map((r) => ({ ...r, account: 'Trade Republic', status: 'Eseguito' })),
	};
	const sep = scenarioHistory(data, '2026-10-24').at(-1);
	assert.deepEqual(sep, { month: '2026-09', observed: true, ordinaryNet: 870, extraPaid: 50 });
});
