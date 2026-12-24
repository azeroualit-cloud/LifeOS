// Adapter from the old plan document's exact category labels to stable IDs.
// This is read-only. Unknown/ambiguous labels stop budget publication, never
// get normalized into another identity or silently write a modified document.
export function canonicalPlanState(input, catalog, aliases) {
	const state = structuredClone(input),
		ids = new Set(catalog.categories.map((c) => c.id)),
		keys = new Map();
	function add(key, id) {
		if (keys.has(key) && keys.get(key) !== id) throw Error('Ambiguous historical budget identity');
		keys.set(key, id);
	}
	for (const c of catalog.categories) add(c.name, c.id);
	for (const a of aliases) add(a.alias_key, a.category_id);
	const resolve = (label, id) => {
		if (id != null) {
			if (!ids.has(id)) throw Error('Unknown plan category ID');
			return id;
		}
		if (label == null || label === '') return null;
		const result = keys.get(label);
		if (!result) throw Error('Unknown legacy plan category');
		return result;
	};
	for (const plan of Object.values(state.plans ?? {})) {
		const id = resolve(plan.category, plan.categoryId);
		if (!id && !['advance', 'recovery'].includes(plan.kind)) throw Error('Plan without category identity');
		plan.categoryId = id;
		plan.category = id;
		if (plan.legacy?.type === 'recurring') {
			const adopted = resolve(plan.legacy.name, plan.legacy.categoryId);
			if (!adopted) throw Error('Recurring adoption missing identity');
			plan.legacy.categoryId = adopted;
		}
	}
	for (const item of [...Object.values(state.payments ?? {}), ...Object.values(state.expenseRoutingCommands ?? {})])
		if (item.category || item.categoryId) {
			item.categoryId = resolve(item.category, item.categoryId);
			item.category = item.categoryId;
		}
	return state;
}
