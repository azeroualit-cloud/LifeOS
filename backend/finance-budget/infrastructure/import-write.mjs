// Offline source reader only; exact approved sheet names and budget configuration keys.
const rowsQuery =
	"SELECT sheet,row_number,values_json FROM source_rows WHERE sheet IN ('Budget','Riconciliazione stipendi','Cedolini') ORDER BY sheet,row_number";
const metaQuery =
	"SELECT key,value FROM os_meta WHERE key IN ('utility_estimates_v1','condominium_estimates_v1','rent_condominium_split_v1158') ORDER BY key";
export async function readLegacyBudgetSource(db) {
	const [rows, meta] = await db.batch([db.prepare(rowsQuery), db.prepare(metaQuery)]);
	return { rows: rows.results, meta: meta.results };
}
export async function budgetImportReceipt(db, principal) {
	const [r] = await db.batch([
		db.prepare('SELECT plan_hash,profile_revision FROM finance_budget_imports_v2 WHERE account_id=?').bind(principal),
	]);
	return r.results[0] ?? null;
}
export async function commitBudgetMigration(db, principal, hash, source, plan) {
	const attempt = crypto.randomUUID(),
		token = [principal, hash, attempt],
		guard = 'EXISTS(SELECT 1 FROM finance_budget_imports_v2 WHERE account_id=? AND plan_hash=? AND attempt_id=?)';
	const snapshots = [
		JSON.stringify(source.rows.map((r) => [r.sheet, r.row_number, r.values_json])),
		JSON.stringify(source.meta.map((r) => [r.key, r.value])),
	];
	if (snapshots.some((s) => new TextEncoder().encode(s).byteLength > 1_500_000))
		throw Error('Legacy budget snapshot exceeds atomic guard limit');
	const stmts = [
		db
			.prepare(
				`INSERT INTO finance_budget_imports_v2(account_id,plan_hash,attempt_id,profile_revision) SELECT ?,?,?,1 WHERE (SELECT COUNT(*) FROM finance_catalog_revision)=1 AND EXISTS(SELECT 1 FROM finance_catalog_revision WHERE account_id=? AND revision=?) AND NOT EXISTS(SELECT 1 FROM finance_budget_profile_v2 WHERE account_id=?) AND (SELECT json_group_array(json_array(sheet,row_number,values_json)) FROM (${rowsQuery}))=? AND (SELECT json_group_array(json_array(key,value)) FROM (${metaQuery}))=? ON CONFLICT(account_id) DO NOTHING`,
			)
			.bind(...token, principal, plan.catalogRevision, principal, ...snapshots),
		db
			.prepare(
				`INSERT INTO finance_budget_profile_v2(account_id,revision,source_complete,private_rules_json) SELECT ?,1,1,? WHERE ${guard}`,
			)
			.bind(principal, JSON.stringify(plan.privateRules), ...token),
	];
	function insert(table, columns, rows) {
		for (let i = 0; i < rows.length; i += 100) {
			const expr = columns.map((_, n) => `json_extract(value,'$[${n}]')`).join(',');
			stmts.push(
				db
					.prepare(`INSERT INTO ${table}(account_id,${columns.join(',')}) SELECT ?,${expr} FROM json_each(?) WHERE ${guard}`)
					.bind(principal, JSON.stringify(rows.slice(i, i + 100)), ...token),
			);
		}
	}
	insert(
		'finance_budget_roles_v2',
		['category_id', 'role'],
		plan.roles.map((r) => [r.categoryId, r.role]),
	);
	insert(
		'finance_budget_fixed_v2',
		['category_id', 'estimate_cents'],
		plan.fixed.map((r) => [r.categoryId, r.estimateCents]),
	);
	insert(
		'finance_payroll_receipts_v2',
		['id', 'payment_month', 'competence', 'amount_cents', 'status', 'source'],
		plan.receipts.map((r) => [r.id, r.month, r.competence, r.amountCents, r.status, r.source]),
	);
	insert(
		'finance_payslip_additions_v2',
		['competence', 'additional_cents'],
		plan.slips.map((r) => [r.competence, r.additionalCents]),
	);
	insert(
		'finance_budget_utility_v2',
		['category_id', 'base_cents', 'changes_json', 'manual_only'],
		plan.utility.map((r) => [r.categoryId, r.baseCents, JSON.stringify(r.changes), Number(r.manualOnly)]),
	);
	insert(
		'finance_budget_rent_split_v2',
		['category_id', 'from_month', 'source_cents', 'rent_cents'],
		plan.rentSplits.map((r) => [r.categoryId, r.fromMonth, r.sourceCents, r.rentCents]),
	);
	await db.batch(stmts);
	return budgetImportReceipt(db, principal);
}
