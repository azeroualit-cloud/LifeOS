import { sha256 } from '../../common/hash.mjs';
import { civilDay } from '../../common/civil-date.mjs';
import { canonicalPlanState } from '../../finance-budget/application/legacy-plan-adapter.mjs';
import { lifeosLevelEstimate95 } from '../../utilities/levelling.mjs';
import { readEditState } from '../../finance-ledger/infrastructure/edit-write.mjs';
import { normalizeCreate, policyFor, movementRows, legacyFingerprint } from '../../finance-ledger/domain/create.mjs';
import { commitCreate, latestSnapshot } from '../../finance-ledger/infrastructure/create-write.mjs';
import { requestKey } from '../../finance-routing/contract.mjs';
import { preparePaymentDeletion } from '../domain/delete-payment.mjs';
import { commitPlanPaymentDeletion } from '../infrastructure/delete-payment.mjs';
import { planSnapshot } from '../infrastructure/state.mjs';
import { commitRecoveredCash, commitRecoveredDeletion } from '../infrastructure/recovery.mjs';
const validatePayment = (p, today) => {
	if (
		!p ||
		typeof p.id !== 'string' ||
		typeof p.planId !== 'string' ||
		!Number.isSafeInteger(p.amountCents) ||
		p.amountCents <= 0 ||
		p.amountCents > 100000000 ||
		civilDay(p.date) > today ||
		!Number.isInteger(p.competenceMonths) ||
		p.competenceMonths < 1 ||
		p.competenceMonths > 12 ||
		!['pending', 'posted', 'deleting', 'deleted'].includes(p.status)
	)
		throw Error('Invalid recovery payment');
};
function validateLinked(snap, p, cash, category) {
	if (
		!cash ||
		cash.movement_type !== 'Spesa' ||
		cash.status !== 'Eseguito' ||
		cash.account !== 'Trade Republic' ||
		cash.transfer_id ||
		!cash.safe_extra ||
		!Number.isFinite(cash.amount) ||
		Math.round(-cash.amount * 100) !== p.amountCents ||
		cash.actual_date.slice(0, 10) !== p.date ||
		cash.prior_category_id !== category.id ||
		Object.values(snap.state.payments ?? {}).some(
			(x) => x.id !== p.id && x.status !== 'deleted' && (x.movementId === cash.source_row || x.existingMovementId === cash.source_row),
		) ||
		Object.values(snap.state.expenseRoutingCommands ?? {}).some((x) => !x.cancelled && x.movementId === cash.source_row && x.utilityPeriod)
	)
		throw Error('Unverified payment cash');
}
function finishPending(snap, p, movementId, today, category, command) {
	const next = structuredClone(snap.state),
		payment = next.payments[p.id],
		plan = next.plans[p.planId];
	next.commands ??= {};
	payment.status = 'posted';
	payment.movementId = movementId;
	if (plan.kind === 'goal') {
		plan.status = 'closed';
		plan.closedMonth = today.slice(0, 7);
	}
	if (plan.kind === 'recovery') plan.status = 'active';
	if (payment.recovery) {
		const rec = payment.recovery;
		if (
			typeof rec.id !== 'string' ||
			!rec.id ||
			rec.id === plan.id ||
			rec.sourcePaymentId !== p.id ||
			rec.kind !== 'recovery' ||
			!Number.isSafeInteger(rec.amountCents) ||
			rec.amountCents <= 0 ||
			(next.plans[rec.id] && JSON.stringify(next.plans[rec.id]) !== JSON.stringify(rec))
		)
			throw Error('Invalid reserved recovery');
		next.plans[rec.id] = { ...rec, categoryId: category.id };
	}
	lifeosLevelEstimate95(next, plan, today);
	next.commands[command.id] = { signature: command.sig, revision: snap.revision + 1, result: { planId: plan.id, paymentId: p.id } };
	return next;
}
export async function resumeLegacyPayment(db, principal, scope, input, today, internal = null) {
	if (!input || typeof input.paymentId !== 'string' || !input.paymentId || input.paymentId.length > 120)
		throw Error('Invalid recovery identity');
	const snap = await planSnapshot(db, principal, scope),
		p = Object.hasOwn(snap.state.payments ?? {}, input.paymentId) ? snap.state.payments[input.paymentId] : null;
	if (internal) {
		const prior = Object.hasOwn(snap.state.commands ?? {}, internal.id) ? snap.state.commands[internal.id] : null;
		if (prior)
			return prior.signature === internal.sig
				? { status: 'applied', revision: prior.revision ?? snap.revision, planId: prior.result.planId, paymentId: prior.result.paymentId }
				: { status: 'request_conflict' };
		if (snap.revision !== internal.expectedRevision || snap.catalogRevision !== internal.catalogRevision)
			return { status: 'stale', revision: snap.revision };
		if (!p || p.planId !== input.planId || !['pending', 'deleting'].includes(p.status)) return { status: 'stale', revision: snap.revision };
	}
	validatePayment(p, today);
	const plan = canonicalPlanState(snap.state, snap.catalog, snap.aliases).plans[p.planId],
		category = snap.catalog.categories.find((c) => c.id === plan?.categoryId && c.kind === 'expense');
	if (!plan || !category) throw Error('Unverified payment category');
	const command = internal ?? {
		id: 'resume-' + p.status + '-' + (await sha256(p.id)),
		sig: await sha256(JSON.stringify(['resume', p.id, p.status, p.requestId ?? null, p.movementId ?? null])),
	};
	if (p.status === 'deleted') {
		if (p.movementId && (await db.prepare('SELECT source_row FROM movements WHERE source_row=?').bind(p.movementId).first()))
			throw Error('Deleted payment still has cash');
		return { ok: true };
	}
	if (p.status === 'posted' || p.status === 'deleting') {
		if (!Number.isSafeInteger(p.movementId) || p.movementId < 1) throw Error('Unverified payment movement');
		const { movement: cash } = await readEditState(db, principal, p.movementId, scope);
		if (p.status === 'posted') {
			validateLinked(snap, p, cash, category);
			return { ok: true };
		}
		const state = structuredClone(snap.state);
		state.commands ??= {};
		state.payments[p.id].status = 'posted';
		const { next, payment } = preparePaymentDeletion(
			state,
			{ planId: p.planId, paymentId: p.id },
			command.id,
			command.sig,
			today,
			snap.revision,
		);
		if (cash) {
			validateLinked(snap, p, cash, category);
			await commitPlanPaymentDeletion(db, principal, snap, { requestId: command.id }, command.sig, next, payment, cash);
		} else await commitRecoveredDeletion(db, principal, snap, next, payment);
	} else {
		const requestId = requestKey(p.requestId);
		if (p.recoveryMonths || p.recoveryAmountCents || plan.status === 'cancelled' || plan.status === 'stopped')
			throw Error('Unverified pending payment distribution');
		const candidates = (
			await db
				.prepare('SELECT source_row FROM movements WHERE import_id=? LIMIT 2')
				.bind('APP-' + requestId)
				.all()
		).results;
		if (candidates.length > 1) throw Error('Ambiguous payment cash');
		const linked = p.movementId ?? p.existingMovementId ?? candidates[0]?.source_row ?? null;
		if (
			(p.movementId != null && p.existingMovementId != null && p.movementId !== p.existingMovementId) ||
			(candidates[0] && linked !== candidates[0].source_row)
		)
			throw Error('Ambiguous payment identity');
		if (linked !== null) {
			const { movement: cash } = await readEditState(db, principal, linked, scope);
			validateLinked(snap, p, cash, category);
			const role = await db
				.prepare("SELECT 1 FROM finance_budget_roles_v2 WHERE account_id=? AND category_id=? AND role='savings'")
				.bind(principal, category.id)
				.first();
			const policyChange =
				cash.treatment === 'auto' && p.existingMovementId === linked && (p.date.slice(0, 7) >= today.slice(0, 7) || !!role);
			if (cash.treatment !== 'savings' && !policyChange) throw Error('Unverified pending cash policy');
			const next = finishPending(snap, p, linked, today, category, command);
			await commitRecoveredCash(db, principal, snap, next, next.payments[p.id], cash, command, policyChange);
		} else {
			const request = normalizeCreate(
				{
					requestId,
					expectedRevision: snap.catalogRevision,
					type: 'Spesa',
					account: 'Trade Republic',
					name: p.cashName || plan.name,
					note: p.cashNote ?? '',
					date: p.date,
					amountCents: p.amountCents,
					categoryId: category.id,
					months: p.competenceMonths,
					includedInSnapshot: p.cashIncludedInSnapshot === true,
					budgetTreatment: 'savings',
				},
				today,
			);
			const policy = policyFor(request);
			let snapshot = null;
			if (request.includedInSnapshot) {
				snapshot = await latestSnapshot(db, request.account);
				if (!snapshot || request.date > snapshot.as_of_day) throw Error('Unverified recovery snapshot');
			}
			const next = finishPending(snap, p, null, today, category, command);
			await commitCreate(
				db,
				principal,
				request,
				command.sig,
				category,
				movementRows(request, category.name, null),
				policy,
				legacyFingerprint(request, category.name, policy),
				snapshot,
				{ revision: snap.revision, expectedRaw: snap.documentRaw, document: next, paymentId: p.id },
			);
		}
	}
	const latest = await planSnapshot(db, principal, scope),
		result = latest.state.payments[p.id];
	if (!result || result.status !== (p.status === 'deleting' ? 'deleted' : 'posted'))
		throw Error('Recovery not confirmed; reconcile before retry');
	if (internal) {
		const saved = latest.state.commands?.[internal.id];
		return saved?.signature === internal.sig
			? { status: 'applied', revision: saved.revision ?? latest.revision, planId: saved.result.planId, paymentId: saved.result.paymentId }
			: { status: 'stale', revision: latest.revision };
	}
	return { ok: true };
}
