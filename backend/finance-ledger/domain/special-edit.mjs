import { civilDay } from '../../common/civil-date.mjs';
import { semanticMovementType, allowedCategoryKinds } from './movement-kind.mjs';
const rare = new Set(['Investimento', 'Da verificare', 'Trasferimento']);
export const specialEdit = (type) => rare.has(type);
export function prepareSpecialEdit(input, old, category, today, mirror = false) {
	const prior = semanticMovementType(old.movement_type, old.amount),
		type = input.type ?? prior;
	const name = String(input.name ?? '').trim(),
		date = civilDay(input.date),
		months = input.months ?? old.competence_months ?? 1;
	if (
		!rare.has(type) ||
		!allowedCategoryKinds(type, old.amount).includes(category.kind) ||
		!name ||
		name.length > 120 ||
		date > today ||
		!Number.isSafeInteger(input.amountCents) ||
		input.amountCents < 1 ||
		input.amountCents > 100000000 ||
		!Number.isInteger(months) ||
		months < 1 ||
		months > 12 ||
		(input.account !== undefined && input.account !== old.account)
	)
		throw Error('Invalid special movement');
	if ((type === 'Trasferimento') !== (prior === 'Trasferimento')) throw Error('Unsupported transfer type transition');
	if (
		type === 'Trasferimento' &&
		input.counterpart !== undefined &&
		old.counterparty_account &&
		input.counterpart !== old.counterparty_account
	)
		throw Error('Unsupported transfer counterpart transition');
	if ((input.budgetTreatment ?? 'auto') !== 'auto' || old.treatment !== 'auto' || JSON.parse(old.recovery_json).length)
		throw Error('Invalid special movement policy');
	if (input.note !== undefined && (typeof input.note !== 'string' || (input.note !== old.notes && input.note.length > 200)))
		throw Error('Invalid movement note');
	const sameDay = old.actual_date?.slice(0, 10) === date,
		sameSchedule = sameDay && Number(old.competence_months || 1) === months;
	const start = date.slice(0, 7) + '-01',
		[y, m] = date.split('-').map(Number),
		end = new Date(Date.UTC(y, m - 1 + months, 0)).toISOString().slice(0, 7) + '-01';
	const row = {
		...old,
		actual_date: sameDay ? old.actual_date : date,
		budget_date: sameSchedule ? old.budget_date : date,
		description: mirror ? old.description : name,
		merchant: mirror || name === old.description ? old.merchant : name,
		amount: ((prior === type && old.amount > 0 ? 1 : -1) * input.amountCents) / 100,
		movement_type: type,
		competence_months: sameSchedule ? old.competence_months : months,
		budget_month: sameSchedule ? old.budget_month : start,
		competence_end: sameSchedule ? old.competence_end : end,
		monthly_share: prior === type && sameSchedule ? old.monthly_share : null,
		actual_month: sameDay ? old.actual_month : start,
		notes: mirror ? old.notes : (input.note ?? old.notes),
	};
	return {
		row,
		policy: { treatment: 'auto', recovery: [] },
		category,
		categoryChanged: category.id !== old.prior_category_id,
		requiresRefundRole: false,
	};
}
