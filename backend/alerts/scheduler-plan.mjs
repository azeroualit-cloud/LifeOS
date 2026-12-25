import { romeDay } from '../common/civil-date.mjs';
import { nutrientSummary } from '../nutrition/domain/nutrients.mjs';
const timePattern = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
const deliveries = ['sound', 'silent', 'quiet'];
const hour = 3600000;
const clock = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Rome', hourCycle: 'h23', hour: '2-digit', minute: '2-digit' });
const timeOf = (d) => clock.format(d);
export function shiftDay(day, n) {
	return new Date(Date.parse(day + 'T12:00:00Z') + n * 86400000).toISOString().slice(0, 10);
}
export function romeInstant(day, time) {
	if (!timePattern.test(time)) return null;
	const base = Date.parse(day + 'T' + time + ':00Z');
	// Europe/Rome uses UTC+1 or UTC+2. Verify wall clock; skip nonexistent spring-forward time.
	return [2, 1].map((offset) => new Date(base - offset * hour)).find((date) => romeDay(date) === day && timeOf(date) === time) ?? null;
}
function quiet(time, config) {
	const { from, to } = config ?? {};
	if (!timePattern.test(from ?? '') || !timePattern.test(to ?? '') || from === to) return false;
	return from < to ? time >= from && time < to : time >= from || time < to;
}
function weekdayOk(rule, day) {
	if (rule.days === undefined) return true;
	if (!Array.isArray(rule.days) || rule.days.some((x) => !Number.isInteger(x) || x < 1 || x > 7)) return false;
	return !rule.days.length || rule.days.includes(new Date(day + 'T12:00:00Z').getUTCDay() || 7);
}
function active(rule, type) {
	return (
		rule?.enabled === true &&
		rule.type === type &&
		typeof rule.id === 'string' &&
		rule.id.length > 0 &&
		rule.id.length <= 80 &&
		deliveries.includes(rule.delivery)
	);
}
const item = (id, rule, at, title, body) => ({
	id,
	rule: rule.id,
	at: at.toISOString(),
	title,
	body,
	delivery: rule.delivery,
	expires: new Date(at.getTime() + 18 * hour).toISOString(),
});
// Only existing server-side types are supported. Do not turn native rules or drafts into duplicate notifications.
export function planMicronutrients(doc, days, goals, now) {
	const today = romeDay(now),
		items = [],
		cache = new Map();
	const rules = doc.rules.filter((r) => active(r, 'micronutrientBelow'));
	const counts = new Map();
	for (const r of rules) {
		const key = r.id.slice(0, 40);
		counts.set(key, (counts.get(key) ?? 0) + 1);
	}
	for (const rule of rules) {
		const { percent, days: count, nutrient } = rule.params ?? {};
		if (
			!Number.isFinite(percent) ||
			percent <= 0 ||
			percent > 100 ||
			!Number.isInteger(count) ||
			count < 1 ||
			count > 30 ||
			counts.get(rule.id.slice(0, 40)) !== 1
		)
			continue;
		const time = rule.time ?? '20:00';
		if (!timePattern.test(time) || quiet(time, doc.quiet)) continue;
		let day = today,
			at = romeInstant(day, time);
		if (!at || at <= now) {
			day = shiftDay(day, 1);
			at = romeInstant(day, time);
		}
		if (!at || !weekdayOk(rule, day)) continue;
		if (!cache.has(count))
			cache.set(
				count,
				[...days.entries()]
					.filter(([d]) => d >= shiftDay(today, -2 * count) && d < today)
					.sort(([a], [b]) => b.localeCompare(a))
					.slice(0, count)
					.map(([, entries]) => nutrientSummary(entries, goals)),
			);
		const observations = cache.get(count);
		if (observations.length !== count) continue;
		const hits = observations[0]
			.filter((n) => nutrient === 'any' || nutrient === n.key)
			.flatMap((n) => {
				const series = observations.map((row) => row.find((v) => v.key === n.key));
				// Unknown, partial or estimated values are not proof of inadequate intake. A known zero counts.
				if (series.some((v) => !v || v.amount === null || v.partial || v.estimated || !v.goal || v.amount * 100 >= v.goal * percent))
					return [];
				return [{ name: n.name, avg: series.reduce((s, v) => s + (v.amount * 100) / v.goal, 0) / count }];
			})
			.sort((a, b) => a.avg - b.avg);
		if (!hits.length) continue;
		const label = hits
			.slice(0, 3)
			.map((x) => `${x.name} ${Math.round(x.avg)}%`)
			.join(', ');
		items.push(
			item(
				'srv-' + rule.id.slice(0, 40) + '-' + day,
				rule,
				at,
				typeof rule.name === 'string' && rule.name.trim() ? rule.name.slice(0, 160) : 'Micronutrienti bassi',
				`Negli ultimi ${count} giorni con diario: ${label} del riferimento${hits.length > 3 ? ` (e altri ${hits.length - 3})` : ''}. Apri Nutrizione per i dettagli.`,
			),
		);
	}
	const limit = Number.isInteger(doc.maxPerDay) && doc.maxPerDay > 0 ? Math.min(20, doc.maxPerDay) : 6;
	return items.sort((a, b) => a.at.localeCompare(b.at) || a.id.localeCompare(b.id)).slice(0, limit);
}
export function systemPlan(doc, healthReceived, alertsError, now) {
	const checks = [
		{ key: 'server', label: 'Sito e server', ok: true, detail: 'risponde' },
		{ key: 'alerts', label: 'Avvisi del server', ok: !alertsError, detail: alertsError ? 'dati non verificabili' : 'ok' },
	];
	if (Number.isFinite(healthReceived) && healthReceived > 0 && healthReceived <= now.getTime()) {
		const days = Math.floor((now.getTime() - healthReceived) / 86400000);
		checks.push({
			key: 'health',
			label: 'Salute dall�iPhone',
			ok: days < 3,
			detail: days < 1 ? 'oggi' : days === 1 ? 'ieri' : `${days} giorni fa`,
			since: new Date(healthReceived).toISOString(),
		});
	}
	const bad = checks
			.filter((c) => !c.ok)
			.map((c) => c.key)
			.sort()
			.join(','),
		old = doc.system ?? {};
	const changedAt = bad !== old.bad || !Number.isFinite(Date.parse(old.changedAt)) ? now.toISOString() : old.changedAt;
	const system = { checked: now.toISOString(), checks, bad, changedAt };
	const rule = doc.rules.find((r) => active(r, 'systemHealth'));
	if (!rule || !bad) return { system, message: null };
	let at = new Date(Math.ceil((Date.parse(changedAt) + 2 * 60000) / 60000) * 60000);
	if (quiet(timeOf(at), doc.quiet)) {
		let d = romeDay(at);
		if (timeOf(at) >= doc.quiet.to) d = shiftDay(d, 1);
		at = romeInstant(d, doc.quiet.to);
	}
	if (!at || at <= now) return { system, message: null };
	const id = 'srv-system-' + changedAt.replace(/\D/g, '').slice(0, 12);
	// A previously planned quiet-hours deferral stays queued until its original time.
	// An old unresolved problem without that exact receipt cannot be newly alerted.
	if (
		now.getTime() - Date.parse(changedAt) > 2 * hour &&
		!doc.inbox?.items?.some?.((x) => x.id === id && x.rule === rule.id && x.at === at.toISOString())
	)
		return { system, message: null };
	const failed = checks.filter((c) => !c.ok);
	return {
		system,
		message: item(
			id,
			rule,
			at,
			failed.length > 1 ? `${failed.length} problemi in LifeOS` : `${failed[0].label}: ${failed[0].detail}`,
			failed.map((c) => `${c.label}: ${c.detail}`).join(' � '),
		),
	};
}
