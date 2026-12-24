import { semanticMovementType } from './movement-kind.mjs';
import { normalizeCreate, policyFor, movementRows } from './create.mjs';
// Standalone same-account, same-type edit; linked plans, mirrored transfers and
// rare historical types must use separate adapters, never a partial rewrite.
export function prepareEdit(input, old, category, today, refundRole = false) {
	const type = semanticMovementType(old.movement_type, old.amount);
	if (!['Spesa', 'Entrata', 'Rimborso'].includes(type)) throw Error('Unsupported historical movement type');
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
	if (old.movement_type === 'Spesa' && old.amount > 0 && type === 'Spesa') row.amount = Math.abs(row.amount);
	if (row.amount >= 0 && policy.treatment === 'recovery') throw Error('Invalid recovery on positive movement');
	if (type === 'Spesa') row.monthly_share = -row.amount / normalized.months;
	if (old.actual_date?.slice(0, 10) === row.actual_date && Number(old.competence_months || 1) === normalized.months) {
		row.budget_date = old.budget_date || row.budget_date;
		row.budget_month = old.budget_month || row.budget_month;
		row.competence_end = old.competence_end || row.competence_end;
	}
	row.notes = String(old.notes ?? '');
	if (!row.notes.includes('[Categoria manuale]')) row.notes += ' [Categoria manuale]';
	return { row, policy, category, requiresRefundRole: type === 'Entrata' && policy.treatment !== 'auto' };
}
