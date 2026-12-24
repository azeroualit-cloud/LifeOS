import { hubTables } from './schema.mjs';
const HUB_KEYS = [
	'nutrition-goals',
	'nutrition-targets',
	'alerts',
	'supplement-stacks',
	'finance-categories',
	'private-log',
	'app-layout',
	'event-types',
]; // CATEGORY-ADMIN-2026-11-24, NAV-E-SLOT-2026-11-25
function hubKey(key) {
	const k = String(key || '');
	if (!HUB_KEYS.includes(k)) throw Error('Impostazione sconosciuta.');
	return k;
}
export async function getSettings(env, key) {
	await hubTables(env);
	const k = hubKey(key);
	const row = await env.DB.prepare('SELECT doc, modified FROM web_settings WHERE key = ?').bind(k).first();
	let doc = {};
	try {
		doc = row ? JSON.parse(row.doc || '{}') : {};
	} catch {
		doc = {};
	}
	return { key: k, doc, modified: row ? Number(row.modified) : 0, ...(k === 'finance-categories' ? { financeCategoryRevision: 1 } : {}) };
}
/** Salva se più recente della copia sul server; restituisce sempre la copia valida. */
// The web and native category readers share the same historical string shape.
// Validate new documents, never normalize/relabel existing movement identities
// or remove unknown metadata. An explicitly empty document resets to built-ins.
function validateFinanceCategoryDoc(doc) {
	if (Object.keys(doc).length === 0) return;
	const label = (value) => typeof value === 'string' && value.trim().length > 0;
	if (
		!Array.isArray(doc.groups) ||
		!doc.groups.some((group) => Array.isArray(group?.items) && group.items.length > 0) ||
		!doc.groups.every(
			(group) =>
				group &&
				typeof group === 'object' &&
				!Array.isArray(group) &&
				label(group.name) &&
				Array.isArray(group.items) &&
				group.items.every(label),
		) ||
		(doc.income != null && (!Array.isArray(doc.income) || !doc.income.every(label)))
	) {
		throw Error('Categorie non valide: servono gruppi e voci testuali.');
	}
}
async function saveFinanceCategorySettings(env, key, doc, text, when, expectModified) {
	validateFinanceCategoryDoc(doc);
	if (!Number.isSafeInteger(when) || when >= Number.MAX_SAFE_INTEGER) throw Error('Data di modifica non valida.');
	const expected = expectModified === undefined ? null : expectModified;
	if (expectModified !== undefined && (typeof expected !== 'number' || !Number.isFinite(expected) || expected < 0))
		throw Error('Versione delle categorie non valida.');
	// A stale pre-read is not authoritative. Check inside the atomic upsert.
	// Category-only modified tokens advance even for two writes in one ms;
	// legacy clients still supply just the existing timestamp argument.
	const write = await env.DB.prepare(
		'INSERT INTO web_settings(key,doc,modified) SELECT ?,?,? WHERE ? IS NULL OR ?=0 OR EXISTS (SELECT 1 FROM web_settings WHERE key=? AND modified=?) ON CONFLICT(key) DO UPDATE SET doc=excluded.doc,modified=MAX(excluded.modified,web_settings.modified+1) WHERE web_settings.modified<=excluded.modified AND (? IS NULL OR web_settings.modified=?)',
	)
		.bind(key, text, when, expected, expected, key, expected, expected, expected)
		.run();
	const saved = Number(write?.meta?.changes ?? write?.changes ?? 0) > 0;
	return { saved, ...(await getSettings(env, key)), ...(expectModified === undefined ? {} : { checkedModified: expected }) };
}
export async function saveSettings(env, key, doc, modified, expectModified) {
	await hubTables(env);
	const k = hubKey(key),
		when = Number(modified);
	if (!Number.isFinite(when) || when <= 0) throw Error('Data di modifica non valida.');
	if (!doc || typeof doc !== 'object' || Array.isArray(doc)) throw Error('Impostazioni non valide.');
	const text = JSON.stringify(doc);
	if (text.length > (k === 'private-log' ? 400000 : 64000)) throw Error('Impostazioni troppo grandi.'); // LIFEOS_EVENT_TYPES_97
	if (k === 'finance-categories') return saveFinanceCategorySettings(env, k, doc, text, when, expectModified);
	const old = await env.DB.prepare('SELECT modified FROM web_settings WHERE key = ?').bind(k).first();
	if (old && Number(old.modified) > when) return { saved: false, ...(await getSettings(env, k)) };
	await env.DB.prepare(
		'INSERT INTO web_settings(key, doc, modified) VALUES (?,?,?) ON CONFLICT(key) DO UPDATE SET doc = excluded.doc, modified = excluded.modified',
	)
		.bind(k, text, when)
		.run();
	return { saved: true, ...(await getSettings(env, k)) };
}
/** Avvisi mostrati dall'iPhone, per vederli sul sito; ne restano gli ultimi 500. */
export async function addAlertLog(env, list) {
	await hubTables(env);
	if (!Array.isArray(list) || list.length > 100) throw Error('Elenco degli avvisi non valido.');
	let saved = 0;
	for (const item of list) {
		const v = item && typeof item === 'object' ? item : {};
		const at = new Date(v.at || '');
		if (!Number.isFinite(at.getTime())) continue;
		const id = String(v.id || '').slice(0, 80) || 'log-' + at.getTime();
		await env.DB.prepare('INSERT OR IGNORE INTO web_alert_log(id, rule, at, title, body) VALUES (?,?,?,?,?)')
			.bind(
				id,
				String(v.rule || '').slice(0, 80),
				at.toISOString(),
				String(v.title || '').slice(0, 160),
				String(v.body || '').slice(0, 600),
			)
			.run();
		saved++;
	}
	await env.DB.prepare('DELETE FROM web_alert_log WHERE id NOT IN (SELECT id FROM web_alert_log ORDER BY at DESC LIMIT 500)').run();
	return { saved };
}
export async function listAlertLog(env, limit) {
	await hubTables(env);
	const n = Math.max(1, Math.min(500, Math.floor(Number(limit) || 100)));
	const { results } = await env.DB.prepare('SELECT * FROM web_alert_log ORDER BY at DESC LIMIT ?').bind(n).all();
	return { entries: results };
}

// LIFEOS_EVENT_OPS_107 (Nas 13/12 sera, «eventi personali non caricano»): il Worker dell'app riceve le stesse operazioni per id
// del sito (applyEventOps / applyTypeOps, da web/events-api.js del ramo eventi 81a0c10), così l'app non deve più riscrivere
// tutto il registro con saveSettings. Stesse righe di web_settings («private-log», «event-types»).
