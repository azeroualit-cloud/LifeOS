const name = (catalog, id) => catalog.categories.find((c) => c.id === id)?.name;
function safe(c) {
	if (!Number.isSafeInteger(c)) throw Error('Finance overview incomplete');
	return c;
}
export function reservedCommitments(data, budget) {
	const plans = budget.planView.plans,
		adopted = plans.filter((p) => p.legacy && budget.month >= p.legacy.fromMonth);
	const adoptedFixed = new Set(adopted.filter((p) => p.legacy.type === 'recurring').map((p) => p.legacy.categoryId));
	const adoptedExtra = new Set(adopted.filter((p) => p.legacy.type === 'extra').map((p) => Number(p.legacy.sourceRow)));
	const fixed = budget.breakdown
		.filter((b) => b.kind === 'fixed' && !adoptedFixed.has(b.categoryId))
		.map((b) => {
			const settlement = budget.fixedSettlements.find((x) => x.categoryId === b.categoryId);
			return {
				name: name(data.catalog, b.categoryId),
				estimateCents: safe(b.cents),
				paidCents: safe(settlement?.paidCents ?? 0),
				remainingCents: safe(settlement ? 0 : b.cents),
			};
		});
	const extra = data.allocations
		.filter((a) => a.kind === 'expense' && a.status !== 'Annullato' && !adoptedExtra.has(Number(a.extraordinary_source_row)))
		.reduce((n, a) => safe(n + a.amount_cents), 0);
	const items = [
		...fixed,
		...(extra ? [{ name: 'Straordinarie e auto', estimateCents: extra, paidCents: 0, remainingCents: extra }] : []),
		...plans
			.filter((p) => p.fundCents || p.contributionCents > 0)
			.map((p) => ({ name: p.name, estimateCents: safe(p.contributionCents), remainingCents: safe(p.fundCents), planId: p.id })),
	];
	return { items, committedCents: items.reduce((n, r) => safe(n + r.remainingCents), 0) };
}
