const safe = (n) => {
	if (!Number.isSafeInteger(n)) throw Error('Invalid forecast cents');
	return n;
};
const monthAfter = (month, offset) => {
	const [year, part] = month.split('-').map(Number);
	const index = year * 12 + part - 1 + offset;
	return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, '0')}`;
};
const median = (values) => {
	const ordered = values.slice().sort((a, b) => a - b),
		mid = Math.floor(ordered.length / 2);
	return ordered.length % 2 ? ordered[mid] : Math.round((ordered[mid - 1] + ordered[mid]) / 2);
};
// A conditional cash scenario, not a probability or a guaranteed return. Never
// promote data absence to zero. Monthly ordinary savings excludes extraordinary
// payments and seasonal bonus assumptions, which are represented separately.
export function forecastScenario({ startingCents, today, settings, history, payments, scheduleComplete }) {
	const current = today.slice(0, 7),
		months = Array.from({ length: settings.horizon }, (_, i) => monthAfter(current, i + 1));
	const reasons = [];
	if (startingCents === null || !Number.isSafeInteger(startingCents)) reasons.push('balance');
	if (!scheduleComplete) reasons.push('schedule');
	if (settings.b13 && settings.a13 === null && months.some((m) => m.endsWith('-12'))) reasons.push('bonus13');
	if (settings.b14 && settings.a14 === null && months.some((m) => m.endsWith('-06'))) reasons.push('bonus14');
	const samples = history
		.filter(
			(x) =>
				x.observed === true &&
				Number.isFinite(x.ordinaryNet) &&
				x.month < current &&
				(!settings.from || x.month >= settings.from) &&
				!['06', '07', '12'].includes(x.month.slice(5, 7)),
		)
		.map((x) => safe(Math.round(x.ordinaryNet * 100)));
	const basis = settings.saving === null ? 'observed-median' : 'manual';
	const savingCents = basis === 'manual' ? safe(Math.round(settings.saving * 100)) : samples.length >= 2 ? median(samples) : null;
	if (savingCents === null) reasons.push('history');
	const meta = { basis, sampleCount: samples.length, savingCents, startingCents, day: today };
	if (reasons.length) return { ...meta, status: 'unavailable', reasons, points: [] };
	const byMonth = new Map();
	for (const payment of payments) {
		if (!Number.isSafeInteger(payment.cents) || payment.cents < 0) throw Error('Invalid forecast payment');
		byMonth.set(payment.month, safe((byMonth.get(payment.month) ?? 0) + payment.cents));
	}
	let balanceCents = startingCents;
	const points = months.map((month) => {
		const bonusCents =
			month.endsWith('-12') && settings.b13
				? safe(settings.a13 * 100)
				: month.endsWith('-06') && settings.b14
					? safe(settings.a14 * 100)
					: 0;
		const paymentCents = byMonth.get(month) ?? 0;
		balanceCents = safe(balanceCents + savingCents + bonusCents - paymentCents);
		return { month, balanceCents, savingCents, bonusCents, paymentCents };
	});
	return { ...meta, status: 'available', reasons, points };
}
