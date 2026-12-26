import { romeDay } from '../../common/civil-date.mjs';
// Port of the verified legacy trend threshold, now keyed by stable category ID.
export function previousMonth(month, distance = 1) {
	const [year, number] = month.split('-').map(Number);
	return new Date(Date.UTC(year, number - 1 - distance, 1)).toISOString().slice(0, 7);
}
export function observedCategoryHistory(months) {
	return new Map(months.filter((m) => m.complete && m.observed).map((m) => [m.month, new Map(m.categories.map((c) => [c.id, c]))]));
}
export function categoryTrend(history, month, categoryId) {
	const current = history.get(month)?.get(categoryId);
	const baselineMonths = [];
	const observations = [];
	for (let distance = 1; distance <= 3; distance++) {
		const previous = previousMonth(month, distance);
		const prior = history.get(previous)?.get(categoryId);
		if (!prior) break;
		baselineMonths.push(previous);
		observations.push(prior.cents);
	}
	if (!current || observations.length < 2) return null;
	const average = observations.reduce((sum, n) => sum + n, 0) / observations.length;
	return { actual: current.cents, average, delta: current.cents - average, baselineMonths };
}
export function focusTrends(months, selected, currentMonth) {
	const history = observedCategoryHistory(months);
	const closed = selected < currentMonth ? selected : previousMonth(currentMonth),
		current = history.get(closed);
	if (!current) return { reference: null, focused: [] };
	const compared = [];
	for (const c of current.values()) {
		const trend = categoryTrend(history, closed, c.id);
		if (!trend) continue;
		const { average, baselineMonths } = trend,
			delta = Math.round(trend.delta),
			abs = Math.abs(delta);
		if (abs >= 3500 && (abs >= 10000 || average === 0 || abs >= average * 0.2))
			compared.push({
				id: c.id,
				name: c.name,
				actualCents: c.cents,
				averageCents: Math.round(average),
				deltaCents: delta,
				observations: baselineMonths.length,
			});
	}
	return {
		reference: closed,
		focused: compared.sort((a, b) => Math.abs(b.deltaCents) - Math.abs(a.deltaCents) || a.name.localeCompare(b.name, 'it')).slice(0, 3),
	};
}
export const currentRomeMonth = (now = new Date()) => romeDay(now).slice(0, 7);
