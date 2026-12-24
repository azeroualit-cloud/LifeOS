import { storedCivilDay } from '../../common/civil-date.mjs';
import { anchors } from '../../finance-overview/balances.mjs';
import { scopeQuery, requireSinglePrincipal } from '../../finance-catalog/infrastructure/ledger-scope.mjs';
import { summaryQueries, catalogSummary } from '../../finance-catalog/infrastructure/catalog-summary.mjs';
import { projectLegacyAllocations } from '../domain/legacy-allocations.mjs';
const validMonth = (month) => typeof month === 'string' && /^20\d\d-(0[1-9]|1[0-2])$/.test(month);
export async function readBudgetInputs(db, principal, month, scope, overviewToday = null, analytics = false) {
	if (!validMonth(month)) throw Error('Invalid period');
	if (scope !== 'single-principal') throw Error('Unverified ledger scope');
	const q = (sql, ...args) => db.prepare(sql).bind(...args);
	const [
		owner,
		profile,
		roles,
		fixed,
		receipts,
		slips,
		aliases,
		movements,
		plan,
		extras,
		cycles,
		allocations,
		links,
		groups,
		categories,
		utility,
		rentSplits,
		fixedChanges,
		overviewBalances,
		overviewSettlements,
		overviewLinks,
		configRows,
		reportingAdjustments,
		allSnapshots,
		allBankEvents,
	] = await db.batch([
		db.prepare(scopeQuery),
		q('SELECT * FROM finance_budget_profile_v2 WHERE account_id=?', principal),
		q('SELECT category_id,role FROM finance_budget_roles_v2 WHERE account_id=?', principal),
		q('SELECT category_id,estimate_cents FROM finance_budget_fixed_v2 WHERE account_id=? ORDER BY category_id', principal),
		q(
			'SELECT payment_month,competence,amount_cents,status,source FROM finance_payroll_receipts_v2 WHERE account_id=? ORDER BY payment_month,id',
			principal,
		),
		q('SELECT competence,additional_cents FROM finance_payslip_additions_v2 WHERE account_id=?', principal),
		q("SELECT category_id,alias_key FROM finance_category_aliases_v2 WHERE account_id=? AND alias_type='historical'", principal),
		q(
			`SELECT m.*,link.category_id,COALESCE(p.treatment,'auto') treatment,COALESCE(p.recovery_json,'[]') recovery_json,CASE WHEN typeof(m.amount) IN ('integer','real') THEN CAST(ROUND(m.amount*100) AS INTEGER) END cents FROM movements m LEFT JOIN finance_movement_category_v2 link ON link.movement_source_row=m.source_row AND link.account_id=? LEFT JOIN movement_budget_policies p ON p.movement_source_row=m.source_row ORDER BY m.source_row`,
			principal,
		),
		db.prepare('SELECT document FROM finance_plans_v2_state WHERE id=1'),
		db.prepare('SELECT * FROM extraordinary'),
		db.prepare('SELECT id,extraordinary_source_row,start_month,end_month,total_cents,kind,status FROM extraordinary_cycles'),
		q(
			overviewToday
				? 'SELECT a.cycle_id,a.month,a.amount_cents,c.kind,c.status,c.extraordinary_source_row,e.name,c.start_month,c.end_month,c.total_cents,e.payment_account,e.paid_date FROM extraordinary_allocations a JOIN extraordinary_cycles c ON c.id=a.cycle_id JOIN extraordinary e ON e.source_row=c.extraordinary_source_row WHERE substr(a.month,1,4) IN (?,?,?) ORDER BY a.month,e.name'
				: 'SELECT a.cycle_id,a.month,a.amount_cents,c.kind,c.status,c.extraordinary_source_row,e.name FROM extraordinary_allocations a JOIN extraordinary_cycles c ON c.id=a.cycle_id JOIN extraordinary e ON e.source_row=c.extraordinary_source_row WHERE a.month=?',
			...(overviewToday ? [month.slice(0, 4), overviewToday.slice(0, 4), String(Number(overviewToday.slice(0, 4)) + 1)] : [month]),
		),
		db.prepare('SELECT movement_source_row,attributed_cents,role FROM extraordinary_movement_links'),
		...summaryQueries(db, principal),
		q('SELECT * FROM finance_budget_utility_v2 WHERE account_id=?', principal),
		q('SELECT * FROM finance_budget_rent_split_v2 WHERE account_id=?', principal),
		q(
			'SELECT category_id,from_month,estimate_cents FROM finance_budget_fixed_changes_v2 WHERE account_id=? ORDER BY category_id,from_month',
			principal,
		),
		...(overviewToday
			? [
					db.prepare(anchors).bind(overviewToday, overviewToday),
					db.prepare('SELECT * FROM extraordinary_settlements'),
					db.prepare(
						'SELECT l.*,m.actual_date,m.account,m.amount FROM extraordinary_movement_links l JOIN movements m ON m.source_row=l.movement_source_row',
					),
				]
			: []),
		...(analytics
			? [
					db.prepare(
						"SELECT sheet,row_number,values_json FROM source_rows WHERE sheet IN ('Budget','LifeOS Settings','Cedolini','Storico patrimonio') ORDER BY sheet,row_number",
					),
					db.prepare('SELECT * FROM financial_reporting_adjustments ORDER BY id'),
					db.prepare('SELECT * FROM account_balance_snapshots ORDER BY id'),
					db.prepare('SELECT * FROM account_balance_events ORDER BY id'),
				]
			: []),
	]);
	requireSinglePrincipal(scope, owner.results, principal);
	if (!profile.results.length) return null;
	const roleSets = { salary: new Set(), rent: new Set(), utility: new Set(), savings: new Set(), fuel: new Set(), refund: new Set() };
	for (const r of roles.results) {
		if (!Object.hasOwn(roleSets, r.role)) throw Error('Invalid category role');
		roleSets[r.role].add(r.category_id);
	}
	const raw = movements.results,
		ledger = raw.map((r) => {
			if (!Number.isSafeInteger(r.cents) || !Number.isSafeInteger(r.source_row)) throw Error('Invalid budget ledger values');
			return {
				row: r.source_row,
				date: r.actual_date == null || r.actual_date === '' ? r.actual_date : storedCivilDay(r.actual_date),
				categoryId: r.category_id ?? null,
				historicalCategory: r.category ?? '',
				amountCents: r.cents,
				account: r.account,
				status: r.status,
				type: r.movement_type,
				description: r.description ?? '',
				transferId: r.transfer_id ?? null,
				counterpart: r.counterparty_account ?? null,
				competenceMonths: Number(r.competence_months) || 1,
				policy: {
					treatment: r.treatment,
					recovery: JSON.parse(r.recovery_json).map((q) => ({ month: q.month, amountCents: q.amount_cents })),
				},
			};
		});
	const config = profile.results[0];
	return {
		revision: owner.results[0].revision,
		...(analytics
			? {
					analytics: {
						config: configRows.results,
						adjustments: reportingAdjustments.results,
						snapshots: allSnapshots.results,
						bankEvents: allBankEvents.results,
					},
				}
			: {}),
		profileRevision: config.revision,
		sourceComplete: Boolean(config.source_complete),
		privateRules: JSON.parse(config.private_rules_json),
		roles: roleSets,
		fixed: fixed.results.map((r) => ({ categoryId: r.category_id, estimateCents: r.estimate_cents })),
		receipts: receipts.results.map((r) => ({
			month: r.payment_month,
			competence: r.competence,
			amountCents: r.amount_cents,
			status: r.status,
			source: r.source,
		})),
		slips: slips.results.map((r) => ({ competence: r.competence, additionalCents: r.additional_cents })),
		movements: ledger,
		rawMovements: raw,
		planState: plan.results[0] ? JSON.parse(plan.results[0].document) : { plans: {}, payments: {}, expenseRoutingCommands: {} },
		aliases: aliases.results,
		catalog: catalogSummary(groups, categories),
		allocations: projectLegacyAllocations(
			month,
			extras.results,
			cycles.results,
			allocations.results.filter((a) => a.month === month),
		),
		links: links.results,
		...(overviewToday
			? {
					overview: {
						balances: overviewBalances.results,
						settlements: overviewSettlements.results,
						links: overviewLinks.results,
						extras: extras.results,
						cycles: cycles.results,
						allocations: allocations.results,
					},
				}
			: {}),
		fixedChanges: fixedChanges.results.map((r) => ({ categoryId: r.category_id, month: r.from_month, cents: r.estimate_cents })),
		utilitySettings: utility.results.map((r) => ({
			categoryId: r.category_id,
			baseCents: r.base_cents,
			changes: JSON.parse(r.changes_json),
			manualOnly: Boolean(r.manual_only),
		})),
		rentSplits: rentSplits.results.map((r) => ({
			categoryId: r.category_id,
			fromMonth: r.from_month,
			sourceCents: r.source_cents,
			rentCents: r.rent_cents,
		})),
	};
}
