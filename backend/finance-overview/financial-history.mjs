import { readBudgetInputs } from '../finance-budget/infrastructure/read.mjs';
import { observedLedger } from './analytics-ledger.mjs';
import { wealthRows, monthKey, cents } from './analytics-balances.mjs';
import { salaryHistory } from './analytics-settings.mjs';
import { romeDay } from '../common/civil-date.mjs';
import { json, problem } from '../common/http.mjs';
const nullable = (v) => (v === null || v === undefined ? null : cents(v));
const sum = (values) => {
	const s = values.reduce((n, x) => n + x, 0);
	if (!Number.isSafeInteger(s)) throw Error('Finance overview incomplete');
	return s;
};
// Same observed ledger and payslip/balance functions as the native analytics.
// This read does not require the current budget or both account anchors to be
// complete: each metric communicates its own availability.
export async function financeHistory(db, principal, scope, year, today = romeDay()) {
	if (!Number.isInteger(year) || year < 2024 || year > Number(today.slice(0, 4))) throw Error('Invalid period');
	const data = await readBudgetInputs(db, principal, monthKey(year, 1), scope, today, true);
	if (!data) throw Error('Finance overview incomplete');
	const ledger = observedLedger(data, today),
		keys = Array.from({ length: 12 }, (_, i) => monthKey(year, i + 1)),
		wealth = wealthRows(data, keys, today);
	const refunds = new Map();
	for (const r of ledger.rows)
		if (r.type === 'Spesa' && r.amountCents > 0)
			refunds.set(r.date.slice(0, 7), sum([refunds.get(r.date.slice(0, 7)) ?? 0, r.amountCents]));
	const months = keys.map((month, i) => {
		const m = ledger.grouped.get(month),
			w = wealth[i],
			observed = !!m?.hasRecords || refunds.has(month);
		return {
			month,
			observed,
			incomeCents: observed ? (m?.income ?? 0) : null,
			spentCents: observed ? (m?.spent ?? 0) : null,
			reconciledIncomeCents: observed ? (m?.reconciledIncome ?? 0) : null,
			refundCents: observed ? (refunds.get(month) ?? 0) : null,
			tradeRepublicCents: nullable(w.estimated),
			measuredCents: nullable(w.measured),
			measuredDate: w.measuredDate || null,
			liquidWealthCents: nullable(w.liquidWealth),
		};
	});
	const adjustment = data.analytics.adjustments.find((a) => a.id === 'legacy_spending'),
		historicalAdjustmentCents =
			adjustment && Number.isSafeInteger(adjustment.amount_cents) && adjustment.amount_cents >= 0 ? adjustment.amount_cents : null;
	const lifetime = {
		recordedIncomeCents: sum([...ledger.grouped.values()].map((m) => m.income)),
		recordedSpentCents: sum([...ledger.expenses.values()]),
		reconciledIncomeCents: sum([...ledger.grouped.values()].map((m) => m.reconciledIncome)),
		refundCents: sum([...refunds.values()]),
		historicalAdjustmentCents,
	};
	return {
		year,
		day: today,
		months,
		lifetime,
		incomeSources: [...ledger.incomeSources].map(([name, value]) => ({ name, cents: value })).sort((a, b) => b.cents - a.cents),
		expenseCategories: ledger
			.categoriesFor(ledger.expenses)
			.map((x) => ({ name: x.name, categoryId: x.categoryId, cents: cents(x.amount) })),
		salary: salaryHistory(data.analytics.config, today).map((r) => ({
			month: r.month,
			baseCents: cents(r.base),
			additionalCents: cents(r.additional),
			grossCents: cents(r.gross),
			partial: r.partial === true,
		})),
		unresolvedTransfers: ledger.unresolvedTransfers.length,
		coverage: 'recorded-observations-not-complete-history',
	};
}
export async function handleHistory(request, { DB, principal, ledgerScope }) {
	if (request.method !== 'GET') return problem('Method not allowed', 405);
	try {
		const yearParam = new URL(request.url).searchParams.get('year');
		if (!yearParam || !/^20\d\d$/.test(yearParam)) throw Error('Invalid period');
		return json(await financeHistory(DB, principal, ledgerScope, Number(yearParam)));
	} catch (e) {
		return /^Invalid period/.test(e.message) ? problem('Invalid year', 400) : problem('History unavailable', 503);
	}
}
