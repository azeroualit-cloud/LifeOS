import { test } from 'node:test';
import assert from 'node:assert/strict';
import { forecastSchedule } from '../../finance-overview/forecast-schedule.mjs';
const base = {
	roles: { utility: new Set() },
	overview: {
		extras: [
			{ source_row: 2, status: 'Programmato', name: 'legacy', payment_account: 'Trade Republic' },
			{ source_row: 3, status: 'Programmato', name: 'adopted', payment_account: 'Trade Republic' },
		],
		cycles: [
			{ id: 1, extraordinary_source_row: 2, end_month: '2026-11', total_cents: 15000, status: 'Programmato', kind: 'expense' },
			{ id: 2, extraordinary_source_row: 3, end_month: '2026-12', total_cents: 50000, status: 'Programmato', kind: 'expense' },
		],
		links: [
			{
				cycle_id: 1,
				movement_source_row: 10,
				role: 'payment',
				attributed_cents: 5000,
				account: 'Trade Republic',
				actual_date: '2026-10-10',
				amount: -50,
			},
		],
	},
	planState: {
		plans: {
			goal: {
				id: 'goal',
				name: 'goal',
				kind: 'goal',
				status: 'active',
				startMonth: '2026-09',
				endMonth: '2026-12',
				amountCents: 50000,
				categoryId: 'goal',
				legacy: { type: 'extra', sourceRow: 3, fromMonth: '2026-09' },
			},
			fixed: {
				id: 'fixed',
				name: 'annual',
				kind: 'fixed',
				status: 'active',
				startMonth: '2026-09',
				intervalMonths: 3,
				amountCents: 30000,
				categoryId: 'fixed',
				rateChanges: [{ fromMonth: '2027-01', amountCents: 45000 }],
			},
			ordinary: { id: 'ordinary', kind: 'fixed', status: 'active', startMonth: '2026-09', intervalMonths: 1, amountCents: 2500 },
		},
		payments: {
			a: { planId: 'goal', status: 'posted', amountCents: 20000, date: '2026-10-01' },
			b: { planId: 'fixed', status: 'posted', amountCents: 10000, date: '2026-10-02', settlementKey: '2026-09' },
		},
	},
};
test('legacy cycle, adopted goal and fixed cycles are scheduled exactly once, ordinary costs excluded', () => {
	const r = forecastSchedule(base, '2026-10-24', 6);
	assert.equal(r.complete, true);
	assert.deepEqual(
		r.payments.map(({ month, cents }) => [month, cents]),
		[
			['2026-11', 10000],
			['2026-11', 20000],
			['2026-12', 30000],
			['2027-02', 45000],
		],
	);
});
test('unresolved pending payment or malformed legacy due date prevents pretending schedule is complete', () => {
	const data = structuredClone(base);
	data.planState.payments.x = { planId: 'goal', status: 'pending', amountCents: 1000 };
	assert.equal(forecastSchedule(data, '2026-10-24', 6).complete, false);
	delete data.planState.payments.x;
	data.overview.cycles[0].end_month = null;
	assert.equal(forecastSchedule(data, '2026-10-24', 6).complete, false);
});
test('annual legacy cycles projected only from explicit recurrence, materialized and adopted cycles not duplicated', () => {
	const data = structuredClone(base);
	data.overview.extras.push({
		source_row: 4,
		status: 'Pagato',
		name: 'insurance',
		payment_account: 'Trade Republic',
		repeat_rule: 'Annuale',
		start_month: '2025-12',
		end_month: '2026-11',
		total: 1300,
	});
	data.overview.cycles.push({
		id: 4,
		extraordinary_source_row: 4,
		start_month: '2025-12',
		end_month: '2026-11',
		status: 'Pagato',
		kind: 'expense',
		total_cents: 130000,
	});
	const r = forecastSchedule(data, '2026-10-24', 24);
	assert.equal(r.complete, true);
	assert.deepEqual(
		r.payments.filter((p) => p.name === 'insurance').map(({ month, cents }) => [month, cents]),
		[['2027-11', 130000]],
	);
});
test('malformed dates and over-attributed legacy payments do not produce a confident schedule', () => {
	const data = structuredClone(base);
	data.overview.cycles[0].end_month = '2026-11garbage';
	assert.equal(forecastSchedule(data, '2026-10-24', 6).complete, false);
	data.overview.cycles[0].end_month = '2026-11';
	data.overview.links[0].attributed_cents = 6000;
	assert.equal(forecastSchedule(data, '2026-10-24', 6).complete, false);
});
