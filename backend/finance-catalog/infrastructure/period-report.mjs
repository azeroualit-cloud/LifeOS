import { summarizeCategoryPeriod } from '../domain/period-summary.mjs';
import { currentRomeMonth } from '../domain/trends.mjs';
import { summaryQueries, catalogSummary } from './catalog-summary.mjs';
import { requireSinglePrincipal, scopeQuery } from './ledger-scope.mjs';
const filter = `m.account IN ('Trade Republic','Revolut') AND m.status='Eseguito' AND m.movement_type='Spesa' AND m.amount<0 AND m.actual_date>=? AND m.actual_date<?`;
const cents = 'CAST(ROUND(-m.amount*100) AS INTEGER)';
function dates(last, count) {
	if (typeof last !== 'string' || !/^20\d\d-(0[1-9]|1[0-2])$/.test(last) || ![3, 6, 12].includes(count)) throw Error('Invalid period');
	const [year, number] = last.split('-').map(Number);
	const months = Array.from({ length: count }, (_, i) => new Date(Date.UTC(year, number - count + i, 1)).toISOString().slice(0, 7));
	return { months, from: months[0] + '-01', to: new Date(Date.UTC(year, number, 1)).toISOString().slice(0, 10) };
}
const safe = (x) => {
	if (!Number.isSafeInteger(x)) throw Error('Unsafe cents/count');
	return x;
};
// Legacy ledger lacks an application-account owner column. Explicitly limited
// to the trusted single-principal deployment; no tenant-wide totals by inference.
export async function readPeriodReport(db, principal, last, count, ledgerScope) {
	if (ledgerScope !== 'single-principal') throw Error('Unverified ledger scope');
	const { months, from, to } = dates(last, count);
	const [owners, totals, cats, groups, categories, savings, profile] = await db.batch([
		db.prepare(scopeQuery),
		db
			.prepare(
				`SELECT substr(m.actual_date,1,7) month,COUNT(*) n,SUM(${cents}) total_cents,SUM(CASE WHEN c.id IS NULL OR c.kind<>'expense' THEN ${cents} ELSE 0 END) unresolved_cents,SUM(CASE WHEN c.id IS NULL OR c.kind<>'expense' THEN 1 ELSE 0 END) unresolved_n
   FROM movements m LEFT JOIN finance_movement_category_v2 link ON link.movement_source_row=m.source_row AND link.account_id=? LEFT JOIN finance_categories_v2 c ON c.account_id=link.account_id AND c.id=link.category_id WHERE ${filter} GROUP BY substr(m.actual_date,1,7)`,
			)
			.bind(principal, from, to),
		db
			.prepare(
				`SELECT substr(m.actual_date,1,7) month,c.id,c.name,c.group_id,c.archived,SUM(${cents}) cents FROM movements m JOIN finance_movement_category_v2 link ON link.movement_source_row=m.source_row AND link.account_id=? JOIN finance_categories_v2 c ON c.id=link.category_id AND c.account_id=link.account_id WHERE ${filter} AND c.kind='expense' GROUP BY substr(m.actual_date,1,7),c.id,c.name,c.group_id,c.archived ORDER BY month,cents DESC,c.id`,
			)
			.bind(principal, from, to),
		...summaryQueries(db, principal),
		db.prepare("SELECT category_id FROM finance_budget_roles_v2 WHERE account_id=? AND role='savings'").bind(principal),
		db.prepare('SELECT source_complete FROM finance_budget_profile_v2 WHERE account_id=?').bind(principal),
	]);
	requireSinglePrincipal(ledgerScope, owners.results, principal);
	const counts = new Map(totals.results.map((r) => [r.month, r])),
		byMonth = new Map();
	for (const c of cats.results) {
		const list = byMonth.get(c.month) ?? [];
		list.push({ id: c.id, name: c.name, groupId: c.group_id, archived: Boolean(c.archived), cents: safe(c.cents) });
		byMonth.set(c.month, list);
	}
	const report = months.map((month) => {
		const totals = counts.get(month),
			totalCents = safe(totals?.total_cents ?? 0),
			unresolvedCents = safe(totals?.unresolved_cents ?? 0),
			n = safe(totals?.n ?? 0),
			unresolvedCount = safe(totals?.unresolved_n ?? 0);
		return {
			month,
			totalCents,
			resolvedCents: safe(totalCents - unresolvedCents),
			unresolvedCents,
			count: n,
			unresolvedCount,
			observed: n > 0,
			complete: unresolvedCount === 0,
			categories: byMonth.get(month) ?? [],
		};
	});
	return {
		version: 2,
		revision: owners.results[0].revision,
		catalog: catalogSummary(groups, categories),
		complete: report.every((r) => r.complete),
		coverage: 'recorded-ledger-classification-only',
		months: report,
		summary: summarizeCategoryPeriod(
			report,
			new Set(savings.results.map((r) => r.category_id)),
			currentRomeMonth(),
			profile.results[0]?.source_complete === 1,
		),
	};
}
