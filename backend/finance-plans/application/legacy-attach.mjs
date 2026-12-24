import { existingExpense } from '../../finance-routing/existing.mjs';
import { changeExistingExpense } from '../../finance-routing/change.mjs';
import { quoteExpense } from '../../finance-routing/quote.mjs';
import { sha256 } from '../../common/hash.mjs';
import { readReceipt } from '../../finance-routing/status.mjs';
export async function legacyAttachPlan(db, principal, scope, method, input, today, signature) {
	if (
		!['recordFinancePlanPayment', 'recordUtilityPlanPayment'].includes(method) ||
		!Number.isSafeInteger(input.movementId) ||
		input.recoverDifference
	)
		throw Error('Invalid existing movement command');
	if (method === 'recordUtilityPlanPayment' && input.utilityCompetenceVersion !== 1) throw Error('Invalid utility contract');
	const prior = await readReceipt(db, principal, input.requestId);
	if (prior) {
		if (prior.status !== 'applied' || prior.signature !== signature) throw Error('Plan request conflict');
		return { ok: true };
	}
	const e = await existingExpense(db, principal, scope, input.movementId);
	const date = e.m.actual_date.slice(0, 10),
		amount = Math.round(-e.m.amount * 100),
		month = date.slice(0, 7);
	if (
		e.payment ||
		e.bill ||
		amount !== input.amountCents ||
		date !== input.date ||
		(input.cycleMonth && input.cycleMonth !== month) ||
		e.m.treatment === 'recovery'
	)
		throw Error('Invalid existing movement');
	if (month < today.slice(0, 7) && e.m.treatment !== 'savings') {
		if (
			e.m.treatment !== 'auto' ||
			!(await db
				.prepare("SELECT 1 FROM finance_budget_roles_v2 WHERE account_id=? AND category_id=? AND role='savings'")
				.bind(principal, e.category.id)
				.first())
		)
			throw Error('Historical movement cannot be reallocated');
	}
	const period = { competenceStartMonth: input.competenceStartMonth, competenceEndMonth: input.competenceEndMonth };
	const quote = await quoteExpense(
		db,
		principal,
		scope,
		{
			movementId: input.movementId,
			categoryId: e.category.id,
			date,
			amountCents: amount,
			competenceMonths: input.competenceMonths,
			...period,
		},
		today,
	);
	const plan = quote.plans.find((p) => p.id === input.planId);
	if (!plan || (input.expectedAvailableCents !== undefined && input.expectedAvailableCents !== plan.availableCents))
		throw Error('Invalid or stale plan quote');
	await changeExistingExpense(
		db,
		principal,
		scope,
		{
			requestId: input.requestId,
			movementId: input.movementId,
			expectedRevision: e.snap.catalogRevision,
			expectedToken: await sha256(e.m.fingerprint),
			expenseRoutingVersion: 1,
			expenseDestination: 'plan',
			planId: plan.id,
			expectedAvailableCents: plan.availableCents,
			competenceMonths: input.competenceMonths,
			...period,
			utilitySavingsCents: input.utilitySavingsCents,
			billBudgetMonths: input.billBudgetMonths,
		},
		today,
		true,
		signature,
	);
	return { ok: true };
}
