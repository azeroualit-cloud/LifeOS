// Port of the verified legacy trend threshold, now keyed by stable category ID.
export function previousMonth(month, distance = 1) {
	const [year, number] = month.split('-').map(Number);
	return new Date(Date.UTC(year, number - 1 - distance, 1)).toISOString().slice(0, 7);
}
export function focusTrends(months, selected, currentMonth) {
	const history = new Map(
		months.filter((m) => m.complete && m.observed).map((m) => [m.month, new Map(m.categories.map((c) => [c.id, c]))]),
	);
	const closed = selected < currentMonth ? selected : previousMonth(currentMonth),
		current = history.get(closed);
	if (!current) return { reference: null, focused: [] };
	const compared = [];
	for (const c of current.values()) {
		const observations = [];
		for (let distance = 1; distance <= 3; distance++) {
			const prior = history.get(previousMonth(closed, distance))?.get(c.id);
			if (!prior) break;
			observations.push(prior.cents);
		}
		if (observations.length < 2) continue;
		const average = observations.reduce((sum, n) => sum + n, 0) / observations.length,
			delta = Math.round(c.cents - average),
			abs = Math.abs(delta);
		if (abs >= 3500 && (abs >= 10000 || average === 0 || abs >= average * 0.2))
			compared.push({
				id: c.id,
				name: c.name,
				actualCents: c.cents,
				averageCents: Math.round(average),
				deltaCents: delta,
				observations: observations.length,
			});
	}
	return {
		reference: closed,
		focused: compared.sort((a, b) => Math.abs(b.deltaCents) - Math.abs(a.deltaCents) || a.name.localeCompare(b.name, 'it')).slice(0, 3),
	};
}
export function currentRomeMonth(now = new Date()) {
	const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Rome', year: 'numeric', month: '2-digit' }).formatToParts(now);
	return parts.find((p) => p.type === 'year').value + '-' + parts.find((p) => p.type === 'month').value;
}
