import { scopeQuery, requireSinglePrincipal } from '../../finance-catalog/infrastructure/ledger-scope.mjs';
import { summaryQueries, catalogSummary } from '../../finance-catalog/infrastructure/catalog-summary.mjs';
export async function planSnapshot(db, principal, scope) {
	if (scope !== 'single-principal') throw Error('Unverified ledger scope');
	const [owners, state, roles, aliases, groups, categories] = await db.batch([
		db.prepare(scopeQuery),
		db.prepare('SELECT revision,document FROM finance_plans_v2_state WHERE id=1'),
		db.prepare("SELECT category_id FROM finance_budget_roles_v2 WHERE account_id=? AND role='utility'").bind(principal),
		db
			.prepare("SELECT category_id,alias_key FROM finance_category_aliases_v2 WHERE account_id=? AND alias_type='historical'")
			.bind(principal),
		...summaryQueries(db, principal),
	]);
	requireSinglePrincipal(scope, owners.results, principal);
	const row = state.results[0];
	return {
		revision: row?.revision ?? 0,
		exists: !!row,
		documentRaw: row?.document ?? null,
		state: row ? JSON.parse(row.document) : { version: 1, plans: {}, payments: {}, commands: {} },
		catalogRevision: owners.results[0].revision,
		catalog: catalogSummary(groups, categories),
		aliases: aliases.results,
		utilityIds: new Set(roles.results.map((r) => r.category_id)),
	};
}
export async function commitPlan(db, principal, snapshot, next) {
	const guard =
		'(SELECT COUNT(*) FROM finance_catalog_revision)=1 AND EXISTS(SELECT 1 FROM finance_catalog_revision WHERE account_id=? AND revision=?)';
	const statement = snapshot.exists
		? db
				.prepare(`UPDATE finance_plans_v2_state SET revision=revision+1,document=? WHERE id=1 AND revision=? AND ${guard}`)
				.bind(JSON.stringify(next), snapshot.revision, principal, snapshot.catalogRevision)
		: db
				.prepare(
					`INSERT INTO finance_plans_v2_state(id,revision,document) SELECT 1,1,? WHERE ${guard} AND NOT EXISTS(SELECT 1 FROM finance_plans_v2_state WHERE id=1)`,
				)
				.bind(JSON.stringify(next), principal, snapshot.catalogRevision);
	try {
		const [r] = await db.batch([statement]);
		return Number(r.meta?.changes ?? r.changes) === 1;
	} catch (error) {
		if (/UNIQUE constraint|constraint failed/i.test(error.message)) return false;
		throw error;
	}
}
