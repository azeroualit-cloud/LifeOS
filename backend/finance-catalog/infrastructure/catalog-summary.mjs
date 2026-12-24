export function summaryQueries(db, principal) {
	return [
		db
			.prepare('SELECT id,name,archived,sort_order FROM finance_category_groups_v2 WHERE account_id=? ORDER BY sort_order,id')
			.bind(principal),
		db
			.prepare('SELECT id,name,group_id,kind,archived,sort_order FROM finance_categories_v2 WHERE account_id=? ORDER BY sort_order,id')
			.bind(principal),
	];
}
export function catalogSummary(groups, categories) {
	return {
		groups: groups.results.map((g) => ({ id: g.id, name: g.name, archived: Boolean(g.archived) })),
		categories: categories.results.map((c) => ({
			id: c.id,
			name: c.name,
			groupId: c.group_id,
			kind: c.kind,
			archived: Boolean(c.archived),
		})),
	};
}
