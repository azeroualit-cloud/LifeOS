import { readTransferContext, editToken } from '../finance-ledger/infrastructure/transfer-context.mjs';
import { storedCivilDay } from '../common/civil-date.mjs';
import { sha256 } from '../common/hash.mjs';
import { readEditState } from '../finance-ledger/infrastructure/edit-write.mjs';
import { planSnapshot } from '../finance-plans/infrastructure/state.mjs';
import { canonicalPlanState } from '../finance-budget/application/legacy-plan-adapter.mjs';
import { preparePaymentDeletion } from '../finance-plans/domain/delete-payment.mjs';
import { resolveCategory } from './contract.mjs';
export function links(state, row) {
	const payments = Object.values(state.payments ?? {}).filter(
			(p) => p.status !== 'deleted' && (p.movementId === row || p.existingMovementId === row),
		),
		bills = Object.values(state.expenseRoutingCommands ?? {}).filter(
			(c) => c.kind === 'ordinary' && c.active !== false && !c.cancelled && c.movementId === row && c.utilityPeriod,
		);
	if (payments.length + bills.length > 1) throw Error('Ambiguous expense links');
	return { payment: payments[0] ?? null, bill: bills[0] ?? null };
}
export function detachState(state, payment, id, sig, today, revision) {
	if (!payment) return structuredClone(state);
	if (state.plans[payment.planId]?.kind === 'recovery') throw Error('Recovery plan requires dedicated edit');
	return preparePaymentDeletion(state, { paymentId: payment.id, planId: payment.planId }, id, sig, today, revision).next;
}
export async function existingExpense(db, principal, scope, row) {
	if (!Number.isSafeInteger(row) || row < 2) throw Error('Invalid movement ID');
	const snap = await planSnapshot(db, principal, scope),
		read = await readEditState(db, principal, row, scope),
		m = read.movement;
	if (
		!m ||
		read.revision !== snap.catalogRevision ||
		m.account !== 'Trade Republic' ||
		m.status !== 'Eseguito' ||
		m.movement_type !== 'Spesa' ||
		!Number.isFinite(m.amount) ||
		m.amount >= 0 ||
		!m.safe_extra ||
		m.transfer_id ||
		!m.prior_category_id
	)
		throw Error('Invalid or linked movement');
	const { payment, bill } = links(snap.state, row);
	if (payment && payment.status !== 'posted') throw Error('Pending payment');
	const category = snap.catalog.categories.find((c) => c.id === m.prior_category_id && c.kind === 'expense');
	if (!category) throw Error('Unknown movement category');
	return { snap, m, payment, bill, category, state: canonicalPlanState(snap.state, snap.catalog, snap.aliases) };
}
export async function readLegacyMovement(db, principal, scope, row) {
	if (!Number.isSafeInteger(row) || row < 1) throw Error('Invalid movement ID');
	const snap = await planSnapshot(db, principal, scope),
		read = await readEditState(db, principal, row, scope),
		m = read.movement;
	if (!m || read.revision !== snap.catalogRevision) throw Error('Movement unavailable');
	const { payment, bill } = links(snap.state, row),
		category = snap.catalog.categories.find((c) => c.id === m.prior_category_id);
	const transfer = m.movement_type === 'Trasferimento' ? await readTransferContext(db, principal, m) : null;
	const { fingerprint, unlinked, reference_safe, safe_extra, prior_category_id, version, treatment, recovery_json, ...raw } = m;
	return {
		...raw,
		actual_date: raw.actual_date ? storedCivilDay(raw.actual_date) : raw.actual_date,
		category: category?.name ?? m.category,
		categoryId: m.prior_category_id,
		catalogRevision: read.revision,
		ledgerToken: await editToken(m, transfer),
		editable: transfer ? transfer.valid : Boolean(unlinked),
		pairedTransfer: !!transfer?.mirror,
		unresolvedCategory: !category,
		historicalCategory: m.category,
		budget_treatment: treatment,
		budgetTreatment: treatment,
		recoveryMonths: JSON.parse(recovery_json)
			.map((q) => q.month)
			.join(', '),
		recoveryAmount: JSON.parse(recovery_json).reduce((n, q) => n + q.amount_cents, 0) / 100,
		recovery_json,
		financePlanId: payment?.planId ?? '',
		financePlanPaymentId: payment?.id ?? '',
		financePlanCompetenceMonths: payment?.competenceMonths ?? m.competence_months,
		...(bill?.utilityPeriod || payment?.utilityPeriod
			? {
					utilityCompetenceStartMonth: (bill?.utilityPeriod ?? payment.utilityPeriod).start,
					utilityCompetenceEndMonth: (bill?.utilityPeriod ?? payment.utilityPeriod).end,
				}
			: {}),
	};
}
export function verifyExistingCategory(e, label) {
	return resolveCategory(e.snap, label).id === e.category.id;
}
