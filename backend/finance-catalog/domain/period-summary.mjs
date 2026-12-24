// Averages use only closed, observed, fully classified months. Individual
// categories are averaged over their own explicit observations, never zero-filled.
export function summarizeCategoryPeriod(months, savingsIds, currentMonth, profileVerified = true) {
	const observed = months.filter((m) => m.month < currentMonth && m.observed && m.complete),
		byId = new Map();
	let normalTotal = 0;
	for (const month of observed)
		for (const category of month.categories) {
			const row = byId.get(category.id) ?? {
				id: category.id,
				name: category.name,
				totalCents: 0,
				observations: 0,
				normal: !savingsIds.has(category.id),
			};
			if (!Number.isSafeInteger(category.cents) || category.cents < 0) throw Error('Invalid period amount');
			row.totalCents += category.cents;
			row.observations++;
			if (!Number.isSafeInteger(row.totalCents)) throw Error('Unsafe period total');
			byId.set(row.id, row);
			if (row.normal) normalTotal += category.cents;
		}
	if (!Number.isSafeInteger(normalTotal)) throw Error('Unsafe period total');
	const rows = [...byId.values()]
		.map((row) => ({ ...row, averageCents: Math.round(row.totalCents / row.observations) }))
		.sort((a, b) => b.averageCents - a.averageCents || a.id.localeCompare(b.id));
	return {
		requestedMonths: months.length,
		observedMonths: observed.length,
		reference: 'closed-observed-complete',
		rows,
		normal: {
			complete: profileVerified,
			totalCents: profileVerified ? normalTotal : null,
			averageCents: profileVerified && observed.length ? Math.round(normalTotal / observed.length) : null,
			top: (profileVerified ? rows : [])
				.filter((r) => r.normal)
				.sort((a, b) => b.totalCents - a.totalCents || a.id.localeCompare(b.id))
				.slice(0, 3)
				.map((r) => ({ id: r.id, name: r.name, averageCents: Math.round(r.totalCents / observed.length) })),
		},
	};
}
