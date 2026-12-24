// Migration-only reader. The caller must be an offline single-principal clone of
// the legacy database. Not a multi-account API; never registered as an RPC route.
export const legacyQueries = Object.freeze({
	settings: "SELECT doc,modified FROM web_settings WHERE key='finance-categories'",
	groups: 'SELECT id,name,sort_order FROM financial_categories ORDER BY sort_order,id',
	mappings:
		'SELECT m.detail_category AS key,g.name AS group_name FROM financial_category_mappings m LEFT JOIN financial_categories g ON g.id=m.category_id ORDER BY m.detail_category',
	rules: 'SELECT id,pattern,detail_category,priority FROM financial_category_rules ORDER BY priority,id',
	rows: `SELECT m.source_row,COALESCE(m.category,'') raw_key,c.detail_category detail_key,m.movement_type,
    instr(COALESCE(m.notes,''),'[Categoria manuale]')>0 manual,
    COALESCE(c.source_fingerprint=COALESCE(m.category,'')||char(31)||COALESCE(m.description,'')||char(31)||COALESCE(m.merchant,'')||char(31)||COALESCE(m.notes,''),0) projection_current,
    CASE WHEN typeof(m.amount) IN ('integer','real') THEN CAST(ROUND(m.amount*100) AS INTEGER) ELSE NULL END cents
    FROM movements m LEFT JOIN movement_financial_categories c ON m.source_row=c.movement_source_row ORDER BY m.source_row`,
});
export async function readLegacyMigrationSource(db) {
	const [presence] = await db.batch([db.prepare("SELECT name FROM sqlite_schema WHERE type='table' AND name='finance_plans_v2_state'")]);
	const hasPlanTable = presence.results.length === 1;
	const [settings, groups, mappings, rules, movements, plans] = await db.batch([
		...Object.values(legacyQueries).map((sql) => db.prepare(sql)),
		...(hasPlanTable ? [db.prepare('SELECT revision,document FROM finance_plans_v2_state WHERE id=1')] : []),
	]);
	const planSnapshot = hasPlanTable ? { table: true, row: plans.results[0] ?? null } : { table: false, row: null };
	const planKeys = new Set();
	if (planSnapshot.row) {
		const doc = JSON.parse(planSnapshot.row.document);
		const add = (label) => {
			if (typeof label === 'string' && label.trim()) planKeys.add(label);
		};
		for (const plan of Object.values(doc.plans ?? {})) {
			if (plan.categoryId == null) add(plan.category);
			if (plan.legacy?.type === 'recurring' && plan.legacy.categoryId == null) add(plan.legacy.name);
		}
		for (const item of [...Object.values(doc.payments ?? {}), ...Object.values(doc.expenseRoutingCommands ?? {})])
			if (item.categoryId == null) add(item.category);
	}

	if (settings.results.length !== 1) throw Error('Legacy picker unavailable: explicit inventory required');
	const entry = settings.results[0];
	const picker = JSON.parse(entry.doc);
	return {
		picker,
		pickerRevision: entry.modified,
		planSnapshot,
		planKeys: [...planKeys].sort(),
		groups: groups.results.map((g) => ({ id: g.id, name: g.name, sortOrder: g.sort_order })),
		mappings: mappings.results.map((m) => ({ key: m.key, group: m.group_name })),
		rules: rules.results.map((r) => ({ id: String(r.id), pattern: r.pattern, targetKey: r.detail_category, priority: r.priority })),
		rows: movements.results.map((r) => ({
			sourceRow: r.source_row,
			type: r.movement_type,
			rawKey: r.raw_key,
			detailKey: r.detail_key,
			manual: Boolean(r.manual),
			projectionCurrent: Boolean(r.projection_current),
			cents: r.cents,
		})),
	};
}
