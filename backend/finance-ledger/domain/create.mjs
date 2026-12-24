import { civilDay } from '../../common/civil-date.mjs';
const money = (x) => Number.isSafeInteger(x) && x >= 1 && x <= 100_000_000;
export function normalizeCreate(input, today) {
	if (
		!input ||
		typeof input !== 'object' ||
		Object.keys(input).some(
			(k) =>
				![
					'requestId',
					'expectedRevision',
					'type',
					'account',
					'counterpart',
					'name',
					'date',
					'amountCents',
					'categoryId',
					'months',
					'note',
					'includedInSnapshot',
					'budgetTreatment',
					'recoveryMonths',
					'recoveryAmountCents',
				].includes(k),
		)
	)
		throw Error('Invalid transaction request');
	const { requestId, expectedRevision, type, account, date, amountCents, categoryId } = input,
		name = String(input.name ?? '').trim(),
		months = input.months ?? 1,
		counterpart = input.counterpart ?? '',
		note = String(input.note ?? ''),
		includedInSnapshot = input.includedInSnapshot ?? false,
		budgetTreatment = input.budgetTreatment ?? 'auto';
	if (
		typeof requestId !== 'string' ||
		!/^[a-zA-Z0-9-]{8,80}$/.test(requestId ?? '') ||
		!Number.isSafeInteger(expectedRevision) ||
		expectedRevision < 0 ||
		!['Spesa', 'Entrata', 'Rimborso', 'Trasferimento'].includes(type) ||
		!money(amountCents) ||
		!name ||
		name.length > 120 ||
		typeof categoryId !== 'string' ||
		!categoryId ||
		categoryId.length > 128 ||
		!Number.isInteger(months) ||
		months < 1 ||
		months > 12 ||
		note.length > 200 ||
		typeof includedInSnapshot !== 'boolean'
	)
		throw Error('Invalid transaction request');
	civilDay(date);
	civilDay(today);
	if (date > today) throw Error('Future movement is not permitted');
	const closing = type === 'Trasferimento' && account === 'Revolut' && counterpart === 'Trade Republic';
	if ((account !== 'Trade Republic' && !closing) || (type === 'Trasferimento' && !closing))
		throw Error('Invalid operating account/transfer');
	if (type === 'Trasferimento' && includedInSnapshot) throw Error('Invalid transfer snapshot');
	if (!['auto', 'ordinary', 'planned', 'savings', 'recovery'].includes(budgetTreatment)) throw Error('Invalid budget treatment');
	let recoveryMonths = [],
		recoveryAmountCents = null;
	if (budgetTreatment === 'recovery') {
		const raw = input.recoveryMonths;
		if (
			!Array.isArray(raw) ||
			!raw.length ||
			raw.length > 60 ||
			new Set(raw).size !== raw.length ||
			raw.some((m) => typeof m !== 'string' || !/^20[2-3]\d-(0[1-9]|1[0-2])$/.test(m) || m < date.slice(0, 7))
		)
			throw Error('Invalid recovery months');
		recoveryMonths = [...raw].sort();
		recoveryAmountCents = input.recoveryAmountCents ?? amountCents;
		if (!money(recoveryAmountCents) || recoveryAmountCents > amountCents) throw Error('Invalid recovery amount');
	}
	return {
		requestId,
		expectedRevision,
		type,
		account,
		counterpart: type === 'Trasferimento' ? counterpart : '',
		name,
		date,
		amountCents,
		categoryId,
		months,
		note,
		includedInSnapshot,
		budgetTreatment,
		recoveryMonths,
		recoveryAmountCents,
	};
}
export function policyFor(input, categoryName) {
	const { type, budgetTreatment: treatment, recoveryMonths, recoveryAmountCents } = input;
	if (type !== 'Spesa' && treatment !== 'auto') {
		const refund = type === 'Rimborso' || (type === 'Entrata' && /^rimbors[oi]$/i.test(categoryName.trim()));
		if (!refund || !['ordinary', 'savings'].includes(treatment)) throw Error('Invalid budget treatment for movement');
	}
	return {
		treatment,
		recovery:
			treatment === 'recovery'
				? recoveryMonths.map((month, i) => ({
						month,
						amount_cents:
							Math.floor(recoveryAmountCents / recoveryMonths.length) + (i < recoveryAmountCents % recoveryMonths.length ? 1 : 0),
					}))
				: [],
	};
}
export const movementColumns =
	'budget_date actual_date description amount account category movement_type status competence_months baseline counterparty_account notes merchant source_name import_id budget_month competence_end monthly_share actual_month transfer_id'.split(
		' ',
	);
// Exact legacy field semantics: signed cents, positive refund as Spesa, mirrored closing transfer.
export function movementRows(input, categoryName, transferId) {
	const { date, name, type, account, counterpart, amountCents, months, note, requestId } = input;
	const amount = amountCents / 100,
		start = date.slice(0, 7) + '-01';
	const [year, month] = date.split('-').map(Number);
	const end = new Date(Date.UTC(year, month - 1 + months, 0)).toISOString().slice(0, 7) + '-01';
	const row = {
		budget_date: date,
		actual_date: date,
		description: name,
		amount: ['Spesa', 'Trasferimento'].includes(type) ? -amount : amount,
		account,
		category: type === 'Trasferimento' ? 'Altro' : categoryName,
		movement_type: type === 'Rimborso' ? 'Spesa' : type,
		status: 'Eseguito',
		competence_months: months,
		baseline: 'No',
		counterparty_account: counterpart,
		notes: (type === 'Rimborso' ? 'Rimborso / restituzione: ' : '') + note + ' [Categoria manuale]',
		merchant: name,
		source_name: 'App 4.0',
		import_id: 'APP-' + requestId,
		budget_month: start,
		competence_end: end,
		monthly_share: type === 'Spesa' ? amount / months : null,
		actual_month: start,
		transfer_id: type === 'Trasferimento' ? transferId : null,
	};
	return type === 'Trasferimento'
		? [
				row,
				{
					...row,
					description: 'Trasferimento da ' + account,
					amount,
					account: counterpart,
					counterparty_account: account,
					import_id: row.import_id + '-PAIR',
					monthly_share: null,
				},
			]
		: [row];
}
export function legacyFingerprint(input, categoryName, policy) {
	return JSON.stringify({
		type: input.type,
		amount: input.amountCents / 100,
		day: input.date,
		name: input.name,
		account: input.account,
		category: input.type === 'Trasferimento' ? 'Altro' : categoryName,
		months: input.months,
		counterpart: input.counterpart,
		note: input.note,
		snapshot: input.includedInSnapshot,
		policy,
	});
}
