import { existingExpense, detachState, verifyExistingCategory } from './existing.mjs';
import { canonicalPlanState } from '../finance-budget/application/legacy-plan-adapter.mjs';
import { balance, isUtilityPlan } from '../finance-budget/domain/plans.mjs';
import { cycleKey } from '../finance-plans/domain/payment.mjs';
import { planSnapshot } from '../finance-plans/infrastructure/state.mjs';
import { expenseTerms, resolveCategory, categoryByID } from './contract.mjs';
export function available(state, plan, month) {
	return Math.max(
		0,
		balance(state, plan, month).fundCents -
			Object.values(state.payments ?? {})
				.filter((p) => p.planId === plan.id && p.status === 'pending' && p.date.slice(0, 7) <= month)
				.reduce((s, p) => s + p.amountCents, 0),
	);
}
export function eligiblePlans(state, categoryId, terms, utilityIds) {
	const month = terms.date.slice(0, 7);
	return Object.values(state.plans ?? {})
		.filter((p) => {
			if (!['fixed', 'estimated', 'goal', 'fund'].includes(p.kind) || p.status !== 'active' || p.categoryId !== categoryId) return false;
			const utility = terms.period && isUtilityPlan(p, utilityIds);
			if (p.startMonth > month && !utility) return false;
			if (terms.period && !utility) return false;
			const key = p.kind === 'goal' ? 'once' : !utility && ['fixed', 'estimated'].includes(p.kind) ? cycleKey(p, month) : null;
			return (
				!key || !Object.values(state.payments ?? {}).some((x) => x.planId === p.id && x.status !== 'deleted' && x.settlementKey === key)
			);
		})
		.sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
}
export async function quoteExpense(db, principal, scope, input, today) {
	const terms = expenseTerms(input, today),
		existing = input.movementId ? await existingExpense(db, principal, scope, Number(input.movementId)) : null,
		snap = existing?.snap ?? (await planSnapshot(db, principal, scope)),
		category = input.categoryId
			? existing && existing.category.id === input.categoryId
				? existing.category
				: categoryByID(snap, input.categoryId)
			: resolveCategory(snap, input.category);
	if (
		existing &&
		(existing.category.id !== category.id ||
			Math.round(-existing.m.amount * 100) !== terms.amount ||
			existing.m.actual_date.slice(0, 10) !== terms.date)
	)
		throw Error('Stale expense movement');
	const virtual = existing
			? detachState(snap.state, existing.payment, 'quote-' + input.movementId, 'quote', today, snap.revision)
			: snap.state,
		state = canonicalPlanState(virtual, snap.catalog, snap.aliases),
		plans = eligiblePlans(state, category.id, terms, snap.utilityIds);
	return {
		version: 1,
		savingsDestination: !terms.period,
		splitDestination: !terms.period,
		planSplitDestination: true,
		billSavingsDestination: terms.period ? snap.utilityIds.has(category.id) || plans.length > 0 : true,
		billMonthsDestination: terms.period ? snap.utilityIds.has(category.id) || plans.length > 0 : true,
		utilityCompetenceVersion: 1,
		category: category.name,
		categoryId: category.id,
		catalogRevision: snap.catalogRevision,
		planRevision: snap.revision,
		utilityCategory: snap.utilityIds.has(category.id),
		amountCents: terms.amount,
		date: terms.date,
		plans: plans.map((p) => {
			const funds = available(state, p, terms.date.slice(0, 7));
			return {
				id: p.id,
				name: p.name,
				kind: p.kind,
				status: p.status,
				retained: existing?.payment?.planId === p.id,
				availableCents: funds,
				fromFundCents: Math.min(funds, terms.amount),
				fromSavingsCents: Math.max(0, terms.amount - funds),
			};
		}),
	};
}
