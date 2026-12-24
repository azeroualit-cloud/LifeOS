import { servingMetadata, resolveServing } from './serving.mjs';
import { sha256 } from '../../common/hash.mjs';
const units = ['capsule', 'tablet', 'gram', 'millilitre', 'legacyServing', 'cocktailServing'];
const numeric = (v) => typeof v === 'number' && Number.isFinite(v) && v >= 0;
const obj = (v) => v && typeof v === 'object' && !Array.isArray(v);
export const foodFields = [
	'id',
	'name',
	'brand',
	'family',
	'basis',
	'kcal',
	'protein',
	'carbs',
	'fat',
	'fibre',
	'not_declared',
	'micro',
	'aliases',
	'note',
	'updated_at',
];
export const foodToken = (row, principal) =>
	sha256(JSON.stringify([principal, ...foodFields.map((k) => row[k] ?? null), row.extra ?? null]));
export async function decodeFood(row, principal) {
	const micro = JSON.parse(row.micro),
		app = JSON.parse(row.extra ?? '{}');
	if (!obj(micro) || !obj(app) || Object.values(micro).some((v) => !numeric(v))) throw Error('Invalid food data');
	const serving = servingMetadata(row, app);
	const unit = serving.cocktail
		? 'cocktailServing'
		: row.family === 'supplement'
			? (app.supplementUnit ?? 'legacyServing')
			: row.basis === 'ml'
				? 'millilitre'
				: 'gram';
	if (!units.includes(unit) || (unit === 'cocktailServing' && !serving.cocktail)) throw Error('Invalid food unit');
	return {
		id: row.id,
		name: row.name,
		brand: row.brand,
		family: row.family,
		unit,
		...serving,
		token: await foodToken(row, principal),
		per100: micro,
		basis: row.basis,
		aliases: JSON.parse(row.aliases),
		note: row.note,
		app,
		macro: { calories: row.kcal, protein: row.protein, carbohydrate: row.carbs, fat: row.fat, fibre: row.fibre },
		notDeclared: row.not_declared === 1,
		defaultQuantity: numeric(app.defaultQuantity) && app.defaultQuantity > 0 ? app.defaultQuantity : null,
	};
}
export function portion(row, food, quantity, id, at, modified, mode = 'standard') {
	const extra = JSON.parse(row.extra ?? '{}');
	const { factor, grams, ml, metadata } = resolveServing(food, quantity, mode);
	const portionNumber = (v) => (numeric(v) ? Math.round(v * factor * 1000) / 1000 : null);
	const protein = portionNumber(row.protein),
		carbs = portionNumber(row.carbs),
		fat = portionNumber(row.fat),
		fibre = portionNumber(row.fibre);
	let kcal = portionNumber(row.kcal);
	if (kcal === null && !food.notDeclared && protein !== null && carbs !== null && fat !== null)
		kcal = Math.round((protein * 4 + carbs * 4 + fat * 9) * 1000) / 1000;
	const app = {
		id: id.toUpperCase(),
		date: Date.parse(at) / 1000 - 978307200,
		revision: 0,
		confirmed: false,
		foodName: food.name,
		foodID: food.id,
		protein: protein ?? 0,
		carbohydrate: carbs ?? 0,
		fat: fat ?? 0,
		...(fibre === null ? {} : { fibre }),
		...(kcal === null ? {} : { labelCalories: kcal }),
		...(food.notDeclared ? { nutritionNotDeclared: true } : {}),
		nutrientValues: Object.fromEntries(
			Object.entries(food.cocktail ? {} : food.per100).map(([k, v]) => {
				const key = k === 'folate' ? 'folateMass' : k;
				const source = extra.nutrientValues?.[key]?.estimateSource ?? extra.nutrientEstimateFrom;
				return [
					key,
					{ amount: Math.round(v * factor * 10000) / 10000, ...(typeof source === 'string' && source ? { estimateSource: source } : {}) },
				];
			}),
		),
	};
	Object.assign(app, metadata);
	if (food.family === 'supplement') {
		app.supplementQuantity = quantity;
		app.supplementUnit = food.unit;
	}
	return { id, at, name: food.name, grams, ml, kcal, protein, carbs, fat, fibre, revision: 0, modified, app: JSON.stringify(app) };
}
