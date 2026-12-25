import { useState, useSyncExternalStore } from 'react';
import { monthBounds, todayRome } from '../../core/format';
// Same breakpoint as the existing MonthGrid month-to-agenda layout.
const query = '(max-width: 680px)';
function subscribe(cb: () => void) {
	const media = matchMedia(query);
	media.addEventListener('change', cb);
	return () => media.removeEventListener('change', cb);
}
const snapshot = () => matchMedia(query).matches;
function inside(day: string, from: string, max: string) {
	if (!/^20\d\d-\d\d-\d\d$/.test(day) || day < from || day > max) return false;
	const parsed = new Date(day + 'T00:00:00Z');
	return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === day;
}
export function useCalendarDay(month: string, serverToday?: string) {
	const mobile = useSyncExternalStore(subscribe, snapshot),
		[monthView, setMonthView] = useState(false),
		[requested, setRequested] = useState('');
	const { from, to } = monthBounds(month),
		max = new Date(Date.parse(to + 'T00:00:00Z') - 86400000).toISOString().slice(0, 10),
		today = serverToday ?? todayRome();
	const day = inside(requested, from, max) ? requested : inside(today, from, max) ? today : from;
	return {
		mobile,
		dayMode: mobile && !monthView,
		day,
		from,
		max,
		select(next: string) {
			if (inside(next, from, max)) setRequested(next);
		},
		toggle() {
			setMonthView((v) => !v);
		},
	};
}
