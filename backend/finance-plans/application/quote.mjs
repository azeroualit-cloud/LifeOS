import { canonicalPlanState } from '../../finance-budget/application/legacy-plan-adapter.mjs';
import { isUtilityPlan } from '../../finance-budget/domain/plans.mjs';
import { planSnapshot } from '../infrastructure/state.mjs';
import { normalizePay, paymentQuoteTerms } from '../domain/payment.mjs';
import { clientScope } from '../../common/hash.mjs';

const fields = new Set(['planId', 'date', 'cycleMonth', 'amountCents', 'competenceMonths', 'competenceStartMonth', 'competenceEndMonth']);
// No draft/receipt/ledger mutation. Revision and monetary values come from the same plan snapshot.
export async function quotePlanPayment(db, principal, scope, input, today) {
	if (
		!input ||
		typeof input !== 'object' ||
		Array.isArray(input) ||
		Object.keys(input).some((k) => !fields.has(k)) ||
		typeof input.cycleMonth !== 'string'
	)
		throw Error('Invalid plan quote');
	const command = normalizePay({ ...input, type: 'pay' }),
		snap = await planSnapshot(db, principal, scope),
		canonical = canonicalPlanState(snap.state, snap.catalog, snap.aliases);
	const plan = Object.hasOwn(canonical.plans ?? {}, command.planId) ? canonical.plans[command.planId] : null;
	if (!plan) throw Error('Invalid payable plan');
	const category = snap.catalog.categories.find((c) => c.id === plan.categoryId && c.kind === 'expense');
	if (!category) throw Error('Invalid plan category');
	const utilityCostFund = isUtilityPlan(plan, snap.utilityIds);
	const { available, covered, uncovered, firstOpen } = paymentQuoteTerms(snap.state, command, today, utilityCostFund);
	if (!Number.isSafeInteger(available) || available < 0) throw Error('Plan balance unavailable');
	return {
		version: 1,
		planId: plan.id,
		categoryId: category.id,
		utilityCostFund,
		date: command.date,
		cycleMonth: command.cycleMonth,
		amountCents: command.amountCents,
		competenceMonths: command.competenceMonths,
		utilityPeriod: command.utilityPeriod ?? null,
		availableCents: available,
		fromFundCents: covered,
		uncoveredCents: uncovered,
		firstOpenMonth: firstOpen,
		planRevision: snap.revision,
		catalogRevision: snap.catalogRevision,
		clientScope: await clientScope(principal),
	};
}
