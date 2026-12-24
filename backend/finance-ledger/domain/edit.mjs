import { semanticMovementType } from './movement-kind.mjs';
import { normalizeCreate, policyFor, movementRows } from './create.mjs';
// Standalone same-account, same-type edit; linked plans, mirrored transfers and
// rare historical types must use separate adapters, never a partial rewrite.
export function prepareEdit(input, old, category, today, refundRole = false) {
	const oldType = semanticMovementType(old.movement_type, old.amount),
		type = input.type ?? oldType;
	if (
		!['Spesa', 'Entrata', 'Rimborso', 'Investimento', 'Da verificare'].includes(oldType) ||
		!['Spesa', 'Entrata', 'Rimborso'].includes(type) ||
		(input.account !== undefined && input.account !== old.account)
	)
		throw Error('Unsupported historical movement type or account transition');
	const recovery = JSON.parse(old.recovery_json);
	const normalized = normalizeCreate(
		{
			requestId: input.requestId,
			expectedRevision: input.expectedRevision,
			type,
			account: 'Trade Republic',
			name: input.name,
			date: input.date,
			amountCents: input.amountCents,
			categoryId: input.categoryId,
			months: input.months ?? old.competence_months ?? 1,
			budgetTreatment: input.budgetTreatment ?? old.treatment,
			recoveryMonths: input.recoveryMonths ?? recovery.map((m) => m.month),
			recoveryAmountCents:
				input.recoveryAmountCents ?? Math.min(input.amountCents, recovery.reduce((sum, m) => sum + m.amount_cents, 0) || input.amountCents),
		},
		today,
	);
	const kinds = { Spesa: ['expense'], Entrata: ['income'], Rimborso: ['expense', 'income'] };
	if (!kinds[type].includes(category.kind)) throw Error('Invalid active category for movement');
	const row = movementRows(normalized, category.name, null)[0],
		policy = policyFor(normalized, refundRole);

	if (row.amount >= 0 && policy.treatment === 'recovery') throw Error('Invalid recovery on positive movement');
	if (type === 'Spesa') row.monthly_share = -row.amount / normalized.months;
	const sameDay = old.actual_date?.slice(0, 10) === row.actual_date;
	if (sameDay) {
		row.actual_date = old.actual_date;
		row.actual_month = old.actual_month ?? row.actual_month;
	}
	if (sameDay && Number(old.competence_months || 1) === normalized.months) {
		row.budget_date = old.budget_date || row.budget_date;
		row.budget_month = old.budget_month || row.budget_month;
		row.competence_end = old.competence_end || row.competence_end;
	}
	row.notes = String(input.note ?? old.notes ?? '');
	if (input.note !== undefined && input.note !== old.notes && (typeof input.note !== 'string' || input.note.length > 200))
		throw Error('Invalid movement note');
	if (!row.notes.includes('[Categoria manuale]')) row.notes += ' [Categoria manuale]';
	return {
		row,
		policy,
		category,
		categoryChanged: category.id !== old.prior_category_id,
		requiresRefundRole: type === 'Entrata' && policy.treatment !== 'auto',
	};
}
