const valid = (v) => typeof v === 'number' && Number.isFinite(v) && v >= 0;
export function rescaleDiary(row, entry, quantity) {
	const original = entry.quantity,
		app = structuredClone(entry.app);
	if (
		!valid(quantity) ||
		quantity === 0 ||
		quantity > 100000 ||
		!valid(original) ||
		original === 0 ||
		quantity === original ||
		(!['gram', 'millilitre', 'boneGram'].includes(entry.unit) && quantity > 100) ||
		(entry.unit === 'boneGram' && quantity > 9999)
	)
		throw Error('Invalid diary quantity');
	const ratio = quantity / original,
		scale = (v, d = 1000) => (valid(v) ? Math.round(v * ratio * d) / d : null);
	const edible = entry.unit === 'boneGram' ? scale(row.grams ?? app.portionGrams) : null;
	const result = { ...row, grams: entry.unit === 'gram' ? quantity : edible, ml: entry.unit === 'millilitre' ? quantity : null };
	for (const [field, key] of Object.entries({
		kcal: 'labelCalories',
		protein: 'protein',
		carbs: 'carbohydrate',
		fat: 'fat',
		fibre: 'fibre',
	})) {
		result[field] = scale(row[field] ?? app[key]);
		if (app[key] != null) app[key] = scale(app[key]);
	}
	if (entry.unit === 'boneGram') {
		app.boneInWeightGrams = quantity;
		app.portionGrams = edible;
	} else if (app.portionGrams != null) app.portionGrams = quantity;
	if (entry.unit === 'cocktailServing') {
		app.cocktailServings = quantity;
		app.alcoholGrams = scale(app.alcoholGrams, 10000);
		delete app.portionGrams;
		delete app.portionMillilitres;
	}
	if (app.portionMillilitres != null) app.portionMillilitres = quantity;
	if (entry.kind === 'supplement') {
		app.supplementQuantity = quantity;
		app.supplementUnit = entry.unit;
		delete app.portionGrams;
		delete app.portionMillilitres;
		if (entry.unit === 'gram') app.portionGrams = quantity;
		if (entry.unit === 'millilitre') app.portionMillilitres = quantity;
	}
	if (app.nutrientValues)
		for (const [k, v] of Object.entries(app.nutrientValues)) {
			const amount = scale(typeof v === 'number' ? v : v?.amount, 10000);
			if (amount === null) throw Error('Invalid diary nutrient value');
			app.nutrientValues[k] = { ...(typeof v === 'object' ? v : {}), amount };
		}
	return { ...result, app: JSON.stringify(app) };
}
