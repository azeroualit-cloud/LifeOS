import { civilDay, romeDay } from '../common/civil-date.mjs';
import { scopeQuery, requireSinglePrincipal } from '../common/legacy-scope.mjs';
import { healthSummary, healthTypes } from '../nutrition/domain/health.mjs';
import { clientScope } from '../common/hash.mjs';
import { json, problem } from '../common/http.mjs';
const types = [...healthTypes, 'HKQuantityTypeIdentifierBodyMass', 'HKQuantityTypeIdentifierStepCount', 'HKWorkoutTypeIdentifier'];
export async function readHealth(db, principal, scope, rawFrom, rawTo) {
	const from = civilDay(rawFrom),
		to = civilDay(rawTo),
		first = Date.parse(from + 'T12:00:00Z'),
		last = Date.parse(to + 'T12:00:00Z'),
		count = (last - first) / 86400000 + 1;
	if (!Number.isInteger(count) || count < 1 || count > 366) throw Error('Invalid health period');
	const [owners, rows] = await db.batch([
		db.prepare(scopeQuery),
		db
			.prepare(
				'SELECT * FROM web_health_samples WHERE day>=? AND day<=? AND type IN (' +
					types.map(() => '?').join(',') +
					') ORDER BY day,start,uuid LIMIT 50001',
			)
			.bind(from, to, ...types),
	]);
	requireSinglePrincipal(scope, owners.results, principal);
	if (rows.results.length > 50000) throw Error('Health capacity');
	const byDay = new Map();
	let received = null;
	for (const r of rows.results) {
		if (!Number.isFinite(Date.parse(r.start)) || romeDay(new Date(r.start)) !== r.day) throw Error('Invalid health date');
		const data = byDay.get(r.day) ?? [];
		data.push(r);
		byDay.set(r.day, data);
		if (Number.isFinite(r.received) && r.received > 0) received = Math.max(received ?? 0, r.received);
	}
	const days = Array.from({ length: count }, (_, i) => {
		const day = new Date(first + i * 86400000).toISOString().slice(0, 10),
			rs = byDay.get(day) ?? [],
			m = healthSummary(rs),
			weights = rs.filter(
				(r) => r.type === 'HKQuantityTypeIdentifierBodyMass' && r.unit === 'kg' && Number.isFinite(r.value) && r.value > 0,
			),
			steps = rs.filter(
				(r) => r.type === 'HKQuantityTypeIdentifierStepCount' && r.unit === 'count' && Number.isFinite(r.value) && r.value >= 0,
			);
		return {
			day,
			weight: weights.at(-1)?.value ?? null,
			calories: m.calories.observedTotal,
			protein: m.protein.observedTotal,
			carbohydrate: m.carbohydrate.observedTotal,
			fat: m.fat.observedTotal,
			fibre: m.fibre.observedTotal,
			steps: steps.length ? steps.reduce((s, r) => s + r.value, 0) : null,
		};
	});
	return { from, to, days, received, source: 'healthkit-synced-samples' };
}
export async function handleHealth(request, { DB, principal, ledgerScope }) {
	if (typeof principal !== 'string' || !principal.trim()) return problem('Unauthorized', 401);
	if (request.method !== 'GET') return problem('Method not allowed', 405);
	const p = new URL(request.url).searchParams;
	try {
		return json({
			...(await readHealth(DB, principal, ledgerScope, p.get('from'), p.get('to'))),
			clientScope: await clientScope(principal),
		});
	} catch (e) {
		return /^Invalid (date|health period)$/.test(e.message) ? problem('Invalid query', 400) : problem('Health unavailable', 503);
	}
}
