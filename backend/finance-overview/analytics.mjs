import { observedLedger, forecastHistory } from './analytics-ledger.mjs';
import { money, cents, monthKey, wealthRows } from './analytics-balances.mjs';
import { salaryHistory, planningConfig } from './analytics-settings.mjs';
import { projectLegacyAllocations } from '../finance-budget/domain/legacy-allocations.mjs';
export function mergeAnalytics(base, position, today) {
	const { data } = position,
		ledger = observedLedger(data, today),
		{ grouped, projection, categoriesFor } = ledger;
	const keys = Array.from({ length: 12 }, (_, i) => monthKey(base.year, i + 1)),
		yearly = keys.map((month) => projection(grouped.get(month) ?? { month, income: 0, spent: 0, reconciledIncome: 0, hasRecords: false }));
	const categories = categoriesFor(grouped.get(base.key)?.categories ?? new Map());
	const lifetimeMonths = [...grouped.keys()].sort(),
		wealth = wealthRows(data, lifetimeMonths, today);
	const series = lifetimeMonths.map((month, i) => ({
		...projection(grouped.get(month)),
		wealth: wealth[i].estimated,
		liquidWealth: wealth[i].liquidWealth,
	}));
	const recordedSpent = [...ledger.expenses.values()].reduce((n, v) => n + v, 0),
		income = [...ledger.incomeSources.values()].reduce((n, v) => n + v, 0);
	const adjustment = data.analytics.adjustments.find((a) => a.id === 'legacy_spending');
	const estimate =
		adjustment && Number.isSafeInteger(adjustment.amount_cents) && adjustment.amount_cents >= 0
			? { ...adjustment, amount: money(adjustment.amount_cents) }
			: null;
	const expenses = categoriesFor(ledger.expenses).map((x) => ({ ...x, estimated: false }));
	if (estimate?.amount > 0) expenses.push({ name: estimate.label, amount: estimate.amount, estimated: true });
	const salary = salaryHistory(data.analytics.config, today),
		salaryHistoryTotal = salary.reduce((n, r) => n + cents(r.gross), 0);
	const plan = planningConfig(data.analytics.config, today, base.summary.budget);
	const sourceRows = [...ledger.incomeSources].map(([name, value]) => ({ name, amount: money(value) })).sort((a, b) => b.amount - a.amount);
	const lifetime = {
		from: lifetimeMonths[0] ?? today.slice(0, 7),
		to: today.slice(0, 7),
		series,
		income: money(income),
		spent: money(recordedSpent + (estimate?.amount_cents ?? 0)),
		recordedSpent: money(recordedSpent),
		sources: sourceRows,
		expenses: expenses.sort((a, b) => b.amount - a.amount),
		expenseAudit: ledger.expenseAudit,
		incomeAudit: ledger.incomeAudit,
		salaryHistory: salary,
		salaryHistoryTotal: money(salaryHistoryTotal),
		salaryHistoryBasis: 'Cedolini per competenza (non accrediti)',
		...(estimate ? { historicalSpendingEstimate: estimate } : {}),
		reconciliation: {
			status: 'incomplete',
			cashTotal: base.summary.budget,
			tradeRepublic: base.summary.budget,
			revolut: base.summary.revolutBalance,
			recordedFlowDifference: money(income - recordedSpent),
			unexplainedDifference: money(income - recordedSpent - cents(base.summary.budget)),
			openingBalanceKnown: false,
			suspiciousTransfers: ledger.unresolvedTransfers,
		},
	};
	const nextYear = Number(today.slice(0, 4)) + 1,
		adopted = new Set(base.plansV2.plans.filter((p) => p.legacy?.type === 'extra').map((p) => Number(p.legacy.sourceRow)));
	const nextAllocations = Array.from({ length: 12 }, (_, i) => monthKey(nextYear, i + 1))
		.flatMap((month) =>
			projectLegacyAllocations(
				month,
				data.overview.extras,
				data.overview.cycles,
				data.overview.allocations.filter((a) => a.month === month),
			),
		)
		.filter((a) => !adopted.has(Number(a.extraordinary_source_row)));
	const forecastAllocations = [...base.extraPlan.allocations, ...nextAllocations].filter(
		(a, i, all) =>
			all.findIndex(
				(b) => b.month === a.month && b.extraordinary_source_row === a.extraordinary_source_row && b.cycle_id === a.cycle_id,
			) === i,
	);
	return {
		...base,
		yearly,
		wealthHistory: wealthRows(data, keys, today),
		categories,
		lifetime,
		planning: plan,
		forecastHistory: forecastHistory(data, today),
		forecastPlan: { ...base.extraPlan, allocations: forecastAllocations },
		incomeSources: sourceRows,
		monthlyCategories: Object.fromEntries(
			keys.map((key) => [key, Object.fromEntries(categoriesFor(grouped.get(key)?.categories ?? new Map()).map((c) => [c.name, c.amount]))]),
		),
		quality: { unresolvedTransfers: ledger.unresolvedTransfers.length, observedIncome: true, approvedHistoricalAdjustment: !!estimate },
		dataNote: 'Flussi registrati e riconciliazioni documentate. Stato storico non completo; trasferimenti non classificati separati.',
	};
}
