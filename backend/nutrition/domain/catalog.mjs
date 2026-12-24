const families = [
	'bakery',
	'grain',
	'egg',
	'dairy',
	'cheese',
	'fat',
	'legume',
	'fruit',
	'nut',
	'poultry',
	'meat',
	'fish',
	'meal',
	'pantry',
	'drink',
	'sweet',
	'vegetable',
	'supplement',
];
const canonical = new Set([
	'id',
	'name',
	'brand',
	'family',
	'measurementBasis',
	'basis',
	'calories',
	'kcal',
	'protein',
	'carbohydrate',
	'carbs',
	'fat',
	'fibre',
	'nutritionNotDeclared',
	'notDeclared',
	'nutrientValues',
	'micro',
	'aliases',
	'dataNote',
	'note',
]);
const record = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const text = (v, max, required = false) => {
	if (v == null && !required) return '';
	if (typeof v !== 'string' || v.trim().length > max || (required && !v.trim())) throw Error('Invalid food text');
	return v.trim();
};
const number = (v, max, required = false) => {
	if (v == null && !required) return null;
	if (typeof v !== 'number' || !Number.isFinite(v) || v < 0 || v > max) throw Error('Invalid food value');
	return v;
};
export const foodID = (id) => typeof id === 'string' && /^[A-Za-z0-9_.:-]{1,80}$/.test(id);
export function normalizeFood(input, previousExtra = {}) {
	if (!record(input) || !foodID(input.id) || !families.includes(input.family) || JSON.stringify(input).length > 64000)
		throw Error('Invalid food entry');
	const native = Object.hasOwn(input, 'calories'),
		basis = input.measurementBasis ?? input.basis ?? 'g';
	if (!['g', 'ml'].includes(basis)) throw Error('Invalid food basis');
	const notDeclared = input.nutritionNotDeclared === true || input.notDeclared === true;
	const source = input.nutrientValues ?? input.micro ?? {};
	if (!record(source) || Object.keys(source).length > 60) throw Error('Invalid food nutrients');
	const micro = {},
		nutrientValues = {};
	for (const [key, v] of Object.entries(source)) {
		const k = key === 'folateMass' ? 'folate' : key;
		if (!/^[A-Za-z0-9]{1,24}$/.test(k) || Object.hasOwn(micro, k)) throw Error('Invalid food nutrient key');
		const amount = number(record(v) ? v.amount : v, 1e6, true);
		micro[k] = amount;
		const nk = k === 'folate' ? 'folateMass' : k;
		const old = previousExtra.nutrientValues?.[nk];
		const provenance = record(v) ? v.estimateSource : old?.amount === amount ? old.estimateSource : undefined;
		if (provenance != null && typeof provenance !== 'string') throw Error('Invalid food provenance');
		nutrientValues[nk] = { amount, ...(provenance ? { estimateSource: text(provenance, 200) } : {}) };
	}
	const aliases = input.aliases ?? [];
	if (!Array.isArray(aliases) || aliases.length > 12) throw Error('Invalid food aliases');
	const extra = { ...previousExtra, ...Object.fromEntries(Object.entries(input).filter(([k]) => !canonical.has(k))), nutrientValues };
	if (input.family === 'supplement') {
		if (extra.supplementUnit != null && !['capsule', 'tablet', 'gram', 'millilitre', 'legacyServing'].includes(extra.supplementUnit))
			throw Error('Invalid food unit');
		if (extra.defaultQuantity != null && number(extra.defaultQuantity, 100000, true) === 0) throw Error('Invalid food portion');
	} else delete extra.supplementUnit;
	const row = {
		id: input.id,
		name: text(input.name, 120, true),
		brand: text(input.brand, 80),
		family: input.family,
		basis,
		kcal: notDeclared ? null : number(native ? input.calories : input.kcal, 2000, native),
		protein: notDeclared ? null : number(input.protein, 100, native),
		carbs: notDeclared ? null : number(native ? input.carbohydrate : input.carbs, 100, native),
		fat: notDeclared ? null : number(input.fat, 100, native),
		fibre: notDeclared ? null : number(input.fibre, 100),
		not_declared: notDeclared ? 1 : 0,
		micro: JSON.stringify(micro),
		aliases: JSON.stringify(aliases.map((a) => text(a, 60, true))),
		note: text(input.dataNote ?? input.note, 500),
		extra: JSON.stringify(extra),
	};
	return row;
}
const order = (v) =>
	Array.isArray(v)
		? v.map(order)
		: record(v)
			? Object.fromEntries(
					Object.keys(v)
						.sort()
						.map((k) => [k, order(v[k])]),
				)
			: v;
export const stable = (v) => JSON.stringify(order(v));
function comparableExtra(raw) {
	const extra = JSON.parse(raw ?? '{}');
	const metadata = record(extra.nutrientValues)
		? Object.fromEntries(
				Object.entries(extra.nutrientValues)
					.filter(([, v]) => record(v) && v.estimateSource != null)
					.map(([k, v]) => [k, v.estimateSource]),
			)
		: {};
	delete extra.nutrientValues;
	if (Object.keys(metadata).length) extra.nutrientEstimates = metadata;
	return extra;
}
export const foodContentEqual = (a, b) =>
	['id', 'name', 'brand', 'family', 'basis', 'kcal', 'protein', 'carbs', 'fat', 'fibre', 'not_declared', 'note'].every(
		(k) => a[k] === b[k],
	) &&
	stable(comparableExtra(a.extra)) === stable(comparableExtra(b.extra)) &&
	['micro', 'aliases'].every(
		(k) => stable(JSON.parse(a[k] ?? (k === 'aliases' ? '[]' : '{}'))) === stable(JSON.parse(b[k] ?? (k === 'aliases' ? '[]' : '{}'))),
	);
