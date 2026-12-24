import { requireSinglePrincipal, scopeQuery } from '../common/legacy-scope.mjs';
import { sha256 } from '../common/hash.mjs';
import { stableJSON } from '../common/canonical-json.mjs';
import { romeDay } from '../common/civil-date.mjs';
const key = 'web_forecast_settings_v1';
const invalid = () => {
	throw Error('Invalid forecast setting');
};
const record = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
function amount(v, min, max) {
	if (v === null || v === undefined) return null;
	if (typeof v !== 'number' && (typeof v !== 'string' || !v.trim())) invalid();
	const n = typeof v === 'number' ? v : Number(v);
	if (!Number.isFinite(n) || n < min || n > max) invalid();
	return Math.round(n);
}
export function normalizeForecast(input, strict = false) {
	if (!record(input)) invalid();
	if (
		strict &&
		(['saving', 'a13', 'a14'].some((k) => input[k] !== null && input[k] !== undefined && typeof input[k] !== 'number') ||
			(input.horizon !== undefined && typeof input.horizon !== 'number'))
	)
		invalid();
	const from = input.from === null || input.from === undefined || input.from === '' ? null : input.from;
	if (from !== null && (typeof from !== 'string' || !/^20\d\d-(0[1-9]|1[0-2])$/.test(from) || from > romeDay().slice(0, 7))) invalid();
	const horizon = input.horizon === undefined ? 12 : Number(input.horizon);
	if (![6, 12, 24].includes(horizon)) invalid();
	if ((input.b13 !== undefined && typeof input.b13 !== 'boolean') || (input.b14 !== undefined && typeof input.b14 !== 'boolean')) invalid();
	return {
		saving: amount(input.saving, -100000, 100000),
		horizon,
		b13: input.b13 !== false,
		b14: input.b14 !== false,
		a13: amount(input.a13, 0, 100000),
		a14: amount(input.a14, 0, 100000),
		from,
	};
}
async function state(db, principal, scope) {
	const [owner, rows] = await db.batch([db.prepare(scopeQuery), db.prepare('SELECT value FROM os_meta WHERE key=?').bind(key)]);
	requireSinglePrincipal(scope, owner.results, principal);
	const raw = rows.results[0]?.value ?? null,
		doc = raw === null ? {} : JSON.parse(raw);
	const settings = normalizeForecast(doc);
	return { raw, doc, settings, token: await sha256(JSON.stringify([key, raw])) };
}
export async function readForecastSettings(db, principal, scope) {
	const old = await state(db, principal, scope);
	return { settings: old.settings, configured: old.raw !== null, token: old.token };
}
export async function readLegacyForecast(db, principal, scope) {
	const old = await state(db, principal, scope);
	return old.raw === null ? null : old.settings;
}
async function cas(db, principal, old, doc) {
	const r = await db
		.prepare(
			'INSERT INTO os_meta(key,value) SELECT ?,? WHERE (SELECT COUNT(*) FROM finance_catalog_revision)=1 AND EXISTS(SELECT 1 FROM finance_catalog_revision WHERE account_id=?) AND ((? IS NULL AND NOT EXISTS(SELECT 1 FROM os_meta WHERE key=?)) OR EXISTS(SELECT 1 FROM os_meta WHERE key=? AND value IS ?)) ON CONFLICT(key) DO UPDATE SET value=excluded.value WHERE os_meta.value IS ?',
		)
		.bind(key, JSON.stringify(doc), principal, old.raw, key, key, old.raw, old.raw)
		.run();
	return r.meta.changes === 1;
}
export async function writeForecastSettings(db, principal, scope, input) {
	if (typeof input?.expectedToken !== 'string') invalid();
	const old = await state(db, principal, scope),
		settings = normalizeForecast(input.settings, true);
	if (stableJSON(old.settings) === stableJSON(settings) && old.raw !== null) return { status: 'applied' };
	if (input.expectedToken !== old.token) return { status: 'stale' };
	return (await cas(db, principal, old, { ...old.doc, ...settings })) ? { status: 'applied' } : { status: 'stale' };
}
export async function writeLegacyForecast(db, principal, scope, input, expected) {
	const old = await state(db, principal, scope),
		settings = normalizeForecast(input);
	if (old.raw !== null && stableJSON(old.settings) === stableJSON(settings)) return old.settings;
	if (old.raw !== null && expected !== old.token) throw Error('Forecast revision required');
	if (!(await cas(db, principal, old, { ...old.doc, ...settings }))) throw Error('Forecast revision conflict');
	return settings;
}
