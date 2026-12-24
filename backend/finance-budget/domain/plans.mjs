// Pure plan calculations ported from the frozen late-Dec Worker. Canonical
// category IDs/explicit utility roles replace the legacy mutable name predicate.
const month = (value) => {
	if (typeof value !== 'string' || !/^20\d\d-(0[1-9]|1[0-2])$/.test(value)) throw Error('Invalid plan month');
	return value;
};
function addMonth(value, count) {
	month(value);
	const [year, n] = value.split('-').map(Number);
	return new Date(Date.UTC(year, n - 1 + count, 1)).toISOString().slice(0, 7);
}
function months(first, last, limit = 240) {
	month(first);
	month(last);
	if (last < first) throw Error('Invalid plan period');
	const count = (Number(last.slice(0, 4)) - Number(first.slice(0, 4))) * 12 + Number(last.slice(-2)) - Number(first.slice(-2)) + 1;
	if (count > limit) throw Error('Plan period exceeds limit');
	return Array.from({ length: count }, (_, i) => addMonth(first, i));
}
function split(total, count) {
	if (!Number.isSafeInteger(total) || total <= 0 || total > 1e8 || !Number.isInteger(count) || count < 1 || count > 240)
		throw Error('Invalid plan split');
	return Array.from({ length: count }, (_, i) => Math.floor(total / count) + (i < total % count ? 1 : 0));
}
export function contribution(plan, m) {
	month(m);
	if (['cancelled', 'pendingPayment'].includes(plan.status)) return 0;
	if (plan.kind === 'advance' && m === plan.beneficiaryMonth) return -plan.amountCents;
	if (
		m < plan.startMonth ||
		(plan.endMonth && m > plan.endMonth) ||
		(plan.stopAfter && m > plan.stopAfter) ||
		(plan.closedMonth && m > plan.closedMonth)
	)
		return 0;
	if (plan.pastSchedule && plan.pastSchedule[m] !== undefined) return Number(plan.pastSchedule[m]);
	if (plan.legacySchedule) return Number(plan.legacySchedule[m] ?? 0);
	if (['advance', 'goal', 'recovery'].includes(plan.kind)) {
		const range = months(plan.startMonth, plan.endMonth),
			i = range.indexOf(m);
		return i < 0 ? 0 : split(plan.amountCents, range.length)[i];
	}
	if (plan.kind === 'fixed') {
		const anchor = plan.intervalAnchor ?? plan.startMonth,
			delta = (Number(m.slice(0, 4)) - Number(anchor.slice(0, 4))) * 12 + Number(m.slice(-2)) - Number(anchor.slice(-2));
		let amount = plan.amountCents;
		for (const rate of plan.rateChanges ?? []) if (rate.fromMonth <= m) amount = rate.amountCents;
		return amount === 0
			? 0
			: split(amount, plan.intervalMonths)[((delta % plan.intervalMonths) + plan.intervalMonths) % plan.intervalMonths];
	}
	let rate = plan.amountCents;
	for (const change of plan.rateChanges ?? []) if (change.fromMonth <= m) rate = change.amountCents;
	return rate;
}
const posted = (p) => ['posted', 'deleting'].includes(p.status);
export function balance(state, plan, throughMonth) {
	const last = throughMonth < plan.startMonth ? null : throughMonth;
	const saved =
		(throughMonth >= plan.startMonth ? Number(plan.openingBalanceCents ?? 0) : 0) +
		(last ? months(plan.startMonth, last, 1200).reduce((n, m) => n + Math.max(0, contribution(plan, m)), 0) : 0);
	const spent = Object.values(state.payments ?? {})
		.filter((p) => p.planId === plan.id && posted(p) && p.date.slice(0, 7) <= throughMonth && p.date.slice(0, 7) >= plan.startMonth)
		.reduce((n, p) => n + p.amountCents, 0);
	return {
		contributedCents: saved,
		paidCents: spent,
		fundCents: plan.status === 'active' && !['advance', 'recovery'].includes(plan.kind) ? Math.max(0, saved - spent) : 0,
		fromGeneralSavingsCents: Math.max(0, spent - saved),
	};
}
export function isUtilityPlan(plan, utilityIds) {
	return plan.kind === 'estimated' || (['fund', 'fixed', 'goal'].includes(plan.kind) && utilityIds.has(plan.categoryId));
}
export function projectPlans(state, selectedMonth, utilityIds) {
	month(selectedMonth);
	const plans = Object.values(state.plans ?? {}).map((p) => ({
		...p,
		utilityCostFund: isUtilityPlan(p, utilityIds),
		outstandingCents: Math.max(
			0,
			p.amountCents -
				Object.values(state.payments ?? {})
					.filter((x) => x.planId === p.id && posted(x))
					.reduce((n, x) => n + x.amountCents, 0),
		),
		contributionCents: contribution(p, selectedMonth),
		...balance(state, p, selectedMonth),
	}));
	return {
		version: 2,
		month: selectedMonth,
		utilityCompetenceVersion: 1,
		adjustmentCents: -plans.filter((p) => !p.utilityCostFund).reduce((n, p) => n + p.contributionCents, 0) || 0,
		plans,
		payments: Object.values(state.payments ?? {})
			.filter((p) => p.status !== 'deleted')
			.map(({ recovery, ...p }) => p),
	};
}
