// Shared, bounded presentation contract. IDs are stable; no HTML, CSS, data queries or business rules in preferences.
const item = (id, label) => ({ id, label });
const required = (id, label) => ({ id, label, hideable: false });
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
	overview: {
		balances: group('Patrimonio e budget', 2, [item('wealth', 'Patrimonio dei conti'), item('budget', 'Budget residuo')]),
		position: group('Disponibilità Trade Republic', 3, [
			item('balance', 'Saldo'),
			item('committed', 'Impegni'),
			item('free', 'Disponibile'),
		]),
		cashflow: group('Flussi di cassa', 4, [
			item('income', 'Entrate'),
			item('expenses', 'Spese'),
			item('refunds', 'Rimborsi'),
			item('net', 'Saldo netto'),
		]),
	},
	movements: {
		filters: group('Filtri', 4, []),
	},
	catalog: {
		groups: group('Gruppi categorie', 4, []),
	},
	alerts: {
		panels: group('Regole e registro', 2, []),
	},
	budget: {
		metrics: group('Indicatori del budget', 3, [
			required('salary', 'Reddito medio effettivo'),
			required('committed', 'Impegnato'),
			required('spent', 'Speso'),
		]),
		details: group('Dettagli budget', 2, [required('commitments', 'Impegni del mese'), item('plans', 'Piani')]),
	},
	plans: {
		cards: group('Piani', 4, []),
	},
	analysis: {
		sections: group('Analisi del periodo', 1, [
			item('focus', "Da tenere d'occhio"),
			item('trend', 'Andamento categoria'),
			item('summary', 'Riepilogo del periodo'),
		]),
	},
	stats: {
		metrics: group('Indicatori Salute', 3, [
			item('last', 'Ultimo osservato'),
			item('average', 'Media osservata'),
			item('count', 'Giorni con dati'),
		]),
		observations: group('Osservazioni', 1, [item('chart', 'Grafico'), item('daily', 'Dati giornalieri')]),
	},
	activities: {
		categories: group('Categorie attività', 3, []),
	},
	bloom: {
		previews: group('Lista note', 1, [item('preview', 'Anteprima nota')]),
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
				g.hidden.every((id) => s.items.some((i) => i.id === id && i.hideable !== false))
			);
		})
	);
}
// Caller may render any group, but only selected known IDs in the configured order.
export function visibleLayoutItems(layout, group) {
	const g = layout.groups[group];
	return g ? g.order.filter((id) => !g.hidden.includes(id)) : [];
}

/* The nutrition summary selection is a separate document. Older releases can
   ignore its key without invalidating the existing nutrition layout settings. */
export const nutrientPinKeys = Object.freeze([
	'vitaminC',
	'zinc',
	'vitaminA',
	'vitaminD',
	'vitaminE',
	'vitaminK',
	'vitaminK1',
	'vitaminK2',
	'vitaminB1',
	'vitaminB2',
	'vitaminB3',
	'vitaminB5',
	'vitaminB6',
	'folate',
	'vitaminB12',
	'calcium',
	'chloride',
	'copper',
	'iron',
	'iodine',
	'magnesium',
	'manganese',
	'phosphorus',
	'potassium',
	'selenium',
	'sodium',
	'ala',
	'epaDha',
	'epa',
	'dha',
]);
export const nutritionPinsPage = 'nutrition-pins';
export const maxNutrientPins = 4;
export const defaultNutritionPins = () => ({ version: 1, mode: 'auto', ids: [] });
export function isNutritionPins(value) {
	return (
		exact(value, ['version', 'mode', 'ids']) &&
		value.version === 1 &&
		Array.isArray(value.ids) &&
		(value.mode === 'auto'
			? value.ids.length === 0
			: value.mode === 'pinned' &&
				value.ids.length >= 1 &&
				value.ids.length <= maxNutrientPins &&
				new Set(value.ids).size === value.ids.length &&
				value.ids.every((id) => nutrientPinKeys.includes(id)))
	);
}
