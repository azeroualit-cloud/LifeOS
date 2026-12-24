import { monthBefore, money } from './analytics-balances.mjs';
import { isUtilityPlan } from '../finance-budget/domain/plans.mjs';
const sum = (a, b) => {
	const n = a + b;
	if (!Number.isSafeInteger(n)) throw Error('Invalid history amount');
	return n;
};
// Only cash outflows that are explicitly non-ordinary. One movement may have
// both an old cycle link and an adopted canonical payment: never add back twice.
export function scenarioHistory(data, today) {
	const legacy = new Map(),
		canonical = new Map(),
		expenses = new Set(data.overview.cycles.filter((c) => c.kind === 'expense').map((c) => c.id));
	const credit = (map, row, cents) => {
		if (!Number.isSafeInteger(cents) || cents < 0) throw Error('Invalid history payment');
		map.set(Number(row), sum(map.get(Number(row)) ?? 0, cents));
	};
	for (const l of data.overview.links)
		if (l.role === 'payment' && expenses.has(l.cycle_id)) credit(legacy, l.movement_source_row, l.attributed_cents);
	for (const p of Object.values(data.planState.payments ?? {})) {
		const plan = data.planState.plans?.[p.planId];
		if (
			p.status === 'posted' &&
			p.movementId &&
			plan &&
			!isUtilityPlan(plan, data.roles.utility) &&
			(['goal', 'fund', 'recovery'].includes(plan.kind) || (plan.kind === 'fixed' && plan.intervalMonths > 1))
		)
			credit(canonical, p.movementId, p.amountCents);
	}
	return Array.from({ length: 6 }, (_, i) => {
		const month = monthBefore(today.slice(0, 7), 6 - i),
			rows = data.movements.filter((r) => r.account === 'Trade Republic' && r.status === 'Eseguito' && r.date.slice(0, 7) === month);
		let net = 0,
			extra = 0;
		for (const r of rows) {
			net = sum(net, r.amountCents);
			if (r.amountCents < 0) extra = sum(extra, Math.min(-r.amountCents, Math.max(legacy.get(r.row) ?? 0, canonical.get(r.row) ?? 0)));
		}
		return { month, observed: rows.length > 0, ordinaryNet: money(sum(net, extra)), extraPaid: money(extra) };
	});
}
