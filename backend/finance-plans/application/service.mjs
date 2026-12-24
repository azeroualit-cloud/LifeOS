import { resumeLegacyPayment } from './resume.mjs';
import { requestKey } from '../../finance-routing/contract.mjs';
import { createRecovery } from './create-recovery.mjs';
import { deletePlanPayment } from './delete-payment.mjs';
import { payPlan } from './pay.mjs';
import { sha256 } from '../../common/hash.mjs';
import { canonicalPlanState } from '../../finance-budget/application/legacy-plan-adapter.mjs';
import { projectPlans } from '../../finance-budget/domain/plans.mjs';
import { normalizePlanCommand, applyPlanCommand } from '../domain/commands.mjs';
import { planSnapshot, commitPlan } from '../infrastructure/state.mjs';
export async function readPlans(db, principal, month, scope) {
	const snap = await planSnapshot(db, principal, scope),
		state = canonicalPlanState(snap.state, snap.catalog, snap.aliases),
		view = projectPlans(state, month, snap.utilityIds);
	return {
		...view,
		revision: snap.revision,
		catalogRevision: snap.catalogRevision,
		catalog: snap.catalog,
		plans: view.plans.map((p) => ({
			...p,
			categoryName: snap.catalog.categories.find((c) => c.id === p.categoryId)?.name ?? p.category ?? '',
		})),
	};
}
const receipt = (snap, id) => (Object.hasOwn(snap.state.commands ?? {}, id) ? snap.state.commands[id] : null);
const result = (snap, r, sig) =>
	r.signature === sig
		? {
				status: 'applied',
				revision: r.revision ?? snap.revision,
				planId: r.result.planId,
				...(r.result.paymentId ? { paymentId: r.result.paymentId } : {}),
			}
		: { status: 'request_conflict' };
export async function mutatePlan(db, principal, input, scope, today, legacySignature = null) {
	if (legacySignature !== null && !/^legacy-plan:v1:[a-f0-9]{64}$/.test(legacySignature))
		throw Error('Invalid internal legacy plan signature');
	if (input?.command?.type === 'resume_payment') {
		const id = requestKey(input.requestId);
		if (
			!Number.isSafeInteger(input.expectedRevision) ||
			!Number.isSafeInteger(input.catalogRevision) ||
			typeof input.command.planId !== 'string' ||
			typeof input.command.paymentId !== 'string' ||
			legacySignature !== null
		)
			throw Error('Invalid recovery command');
		const sig = await sha256(
			JSON.stringify(['resume_payment', input.command.planId, input.command.paymentId, input.expectedRevision, input.catalogRevision]),
		);
		return resumeLegacyPayment(db, principal, scope, input.command, today, {
			id,
			sig,
			expectedRevision: input.expectedRevision,
			catalogRevision: input.catalogRevision,
		});
	}
	const c = normalizePlanCommand(input),
		sig =
			legacySignature ??
			'v2:' +
				(await sha256(JSON.stringify({ expectedRevision: input.expectedRevision, catalogRevision: input.catalogRevision, command: c }))),
		snap = await planSnapshot(db, principal, scope),
		prior = receipt(snap, input.requestId);
	if (prior) return result(snap, prior, sig);
	if (snap.revision !== input.expectedRevision || snap.catalogRevision !== input.catalogRevision)
		return { status: 'stale', revision: snap.revision };
	if (c.type === 'delete_payment') {
		await deletePlanPayment(db, principal, snap, input, c, sig, today);
		const live = await planSnapshot(db, principal, scope),
			saved = receipt(live, input.requestId);
		return saved ? result(live, saved, sig) : { status: 'stale', revision: live.revision };
	}
	if (c.type === 'pay') {
		await payPlan(db, principal, snap, input, c, sig, today);
		const live = await planSnapshot(db, principal, scope),
			saved = receipt(live, input.requestId);
		return saved ? result(live, saved, sig) : { status: 'stale', revision: live.revision };
	}
	const category =
		c.type === 'create'
			? snap.catalog.categories.find(
					(c2) =>
						c2.id === c.categoryId &&
						c2.kind === 'expense' &&
						!c2.archived &&
						snap.catalog.groups.some((g) => g.id === c2.groupId && !g.archived),
				)
			: null;
	if (c.type === 'create' && c.kind === 'recovery') {
		await createRecovery(db, principal, snap, input, c, sig, today, category);
		const live = await planSnapshot(db, principal, scope),
			saved = receipt(live, input.requestId);
		return saved ? result(live, saved, sig) : { status: 'stale', revision: live.revision };
	}
	const next = applyPlanCommand(snap.state, c, input.requestId, sig, today, category);
	next.commands[input.requestId].revision = snap.revision + 1;
	await commitPlan(db, principal, snap, next);
	const live = await planSnapshot(db, principal, scope),
		saved = receipt(live, input.requestId);
	return saved ? result(live, saved, sig) : { status: 'stale', revision: live.revision };
}
