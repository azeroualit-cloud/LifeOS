// A local draft, deliberately not the v2 notification schema. Each numeric
// comparison uses fixed precision (cents or hundredths of a percentage point).
export const variables = Object.freeze({
	expense: { label: 'Spesa eseguita per categoria', unit: '€', periods: ['day', 'month', 'closed-month'], signed: false, category: true },
	budget: { label: 'Budget residuo', unit: '€', periods: ['month'], signed: true },
	magnesium: { label: 'Magnesio, percentuale del riferimento', unit: '%', periods: ['day'], signed: false },
	potassium: { label: 'Potassio, percentuale del riferimento', unit: '%', periods: ['day'], signed: false },
	protein: { label: 'Proteine, percentuale del riferimento', unit: '%', periods: ['day'], signed: false },
});
export const periods = Object.freeze({ day: 'Giorno civile selezionato', month: 'Mese corrente', 'closed-month': 'Ultimo mese concluso' });
export const comparisons = Object.freeze({ gt: 'Maggiore di', lt: 'Minore di', gte: 'Maggiore o uguale a', lte: 'Minore o uguale a' });
export function parseNumber(value, variable) {
	if (typeof value !== 'string' && typeof value !== 'number') return undefined;
	const text = String(value).trim();
	if (text === '') return null;
	if (!Object.hasOwn(variables, variable) || !/^[-+]?\d+(?:[.,]\d{1,2})?$/.test(text)) return undefined;
	const negative = text.startsWith('-'),
		parts = text.replace(/^[-+]/, '').split(/[.,]/);
	const scaled = (Number(parts[0]) * 100 + Number((parts[1] || '').padEnd(2, '0'))) * (negative ? -1 : 1);
	if (!Number.isSafeInteger(scaled) || (!variables[variable].signed && scaled < 0)) return undefined;
	return scaled;
}
function conditionResult(condition) {
	if (!condition || !Object.hasOwn(variables, condition.variable) || !Object.hasOwn(comparisons, condition.comparison)) return 'invalid';
	const meta = variables[condition.variable];
	if (
		!meta.periods.includes(condition.period) ||
		(meta.category && (typeof condition.category !== 'string' || !condition.category.trim() || condition.category.length > 100))
	)
		return 'invalid';
	const limit = parseNumber(condition.threshold, condition.variable),
		value = parseNumber(condition.sample, condition.variable);
	if (limit == null || value === undefined) return 'invalid';
	if (value === null) return 'unknown';
	const matched =
		condition.comparison === 'gt'
			? value > limit
			: condition.comparison === 'lt'
				? value < limit
				: condition.comparison === 'gte'
					? value >= limit
					: value <= limit;
	return matched ? 'match' : 'no-match';
}
export function evaluateDraft(draft) {
	if (
		!draft ||
		!['all', 'any'].includes(draft.operator) ||
		!Array.isArray(draft.conditions) ||
		!draft.conditions.length ||
		draft.conditions.length > 3
	)
		return { result: 'invalid', conditions: [] };
	const conditions = draft.conditions.map(conditionResult);
	if (conditions.includes('invalid')) return { result: 'invalid', conditions };
	const all = draft.operator === 'all';
	const result = conditions.includes(all ? 'no-match' : 'match')
		? all
			? 'no-match'
			: 'match'
		: conditions.includes('unknown')
			? 'unknown'
			: all
				? 'match'
				: 'no-match';
	return { result, conditions };
}
