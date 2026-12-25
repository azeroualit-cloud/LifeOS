export function civilDay(value) {
	if (typeof value !== 'string' || !/^20\d\d-(0[1-9]|1[0-2])-([0-2]\d|3[01])$/.test(value)) throw Error('Invalid date');
	const d = new Date(value + 'T00:00:00Z');
	if (!Number.isFinite(d.getTime()) || d.toISOString().slice(0, 10) !== value) throw Error('Invalid date');
	return value;
}
// Exclusive upper bound after this recorded civil day (not a local-time conversion).
export function nextCivilDay(value) {
	const day = civilDay(value);
	const d = new Date(day + 'T12:00:00Z');
	d.setUTCDate(d.getUTCDate() + 1);
	return d.toISOString().slice(0, 10);
}
// Historic ledger dates are civil dates, even when stored with an ISO time.
export function storedCivilDay(value) {
	if (typeof value !== 'string') throw Error('Invalid date');
	const day = civilDay(value.slice(0, 10));
	if (
		value !== day &&
		(!/^20\d\d-\d\d-\d\dT(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)?$/.test(value) ||
			!Number.isFinite(Date.parse(value)))
	)
		throw Error('Invalid date');
	return day;
}
export function romeDay(now = new Date()) {
	const parts = new Intl.DateTimeFormat('en-CA', {
		timeZone: 'Europe/Rome',
		year: 'numeric',
		month: '2-digit',
		day: '2-digit',
	}).formatToParts(now);
	return ['year', 'month', 'day'].map((t) => parts.find((p) => p.type === t).value).join('-');
}
