import { applyPlanCommand } from '../domain/commands.mjs';
import { normalizeCreate, policyFor, movementRows, legacyFingerprint } from '../../finance-ledger/domain/create.mjs';
import { commitCreate } from '../../finance-ledger/infrastructure/create-write.mjs';
export async function createRecovery(db, principal, snap, input, c, sig, today, category) {
	const next = applyPlanCommand(snap.state, c, input.requestId, sig, today, category),
		id = input.requestId,
		plan = next.plans[id];
	next.payments[id] = {
		id,
		planId: id,
		settlementKey: 'once',
		status: 'posted',
		movementId: null,
		amountCents: plan.amountCents,
		date: plan.paymentDate,
		cycleMonth: plan.paymentDate.slice(0, 7),
		competenceMonths: 1,
		utilityPeriod: null,
		recovery: null,
		requestId: id,
		existingMovementId: null,
		cashIncludedInSnapshot: false,
		cashNote: '',
		cashName: null,
	};
	next.commands[id] = { signature: sig, revision: snap.revision + 1, result: { planId: id, paymentId: id } };
	const request = normalizeCreate(
		{
			requestId: id,
			expectedRevision: snap.catalogRevision,
			type: 'Spesa',
			account: 'Trade Republic',
			name: plan.name,
			date: plan.paymentDate,
			amountCents: plan.amountCents,
			categoryId: category.id,
			budgetTreatment: 'savings',
		},
		today,
	);
	const policy = policyFor(request, category.name);
	return commitCreate(
		db,
		principal,
		request,
		sig,
		category,
		movementRows(request, category.name, null),
		policy,
		legacyFingerprint(request, category.name, policy),
		null,
		{ exists: snap.exists, revision: snap.revision, document: next, paymentId: id },
	);
}
