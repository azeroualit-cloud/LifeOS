import { civilDay } from '../../common/civil-date.mjs';
export function habitSchedule(raw) {
	const v = raw == null ? { mode: 'daily' } : JSON.parse(raw);
	if (!v || typeof v !== 'object' || !['daily', 'interval', 'weekdays'].includes(v.mode)) throw Error('Invalid habit schedule');
	const { mode, startDate = '', intervalDays = 1, weekdays = [] } = v;
	if (startDate) civilDay(startDate);
	if (mode !== 'daily' && !startDate) throw Error('Invalid habit start');
	if (mode === 'interval' && (!Number.isInteger(intervalDays) || intervalDays < 1 || intervalDays > 365))
		throw Error('Invalid habit interval');
	if (mode === 'weekdays' && (!Array.isArray(weekdays) || !weekdays.length || weekdays.some((d) => !Number.isInteger(d) || d < 1 || d > 7)))
		throw Error('Invalid habit weekdays');
	return {
		mode,
		startDate,
		intervalDays: mode === 'interval' ? intervalDays : 1,
		weekdays: mode === 'weekdays' ? [...new Set(weekdays)].sort((a, b) => a - b) : [],
	};
}
export function habitDue(raw, day) {
	const s = habitSchedule(raw);
	civilDay(day);
	if (s.startDate && day < s.startDate) return false;
	if (s.mode === 'daily') return true;
	if (s.mode === 'weekdays') return s.weekdays.includes(((new Date(day + 'T12:00:00Z').getUTCDay() + 6) % 7) + 1);
	return Math.round((Date.parse(day + 'T12:00:00Z') - Date.parse(s.startDate + 'T12:00:00Z')) / 86400000) % s.intervalDays === 0;
}
