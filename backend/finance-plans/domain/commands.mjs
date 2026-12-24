import { civilDay } from '../../common/civil-date.mjs';
import { normalizePay } from './payment.mjs';
import { contribution } from '../../finance-budget/domain/plans.mjs';
const month = (value) => {
	if (typeof value !== 'string' || !/^20\d\d-(0[1-9]|1[0-2])$/.test(value)) throw Error('Invalid plan month');
	return value;
};
const amount = (value, allowZero = false) => {
	if (!Number.isSafeInteger(value) || value < (allowZero ? 0 : 1) || value > 1e8) throw Error('Invalid plan amount');
	return value;
};
function add(value, n) {
	const [y, m] = month(value).split('-').map(Number);
	return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7);
}
function range(first, last) {
	month(first);
	month(last);
	const [y, m] = first.split('-').map(Number),
		[y2, m2] = last.split('-').map(Number),
		count = (y2 - y) * 12 + m2 - m + 1;
	if (count < 1 || count > 240) throw Error('Invalid plan period');
	return Array.from({ length: count }, (_, i) => add(first, i));
}
const split = (c, n) => Array.from({ length: n }, (_, i) => Math.floor(c / n) + (i < c % n ? 1 : 0));
function name(value) {
	if (typeof value !== 'string') throw Error('Invalid plan name');
	const result = value.trim().replace(/\s+/g, ' ');
	if (!result || result.length > 120) throw Error('Invalid plan name');
	return result;
}
const normalizedName = (s) =>
	String(s ?? '')
		.normalize('NFC')
		.trim()
		.toLowerCase();
function uniqueName(state, id, value) {
	if (
		Object.values(state.plans).some(
			(p) => p.id !== id && !['closed', 'cancelled', 'stopped'].includes(p.status) && normalizedName(p.name) === normalizedName(value),
		)
	)
		throw Error('Ambiguous active plan name');
}
const allowed = ['fixed', 'estimated', 'fund', 'goal', 'advance', 'recovery'];
export function normalizePlanCommand(input) {
	if (
		!input ||
		typeof input.requestId !== 'string' ||
		!/^[a-zA-Z0-9-]{8,80}$/.test(input.requestId) ||
		!Number.isSafeInteger(input.expectedRevision) ||
		input.expectedRevision < 0 ||
		!Number.isSafeInteger(input.catalogRevision) ||
		input.catalogRevision < 0
	)
		throw Error('Invalid plan request');
	const c = input.command;
	if (!c || typeof c !== 'object') throw Error('Invalid plan command');
	switch (c.type) {
		case 'pay':
			return normalizePay(c);
		case 'delete_payment':
			if (typeof c.planId !== 'string' || typeof c.paymentId !== 'string') throw Error('Invalid payment deletion');
			return { type: c.type, planId: c.planId, paymentId: c.paymentId };
		case 'create':
			if (!allowed.includes(c.kind) || typeof c.categoryId !== 'string' || !c.categoryId) throw Error('Invalid plan kind or category');
			return {
				type: c.type,
				kind: c.kind,
				name: name(c.name),
				categoryId: c.categoryId,
				amountCents: amount(c.amountCents),
				startMonth: month(c.startMonth),
				endMonth: c.endMonth ? month(c.endMonth) : null,
				intervalMonths: c.intervalMonths ?? 1,
				beneficiaryMonth: c.beneficiaryMonth ? month(c.beneficiaryMonth) : null,
				paymentDate: c.kind === 'recovery' ? civilDay(c.paymentDate) : null,
			};
		case 'edit':
			return {
				type: c.type,
				planId: c.planId,
				amountCents: amount(c.amountCents, true),
				fromMonth: month(c.fromMonth),
				endMonth: c.endMonth ? month(c.endMonth) : null,
			};
		case 'fund_end':
			if (typeof c.planId !== 'string') throw Error('Invalid plan ID');
			return { type: c.type, planId: c.planId, endMonth: c.endMonth == null ? null : month(c.endMonth) };
		case 'rename':
			return { type: c.type, planId: c.planId, name: name(c.name) };
		case 'stop':
			return { type: c.type, planId: c.planId };
		default:
			throw Error('Invalid plan command');
	}
}
export function applyPlanCommand(state, command, requestId, signature, today, category) {
	const next = structuredClone(state),
		current = today.slice(0, 7);
	next.plans ??= {};
	next.payments ??= {};
	next.commands ??= {};
	let plan;
	if (command.type === 'create') {
		const { kind, startMonth, amountCents, intervalMonths } = command;
		if (!category || category.archived) throw Error('Invalid active plan category');
		if (startMonth < current) throw Error('Invalid past plan start');
		if (!Number.isInteger(intervalMonths) || intervalMonths < 1 || intervalMonths > 12) throw Error('Invalid plan interval');
		const endMonth = ['advance', 'goal', 'recovery'].includes(kind) ? month(command.endMonth) : kind === 'fund' ? command.endMonth : null;
		if (endMonth) range(startMonth, endMonth);
		uniqueName(next, requestId, command.name);
		plan = {
			id: requestId,
			name: command.name,
			category: category.name,
			categoryId: category.id,
			kind,
			amountCents,
			startMonth,
			endMonth,
			intervalMonths,
			createdDay: today,
			status: 'active',
			stopAfter: null,
			closedMonth: null,
			rateChanges: [],
		};
		if (kind === 'recovery') {
			if (command.paymentDate > today || startMonth < command.paymentDate.slice(0, 7)) throw Error('Invalid recovery payment date');
			plan.paymentDate = command.paymentDate;
		}
		if (kind === 'advance') {
			const beneficiary = month(command.beneficiaryMonth);
			if (beneficiary < current || beneficiary >= startMonth) throw Error('Invalid advance beneficiary');
			plan.beneficiaryMonth = beneficiary;
		}
		next.plans[requestId] = plan;
	} else {
		if (typeof command.planId !== 'string' || !Object.hasOwn(next.plans, command.planId)) throw Error('Invalid plan ID');
		plan = next.plans[command.planId];
		if (command.type === 'rename') {
			uniqueName(next, plan.id, command.name);
			if (plan.legacy?.type === 'recurring' && !plan.legacy.name) plan.legacy.name = plan.name;
			plan.name = command.name;
		} else if (command.type === 'fund_end') {
			if (
				plan.kind !== 'fund' ||
				plan.status !== 'active' ||
				(command.endMonth && (command.endMonth < current || command.endMonth < plan.startMonth))
			)
				throw Error('Invalid fund end');
			const previous = add(current, -1);
			if (plan.startMonth <= previous) {
				const history = Object.fromEntries(range(plan.startMonth, previous).map((m) => [m, contribution(plan, m)]));
				plan.pastSchedule = { ...(plan.pastSchedule ?? {}), ...history };
			}
			plan.endMonth = command.endMonth;
		} else if (command.type === 'edit') {
			if (plan.status !== 'active' || ['advance', 'recovery'].includes(plan.kind)) throw Error('Invalid editable plan');
			const first = command.fromMonth;
			if (first <= current || first < plan.startMonth) throw Error('Invalid future plan rate');
			if (plan.kind === 'goal') {
				amount(command.amountCents);
				const last = month(command.endMonth),
					future = range(first, last),
					oldFuture = plan.endMonth >= first ? range(first, plan.endMonth).reduce((n, m) => n + contribution(plan, m), 0) : 0,
					matured = plan.amountCents - oldFuture,
					rest = Math.max(0, command.amountCents - matured),
					schedule = {
						...(plan.legacySchedule ?? Object.fromEntries(range(plan.startMonth, plan.endMonth).map((m) => [m, contribution(plan, m)]))),
					};
				for (const m of Object.keys(schedule)) if (m >= first) delete schedule[m];
				const shares = split(rest, future.length);
				future.forEach((m, i) => (schedule[m] = shares[i]));
				plan.legacySchedule = schedule;
				plan.endMonth = last;
				plan.amountCents = command.amountCents;
			} else {
				plan.rateChanges = (plan.rateChanges ?? []).filter((c) => c.fromMonth !== first);
				plan.rateChanges.push({ fromMonth: first, amountCents: command.amountCents });
				plan.rateChanges.sort((a, b) => a.fromMonth.localeCompare(b.fromMonth));
			}
		} else if (command.type === 'stop') {
			if (plan.status !== 'active') throw Error('Invalid active plan');
			if (Object.values(next.payments).some((p) => p.planId === plan.id && ['pending', 'deleting'].includes(p.status)))
				throw Error('Invalid pending payment');
			if (plan.kind === 'advance') {
				if (plan.beneficiaryMonth < current) throw Error('Invalid closed advance');
				plan.status = 'cancelled';
			} else {
				plan.status = 'stopped';
				plan.stopAfter = current;
			}
		}
	}
	next.commands[requestId] = { signature, result: { planId: plan.id } };
	return next;
}
