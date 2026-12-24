import { prepareSpecialEdit, specialEdit } from '../domain/special-edit.mjs';
import { readTransferContext, editToken } from '../infrastructure/transfer-context.mjs';
import { prepareEdit } from '../domain/edit.mjs';
import { sha256 } from '../../finance-catalog/infrastructure/movement-fingerprint.mjs';
import { readCatalog } from '../../finance-catalog/infrastructure/read.mjs';
import { editReceipt, readEditState, commitEdit } from '../infrastructure/edit-write.mjs';
const result = (r, hash) => (r.request_hash === hash ? { status: 'applied', row: r.movement_source_row } : { status: 'request_conflict' });
export async function editOrDeleteMovement(db, principal, input, scope, today) {
	if (scope !== 'single-principal') throw Error('Unverified ledger scope');
	if (
		!input ||
		!['edit', 'delete'].includes(input.action) ||
		typeof input.requestId !== 'string' ||
		!/^[a-zA-Z0-9-]{8,80}$/.test(input.requestId) ||
		!Number.isSafeInteger(input.row) ||
		input.row < 1 ||
		!Number.isSafeInteger(input.expectedRevision) ||
		input.expectedRevision < 0 ||
		typeof input.expectedToken !== 'string' ||
		!/^[a-f0-9]{64}$/.test(input.expectedToken)
	)
		throw Error('Invalid ledger edit request');
	const core = {
		requestId: input.requestId,
		action: input.action,
		row: input.row,
		expectedRevision: input.expectedRevision,
		expectedToken: input.expectedToken,
		...(input.action === 'edit'
			? {
					name: input.name,
					amountCents: input.amountCents,
					date: input.date,
					categoryId: input.categoryId,
					months: input.months,
					budgetTreatment: input.budgetTreatment,
					recoveryMonths: input.recoveryMonths,
					recoveryAmountCents: input.recoveryAmountCents,
					note: input.note,
					type: input.type,
					account: input.account,
					counterpart: input.counterpart,
				}
			: {}),
	};
	const hash = await sha256(JSON.stringify(core)),
		prior = await editReceipt(db, principal, core.requestId);
	if (prior) return result(prior, hash);
	const state = await readEditState(db, principal, core.row, scope),
		old = state.movement;
	if (!old) {
		const concurrent = await editReceipt(db, principal, core.requestId);
		return concurrent ? result(concurrent, hash) : { status: 'not_found' };
	}
	const transfer = old.movement_type === 'Trasferimento' ? await readTransferContext(db, principal, old) : null;
	if (state.revision !== core.expectedRevision || (await editToken(old, transfer)) !== core.expectedToken) {
		const concurrent = await editReceipt(db, principal, core.requestId);
		return concurrent ? result(concurrent, hash) : { status: 'stale' };
	}
	if (transfer ? !transfer.valid : !old.unlinked) throw Error('Linked plan or invalid transfer requires dedicated edit flow');
	if (!Number.isFinite(old.amount) || !Number.isSafeInteger(Math.round(old.amount * 100))) throw Error('Invalid historical amount');
	let edited = null,
		mirrorEdited = null;
	if (core.action === 'edit') {
		const catalog = await readCatalog(db, principal);
		if (catalog.revision !== core.expectedRevision) return { status: 'stale' };
		const category = catalog.categories.find((c) => c.id === core.categoryId);
		if (
			!category ||
			((category.archived || !catalog.groups.some((g) => g.id === category.groupId && !g.archived)) &&
				category.id !== old.prior_category_id)
		)
			throw Error('Invalid active category');
		const refundRole = !!(await db
			.prepare("SELECT 1 FROM finance_budget_roles_v2 WHERE account_id=? AND category_id=? AND role='refund'")
			.bind(principal, category.id)
			.first());
		const type = core.type ?? old.movement_type;
		if ((transfer && type !== 'Trasferimento') || (!transfer && type === 'Trasferimento'))
			throw Error('Unsupported transfer type transition');
		edited = specialEdit(type) ? prepareSpecialEdit(core, old, category, today) : prepareEdit(core, old, category, today, refundRole);
		if (transfer?.mirror) {
			mirrorEdited = prepareSpecialEdit(
				{
					...core,
					type,
					account: transfer.mirror.account,
					counterpart: transfer.mirror.counterparty_account,
					name: transfer.mirror.description || transfer.mirror.merchant || 'Trasferimento',
					note: undefined,
				},
				transfer.mirror,
				category,
				today,
				true,
			);
		}
	}
	const stored = await commitEdit(db, principal, core, hash, old, edited, transfer, mirrorEdited);
	return stored ? result(stored, hash) : { status: 'stale' };
}
