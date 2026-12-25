import { readPeriodReport } from '../finance-catalog/infrastructure/period-report.mjs';
import { previousMonth } from '../finance-catalog/domain/trends.mjs';
import { readAlertSettings } from './settings.mjs';
import { romeDay } from '../common/civil-date.mjs';
import { isActiveExpenseCategory } from '../finance-catalog/domain/catalog.mjs';
// Recurring-spend anomalies are not budget overruns. Compare current recorded
// spending with two or three consecutive closed observations of the same ID.
export function recurringCandidates(report, fixedIds, rules, month) {
	const history = new Map(
		report.months.filter((m) => m.complete && m.observed).map((m) => [m.month, new Map(m.categories.map((c) => [c.id, c]))]),
	);
	const current = history.get(month);
	if (!current) return [];
	const active = new Set(report.catalog.categories.filter((c) => isActiveExpenseCategory(c, report.catalog.groups)).map((c) => c.id));
	const out = [];
	for (const c of current.values()) {
		if (!fixedIds.has(c.id) || !active.has(c.id)) continue;
		const observations = [];
		for (let n = 1; n <= 3; n++) {
			const value = history.get(previousMonth(month, n))?.get(c.id);
			if (!value) break;
			observations.push(value.cents);
		}
		if (observations.length < 2) continue;
		const average = observations.reduce((a, b) => a + b, 0) / observations.length,
			delta = c.cents - average;
		if (average <= 0 || delta <= 0) continue;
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
			if (delta * 100 > average * percent && delta >= euro * 100)
				out.push({
					ruleId: rule.id,
					categoryId: c.id,
					name: c.name,
					actualCents: c.cents,
					averageCents: Math.round(average),
					deltaPercent: Math.round((delta * 100) / average),
					observations: observations.length,
				});
		}
	}
	return out.sort((a, b) => b.deltaPercent - a.deltaPercent || a.categoryId.localeCompare(b.categoryId));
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
	return {
		version: 2,
		month,
		revision: report.revision,
		settingsToken: settings.token,
		candidates: recurringCandidates(report, new Set(fixed.results.map((x) => x.category_id)), settings.rules, month),
		notificationWrites: false,
	};
}
