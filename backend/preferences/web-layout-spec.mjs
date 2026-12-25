// Shared, bounded presentation contract. IDs are stable; no HTML, CSS, data queries or business rules in preferences.
const item = (id, label) => ({ id, label });
const group = (label, maxColumns, items) => ({ label, maxColumns, items });
export const layoutSpecs = {
	dashboard: {
		metrics: group('Indicatori', 4, [
			item('budget', 'Budget residuo'),
			item('calories', 'Nutrizione'),
			item('tasks', 'Attività aperte'),
			item('events', 'Appuntamenti'),
		]),
		panels: group('Riquadri', 2, [item('agenda', 'Agenda del giorno'), item('habits', 'Abitudini')]),
	},
	nutrition: {
		rails: group('Zone della pagina', 2, [item('summary', 'Riepilogo'), item('diary', 'Diario alimentare')]),
		summary: group('Riepilogo', 1, [item('macros', 'Diario registrato'), item('micros', 'Micronutrienti'), item('health', 'Apple Salute')]),
		macros: group('Valori del diario', 5, [
			item('calories', 'Calorie'),
			item('protein', 'Proteine'),
			item('carbohydrate', 'Carboidrati'),
			item('fat', 'Grassi'),
			item('fibre', 'Fibre'),
		]),
		diary: group('Diario alimentare', 1, [
			item('foods', 'Alimenti'),
			item('supplements', 'Integratori'),
			item('stacks', 'Stack integratori'),
		]),
	},
};
const record = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const exact = (v, keys) => record(v) && Object.keys(v).length === keys.length && keys.every((k) => Object.hasOwn(v, k));
export const isLayoutPage = (page) => typeof page === 'string' && Object.hasOwn(layoutSpecs, page);
export function defaultWebLayout(page) {
	if (!isLayoutPage(page)) throw Error('Invalid layout page');
	return {
		version: 1,
		density: 'comfortable',
		groups: Object.fromEntries(
			Object.entries(layoutSpecs[page]).map(([key, s]) => [key, { columns: 'auto', order: s.items.map((i) => i.id), hidden: [] }]),
		),
	};
}
export function isWebLayout(page, layout) {
	if (
		!isLayoutPage(page) ||
		!exact(layout, ['version', 'density', 'groups']) ||
		layout.version !== 1 ||
		!['comfortable', 'compact'].includes(layout.density)
	)
		return false;
	const spec = layoutSpecs[page];
	return (
		exact(layout.groups, Object.keys(spec)) &&
		Object.entries(spec).every(([key, s]) => {
			const g = layout.groups[key],
				ids = s.items.map((i) => i.id);
			return (
				exact(g, ['columns', 'order', 'hidden']) &&
				(g.columns === 'auto' || (s.maxColumns > 1 && Number.isInteger(g.columns) && g.columns >= 1 && g.columns <= s.maxColumns)) &&
				Array.isArray(g.order) &&
				g.order.length === ids.length &&
				new Set(g.order).size === ids.length &&
				g.order.every((id) => ids.includes(id)) &&
				Array.isArray(g.hidden) &&
				new Set(g.hidden).size === g.hidden.length &&
				g.hidden.every((id) => ids.includes(id))
			);
		})
	);
}
// Caller may render any group, but only selected known IDs in the configured order.
export function visibleLayoutItems(layout, group) {
	const g = layout.groups[group];
	return g ? g.order.filter((id) => !g.hidden.includes(id)) : [];
}
