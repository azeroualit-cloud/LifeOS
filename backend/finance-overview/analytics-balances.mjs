import { civilDay } from '../common/civil-date.mjs';
export const money = (cents) => {
	if (!Number.isSafeInteger(cents)) throw Error('Finance overview incomplete');
	return cents / 100;
};
export const cents = (value) => {
	if (typeof value !== 'number' || !Number.isFinite(value) || !Number.isSafeInteger(Math.round(value * 100)))
		throw Error('Finance overview incomplete');
	return Math.round(value * 100);
};
export const monthKey = (year, month) => year + '-' + String(month).padStart(2, '0');
export const monthBefore = (key, n) => {
	const [y, m] = key.split('-').map(Number);
	return new Date(Date.UTC(y, m - 1 - n, 1)).toISOString().slice(0, 7);
};
export const endOfMonth = (key) => {
	const [y, m] = key.split('-').map(Number);
	return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
};
export function accountBalance(rows, events, account, day) {
	civilDay(day);
	const anchor = rows
		.filter((s) => s.account === account && s.as_of_day <= day)
		.sort((a, b) => b.as_of_day.localeCompare(a.as_of_day) || b.id - a.id)[0];
	if (!anchor) return null;
	let result = anchor.amount_cents;
	for (const e of events)
		if (
			e.account === account &&
			e.id > anchor.event_watermark &&
			e.day <= day &&
			!(e.absorbed_snapshot_id != null && e.absorbed_snapshot_id <= anchor.id)
		) {
			result += e.delta_cents;
		}
	if (!Number.isSafeInteger(result)) throw Error('Finance overview incomplete');
	return result;
}
export function wealthRows(data, keys, today) {
	const { snapshots, bankEvents } = data.analytics;
	return keys.map((month) => {
		const end = endOfMonth(month),
			target = end > today ? today : end;
		if (month > today.slice(0, 7)) return { month, estimated: null, measured: null, measuredDate: '' };
		const s = snapshots
			.filter((r) => r.account === 'Trade Republic' && r.as_of_day.slice(0, 7) === month && r.as_of_day <= target)
			.sort((a, b) => b.as_of_day.localeCompare(a.as_of_day) || b.id - a.id)[0];
		const estimate = accountBalance(snapshots, bankEvents, 'Trade Republic', target),
			rev = accountBalance(snapshots, bankEvents, 'Revolut', target);
		return {
			month,
			estimated: estimate === null ? null : money(estimate),
			measured: s ? money(s.amount_cents) : null,
			measuredDate: s?.as_of_day ?? '',
			liquidWealth: estimate === null || rev === null ? null : money(estimate + rev),
		};
	});
}
