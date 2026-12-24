// Canonical recorded portion values; defaults and grouped semantics match IPA112 NativeTrackedNutrient.
export const references = Object.freeze({
	vitaminC: 105,
	zinc: 12,
	vitaminA: 750,
	vitaminD: 15,
	vitaminE: 13,
	vitaminK: 135,
	vitaminK1: 135,
	vitaminK2: 135,
	vitaminB1: 1,
	vitaminB2: 1.6,
	vitaminB3: 18,
	vitaminB5: 5,
	vitaminB6: 1.6,
	folate: 330,
	vitaminB12: 4,
	calcium: 950,
	chloride: 2300,
	copper: 1.4,
	iron: 10,
	iodine: 150,
	magnesium: 350,
	manganese: 2.5,
	phosphorus: 550,
	potassium: 3500,
	selenium: 55,
	sodium: 1500,
	ala: 1250,
	epaDha: 250,
	epa: 250,
	dha: 250,
});
const names = [
	'Vitamina C',
	'Zinco',
	'Vitamina A',
	'Vitamina D',
	'Vitamina E',
	'Vitamina K',
	'Vitamina K1',
	'Vitamina K2',
	'Vitamina B1',
	'Vitamina B2',
	'Vitamina B3',
	'Vitamina B5',
	'Vitamina B6',
	'Folati',
	'Vitamina B12',
	'Calcio',
	'Cloruro',
	'Rame',
	'Ferro',
	'Iodio',
	'Magnesio',
	'Manganese',
	'Fosforo',
	'Potassio',
	'Selenio',
	'Sodio',
	'ALA',
	'Omega-3 (EPA + DHA)',
	'EPA',
	'DHA',
];
const microUnit = new Set(['vitaminA', 'vitaminD', 'vitaminK', 'vitaminK1', 'vitaminK2', 'folate', 'vitaminB12', 'iodine', 'selenium']);
const valid = (v) => typeof v === 'number' && Number.isFinite(v) && v >= 0;
export const keys = Object.keys(references);
export function percent(value, goal) {
	if (!valid(value) || !valid(goal) || goal === 0) return null;
	const p = (value * 100) / goal;
	return Math.round(p + Number.EPSILON * Math.max(1, p) * 2);
}
export function nutrientValue(entry, key) {
	if (key === 'epaDha' || key === 'vitaminK') {
		const [a, b] = key === 'epaDha' ? ['epa', 'dha'] : ['vitaminK1', 'vitaminK2'],
			x = nutrientValue(entry, a),
			y = nutrientValue(entry, b);
		return x && y ? { amount: x.amount + y.amount, estimated: x.estimated || y.estimated } : null;
	}
	const values = entry.app.nutrientValues ?? {},
		raw = values[key] ?? (key === 'folate' ? values.folateMass : null),
		amount = typeof raw === 'object' ? raw?.amount : raw;
	return valid(amount) ? { amount, estimated: typeof raw === 'object' && raw !== null && raw.estimateSource != null } : null;
}
export function nutrientSummary(entries, goals = {}) {
	return keys.map((key, i) => {
		const vals = entries.map((e) => nutrientValue(e, key)).filter((v) => v !== null),
			amount = vals.length ? vals.reduce((s, v) => s + v.amount, 0) : null,
			goal = valid(goals[key]) && goals[key] > 0 ? goals[key] : references[key];
		return {
			key,
			name: names[i],
			unit: microUnit.has(key) ? '\u00b5g' : 'mg',
			amount,
			goal,
			percent: percent(amount, goal),
			partial: vals.length !== entries.length,
			estimated: vals.some((v) => v.estimated),
			observedEntries: vals.length,
		};
	});
}
