// Shared rules from the native nutrition goal DTO. Missing observations are never zero.
export const record = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const finite = (v, min = 0, max = Number.MAX_SAFE_INTEGER) => typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max;
const fields = ['calorieMode', 'fixedCalories', 'adjustment', 'proteinUnit', 'protein', 'fatUnit', 'fat'];
export const completeRule = (v) => fields.every((k) => Object.hasOwn(v, k));
export function validateGoalDoc(doc) {
	if (!record(doc) || JSON.stringify(doc).length > 64000) throw Error('Invalid goals document');
	const enums = { calorieMode: ['fixed', 'tdee'], proteinUnit: ['grams', 'perKG'], fatUnit: ['grams', 'perKG'] };
	for (const [k, allowed] of Object.entries(enums)) if (k in doc && !allowed.includes(doc[k])) throw Error('Invalid goals mode');
	const limits = { fixedCalories: [800, 6000], adjustment: [-1500, 1500], protein: [0, 2000], fat: [0, 2000], fibre: [0.001, 1000] };
	for (const [k, [min, max]] of Object.entries(limits)) if (k in doc && !finite(doc[k], min, max)) throw Error('Invalid goals value');
	if ('micro' in doc && (!record(doc.micro) || Object.values(doc.micro).some((v) => !finite(v, 0.000001))))
		throw Error('Invalid micronutrient goals');
	return doc;
}
export function validateTargetDoc(doc) {
	if (
		!record(doc) ||
		JSON.stringify(doc).length > 64000 ||
		!finite(doc.calories, 800, 6000) ||
		!['protein', 'carbohydrate', 'fat'].every((k) => finite(doc[k], 0, 2000))
	)
		throw Error('Invalid nutrition targets');
	for (const k of ['tdee', 'weight']) if (k in doc && !finite(doc[k], 0.001)) throw Error('Invalid nutrition context');
	return doc;
}
export function resolveRule(goals, context = {}) {
	if (!completeRule(goals)) return null;
	const kcal = goals.calorieMode === 'fixed' ? goals.fixedCalories : finite(context.tdee, 0.001) ? context.tdee + goals.adjustment : null;
	const grams = (v, unit) => (unit === 'grams' ? v : finite(context.weight, 0.001) ? v * context.weight : null);
	const protein = grams(goals.protein, goals.proteinUnit),
		fat = grams(goals.fat, goals.fatUnit);
	if (!finite(kcal, 800, 6000) || !finite(protein) || !finite(fat)) return null;
	return {
		calories: Math.round(kcal),
		protein: Math.round(protein),
		carbohydrate: Math.round(Math.max(0, (kcal - protein * 4 - fat * 9) / 4)),
		fat: Math.round(fat),
	};
}
export function matchesTarget(goals, targets) {
	if (!completeRule(goals)) return true;
	const rule = resolveRule(goals, targets);
	if (!rule) return false;
	const dynamic = goals.calorieMode === 'tdee' || goals.proteinUnit === 'perKG' || goals.fatUnit === 'perKG';
	// Native publishes weight at 0.1kg and TDEE rounded; allow only their bounded rounding difference.
	const tolerance = {
		calories: goals.calorieMode === 'tdee' ? 1 : 0,
		protein: goals.proteinUnit === 'perKG' ? Math.ceil(goals.protein * 0.05 + 0.5) : 0,
		fat: goals.fatUnit === 'perKG' ? Math.ceil(goals.fat * 0.05 + 0.5) : 0,
	};
	tolerance.carbohydrate = dynamic ? Math.ceil((tolerance.calories + tolerance.protein * 4 + tolerance.fat * 9) / 4) : 0;
	return Object.keys(rule).every((k) => Math.abs(rule[k] - targets[k]) <= tolerance[k]);
}
export function effectiveTargets(goals, targets) {
	if (!completeRule(goals)) return targets;
	const staticRule = goals.calorieMode === 'fixed' && goals.proteinUnit === 'grams' && goals.fatUnit === 'grams';
	if (staticRule) return resolveRule(goals) ?? {};
	if (!matchesTarget(goals, targets)) return {};
	return targets;
}
