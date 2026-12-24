const numeric = (v) => typeof v === 'number' && Number.isFinite(v) && v >= 0;
export function servingMetadata(row, extra) {
	const bone = extra.boneInEdiblePercent,
		cocktail = extra.cocktail;
	if (
		bone != null &&
		(!Number.isInteger(bone) || bone < 1 || bone >= 100 || row.family === 'supplement' || row.basis !== 'g' || cocktail != null)
	)
		throw Error('Invalid bone-in food');
	if (
		cocktail != null &&
		(!cocktail ||
			typeof cocktail !== 'object' ||
			Array.isArray(cocktail) ||
			row.family === 'supplement' ||
			!Number.isInteger(cocktail.volumeML) ||
			cocktail.volumeML <= 0 ||
			!numeric(cocktail.alcoholGrams) ||
			typeof cocktail.source !== 'string')
	)
		throw Error('Invalid serving metadata');
	return {
		boneInEdiblePercent: bone ?? null,
		cocktail: cocktail == null ? null : { volumeML: cocktail.volumeML, alcoholGrams: cocktail.alcoholGrams, source: cocktail.source },
	};
}
export function resolveServing(food, quantity, mode) {
	if (
		!numeric(quantity) ||
		quantity <= 0 ||
		quantity > 100000 ||
		(!['gram', 'millilitre'].includes(food.unit) && quantity > 100) ||
		!['standard', 'bone'].includes(mode)
	)
		throw Error('Invalid food quantity or unsupported serving');
	if (mode === 'bone') {
		if (food.unit !== 'gram' || !Number.isInteger(food.boneInEdiblePercent) || quantity > 9999) throw Error('Invalid bone-in serving');
		const edible = (quantity * food.boneInEdiblePercent) / 100;
		return { factor: edible / 100, grams: edible, ml: null, metadata: { portionGrams: edible, boneInWeightGrams: quantity } };
	}
	if (food.cocktail)
		return {
			factor: quantity,
			grams: null,
			ml: null,
			metadata: { cocktailServings: quantity, alcoholGrams: food.cocktail.alcoholGrams * quantity },
		};
	const grams = food.unit === 'gram' ? quantity : null,
		ml = food.unit === 'millilitre' ? quantity : null;
	return {
		factor: quantity / 100,
		grams,
		ml,
		metadata: { ...(grams === null ? {} : { portionGrams: grams }), ...(ml === null ? {} : { portionMillilitres: ml }) },
	};
}
export function specialDiaryServing(app, row, supplement) {
	const bone = app.boneInWeightGrams,
		cocktail = app.cocktailServings;
	if ((bone != null && cocktail != null) || (supplement && (bone != null || cocktail != null)))
		throw Error('Invalid special diary identity');
	if (bone != null) {
		const edible = row.grams ?? app.portionGrams;
		if (!numeric(bone) || bone <= 0 || !numeric(edible) || edible <= 0 || edible > bone) throw Error('Invalid bone diary quantity');
		return { unit: 'boneGram', quantity: bone };
	}
	if (cocktail != null) {
		if (
			!numeric(cocktail) ||
			cocktail <= 0 ||
			!numeric(app.alcoholGrams) ||
			(numeric(row.grams) && row.grams > 0) ||
			(numeric(row.ml) && row.ml > 0)
		)
			throw Error('Invalid cocktail diary quantity');
		return { unit: 'cocktailServing', quantity: cocktail };
	}
	return null;
}
