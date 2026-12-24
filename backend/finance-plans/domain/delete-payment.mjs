import { lifeosLevelEstimate95 } from '../../utilities/levelling.mjs';
export function preparePaymentDeletion(state, c, requestId, sig, today, revision) {
	const next = structuredClone(state),
		payment = Object.hasOwn(next.payments ?? {}, c.paymentId) ? next.payments[c.paymentId] : null,
		plan = Object.hasOwn(next.plans ?? {}, c.planId) ? next.plans[c.planId] : null;
	if (
		!payment ||
		!plan ||
		payment.planId !== plan.id ||
		payment.status !== 'posted' ||
		!Number.isSafeInteger(payment.movementId) ||
		payment.movementId <= 0
	)
		throw Error('Invalid posted payment');
	if (Object.values(next.payments).some((p) => p.id !== payment.id && p.status !== 'deleted' && p.movementId === payment.movementId))
		throw Error('Invalid shared payment movement');
	payment.status = 'deleted';
	payment.deletedDay = today;
	if (plan.kind === 'goal' && plan.status === 'closed') {
		plan.status = 'active';
		plan.closedMonth = null;
	}
	if (plan.kind === 'recovery') plan.status = 'cancelled';
	for (const linked of Object.values(next.plans)) if (linked.sourcePaymentId === payment.id) linked.status = 'cancelled';
	if (plan.kind === 'estimated') {
		const history = Object.values(next.payments)
			.filter((p) => p.planId === plan.id && p.status === 'posted')
			.sort((a, b) => a.date.localeCompare(b.date))
			.slice(-12);
		const rate = history.length
			? Math.max(1, Math.round(history.reduce((n, p) => n + p.amountCents, 0) / history.reduce((n, p) => n + p.competenceMonths, 0)))
			: plan.amountCents;
		const [y, m] = today.slice(0, 7).split('-').map(Number),
			fromMonth = new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 7);
		plan.rateChanges = (plan.rateChanges ?? []).filter((c) => c.fromMonth !== fromMonth);
		plan.rateChanges.push({ fromMonth, amountCents: rate });
		plan.rateChanges.sort((a, b) => a.fromMonth.localeCompare(b.fromMonth));
	}
	lifeosLevelEstimate95(next, plan, today);
	next.commands[requestId] = { signature: sig, revision: revision + 1, result: { planId: plan.id, paymentId: payment.id } };
	return { next, payment };
}
