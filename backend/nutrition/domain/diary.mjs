import { specialDiaryServing } from './serving.mjs';
import { effectiveTargets, validateGoalDoc } from './goals.mjs';
import { romeDay } from '../../common/civil-date.mjs';
const isRecord = (v) => v != null && typeof v === 'object' && !Array.isArray(v);
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const valid = (v) => typeof v === 'number' && Number.isFinite(v) && v >= 0;
const units = ['gram', 'millilitre', 'capsule', 'tablet', 'legacyServing'];
function number(row, app, key, alias, initial = 0) {
	const value = row[key];
	if (valid(value)) return Math.round(value * 1000) / 1000;
	return valid(app[alias]) ? app[alias] : initial;
}
export function decodeDiary(rows, day) {
	const seen = new Set();
	return rows.map((r) => {
		let app;
		try {
			app = JSON.parse(r.app ?? '{}');
		} catch {
			throw Error('Invalid diary JSON');
		}
		if (
			!isRecord(app) ||
			!uuid.test(r.id) ||
			seen.has(r.id.toLowerCase()) ||
			(Object.hasOwn(app, 'id') && (typeof app.id !== 'string' || app.id.toLowerCase() !== r.id.toLowerCase())) ||
			r.day !== day ||
			!Number.isFinite(Date.parse(r.at)) ||
			romeDay(new Date(r.at)) !== day
		)
			throw Error('Invalid diary identity or date');
		seen.add(r.id.toLowerCase());
		if (
			app.nutrientValues != null &&
			(!isRecord(app.nutrientValues) ||
				Object.values(app.nutrientValues).some(
					(v) => !valid(v) && (!isRecord(v) || !valid(v.amount) || (v.estimateSource != null && typeof v.estimateSource !== 'string')),
				))
		)
			throw Error('Invalid diary nutrients');
		for (const field of [
			'protein',
			'carbohydrate',
			'fat',
			'fibre',
			'labelCalories',
			'portionGrams',
			'portionMillilitres',
			'supplementQuantity',
			'boneInWeightGrams',
			'cocktailServings',
			'alcoholGrams',
		])
			if (app[field] != null && !valid(app[field])) throw Error('Invalid diary numeric field');
		if (
			(app.revision != null && (!Number.isSafeInteger(app.revision) || app.revision < 0)) ||
			(app.confirmed != null && typeof app.confirmed !== 'boolean') ||
			(app.date != null && (typeof app.date !== 'number' || !Number.isFinite(app.date)))
		)
			throw Error('Invalid diary native fields');
		for (const field of ['kcal', 'protein', 'carbs', 'fat', 'fibre', 'grams', 'ml'])
			if (r[field] != null && !valid(r[field])) throw Error('Invalid diary row field');
		const protein = number(r, app, 'protein', 'protein'),
			carbohydrate = number(r, app, 'carbs', 'carbohydrate'),
			fat = number(r, app, 'fat', 'fat'),
			fibre = number(r, app, 'fibre', 'fibre', null),
			calories = number(r, app, 'kcal', 'labelCalories', protein * 4 + carbohydrate * 4 + fat * 9);
		const supplement = valid(app.supplementQuantity) && app.supplementQuantity > 0 && units.includes(app.supplementUnit);
		if ((app.supplementQuantity != null || app.supplementUnit != null) && !supplement) throw Error('Invalid supplement identity');
		const special = specialDiaryServing(app, r, supplement);
		const quantity = special
			? special.quantity
			: supplement
				? app.supplementQuantity
				: valid(r.grams)
					? r.grams
					: valid(r.ml)
						? r.ml
						: valid(app.portionGrams)
							? app.portionGrams
							: valid(app.portionMillilitres)
								? app.portionMillilitres
								: null;
		const unit = special
			? special.unit
			: supplement
				? app.supplementUnit
				: valid(r.grams) || valid(app.portionGrams)
					? 'gram'
					: valid(r.ml) || valid(app.portionMillilitres)
						? 'millilitre'
						: null;
		return {
			id: r.id,
			at: r.at,
			day: r.day,
			name: r.name || app.foodName || '',
			kind: supplement ? 'supplement' : 'food',
			manual: !supplement && quantity === null && !app.foodID,
			quantity,
			unit,
			calories,
			protein,
			carbohydrate,
			fat,
			fibre,
			revision: r.revision,
			modified: r.modified,
			app,
		};
	});
}
export function macroSummary(entries, targets, goals) {
	const sum = (key) => entries.reduce((s, e) => s + (e[key] ?? 0), 0),
		fibre = entries.filter((e) => e.fibre != null),
		goal = (x) => (valid(x) && x > 0 ? x : null);
	return {
		calories: { amount: sum('calories'), goal: goal(targets?.calories) },
		protein: { amount: sum('protein'), goal: goal(targets?.protein) },
		carbohydrate: { amount: sum('carbohydrate'), goal: goal(targets?.carbohydrate) },
		fat: { amount: sum('fat'), goal: goal(targets?.fat) },
		fibre: {
			amount: fibre.length ? sum('fibre') : entries.length ? null : 0,
			goal: goal(goals?.fibre) ?? 30,
			partial: fibre.length !== entries.length,
		},
	};
}
export function decodeGoals(rows) {
	const out = {};
	for (const row of rows) {
		let d;
		try {
			d = JSON.parse(row.doc);
		} catch {
			throw Error('Invalid goals document');
		}
		if (!isRecord(d)) throw Error('Invalid goals document');
		out[row.key] = d;
	}
	const targets = out['nutrition-targets'] ?? {},
		goals = out['nutrition-goals'] ?? {};
	if (
		Object.hasOwn(targets, 'calories') &&
		(!valid(targets.calories) ||
			targets.calories <= 0 ||
			!['protein', 'carbohydrate', 'fat'].every((k) => targets[k] == null || valid(targets[k])))
	)
		throw Error('Invalid nutrition targets');
	if (Object.hasOwn(goals, 'micro') && !isRecord(goals.micro)) throw Error('Invalid micronutrient goals');
	validateGoalDoc(goals);

	return { targets: effectiveTargets(goals, targets), goals };
}
