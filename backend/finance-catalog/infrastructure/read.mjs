// D1 batch gives a consistent snapshot; no initialization or writes on read.
export async function readCatalog(db, principal) {
	const queries = [
		'SELECT revision FROM finance_catalog_revision WHERE account_id=?',
		'SELECT id,name,archived,sort_order FROM finance_category_groups_v2 WHERE account_id=? ORDER BY sort_order,id',
		'SELECT id,group_id,name,kind,archived,redirect_to,sort_order FROM finance_categories_v2 WHERE account_id=? ORDER BY sort_order,id',
		'SELECT category_id,alias_key,alias_type FROM finance_category_aliases_v2 WHERE account_id=? ORDER BY alias_key',
	];
	const [versions, groups, categories, aliases] = await db.batch(queries.map((sql) => db.prepare(sql).bind(principal)));
	if (!versions.results.length) return null;
	const byCategory = new Map();
	for (const item of aliases.results) {
		const entry = byCategory.get(item.category_id) ?? { aliases: [], legacyKeys: [] };
		entry[item.alias_type === 'historical' ? 'legacyKeys' : 'aliases'].push(item.alias_key);
		byCategory.set(item.category_id, entry);
	}
	return {
		version: 2,
		revision: versions.results[0].revision,
		groups: groups.results.map((g) => ({ id: g.id, name: g.name, archived: Boolean(g.archived), sortOrder: g.sort_order })),
		categories: categories.results.map((c) => ({
			id: c.id,
			groupId: c.group_id,
			name: c.name,
			kind: c.kind,
			archived: Boolean(c.archived),
			...(c.redirect_to === null ? {} : { redirectTo: c.redirect_to }),
			sortOrder: c.sort_order,
			...(byCategory.get(c.id) ?? { aliases: [], legacyKeys: [] }),
		})),
	};
}

// Deliberately only returns resolved movements. API must supply a separate
// reconciliation/coverage status before exposing this as a complete report.
export async function readCategoryTotals(db, principal, from, to) {
	if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to) || from >= to) throw Error('Invalid period');
	const sql = `SELECT c.id,c.name,c.archived,SUM(CAST(ROUND(-m.amount*100) AS INTEGER)) cents
    FROM finance_movement_category_v2 link
    JOIN finance_categories_v2 c ON c.account_id=link.account_id AND c.id=link.category_id
    JOIN movements m ON m.source_row=link.movement_source_row
    WHERE link.account_id=? AND m.actual_date>=? AND m.actual_date<?
      AND m.account IN ('Trade Republic','Revolut') AND m.status='Eseguito' AND m.movement_type='Spesa' AND m.amount<0
    GROUP BY c.id,c.name,c.archived ORDER BY cents DESC,c.id`;
	const [result] = await db.batch([db.prepare(sql).bind(principal, from, to)]);
	return result.results.map((row) => ({ id: row.id, name: row.name, archived: Boolean(row.archived), cents: Number(row.cents) }));
}
