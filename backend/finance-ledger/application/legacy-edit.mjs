import { editOrDeleteMovement } from './edit-delete.mjs';
function cents(value) {
	const n = Number(value),
		c = Math.round(n * 100);
	if (!Number.isFinite(n) || !Number.isSafeInteger(c) || c <= 0 || Math.abs(c / 100 - n) > 1e-8) throw Error('Invalid legacy amount');
	return c;
}
// A native edit uses the same canonical atomic command/receipt as web edits.
// Category ID and exact base revision are required, not inferred from a label.
export async function legacyEditMovement(db, principal, scope, payload, today) {
	if (
		!payload ||
		typeof payload.expectedToken !== 'string' ||
		!Number.isSafeInteger(payload.expectedRevision) ||
		typeof payload.categoryId !== 'string' ||
		!payload.categoryId
	)
		throw Error('Movement edit needs current revision');
	const recoveryMonths = Array.isArray(payload.recoveryMonths)
		? payload.recoveryMonths
		: String(payload.recoveryMonths ?? '')
				.split(',')
				.map((s) => s.trim())
				.filter(Boolean);
	const result = await editOrDeleteMovement(
		db,
		principal,
		{
			action: 'edit',
			row: payload.row,
			requestId: payload.requestId,
			expectedToken: payload.expectedToken,
			expectedRevision: payload.expectedRevision,
			name: payload.name,
			date: payload.date,
			amountCents: cents(payload.amount),
			categoryId: payload.categoryId,
			months: payload.months,
			budgetTreatment: payload.budgetTreatment,
			recoveryMonths,
			...(payload.recoveryAmount == null || payload.recoveryAmount === '' ? {} : { recoveryAmountCents: cents(payload.recoveryAmount) }),
			...(typeof payload.note === 'string' ? { note: payload.note } : {}),
			type: payload.type,
			account: payload.account,
			counterpart: payload.counterpart,
		},
		scope,
		today,
	);
	if (result.status !== 'applied') throw Error('Movement edit conflict');
	return true;
}
