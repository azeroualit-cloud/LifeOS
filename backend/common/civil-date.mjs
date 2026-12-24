export function civilDay(value) {
	if (typeof value !== 'string' || !/^20\d\d-(0[1-9]|1[0-2])-([0-2]\d|3[01])$/.test(value)) throw Error('Invalid date');
	const d = new Date(value + 'T00:00:00Z');
	if (!Number.isFinite(d.getTime()) || d.toISOString().slice(0, 10) !== value) throw Error('Invalid date');
	return value;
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
