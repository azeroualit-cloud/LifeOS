export function currentMonth(now = new Date()) {
	const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Rome', year: 'numeric', month: '2-digit' }).formatToParts(now);
	return `${parts.find((p) => p.type === 'year')?.value}-${parts.find((p) => p.type === 'month')?.value}`;
}
export function monthBounds(month: string) {
	const [year, number] = month.split('-').map(Number);
	if (year === undefined || number === undefined || !/^20\d\d-(0[1-9]|1[0-2])$/.test(month)) throw Error('Mese non valido');
	return { from: month + '-01', to: new Date(Date.UTC(year, number, 1)).toISOString().slice(0, 10) };
}
export const money = (cents: number) => new Intl.NumberFormat('it-IT', { style: 'currency', currency: 'EUR' }).format(cents / 100);
export const monthLabel = (month: string) =>
	new Intl.DateTimeFormat('it-IT', { month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(month + '-01T00:00:00Z'));

export function parseMoney(value: string) {
	if (!/^\d{1,7}(?:[.,]\d{1,2})?$/.test(value.trim())) return null;
	const [whole, fraction = ''] = value.trim().replace(',', '.').split('.');
	const cents = Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
	return Number.isSafeInteger(cents) && cents > 0 && cents <= 100000000 ? cents : null;
}

export const formatAmount = (v: number | null) =>
	v === null ? '—' : new Intl.NumberFormat('it-IT', { maximumFractionDigits: v >= 100 ? 0 : v >= 10 ? 1 : 2 }).format(v);
export function todayRome(now = new Date()) {
	const p = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Rome', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(
		now,
	);
	return ['year', 'month', 'day'].map((k) => p.find((x) => x.type === k)?.value).join('-');
}
