// Additive display contract for the budget already calculated in monthly.mjs.
// This projection never classifies movements, recalculates salary, or invents a category.
function exactSum(rows) {
	let sum = 0;
	for (const row of rows) {
		if (!row || !Number.isSafeInteger(row.cents) || !Number.isSafeInteger(sum + row.cents)) return null;
		sum += row.cents;
	}
	return sum;
}

export function projectSalaryAllocation(budget, spendingBreakdown, asOfDay) {
	if (
		!Array.isArray(spendingBreakdown) ||
		!Array.isArray(budget.breakdown) ||
		!Number.isSafeInteger(budget.spentCents) ||
		!Number.isSafeInteger(budget.committedCents) ||
		exactSum(spendingBreakdown) !== budget.spentCents ||
		exactSum(budget.breakdown) !== budget.committedCents
	) return null;
	if (
		budget.complete &&
		(!Number.isSafeInteger(budget.salaryCents) ||
			!Number.isSafeInteger(budget.remainingCents) ||
			budget.salaryCents - budget.committedCents - budget.spentCents !== budget.remainingCents)
	) return null;
	if (!budget.complete && budget.remainingCents !== null) return null;
	const categories = new Map(budget.catalog.categories.map((row) => [row.id, row])),
		groups = new Map(budget.catalog.groups.map((row) => [row.id, row])),
		plans = new Map(budget.planView.plans.map((row) => [row.id, row]));
	const identity = (categoryId) => {
		const category = categories.get(categoryId), group = groups.get(category?.groupId);
		return {
			categoryId: categoryId ?? null,
			categoryName: category?.name ?? null,
			groupId: category?.groupId ?? null,
			groupName: group?.name ?? null,
		};
	};
	return {
		version: 1,
		month: budget.month,
		asOfDay,
		revision: budget.revision,
		profileRevision: budget.profileRevision,
		complete: budget.complete,
		salaryCents: budget.salaryCents,
		salaryWindow: budget.salaryWindow,
		committedCents: budget.committedCents,
		spentCents: budget.spentCents,
		remainingCents: budget.remainingCents,
		unknownCount: budget.unknownCount,
		unknownCents: budget.unknownCents,
		coverage: budget.coverage,
		commitments: budget.breakdown.map((row) => ({
			...row,
			...identity(row.categoryId),
			...(row.planId ? { planKind: plans.get(row.planId)?.kind ?? null } : {}),
		})),
		spending: spendingBreakdown.map((row) => ({ ...row, ...identity(row.categoryId) })),
	};
}
