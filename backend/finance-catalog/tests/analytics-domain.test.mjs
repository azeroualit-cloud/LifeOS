import { test } from 'node:test';
import assert from 'node:assert/strict';
import { observedLedger } from '../../finance-overview/analytics-ledger.mjs';

test('ambiguous transfers remain unresolved; all unknown expense rows are counted together', () => {
	const r = (row, account, amountCents, type, categoryId = null) => ({
		row,
		account,
		amountCents,
		type,
		categoryId,
		status: 'Eseguito',
		date: '2026-10-10',
		description: 'Synthetic',
	});
	const d = {
		catalog: { categories: [] },
		roles: { salary: new Set(), refund: new Set() },
		receipts: [],
		slips: [],
		movements: [
			r(1, 'Trade Republic', -1000, 'Trasferimento'),
			r(2, 'Trade Republic', -1000, 'Trasferimento'),
			r(3, 'Revolut', 1000, 'Trasferimento'),
			r(4, 'Trade Republic', -700, 'Spesa'),
			r(5, 'Revolut', -300, 'Spesa'),
		],
	};
	const o = observedLedger(d, '2026-12-24');
	assert.equal(o.unresolvedTransfers.length, 3);
	assert.deepEqual(o.categoriesFor(o.expenses), [{ name: 'Da classificare', categoryId: null, amount: 10 }]);
	assert.equal(o.projection(o.grouped.get('2026-10')).spent, 10);
});
