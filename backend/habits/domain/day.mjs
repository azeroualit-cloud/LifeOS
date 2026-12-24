import { romeDay } from '../../common/civil-date.mjs';
export const addHabitDays = (day, n) => new Date(Date.parse(day + 'T12:00:00Z') + n * 86400000).toISOString().slice(0, 10);
export function habitDayAt(now, previous) {
	const today = romeDay(now),
		hour = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Rome', hour: '2-digit', hourCycle: 'h23' }).format(now));
	return hour < (previous === 'night' ? 7 : 5) ? addHabitDays(today, -1) : today;
}
export async function activeHabitDay(db, now = new Date()) {
	const previous = await db
		.prepare('SELECT kind FROM os_shifts WHERE day=?')
		.bind(addHabitDays(romeDay(now), -1))
		.first();
	return habitDayAt(now, previous?.kind);
}
