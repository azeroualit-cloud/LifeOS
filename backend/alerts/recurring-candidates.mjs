import { readPeriodReport } from '../finance-catalog/infrastructure/period-report.mjs';
import { observedCategoryHistory, categoryTrend } from '../finance-catalog/domain/trends.mjs';
import { readAlertSettings } from './settings.mjs';
import { romeDay } from '../common/civil-date.mjs';
import { isActiveExpenseCategory } from '../finance-catalog/domain/catalog.mjs';
// Recurring-spend anomalies are not budget overruns. Compare current recorded
// spending with two or three consecutive closed observations of the same ID.
function recurringEvaluation(report, fixedIds, rules, month) {
	const history = observedCategoryHistory(report.months);
	const current = history.get(month);
	if (!current) return { candidates: [], noMatches: [] };
	const active = new Set(report.catalog.categories.filter((c) => isActiveExpenseCategory(c, report.catalog.groups)).map((c) => c.id));
	const out = [], noMatches = [];
	for (const c of current.values()) {
		if (!fixedIds.has(c.id) || !active.has(c.id)) continue;
		const trend = categoryTrend(history, month, c.id);
		if (!trend) continue;
		const { average, delta, baselineMonths } = trend;
		if (average <= 0) continue;
		for (const rule of rules) {
			if (rule.type !== 'recurringOver' || rule.enabled === false) continue;
			const { percent, euro } = rule.params ?? {};
			if (
				typeof percent !== 'number' ||
				!Number.isFinite(percent) ||
				percent < 0 ||
				typeof euro !== 'number' ||
				!Number.isFinite(euro) ||
				euro < 0
			)
				continue;
			if (delta > 0 && delta * 100 > average * percent && delta >= euro * 100)
				out.push({
					ruleId: rule.id,
					categoryId: c.id,
					name: c.name,
					actualCents: c.cents,
					averageCents: Math.round(average),
					deltaPercent: Math.round((delta * 100) / average),
					observations: baselineMonths.length,
				});
			else noMatches.push({ ruleId: rule.id, categoryId: c.id });
		}
	}
	return {
		candidates: out.sort((a, b) => b.deltaPercent - a.deltaPercent || a.categoryId.localeCompare(b.categoryId)),
		noMatches: noMatches.sort((a, b) => a.ruleId.localeCompare(b.ruleId) || a.categoryId.localeCompare(b.categoryId)),
	};
}
export function recurringCandidates(report, fixedIds, rules, month) {
	return recurringEvaluation(report, fixedIds, rules, month).candidates;
}
export async function readRecurringCandidates(db, principal, scope, today = romeDay()) {
	const month = today.slice(0, 7),
		settings = await readAlertSettings(db, principal, scope);
	const report = await readPeriodReport(db, principal, month, 6, scope, { asOfDay: today });
	const fixed = await db
		.prepare(
			'SELECT category_id FROM finance_budget_fixed_v2 WHERE account_id=? UNION SELECT category_id FROM finance_budget_utility_v2 WHERE account_id=?',
		)
		.bind(principal, principal)
		.all();
	const verified = await readAlertSettings(db, principal, scope);
	if (report.revision !== settings.catalog.revision || verified.token !== settings.token) throw Error('Alert snapshot changed');
	const evaluated = recurringEvaluation(report, new Set(fixed.results.map((x) => x.category_id)), settings.rules, month);
	return {
		version: 2,
		month,
		revision: report.revision,
		settingsToken: settings.token,
		candidates: evaluated.candidates,
		reconciliation: { version: 1, noMatches: evaluated.noMatches },
		notificationWrites: false,
	};
}
