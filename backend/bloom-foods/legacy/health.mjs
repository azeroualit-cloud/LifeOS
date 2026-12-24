import { hsTables } from './schema.mjs';
const HS_UUID = /^[0-9A-Fa-f]{8}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{12}$/;
const hsDayFormat = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Rome', year: 'numeric', month: '2-digit', day: '2-digit' });
const hsText = (v, max) => String(v ?? '').slice(0, max);
/** Dati in più di un allenamento (attività, kcal, distanza): oggetto piccolo, altrimenti vuoto. */
const hsDetail = (v) => {
	if (!v || typeof v !== 'object' || Array.isArray(v)) return '{}';
	const text = JSON.stringify(v);
	return text.length > 2000 ? '{}' : text;
};
function hsClean(input) {
	const v = input && typeof input === 'object' ? input : {};
	const uuid = String(v.uuid || '');
	if (!HS_UUID.test(uuid)) throw Error('Campione di Salute senza identificativo valido.');
	const type = String(v.type || '');
	// HEALTH-B6-109: «VitaminB6» e «VitaminB12» hanno cifre; prima venivano rifiutati e la sync dell'app si fermava lì.
	if (!/^HK[A-Za-z0-9]{3,80}$/.test(type)) throw Error('Tipo di dato di Salute non valido.');
	const start = new Date(v.start || ''),
		end = new Date(v.end || v.start || '');
	if (!Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime())) throw Error('Data del campione di Salute non valida.');
	const value = Number(v.value);
	if (!Number.isFinite(value) || Math.abs(value) > 1e9) throw Error('Valore del campione di Salute non valido.');
	return {
		uuid: uuid.toUpperCase(),
		type,
		start: start.toISOString(),
		end: end.toISOString(),
		day: hsDayFormat.format(start),
		value,
		unit: hsText(v.unit, 16),
		source: hsText(v.source, 120),
		sync_id: hsText(v.syncId, 160),
		sync_version: Math.max(0, Math.floor(Number(v.syncVersion) || 0)),
		food: hsText(v.food, 160),
		detail: hsDetail(v.detail),
	};
}
/** Salva o aggiorna fino a 1000 campioni con una sola query (json_each): ripetibile senza doppioni. */
export async function importHealthSamples(env, list) {
	await hsTables(env);
	if (!Array.isArray(list) || list.length > 1000) throw Error('Elenco dei campioni di Salute non valido.');
	if (!list.length) return { saved: 0 };
	const rows = list.map(hsClean),
		now = Date.now();
	await env.DB.prepare(
		"INSERT INTO web_health_samples(uuid,type,start,end,day,value,unit,source,sync_id,sync_version,food,detail,received) SELECT json_extract(value,'$.uuid'),json_extract(value,'$.type'),json_extract(value,'$.start'),json_extract(value,'$.end'),json_extract(value,'$.day'),json_extract(value,'$.value'),json_extract(value,'$.unit'),json_extract(value,'$.source'),json_extract(value,'$.sync_id'),json_extract(value,'$.sync_version'),json_extract(value,'$.food'),json_extract(value,'$.detail'),? FROM json_each(?) WHERE true ON CONFLICT(uuid) DO UPDATE SET type=excluded.type,start=excluded.start,end=excluded.end,day=excluded.day,value=excluded.value,unit=excluded.unit,source=excluded.source,sync_id=excluded.sync_id,sync_version=excluded.sync_version,food=excluded.food,detail=excluded.detail,received=excluded.received",
	)
		.bind(now, JSON.stringify(rows))
		.run();
	return { saved: rows.length };
}
/** Toglie i campioni cancellati in Salute (uuid); quelli già assenti sono ignorati. */
export async function deleteHealthSamples(env, list) {
	await hsTables(env);
	if (!Array.isArray(list) || list.length > 1000) throw Error('Elenco dei campioni di Salute non valido.');
	const ids = list
		.map((v) => String(v || ''))
		.filter((v) => HS_UUID.test(v))
		.map((v) => v.toUpperCase());
	if (!ids.length) return { removed: 0 };
	await env.DB.prepare('DELETE FROM web_health_samples WHERE uuid IN (SELECT value FROM json_each(?))').bind(JSON.stringify(ids)).run();
	return { removed: ids.length };
}
/** Quanti campioni ci sono per tipo, con il primo e l'ultimo giorno. */
export async function healthSyncSummary(env) {
	await hsTables(env);
	const { results } = await env.DB.prepare(
		'SELECT type, COUNT(*) AS count, MIN(day) AS first, MAX(day) AS last FROM web_health_samples GROUP BY type ORDER BY type',
	).all();
	return { version: 1, types: results.map((r) => ({ type: r.type, count: Number(r.count), first: r.first, last: r.last })) };
}
/** Totali per giorno e tipo fra due giorni compresi; `lifeos` = parte che viene dai pasti del diario (già in web_food_diary). */
/** Allenamenti fra due giorni compresi, per il calendario. */
export async function listHealthWorkouts(env, fromDay, toDay) {
	await hsTables(env);
	const re = /^\d{4}-\d{2}-\d{2}$/;
	if (!re.test(String(fromDay)) || !re.test(String(toDay))) throw Error('Intervallo di giorni non valido.');
	const { results } = await env.DB.prepare(
		"SELECT uuid, start, end, day, value, unit, source, detail FROM web_health_samples WHERE type = 'HKWorkoutTypeIdentifier' AND day >= ? AND day <= ? ORDER BY start LIMIT 5000",
	)
		.bind(fromDay, toDay)
		.all();
	return {
		version: 1,
		workouts: results.map((r) => ({
			...r,
			detail: (() => {
				try {
					return JSON.parse(r.detail || '{}');
				} catch {
					return {};
				}
			})(),
		})),
	};
}
export async function listHealthDays(env, fromDay, toDay) {
	await hsTables(env);
	const re = /^\d{4}-\d{2}-\d{2}$/;
	if (!re.test(String(fromDay)) || !re.test(String(toDay))) throw Error('Intervallo di giorni non valido.');
	const { results } = await env.DB.prepare(
		"SELECT day, type, unit, SUM(value) AS sum, MIN(value) AS min, MAX(value) AS max, COUNT(*) AS count, SUM(CASE WHEN sync_id LIKE 'lifeos-nutrition-%' THEN value ELSE 0 END) AS lifeos FROM web_health_samples WHERE day >= ? AND day <= ? GROUP BY day, type, unit ORDER BY day, type LIMIT 20000",
	)
		.bind(fromDay, toDay)
		.all();
	return { version: 1, days: results };
}

/** Gateway dell'app: stesse tabelle del sito, nessun metodo arbitrario. Restituisce undefined se il metodo non è suo. */
