// Legacy utilityEstimates/rentEstimate semantics on stable category identity.
export function effectiveFixedEstimates({
	fixed,
	roles,
	month,
	todayDay,
	movements,
	utilityContext,
	utilitySettings = [],
	rentSplits = [],
	fixedChanges = [],
}) {
	const configs = new Map(utilitySettings.map((c) => [c.categoryId, c])),
		splits = new Map(rentSplits.map((s) => [s.categoryId, s])),
		billById = new Map((utilityContext?.bills ?? []).map((b) => [b.movementId, b]));
	const manualById = new Map();
	for (const change of fixedChanges.filter((c) => c.month <= month).sort((a, b) => a.month.localeCompare(b.month)))
		manualById.set(change.categoryId, change);
	const rows = new Map(fixed.map((r) => [r.categoryId, r]));
	for (const [categoryId, change] of manualById)
		if (!rows.has(categoryId)) rows.set(categoryId, { categoryId, estimateCents: change.cents });
	return [...rows.values()].map((r) => {
		const explicit = manualById.get(r.categoryId);
		let estimate = explicit?.cents ?? r.estimateCents;
		const split = splits.get(r.categoryId);
		if (!explicit && split && month >= split.fromMonth && estimate === split.sourceCents) estimate = split.rentCents;
		if (!roles.utility.has(r.categoryId)) return { ...r, estimateCents: estimate };
		const config = configs.get(r.categoryId) ?? {},
			changes = [...(config.changes ?? []), ...fixedChanges.filter((c) => c.categoryId === r.categoryId)]
				.filter((c) => c.month <= month)
				.sort((a, b) => a.month.localeCompare(b.month)),
			manual = changes.at(-1),
			fallback = manual?.cents ?? config.baseCents ?? estimate;
		const history = config.manualOnly
			? []
			: movements
					.filter(
						(m) =>
							m.categoryId === r.categoryId &&
							m.type === 'Spesa' &&
							m.status === 'Eseguito' &&
							m.amountCents < 0 &&
							['Trade Republic', 'Revolut'].includes(m.account) &&
							m.date <= todayDay &&
							m.date.slice(0, 7) < month &&
							(!manual || m.date.slice(0, 7) >= manual.month),
					)
					.sort((a, b) => b.date.localeCompare(a.date) || b.row - a.row)
					.slice(0, 3);
		const count = history.reduce((n, m) => n + (billById.get(m.row)?.period?.count ?? Math.max(1, m.competenceMonths || 1)), 0);
		return { ...r, estimateCents: history.length ? Math.round(history.reduce((n, m) => n - m.amountCents, 0) / count) : fallback };
	});
}
