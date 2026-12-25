import { civilDay } from '../../common/civil-date.mjs';
import { balance } from '../../finance-budget/domain/plans.mjs';
import { lifeosLevelEstimate95 } from '../../utilities/levelling.mjs';
import { utilityPeriod } from '../../utilities/competence.mjs';
const month = (value) => typeof value === 'string' && /^20\d\d-(0[1-9]|1[0-2])$/.test(value);
export function cycleKey(plan, cycle) {
	if (plan.kind !== 'fixed' || plan.intervalMonths === 1) return cycle;
	const anchor = plan.intervalAnchor ?? plan.startMonth,
		[y, n] = anchor.split('-').map(Number),
		[cy, cn] = cycle.split('-').map(Number),
		delta = (cy - y) * 12 + cn - n;
	return new Date(Date.UTC(y, n - 1 + Math.floor(delta / plan.intervalMonths) * plan.intervalMonths, 1)).toISOString().slice(0, 7);
}
function sortMonths(values) {
	if (values == null) return null;
	if (
		!Array.isArray(values) ||
		!values.length ||
		values.length > 12 ||
		new Set(values).size !== values.length ||
		values.some((m) => !month(m))
	)
		throw Error('Invalid budget months');
	return [...values].sort();
}
export function normalizePay(c) {
	const keys = [
		'type',
		'planId',
		'amountCents',
		'date',
		'cycleMonth',
		'competenceMonths',
		'expectedAvailableCents',
		'originalName',
		'originalNote',
		'originalIncludedInSnapshot',
		'competenceStartMonth',
		'competenceEndMonth',
		'utilitySavingsCents',
		'billBudgetMonths',
		'recoveryMonths',
		'recoveryAmountCents',
		'recoverDifference',
		'recoveryStartMonth',
		'recoveryEndMonth',
	];
	if (Object.keys(c).some((k) => !keys.includes(k))) throw Error('Invalid or unsupported plan payment fields');
	if (typeof c.planId !== 'string' || !Number.isSafeInteger(c.amountCents) || c.amountCents <= 0 || c.amountCents > 1e8)
		throw Error('Invalid plan payment');
	civilDay(c.date);
	let period;
	try {
		period = utilityPeriod(c);
	} catch {
		throw Error('Invalid utility period');
	}
	const cycle = c.cycleMonth ?? c.date.slice(0, 7),
		covered = period?.count ?? c.competenceMonths ?? 1;
	if (
		!month(cycle) ||
		!Number.isInteger(covered) ||
		covered < 1 ||
		covered > 12 ||
		(c.expectedAvailableCents !== undefined && (!Number.isSafeInteger(c.expectedAvailableCents) || c.expectedAvailableCents < 0))
	)
		throw Error('Invalid payment period');
	const utilitySavings = c.utilitySavingsCents ?? 0,
		billMonths = sortMonths(c.billBudgetMonths),
		recoveryMonths = sortMonths(c.recoveryMonths);
	if (
		!Number.isSafeInteger(utilitySavings) ||
		utilitySavings < 0 ||
		(!period && (utilitySavings !== 0 || billMonths)) ||
		(period && (recoveryMonths || c.recoveryAmountCents !== undefined))
	)
		throw Error('Invalid payment distribution');
	if (recoveryMonths && (!Number.isSafeInteger(c.recoveryAmountCents) || c.recoveryAmountCents <= 0))
		throw Error('Invalid recovery amount');
	if (!recoveryMonths && c.recoveryAmountCents !== undefined) throw Error('Invalid recovery period');
	if (c.recoverDifference && (!month(c.recoveryStartMonth) || !month(c.recoveryEndMonth) || c.recoveryEndMonth < c.recoveryStartMonth))
		throw Error('Invalid difference recovery period');
	return {
		type: 'pay',
		planId: c.planId,
		amountCents: c.amountCents,
		date: c.date,
		cycleMonth: cycle,
		competenceMonths: covered,
		expectedAvailableCents: c.expectedAvailableCents,
		originalName: c.originalName,
		originalNote: c.originalNote,
		originalIncludedInSnapshot: c.originalIncludedInSnapshot === true,
		utilityPeriod: period,
		utilitySavingsCents: utilitySavings,
		billBudgetMonths: billMonths,
		recoveryMonths,
		recoveryAmountCents: c.recoveryAmountCents,
		recoverDifference: c.recoverDifference === true,
		recoveryStartMonth: c.recoveryStartMonth,
		recoveryEndMonth: c.recoveryEndMonth,
	};
}
export function availablePlanFunds(state, plan, month) {
	return Math.max(
		0,
		balance(state, plan, month).fundCents -
			Object.values(state.payments ?? {})
				.filter((p) => p.planId === plan.id && p.status === 'pending' && p.date.slice(0, 7) <= month)
				.reduce((n, p) => n + p.amountCents, 0),
	);
}

// An uncommitted quote has no request ID; validate deterministic fixed/goal settlements,
// while fund and utility payment identities are checked at the actual write.
export function paymentQuoteTerms(state, command, today, utilityPlan, requestId = null) {
	const plan = Object.hasOwn(state.plans ?? {}, command.planId) ? state.plans[command.planId] : null;
	if (!plan || plan.status !== 'active' || ['advance', 'recovery'].includes(plan.kind)) throw Error('Invalid payable plan');
	if (command.date > today || command.cycleMonth > today.slice(0, 7)) throw Error('Invalid future payment');
	if (command.utilityPeriod && !utilityPlan) throw Error('Invalid utility plan');
	if (['fixed', 'estimated'].includes(plan.kind) && command.cycleMonth < plan.startMonth && !(command.utilityPeriod && utilityPlan))
		throw Error('Invalid payment before plan start');
	const available = availablePlanFunds(state, plan, command.date.slice(0, 7));
	if (command.expectedAvailableCents !== undefined && command.expectedAvailableCents !== available)
		throw Error('Invalid stale plan balance quote');
	const settlement =
		plan.kind === 'goal'
			? 'once'
			: command.utilityPeriod && utilityPlan
				? requestId
				: ['fixed', 'estimated'].includes(plan.kind)
					? cycleKey(plan, command.cycleMonth)
					: requestId;
	if (
		settlement !== null &&
		Object.values(state.payments ?? {}).some((p) => p.planId === plan.id && p.status !== 'deleted' && p.settlementKey === settlement)
	)
		throw Error('Duplicate payment already registered');
	const covered = Math.min(command.amountCents, available),
		uncovered = command.amountCents - covered,
		firstOpen = today.slice(0, 7) > command.date.slice(0, 7) ? today.slice(0, 7) : command.date.slice(0, 7);
	if (
		command.utilitySavingsCents > uncovered ||
		command.billBudgetMonths?.some((m) => m < firstOpen) ||
		command.recoveryMonths?.some((m) => m < firstOpen) ||
		command.recoveryAmountCents > uncovered
	)
		throw Error('Invalid budget distribution');
	return { plan, available, settlement, covered, uncovered, firstOpen };
}

// Payment reservation and final state are built in memory; cash and movementId
// are committed together with the plan state by the repository.
export function preparePayment(state, command, requestId, sig, today, planRevision, utilityPlan = false) {
	const next = structuredClone(state);
	next.payments ??= {};
	next.commands ??= {};
	const { plan, settlement, covered, firstOpen } = paymentQuoteTerms(next, command, today, utilityPlan, requestId);
	let recovery = null;
	if (command.recoverDifference) {
		const excess =
			command.amountCents +
			Object.values(next.payments)
				.filter((p) => p.planId === plan.id && p.status === 'posted')
				.reduce((n, p) => n + p.amountCents, 0) -
			plan.amountCents;
		if (plan.kind !== 'goal' || excess <= 0 || command.recoveryStartMonth < today.slice(0, 7))
			throw Error('Invalid goal difference recovery');
		recovery = {
			id: requestId + '-difference',
			name: ('Recupero eccedenza · ' + plan.name).slice(0, 120),
			category: plan.category,
			categoryId: plan.categoryId,
			kind: 'recovery',
			amountCents: excess,
			startMonth: command.recoveryStartMonth,
			endMonth: command.recoveryEndMonth,
			intervalMonths: 1,
			createdDay: today,
			status: 'active',
			stopAfter: null,
			closedMonth: null,
			rateChanges: [],
			sourcePaymentId: requestId,
		};
		next.plans[recovery.id] = recovery;
	}
	next.payments[requestId] = {
		id: requestId,
		planId: plan.id,
		settlementKey: settlement,
		status: 'posted',
		movementId: null,
		amountCents: command.amountCents,
		date: command.date,
		cycleMonth: command.cycleMonth,
		competenceMonths: command.competenceMonths,
		utilityPeriod: command.utilityPeriod,
		recovery,
		requestId,
		existingMovementId: null,
		cashIncludedInSnapshot: command.originalIncludedInSnapshot,
		cashNote: String(command.originalNote ?? '').slice(0, 200),
		cashName: command.originalName ? String(command.originalName).trim().slice(0, 120) : null,
		...(command.utilityPeriod
			? {
					billRule: 2,
					coveredCents: covered,
					utilitySavingsCents: command.utilitySavingsCents,
					billBudgetMonths: command.billBudgetMonths ?? [firstOpen],
				}
			: {}),
	};
	if (plan.kind === 'goal') {
		plan.status = 'closed';
		plan.closedMonth = today.slice(0, 7);
	}
	lifeosLevelEstimate95(next, plan, today);
	next.commands[requestId] = { signature: sig, revision: planRevision + 1, result: { planId: plan.id, paymentId: requestId } };
	return next;
}
