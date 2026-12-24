import { civilDay } from '../common/civil-date.mjs';
import { sha256 } from '../common/hash.mjs';
import { utilityPeriod } from '../utilities/competence.mjs';
export const requestKey = (id) => {
	if (typeof id !== 'string' || !/^[-A-Za-z0-9]{8,80}$/.test(id)) throw Error('Invalid expense request ID');
	return id;
};
export function amountCents(input) {
	const n = input.amountCents ?? Math.round(Number(input.amount) * 100);
	if (
		!Number.isSafeInteger(n) ||
		n <= 0 ||
		n > 100000000 ||
		(input.amount != null &&
			(typeof input.amount !== 'number' || !Number.isFinite(input.amount) || Math.abs(input.amount - n / 100) > 1e-8))
	)
		throw Error('Invalid expense amount');
	return n;
}
export function expenseTerms(input, today) {
	if (!input || typeof input !== 'object') throw Error('Invalid expense');
	const amount = amountCents(input),
		date = civilDay(input.date);
	if (date > today) throw Error('Invalid future expense');
	const period = utilityPeriod(input),
		months = period?.count ?? Number(input.competenceMonths ?? input.months ?? 1);
	if (!Number.isInteger(months) || months < 1 || months > 12) throw Error('Invalid expense competence');
	return { amount, date, months, period };
}
export function resolveCategory(snap, label, kind = 'expense') {
	if (typeof label !== 'string' || !label.trim()) throw Error('Invalid expense category');
	const exact = label.trim(),
		ids = new Set(snap.aliases.filter((a) => a.alias_key === exact).map((a) => a.category_id));
	const matches = snap.catalog.categories.filter((c) => c.kind === kind && (c.name === exact || ids.has(c.id)));
	if (matches.length !== 1) throw Error('Invalid or ambiguous canonical category');
	return matches[0];
}
function sortObject(v) {
	return Array.isArray(v)
		? v.map(sortObject)
		: v && typeof v === 'object'
			? Object.fromEntries(
					Object.keys(v)
						.sort()
						.map((k) => [k, sortObject(v[k])]),
				)
			: v;
}
export const routeSignature = (input) => sha256(JSON.stringify(sortObject(input)));
export function validateText(input) {
	if (
		typeof input.name !== 'string' ||
		!input.name.trim() ||
		input.name.trim().length > 120 ||
		(input.note != null && (typeof input.note !== 'string' || input.note.length > 200))
	)
		throw Error('Invalid expense text');
}
export function recovery(input, max) {
	const months = Array.isArray(input.recoveryMonths)
		? input.recoveryMonths
		: String(input.recoveryMonths ?? '')
				.split(',')
				.map((s) => s.trim())
				.filter(Boolean);
	const total = Math.round(Number(input.recoveryAmount) * 100);
	if (
		!months.length ||
		months.length > 12 ||
		new Set(months).size !== months.length ||
		!Number.isSafeInteger(total) ||
		total <= 0 ||
		total > max
	)
		throw Error('Invalid expense split');
	return { months, amountCents: total };
}

export function categoryByID(snap, id) {
	const c = snap.catalog.categories.find(
		(c) => c.id === id && c.kind === 'expense' && !c.archived && snap.catalog.groups.some((g) => g.id === c.groupId && !g.archived),
	);
	if (!c) throw Error('Invalid active category');
	return c;
}
