import { sourceGuard } from './import-source-guard.mjs';
const norm = (s) => s.normalize('NFC').trim().toLowerCase();
const claimed = 'EXISTS(SELECT 1 FROM finance_catalog_imports_v2 WHERE account_id=? AND plan_hash=? AND attempt_id=?)';
export async function importReceipt(db, principal) {
	const [result] = await db.batch([
		db.prepare('SELECT plan_hash,revision FROM finance_catalog_imports_v2 WHERE account_id=?').bind(principal),
	]);
	return result.results[0] ?? null;
}
export async function importState(db, principal) {
	const [receipt, version] = await db.batch([
		db.prepare('SELECT plan_hash,revision FROM finance_catalog_imports_v2 WHERE account_id=?').bind(principal),
		db.prepare('SELECT revision FROM finance_catalog_revision WHERE account_id=?').bind(principal),
	]);
	return { receipt: receipt.results[0] ?? null, initialized: version.results.length > 0 };
}
export async function commitImport(db, principal, hash, source, plan) {
	const attempt = crypto.randomUUID(),
		guard = sourceGuard(source),
		token = [principal, hash, attempt];
	const statements = [
		db
			.prepare(
				`INSERT INTO finance_catalog_imports_v2(account_id,plan_hash,attempt_id,revision)
 SELECT ?,?,?,1 WHERE NOT EXISTS(SELECT 1 FROM finance_catalog_revision WHERE account_id=?) AND ${guard.sql}
 ON CONFLICT(account_id) DO NOTHING`,
			)
			.bind(...token, principal, ...guard.args),
		db.prepare(`INSERT INTO finance_catalog_revision(account_id,revision) SELECT ?,1 WHERE ${claimed}`).bind(principal, ...token),
	];
	function insert(table, columns, rows) {
		// All statements share the unique attempt guard, making retries and stale previews no-ops.
		for (let offset = 0; offset < rows.length; offset += 200) {
			const data = rows.slice(offset, offset + 200);
			const selectors = columns.map((_, i) => `json_extract(value,'$[${i}]')`).join(',');
			statements.push(
				db
					.prepare(`INSERT INTO ${table}(account_id,${columns.join(',')}) SELECT ?,${selectors} FROM json_each(?) WHERE ${claimed}`)
					.bind(principal, JSON.stringify(data), ...token),
			);
		}
	}
	insert(
		'finance_category_groups_v2',
		['id', 'name', 'sort_order', 'archived'],
		plan.catalog.groups.map((g) => [g.id, g.name, g.sortOrder, Number(g.archived)]),
	);
	insert(
		'finance_categories_v2',
		['id', 'group_id', 'name', 'normalized_name', 'kind', 'archived', 'sort_order'],
		plan.catalog.categories.map((c) => [c.id, c.groupId, c.name, norm(c.name), c.kind, Number(c.archived), c.sortOrder]),
	);
	insert(
		'finance_category_aliases_v2',
		['category_id', 'alias_key', 'alias_type'],
		plan.catalog.categories.flatMap((c) => c.legacyKeys.map((key) => [c.id, key, 'historical'])),
	);
	insert(
		'finance_category_rules_v2',
		['id', 'category_id', 'pattern', 'priority', 'enabled'],
		plan.rules.map((r) => [r.id, r.categoryId, r.pattern, r.priority, Number(r.enabled)]),
	);
	insert(
		'finance_movement_category_v2',
		['movement_source_row', 'category_id', 'label_at_write', 'provenance', 'catalog_revision'],
		plan.reconciliation.resolved.map((r) => [r.sourceRow, r.categoryId, r.labelAtWrite, r.provenance, r.revision]),
	);
	await db.batch(statements);
	return importReceipt(db, principal);
}
