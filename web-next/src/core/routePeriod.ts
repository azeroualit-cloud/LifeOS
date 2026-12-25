import { useEffect, useRef, useState, type RefObject } from 'react';
import { currentMonth, todayRome } from './format';
const aliases: Record<string, string> = { today: 'dashboard', tasks: 'activities', extras: 'plans', admin: 'catalog' };
const periods = { dashboard: 'day', nutrition: 'day', budget: 'month', calendar: 'month' } as const;
type PeriodRoute = keyof typeof periods;
export function routeId(hash: string) {
	const path = hash.slice(1).split('?')[0] || 'dashboard';
	return Object.hasOwn(aliases, path) ? aliases[path]! : path;
}
function validPeriod(route: PeriodRoute, v: string) {
	if (periods[route] === 'month') return /^20\d\d-(0[1-9]|1[0-2])$/.test(v);
	if (!/^20\d\d-(0[1-9]|1[0-2])-([0-2]\d|3[01])$/.test(v)) return false;
	const day = new Date(v + 'T00:00:00Z');
	return Number.isFinite(day.getTime()) && day.toISOString().slice(0, 10) === v;
}
function defaultPeriod(route: PeriodRoute) {
	return periods[route] === 'day' ? todayRome() : currentMonth();
}
export function periodHref(route: PeriodRoute, period: string) {
	return validPeriod(route, period) ? '#' + route + '?' + periods[route] + '=' + period : '#' + route;
}
function readPeriod(route: PeriodRoute, hash: string) {
	const raw = hash.slice(1).split('?');
	if (routeId(hash) !== route || raw.length !== 2) return defaultPeriod(route);
	const q = new URLSearchParams(raw[1]);
	const value = q.get(periods[route]);
	return [...q.keys()].length === 1 && value && validPeriod(route, value) ? value : defaultPeriod(route);
}
function replacePeriod(route: PeriodRoute, period: string) {
	const url = periodHref(route, period);
	if (window.location.hash !== url) window.history.replaceState(window.history.state, '', url);
}
// Picker writes replace the current history entry; normal links still navigate.
// Route identity excludes the period so same-page preferences and drafts never
// remount. A browser hash navigation cannot silently retarget an active editor.
export function useRoutePeriod(route: PeriodRoute | null, guard?: RefObject<boolean>) {
	const [period, setPeriod] = useState(() => (route ? readPeriod(route, window.location.hash) : currentMonth()));
	const active = useRef(period);
	useEffect(() => {
		if (!route) return;
		function onHash() {
			if (!route || routeId(window.location.hash) !== route) return;
			const next = readPeriod(route, window.location.hash);
			if (guard?.current && next !== active.current) {
				replacePeriod(route, active.current);
				return;
			}
			active.current = next;
			setPeriod(next);
		}
		window.addEventListener('hashchange', onHash);
		return () => window.removeEventListener('hashchange', onHash);
	}, [route, guard]);
	function select(next: string) {
		// A link updates location before hashchange unmounts the previous picker.
		if (route && routeId(window.location.hash) !== route) return;
		if (!route || validPeriod(route, next)) {
			active.current = next;
			setPeriod(next);
			if (route) replacePeriod(route, next);
		}
	}
	return [period, select] as const;
}
