import { sha256 } from '../common/hash.mjs';
import { canonicalPlanState } from '../finance-budget/application/legacy-plan-adapter.mjs';
import { normalizePay, preparePayment } from '../finance-plans/domain/payment.mjs';
import { isUtilityPlan } from '../finance-budget/domain/plans.mjs';
import { policyFor } from '../finance-ledger/domain/create.mjs';
import { utilityPeriod } from '../utilities/competence.mjs';
import { requestKey, routeSignature, recovery } from './contract.mjs';
import { existingExpense, detachState, verifyExistingCategory } from './existing.mjs';
import { available, eligiblePlans } from './quote.mjs';
import { readReceipt } from './status.mjs';
import { commitDestinationChange } from './change-write.mjs';
const result = (r, sig) => {
	if (r?.status === 'applied' && r.signature === sig) return true;
	throw Error('Expense change not applied or request conflict');
};
function competence(date, months, m) {
	if (months === m.competence_months)
		return {
			months,
			budgetDate: m.budget_date,
			budgetMonth: m.budget_month,
			competenceEnd: m.competence_end,
			monthlyShare: m.monthly_share,
		};
	const [y, n] = date.split('-').map(Number);
	return {
		months,
		budgetDate: date,
		budgetMonth: date.slice(0, 7) + '-01',
		competenceEnd: new Date(Date.UTC(y, n - 1 + months - 1, 1)).toISOString().slice(0, 7) + '-01',
		monthlyShare: -m.amount / months,
	};
}
function ordinaryBill(next, id, signature, e, period, input, today) {
	if (!e.snap.utilityIds.has(e.category.id)) throw Error('Invalid utility category');
	const savings = input.utilitySavingsCents ?? 0,
		amount = Math.round(-e.m.amount * 100),
		first = today.slice(0, 7) > e.m.actual_date.slice(0, 7) ? today.slice(0, 7) : e.m.actual_date.slice(0, 7),
		months = input.billBudgetMonths == null ? [first] : input.billBudgetMonths;
	if (
		!Number.isSafeInteger(savings) ||
		savings < 0 ||
		savings > amount ||
		!Array.isArray(months) ||
		!months.length ||
		months.length > 12 ||
		new Set(months).size !== months.length ||
		months.some((x) => typeof x !== 'string' || !/^20\d\d-(0[1-9]|1[0-2])$/.test(x) || x < first)
	)
		throw Error('Invalid bill distribution');
	next.expenseRoutingCommands ??= {};
	next.expenseRoutingCommands[id] = {
		signature,
		kind: 'ordinary',
		active: true,
		pending: false,
		movementId: e.m.source_row,
		categoryId: e.category.id,
		category: e.category.name,
		date: e.m.actual_date,
		amountCents: amount,
		utilityPeriod: period,
		utilitySavingsCents: savings,
		billRule: 2,
		billBudgetMonths: [...months].sort(),
	};
}
export async function changeExistingExpense(db, principal, scope, input, today, canonical = false, legacySignature = null) {
	if (legacySignature !== null && !/^legacy-plan:v1:[a-f0-9]{64}$/.test(legacySignature))
		throw Error('Invalid internal legacy attachment signature');
	const id = requestKey(input?.requestId),
		row = input.movementId,
		sig = legacySignature ?? (await routeSignature({ operation: 'change', input })),
		prior = await readReceipt(db, principal, id);
	if (prior) return result(prior, sig);
	const e = await existingExpense(db, principal, scope, row),
		{ snap, m, payment, bill, category } = e,
		amount = Math.round(-m.amount * 100),
		date = m.actual_date.slice(0, 10),
		dest = input.expenseDestination;
	if (!['ordinary', 'savings', 'plan'].includes(dest)) throw Error('Invalid expense destination');
	if (canonical) {
		if (input.expectedRevision !== snap.catalogRevision || input.expectedToken !== (await sha256(m.fingerprint)))
			throw Error('Stale expense movement');
	} else if (
		input.expectedAmountCents !== amount ||
		input.expectedDate !== date ||
		!verifyExistingCategory(e, input.expectedCategory) ||
		input.expectedPaymentId !== (payment?.id ?? '')
	)
		throw Error('Stale expense movement');
	const oldPeriod = bill?.utilityPeriod ?? payment?.utilityPeriod;
	if (
		oldPeriod &&
		!canonical &&
		(input.expectedCompetenceStartMonth !== oldPeriod.start || input.expectedCompetenceEndMonth !== oldPeriod.end)
	)
		throw Error('Stale or missing utility period');
	const period = utilityPeriod(input),
		months = period?.count ?? Number(input.competenceMonths ?? payment?.competenceMonths ?? m.competence_months ?? 1);
	if (!Number.isInteger(months) || months < 1 || months > 12) throw Error('Invalid expense competence');
	if (dest === 'savings' && period) throw Error('Invalid bill destination');
	let next = detachState(snap.state, payment, id, sig, today, snap.revision);
	if (bill)
		for (const cmd of Object.values(next.expenseRoutingCommands ?? {}))
			if (cmd.movementId === row && cmd.active !== false && cmd.utilityPeriod) cmd.active = false;
	const terms = { date, amount, months, period };
	let treatment = dest === 'savings' ? 'savings' : dest === 'plan' ? 'savings' : 'ordinary',
		parts = null;
	if (input.budgetTreatment === 'recovery' && !period) {
		parts = recovery(
			canonical ? { ...input, recoveryAmount: input.recoveryAmountCents == null ? amount / 100 : input.recoveryAmountCents / 100 } : input,
			amount,
		);
		treatment = 'recovery';
	}
	if (dest === 'plan') {
		const state = canonicalPlanState(next, snap.catalog, snap.aliases),
			plan = eligiblePlans(state, category.id, terms, snap.utilityIds).find((p) => p.id === input.planId);
		if (!plan) throw Error('Invalid payable plan');
		const funds = available(state, plan, date.slice(0, 7));
		if (input.expectedAvailableCents !== funds) throw Error('Stale plan quote');
		if (parts && parts.amountCents > amount - Math.min(amount, funds)) throw Error('Invalid recovery split');
		const raw = {
			type: 'pay',
			planId: plan.id,
			amountCents: amount,
			date,
			cycleMonth: date.slice(0, 7),
			competenceMonths: months,
			expectedAvailableCents: funds,
			originalName: m.description,
			originalNote: m.notes,
			...(period
				? {
						competenceStartMonth: period.start,
						competenceEndMonth: period.end,
						utilitySavingsCents: input.utilitySavingsCents ?? 0,
						billBudgetMonths: input.billBudgetMonths ?? [today.slice(0, 7) > date.slice(0, 7) ? today.slice(0, 7) : date.slice(0, 7)],
					}
				: {}),
			...(parts ? { recoveryMonths: parts.months, recoveryAmountCents: parts.amountCents } : {}),
		};
		next = preparePayment(next, normalizePay(raw), id, sig, today, snap.revision, isUtilityPlan(plan, snap.utilityIds));
		next.payments[id].movementId = row;
		next.payments[id].existingMovementId = row;
	} else if (period) ordinaryBill(next, id, sig, e, period, input, today);
	const policy = policyFor({
		type: 'Spesa',
		budgetTreatment: treatment,
		recoveryMonths: parts?.months ?? [],
		recoveryAmountCents: parts?.amountCents ?? null,
	});
	await commitDestinationChange(
		db,
		principal,
		snap,
		m,
		id,
		sig,
		dest,
		next,
		policy,
		competence(date, months, m),
		!!period && dest !== 'plan',
	);
	return result(await readReceipt(db, principal, id), sig);
}
