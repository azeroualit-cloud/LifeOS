import { civilDay } from '../common/civil-date.mjs';
// Same analytical solution as NativeHealthMath.forecast. Scenario only, not a
// recommended intake or certainty about individual future weight.
export function weightForecast(estimate, intake, weeks = 8) {
	if (
		!estimate ||
		!Number.isFinite(intake) ||
		intake < 800 ||
		intake > 6000 ||
		!Number.isInteger(weeks) ||
		weeks < 1 ||
		weeks > 26 ||
		!Number.isFinite(estimate.tdee) ||
		!Number.isFinite(estimate.startWeight) ||
		!Number.isFinite(estimate.energyPerKG) ||
		estimate.energyPerKG <= 0
	)
		return [];
	const start = Date.parse(civilDay(estimate.lastDate) + 'T12:00:00Z'),
		k = 22;
	return Array.from({ length: weeks * 7 + 1 }, (_, day) => ({
		day: new Date(start + day * 86400000).toISOString().slice(0, 10),
		value: estimate.startWeight + ((intake - estimate.tdee) / k) * (1 - Math.exp((-k * day) / estimate.energyPerKG)),
	})).filter((p) => p.value > 0);
}
