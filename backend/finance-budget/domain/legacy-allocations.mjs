function index(month) {
	const [y, m] = month.split('-').map(Number);
	return y * 12 + m - 1;
}
function monthAt(i) {
	return `${Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, '0')}`;
}
// Implements the legacy annual allocation rule without generating rows during GET.
export function projectLegacyAllocations(month, extras, cycles, existing) {
	const result = [...existing],
		target = index(month),
		year = Number(month.slice(0, 4));
	for (const extra of extras) {
		if (extra.repeat_rule !== 'Annuale' || extra.status === 'Annullato') continue;
		const start = index(extra.start_month.slice(0, 7)),
			originalYear = Math.floor(start / 12);
		for (const y of [year - 1, year]) {
			if (y < originalYear) continue;
			const shifted = start + 12 * (y - originalYear),
				offset = target - shifted;
			if (offset < 0 || offset >= 12) continue;
			const startMonth = monthAt(shifted),
				matches = cycles.filter((c) => c.extraordinary_source_row === extra.source_row && c.start_month === startMonth);
			if (matches.length > 1) throw Error('Ambiguous annual cycle');
			const cycle = matches[0];
			if (cycle && result.some((a) => a.cycle_id === cycle.id && a.month === month)) continue;
			const total = cycle ? cycle.total_cents : Math.round(extra.total * 100);
			if (!Number.isSafeInteger(total) || total < 0) throw Error('Invalid annual amount');
			result.push({
				cycle_id: cycle?.id ?? null,
				month,
				amount_cents: Math.floor(total / 12) + (offset < total % 12 ? 1 : 0),
				kind: cycle?.kind ?? 'expense',
				status: cycle?.status ?? 'Programmato',
				extraordinary_source_row: extra.source_row,
				name: extra.name,
				projected: !cycle,
			});
		}
	}
	return result;
}
