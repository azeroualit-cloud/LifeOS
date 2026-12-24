import { civilDay } from '../common/civil-date.mjs';
const index = (d) => Date.parse(civilDay(d) + 'T12:00:00Z') / 86400000;
const pos = (v) => typeof v === 'number' && Number.isFinite(v) && v > 0;
const nonnegative = (v) => typeof v === 'number' && Number.isFinite(v) && v >= 0;
const average = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
const median = (xs) => {
	const a = xs.slice().sort((x, y) => x - y),
		n = a.length,
		h = Math.floor(n / 2);
	return n % 2 ? a[h] : (a[h - 1] + a[h]) / 2;
};
const clamp = (v, min, max) => Math.min(max, Math.max(min, v));
export const defaultTdeeCriteria = Object.freeze({ days: 14, energyPerKG: 7700, maxMissingPercent: 10, slope: 'median' });
function criteriaFor(v) {
	const c = { ...defaultTdeeCriteria, ...v };
	return {
		days: clamp(Number.isInteger(c.days) ? c.days : 14, 7, 28),
		energyPerKG: clamp(Number.isFinite(c.energyPerKG) ? c.energyPerKG : 7700, 7000, 8500),
		maxMissingPercent: clamp(Number.isInteger(c.maxMissingPercent) ? c.maxMissingPercent : 10, 0, 30),
		slope: c.slope === 'regression' ? 'regression' : 'median',
	};
}
export function trendWeight(days) {
	let value = null,
		previous = null;
	return days
		.filter((d) => pos(d.weight))
		.sort((a, b) => a.day.localeCompare(b.day))
		.map((d) => {
			const i = index(d.day);
			value = value === null ? d.weight : value + (d.weight - value) * (1 - 0.9 ** Math.max(1, i - previous));
			previous = i;
			return { day: d.day, value };
		});
}
function leastSquares(x, y) {
	const mx = average(x),
		my = average(y),
		den = x.reduce((s, v) => s + (v - mx) ** 2, 0);
	return den > 0 ? x.reduce((s, v, i) => s + (v - mx) * (y[i] - my), 0) / den : null;
}
// NativeHealthMath (IPA112) energy-balance estimate from matching intake and
// raw weigh-ins. An historical model, not measured metabolism. Missing calorie
// days use the observed mean only inside the explicit coverage tolerance.
export function estimateTdee(days, today, criteria = defaultTdeeCriteria) {
	const c = criteriaFor(criteria),
		end = index(today),
		lastWeight = days
			.filter((d) => index(d.day) <= end && pos(d.weight))
			.sort((a, b) => a.day.localeCompare(b.day))
			.at(-1);
	if (!lastWeight) return null;
	const last = index(lastWeight.day),
		history = days.filter((d) => index(d.day) >= last - c.days && index(d.day) <= last).sort((a, b) => a.day.localeCompare(b.day));
	if (new Set(history.map((d) => d.day)).size !== history.length) return null;
	const weights = history.filter((d) => pos(d.weight)),
		first = weights[0],
		lastRow = weights.at(-1),
		start = index(first.day),
		span = index(lastRow.day) - start;
	if (span <= 0) return null;
	const food = history.filter((d) => index(d.day) >= start && index(d.day) < last),
		logged = food.filter((d) => pos(d.calories)),
		missing = span - logged.length;
	if (missing < 0 || missing / span > c.maxMissingPercent / 100 + 1e-9 || !logged.length) return null;
	const calibrationIntake = average(logged.map((d) => d.calories)),
		byOffset = new Map(logged.map((d) => [index(d.day) - start, d.calories])),
		cumulative = [0],
		missingPrefix = [0];
	for (let i = 0; i < span; i++) {
		cumulative.push(cumulative.at(-1) + (byOffset.get(i) ?? calibrationIntake));
		missingPrefix.push(missingPrefix.at(-1) + (byOffset.has(i) ? 0 : 1));
	}
	const offsets = weights.map((d) => index(d.day) - start),
		adjusted = weights.map((d, i) => cumulative[offsets[i]] - c.energyPerKG * (d.weight - first.weight));
	const slopes = [],
		lower = [],
		upper = [];
	for (let j = 1; j < weights.length; j++)
		for (let i = 0; i < j; i++) {
			const interval = offsets[j] - offsets[i];
			if (interval <= 0) continue;
			const value = (adjusted[j] - adjusted[i]) / interval,
				gapImpact = (500 * (missingPrefix[offsets[j]] - missingPrefix[offsets[i]])) / interval;
			slopes.push(value);
			lower.push(value - gapImpact);
			upper.push(value + gapImpact);
		}
	if (!slopes.length) return null;
	const tdee = c.slope === 'regression' ? leastSquares(offsets, adjusted) : median(slopes);
	if (!Number.isFinite(tdee) || tdee < 800 || tdee > 6000) return null;
	const recent = average(
		days.filter((d) => index(d.day) >= end - 7 && index(d.day) < end && nonnegative(d.calories)).map((d) => d.calories),
	);
	return {
		tdee,
		averageIntake: recent ?? calibrationIntake,
		startWeight: trendWeight(weights).at(-1).value,
		lastDate: lastRow.day,
		firstDate: first.day,
		days: span,
		weighIns: weights.length,
		loggedDays: logged.length,
		imputedDays: missing,
		scenarioUsesCalibrationIntake: recent === null,
		calibrationIntake,
		missingDaySensitivity: c.slope === 'median' ? Math.max(tdee - median(lower), median(upper) - tdee) : (500 * missing) / span,
		energyPerKG: c.energyPerKG,
		weightChange: lastRow.weight - first.weight,
		criteria: c,
	};
}
