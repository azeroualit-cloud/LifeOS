import { civilDay } from '../../common/civil-date.mjs';
import { requireSinglePrincipal, scopeQuery } from '../../common/legacy-scope.mjs';
import { decodeDiary, decodeGoals, macroSummary } from '../domain/diary.mjs';
import { nutrientSummary, percent } from '../domain/nutrients.mjs';
export async function readNutritionPeriod(db, principal, scope, rawFrom, rawTo) {
	const from = civilDay(rawFrom),
		to = civilDay(rawTo),
		first = Date.parse(from + 'T12:00:00Z'),
		last = Date.parse(to + 'T12:00:00Z'),
		count = (last - first) / 86400000 + 1;
	if (!Number.isInteger(count) || count < 1 || count > 366) throw Error('Invalid nutrition period');
	const [owners, rows, settings] = await db.batch([
		db.prepare(scopeQuery),
		db.prepare('SELECT * FROM web_food_diary WHERE deleted=0 AND day BETWEEN ? AND ? ORDER BY day,at,id LIMIT 20001').bind(from, to),
		db.prepare("SELECT key,doc,modified FROM web_settings WHERE key IN ('nutrition-targets','nutrition-goals')"),
	]);
	requireSinglePrincipal(scope, owners.results, principal);
	if (rows.results.length > 20000) throw Error('Diary capacity');
	const { targets, goals } = decodeGoals(settings.results),
		byDay = new Map(),
		seen = new Set();
	for (const r of rows.results) {
		if (seen.has(r.id.toLowerCase())) throw Error('Invalid diary identity');
		seen.add(r.id.toLowerCase());
		const group = byDay.get(r.day) ?? [];
		group.push(r);
		byDay.set(r.day, group);
	}
	const days = [];
	for (let i = 0; i < count; i++) {
		const day = new Date(first + i * 86400000).toISOString().slice(0, 10),
			entries = decodeDiary(byDay.get(day) ?? [], day),
			macros = macroSummary(entries, targets, goals),
			nutrients = nutrientSummary(entries, goals.micro);
		if (!entries.length) for (const m of Object.values(macros)) m.amount = null;
		days.push({ day, entries: entries.length, macros, nutrients });
	}
	const knownDays = days.filter((d) => d.entries > 0),
		nutrients = days[0].nutrients.map((base, index) => {
			const vals = knownDays.map((d) => d.nutrients[index]),
				known = vals.filter((n) => n.amount !== null),
				amount = known.length ? known.reduce((s, n) => s + n.amount, 0) / known.length : null;
			return {
				...base,
				amount,
				percent: percent(amount, base.goal),
				partial: vals.some((v) => v.partial),
				estimated: vals.some((v) => v.estimated),
				daysWithValues: known.length,
				daysWithEntries: knownDays.length,
				observedEntries: known.reduce((s, n) => s + n.observedEntries, 0),
			};
		});
	return {
		from,
		to,
		days: days.map((d) => ({ ...d, nutrients: Object.fromEntries(d.nutrients.map((n) => [n.key, n.amount])) })),
		nutrients,
		daysWithEntries: knownDays.length,
	};
}
