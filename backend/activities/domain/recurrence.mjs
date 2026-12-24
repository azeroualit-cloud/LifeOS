import { civilDay } from '../../common/civil-date.mjs';
export function monthBounds(month) {
	if (typeof month !== 'string' || !/^20\d\d-(0[1-9]|1[0-2])$/.test(month)) throw Error('Invalid month');
	const [y, m] = month.split('-').map(Number);
	return { low: month + '-01', high: new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 10) };
}
// Calendar days are civil dates (not timestamps). Preserve legacy end-of-month clamping.
export function expandEvents(rows, low, high) {
	const out = [];
	for (const e of rows) {
		const start = civilDay(e.day),
			base = new Date(start + 'T12:00:00Z');
		for (let n = 0; n < 12000; n++) {
			let day = start;
			if (n) {
				if (!e.frequency || e.frequency === 'none') break;
				if (e.frequency === 'weekly') day = new Date(+base + n * 7 * 86400000).toISOString().slice(0, 10);
				else if (['monthly', 'yearly'].includes(e.frequency)) {
					const y = base.getUTCFullYear(),
						m = base.getUTCMonth() + n * (e.frequency === 'yearly' ? 12 : 1),
						last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
					day = new Date(Date.UTC(y, m, Math.min(base.getUTCDate(), last), 12)).toISOString().slice(0, 10);
				} else throw Error('Invalid event recurrence');
			}
			if (day >= high || (e.until_day && day > e.until_day)) break;
			if (day >= low) out.push({ ...e, day, series_day: start });
		}
	}
	return out.sort((a, b) => a.day.localeCompare(b.day) || (a.start_time || '').localeCompare(b.start_time || '') || a.id - b.id);
}
