import { defaultTdeeCriteria, estimateTdee, trendWeight } from './tdee-model.mjs';
import { readVersionedSetting, compareAndSetSetting, settingEqual } from '../common/versioned-setting.mjs';
import { civilDay, romeDay } from '../common/civil-date.mjs';
import { requireSinglePrincipal, scopeQuery } from '../common/legacy-scope.mjs';
import { healthSummary } from '../nutrition/domain/health.mjs';
import { json, problem, writeGuard, boundedJSON } from '../common/http.mjs';
import { clientScope } from '../common/hash.mjs';
const key = 'tdee-criteria-v1';
const read = (db, principal, scope) => readVersionedSetting(db, principal, scope, key);
const valid = (c) =>
	!!c &&
	Number.isInteger(c.days) &&
	c.days >= 7 &&
	c.days <= 28 &&
	Number.isFinite(c.energyPerKG) &&
	c.energyPerKG >= 7000 &&
	c.energyPerKG <= 8500 &&
	Number.isInteger(c.maxMissingPercent) &&
	c.maxMissingPercent >= 0 &&
	c.maxMissingPercent <= 30 &&
	['median', 'regression'].includes(c.slope);
export async function readTdee(db, principal, scope, rawDay, today = romeDay()) {
	const day = civilDay(rawDay);
	if (day > today) throw Error('Invalid date');
	const old = await read(db, principal, scope),
		criteria = old.raw === null ? defaultTdeeCriteria : old.doc.criteria;
	if (!valid(criteria)) throw Error('Invalid stored criteria');
	const from = new Date(Date.parse(day + 'T12:00:00Z') - 365 * 86400000).toISOString().slice(0, 10),
		[owner, rows] = await db.batch([
			db.prepare(scopeQuery),
			db
				.prepare(
					"SELECT uuid,type,start,day,value,unit,sync_id,sync_version,received FROM web_health_samples WHERE day>=? AND day<=? AND type IN ('HKQuantityTypeIdentifierBodyMass','HKQuantityTypeIdentifierDietaryEnergyConsumed') ORDER BY day,start,uuid LIMIT 50001",
				)
				.bind(from, day),
		]);
	requireSinglePrincipal(scope, owner.results, principal);
	if (rows.results.length > 50000) throw Error('TDEE sample capacity');
	const groups = new Map();
	for (const r of rows.results) {
		if (!Number.isFinite(Date.parse(r.start)) || romeDay(new Date(r.start)) !== r.day) throw Error('Invalid health date');
		const list = groups.get(r.day) ?? [];
		list.push(r);
		groups.set(r.day, list);
	}
	const days = [...groups].map(([day, rs]) => ({
		day,
		weight:
			rs.filter((r) => r.type === 'HKQuantityTypeIdentifierBodyMass' && r.unit === 'kg' && Number.isFinite(r.value) && r.value > 0).at(-1)
				?.value ?? null,
		calories: healthSummary(rs).calories.observedTotal,
	}));
	const fresh = await read(db, principal, scope);
	if (old.token !== fresh.token) throw Error('Criteria changed; retry');
	return {
		day,
		criteria,
		configured: old.raw !== null,
		token: old.token,
		estimate: estimateTdee(days, day, criteria),
		trend: trendWeight(days),
		source: 'synced-healthkit-only',
		nativeCriteriaSynced: false,
	};
}
export async function writeTdeeCriteria(db, principal, scope, input) {
	if (typeof input?.expectedToken !== 'string' || !valid(input.criteria)) throw Error('Invalid TDEE criteria');
	const old = await read(db, principal, scope),
		doc = {
			...old.doc,
			criteria: {
				days: input.criteria.days,
				energyPerKG: input.criteria.energyPerKG,
				maxMissingPercent: input.criteria.maxMissingPercent,
				slope: input.criteria.slope,
			},
		};
	if (settingEqual(old.doc, doc)) return { status: 'applied' };
	if (old.token !== input.expectedToken) return { status: 'stale' };
	const modified = Math.max(Date.now(), Math.floor(old.modified) + 1);
	return (await compareAndSetSetting(db, principal, old, doc, modified)) ? { status: 'applied' } : { status: 'stale' };
}
export async function handleTdee(request, { DB, principal, ledgerScope }) {
	const url = new URL(request.url);
	try {
		if (request.method === 'GET')
			return json({
				...(await readTdee(DB, principal, ledgerScope, url.searchParams.get('day'))),
				clientScope: await clientScope(principal),
			});
		if (request.method !== 'POST') return problem('Method not allowed', 405);
		const guard = await writeGuard(request, url, principal);
		if (guard) return guard;
		let input;
		try {
			input = await boundedJSON(request, 4000);
		} catch {
			return problem('Invalid body', 400);
		}
		const r = await writeTdeeCriteria(DB, principal, ledgerScope, input);
		return json(r, r.status === 'applied' ? 200 : 409);
	} catch (e) {
		return /^Invalid (date|TDEE criteria)$/.test(e.message) ? problem('Invalid TDEE request', 400) : problem('TDEE unavailable', 503);
	}
}
