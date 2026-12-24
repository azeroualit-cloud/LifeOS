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
