import { isUtilityPlan } from '../../finance-budget/domain/plans.mjs';
import { normalizeCreate, policyFor, movementRows, legacyFingerprint } from '../../finance-ledger/domain/create.mjs';
import { commitCreate, latestSnapshot } from '../../finance-ledger/infrastructure/create-write.mjs';
import { canonicalPlanState } from '../../finance-budget/application/legacy-plan-adapter.mjs';
import { preparePayment } from '../domain/payment.mjs';
export async function payPlan(db, principal, snap, input, command, signature, today, routeWrite) {
	const canonical = canonicalPlanState(snap.state, snap.catalog, snap.aliases),
		plan = canonical.plans[command.planId];
	if (!plan) throw Error('Invalid plan ID');
	const category = snap.catalog.categories.find((c) => c.id === plan.categoryId && c.kind === 'expense');
	if (!category) throw Error('Invalid plan category');
	// The state document keeps legacy fields for installed clients; only the
	// canonical category reference is used for the ledger payment.
	const next = preparePayment(snap.state, command, input.requestId, signature, today, snap.revision, isUtilityPlan(plan, snap.utilityIds));
	const payment = next.payments[input.requestId];
	const request = normalizeCreate(
		{
			requestId: input.requestId,
			expectedRevision: snap.catalogRevision,
			type: 'Spesa',
			account: 'Trade Republic',
			name: payment.cashName || plan.name,
			date: payment.date,
			amountCents: payment.amountCents,
			categoryId: category.id,
			months: payment.competenceMonths,
			note: payment.cashNote,
			includedInSnapshot: payment.cashIncludedInSnapshot,
			budgetTreatment: command.recoveryMonths ? 'recovery' : 'savings',
			...(command.recoveryMonths ? { recoveryMonths: command.recoveryMonths, recoveryAmountCents: command.recoveryAmountCents } : {}),
		},
		today,
	);
	const policy = policyFor(request);
	let snapshot = null;
	if (request.includedInSnapshot) {
		snapshot = await latestSnapshot(db, request.account);
		if (!snapshot || request.date > snapshot.as_of_day) throw Error('Invalid snapshot date');
	}
	return commitCreate(
		db,
		principal,
		request,
		signature,
		category,
		movementRows(request, category.name, null),
		policy,
		legacyFingerprint(request, category.name, policy),
		snapshot,
		{ revision: snap.revision, document: next, paymentId: payment.id },
		routeWrite,
	);
}
