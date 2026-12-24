import { nbTables } from './schema.mjs';
import { nbId, nbNum, nbText } from './shared.mjs';
/* ---- Diario alimentare (FOOD-DIARY-SERVER-2026-11-22) ----
   Una riga per pasto. Campi leggibili dal sito (data, nome, quantità, macro) + `app`, la voce
   completa dell'app (micronutrienti, alcol, porzioni...). Vince la modifica più recente (`modified`,
   millisecondi). Le eliminazioni restano come righe `deleted` perché telefono e sito le ricevano. */
const ndDay = (iso) => {
	const d = new Date(iso);
	if (!Number.isFinite(d.getTime())) throw Error('Data del pasto non valida.');
	return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Rome', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
};
const ndRow = (r) => ({
	id: r.id,
	day: r.day,
	at: r.at,
	name: r.name,
	grams: r.grams,
	ml: r.ml,
	kcal: r.kcal,
	protein: r.protein,
	carbs: r.carbs,
	fat: r.fat,
	fibre: r.fibre,
	revision: r.revision,
	modified: r.modified,
	deleted: r.deleted === 1,
	app: (() => {
		try {
			return JSON.parse(r.app || '{}');
		} catch {
			return {};
		}
	})(),
});
const diaryUUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
// UUID.uuidString uses uppercase, while old browser UUIDs can be lowercase.
// Keep the original primary key. Arbitrary legacy keys remain case-sensitive.
async function previousDiaryRow(env, id) {
	if (!diaryUUID.test(id)) {
		return env.DB.prepare('SELECT * FROM web_food_diary WHERE id = ?').bind(id).first();
	}
	return env.DB.prepare('SELECT * FROM web_food_diary WHERE id IN (?,?,?) ORDER BY (id = ?) DESC, modified DESC LIMIT 1')
		.bind(id, id.toLowerCase(), id.toUpperCase(), id)
		.first();
}
function ndClean(input) {
	const v = input && typeof input === 'object' ? input : {};
	const id = nbId(v.id, 'diary-');
	// Legacy entries may omit app.id. An explicitly supplied ID must match the row.
	if (
		v.app &&
		Object.hasOwn(v.app, 'id') &&
		(typeof v.app.id !== 'string' || (v.app.id !== id && (!diaryUUID.test(id) || v.app.id.toLowerCase() !== id.toLowerCase())))
	) {
		throw Error('Identificativo della voce discordante.');
	}
	const at = new Date(v.at || '');
	if (!Number.isFinite(at.getTime())) throw Error('Data del pasto non valida.');
	const modified = Number(v.modified);
	if (!Number.isFinite(modified) || modified <= 0) throw Error('Data di modifica non valida.');
	const app = v.app && typeof v.app === 'object' ? JSON.stringify(v.app) : '{}';
	if (app.length > 24000) throw Error('Voce del diario troppo grande.');
	return {
		id,
		at: at.toISOString(),
		day: ndDay(at.toISOString()),
		name: nbText(v.name, 160, ''),
		grams: nbNum(v.grams, 100000),
		ml: nbNum(v.ml, 100000),
		kcal: nbNum(v.kcal, 100000),
		protein: nbNum(v.protein, 10000),
		carbs: nbNum(v.carbs, 10000),
		fat: nbNum(v.fat, 10000),
		fibre: nbNum(v.fibre, 10000),
		revision: Math.max(0, Math.floor(Number(v.revision) || 0)),
		modified,
		app,
	};
}
/** Modifiche dal momento `since` (millisecondi, 0 = tutto), eliminazioni comprese. */
export async function listFoodDiary(env, since, lookup) {
	await nbTables(env);
	const from = Number(since) > 0 ? Number(since) : 0;
	if (from === Number.MAX_VALUE && lookup !== undefined) {
		if (
			!Array.isArray(lookup) ||
			!lookup.length ||
			lookup.length > 80 ||
			lookup.some((id) => typeof id !== 'string' || !diaryUUID.test(id)) ||
			new Set(lookup.map((id) => id.toLowerCase())).size !== lookup.length
		)
			throw Error('Identificativi del diario non validi.');
		const marks = lookup.map(() => '?').join(',');
		const { results } = await env.DB.prepare(`SELECT * FROM web_food_diary WHERE id COLLATE NOCASE IN (${marks})`)
			.bind(...lookup)
			.all();
		if (!Array.isArray(results) || new Set(results.map((r) => r.id.toLowerCase())).size !== results.length)
			throw Error('Risposta del diario ambigua.');
		return { importLookup: true, entries: results.map(ndRow) };
	}
	const { results } = await env.DB.prepare('SELECT * FROM web_food_diary WHERE modified > ? ORDER BY modified LIMIT 5000').bind(from).all();
	return {
		version: 1,
		now: Date.now(),
		entries: results.map(ndRow),
		...(from === Number.MAX_VALUE ? { missingOnly: true, missingOnlyReceipts: 1, importLookup: true } : {}),
	};
}
export async function listFoodDiaryDays(env, fromDay, toDay) {
	await nbTables(env);
	const re = /^\d{4}-\d{2}-\d{2}$/;
	if (!re.test(String(fromDay)) || !re.test(String(toDay))) throw Error('Intervallo di giorni non valido.');
	const { results } = await env.DB.prepare(
		'SELECT * FROM web_food_diary WHERE deleted = 0 AND day >= ? AND day <= ? ORDER BY at LIMIT 5000',
	)
		.bind(fromDay, toDay)
		.all();
	return { version: 1, entries: results.map(ndRow) };
}
/** Salva se è più recente della copia sul server; restituisce sempre la copia valida. */
function diaryExpectedRevision(value) {
	if (value === undefined) return null;
	if (!Number.isSafeInteger(value) || value < 0) throw Error('Revisione del diario non valida.');
	return value;
}
const diaryWriteApplied = (result) => Number(result?.meta?.changes ?? result?.changes ?? 0) > 0;
export async function saveFoodDiaryEntry(env, input) {
	await nbTables(env);
	const e = ndClean(input),
		expected = diaryExpectedRevision(input?.expectRevision);
	const old = await previousDiaryRow(env, e.id);
	if (expected !== null && (!old || old.revision !== expected)) {
		return old ? { saved: false, entry: ndRow(old) } : { saved: false };
	}
	if (old) e.id = old.id;
	if (old && Number(old.modified) > e.modified) return { saved: false, entry: ndRow(old) };
	// Compare at the atomic mutation, not only at the earlier identity lookup.
	// Optional revision checks allow newer clients to reject stale drafts while
	// older clients retain their original timestamp protocol.
	const write = await env.DB.prepare(
		'INSERT INTO web_food_diary(id,day,at,name,grams,ml,kcal,protein,carbs,fat,fibre,revision,modified,deleted,app) SELECT ?,?,?,?,?,?,?,?,?,?,?,?,?,0,? WHERE ? IS NULL OR EXISTS (SELECT 1 FROM web_food_diary WHERE id=? AND revision=?) ON CONFLICT(id) DO UPDATE SET day=excluded.day,at=excluded.at,name=excluded.name,grams=excluded.grams,ml=excluded.ml,kcal=excluded.kcal,protein=excluded.protein,carbs=excluded.carbs,fat=excluded.fat,fibre=excluded.fibre,revision=MAX(web_food_diary.revision+1,excluded.revision),modified=excluded.modified,deleted=0,app=excluded.app WHERE web_food_diary.modified<=excluded.modified AND (? IS NULL OR web_food_diary.revision=?)',
	)
		.bind(
			e.id,
			e.day,
			e.at,
			e.name,
			e.grams,
			e.ml,
			e.kcal,
			e.protein,
			e.carbs,
			e.fat,
			e.fibre,
			e.revision,
			e.modified,
			e.app,
			expected,
			e.id,
			expected,
			expected,
			expected,
		)
		.run();
	const current = await env.DB.prepare('SELECT * FROM web_food_diary WHERE id = ?').bind(e.id).first();
	return current ? { saved: diaryWriteApplied(write), entry: ndRow(current) } : { saved: false };
}
// Only retry an already issued create intent. Never replace, resurrect or bump
// an existing row; even a deleted or moved row reserves the UUID.
export async function retryFoodDiaryCreate(env, input) {
	await nbTables(env);
	if (!diaryUUID.test(input?.id || '') || input?.revision !== 0) throw Error('Creazione del diario non valida.');
	const e = ndClean(input);
	await env.DB.prepare(
		'INSERT INTO web_food_diary(id,day,at,name,grams,ml,kcal,protein,carbs,fat,fibre,revision,modified,deleted,app) SELECT ?,?,?,?,?,?,?,?,?,?,?,?,?,0,? WHERE NOT EXISTS (SELECT 1 FROM web_food_diary WHERE id=? COLLATE NOCASE) ON CONFLICT(id) DO NOTHING',
	)
		.bind(e.id, e.day, e.at, e.name, e.grams, e.ml, e.kcal, e.protein, e.carbs, e.fat, e.fibre, e.revision, e.modified, e.app, e.id)
		.run();
	const { results } = await env.DB.prepare('SELECT * FROM web_food_diary WHERE id=? COLLATE NOCASE LIMIT 2').bind(e.id).all();
	if (results.length !== 1) return { saved: false, retryOnly: 1 };
	const row = results[0];
	const app = JSON.parse(e.app),
		previous = ndRow(row).app;
	const equivalentApp =
		app?.id &&
		previous?.id &&
		typeof app.id === 'string' &&
		typeof previous.id === 'string' &&
		app.id.toLowerCase() === previous.id.toLowerCase()
			? JSON.stringify({ ...previous, id: app.id }) === e.app
			: row.app === e.app;
	const same =
		row.deleted === 0 &&
		row.id.toLowerCase() === e.id.toLowerCase() &&
		equivalentApp &&
		Object.keys(e)
			.filter((k) => k !== 'id' && k !== 'app')
			.every((k) => row[k] === e[k]);
	return { saved: same, entry: ndRow(row), retryOnly: 1 };
}
export async function deleteFoodDiaryEntry(env, id, modified, expectRevision) {
	await nbTables(env);
	const expected = diaryExpectedRevision(expectRevision);
	const key = nbId(id, 'diary-'),
		when = Number(modified);
	if (!Number.isFinite(when) || when <= 0) throw Error('Data di modifica non valida.');
	const old = await previousDiaryRow(env, key);
	if (!old) return { deleted: false };
	if (Number(old.modified) > when || (expected !== null && old.revision !== expected)) return { deleted: false, entry: ndRow(old) };
	const write = await env.DB.prepare(
		'UPDATE web_food_diary SET deleted = 1, modified = ?, revision = revision + 1 WHERE id = ? AND modified <= ? AND (? IS NULL OR revision=?)',
	)
		.bind(when, old.id, when, expected, expected)
		.run();
	if (diaryWriteApplied(write)) return { deleted: true };
	const current = await env.DB.prepare('SELECT * FROM web_food_diary WHERE id = ?').bind(old.id).first();
	return current ? { deleted: false, entry: ndRow(current) } : { deleted: false };
}
/** Trasferimento una tantum dello storico dell'app, ripetibile senza doppioni. */
export async function importFoodDiary(env, list, options) {
	await nbTables(env);
	if (!Array.isArray(list) || list.length > 500) throw Error('Elenco del diario non valido.');
	if (options?.missingOnly === true) {
		// Reject malformed/duplicate persistent identities before the first write.
		const identities = new Set(),
			entries = list.map((item) => {
				if (typeof item?.id !== 'string' || !item.id) throw Error("Identificativo del diario necessario per l'importazione.");
				const e = ndClean(item),
					key = diaryUUID.test(e.id) ? e.id.toLowerCase() : e.id;
				if (!Number.isSafeInteger(e.revision)) throw Error('Revisione del diario non valida.');
				if (identities.has(key)) throw Error('Identificativo del diario duplicato.');
				identities.add(key);
				return e;
			});
		// Fail closed on ambiguous historical UUIDs rather than selecting one.
		// Chunk the indexed query to avoid large bind lists on D1. No alias rewrites.
		const uuidIDs = entries.filter((e) => diaryUUID.test(e.id)).map((e) => e.id);
		for (let start = 0; start < uuidIDs.length; start += 80) {
			const slice = uuidIDs.slice(start, start + 80),
				marks = slice.map(() => '?').join(',');
			const ambiguous = await env.DB.prepare(
				`SELECT id FROM web_food_diary WHERE id COLLATE NOCASE IN (${marks}) GROUP BY id COLLATE NOCASE HAVING COUNT(*)>1 LIMIT 1`,
			)
				.bind(...slice)
				.first();
			if (ambiguous) throw Error('Identificativo del diario ambiguo.');
		}
		const conflicts = [],
			inserted = [];
		for (const e of entries) {
			const match = diaryUUID.test(e.id) ? 'id COLLATE NOCASE=?' : 'id=?';
			// Insert-only, and exact receipt plus conflict snapshot in the same row
			// transaction. A later write cannot masquerade as our inserted version.
			const results = await env.DB.batch([
				env.DB.prepare(
					`INSERT INTO web_food_diary(id,day,at,name,grams,ml,kcal,protein,carbs,fat,fibre,revision,modified,deleted,app) SELECT ?,?,?,?,?,?,?,?,?,?,?,?,?,0,? WHERE NOT EXISTS (SELECT 1 FROM web_food_diary WHERE ${match}) RETURNING id,modified,revision`,
				).bind(e.id, e.day, e.at, e.name, e.grams, e.ml, e.kcal, e.protein, e.carbs, e.fat, e.fibre, e.revision, e.modified, e.app, e.id),
				env.DB.prepare(`SELECT * FROM web_food_diary WHERE ${match} LIMIT 2`).bind(e.id),
			]);
			const receipt = results?.[0]?.results,
				rows = results?.[1]?.results;
			if (!Array.isArray(receipt) || !Array.isArray(rows) || receipt.length > 1 || rows.length === 0)
				throw Error('Importazione del diario da verificare.');
			if (rows.length !== 1) throw Error('Identificativo del diario ambiguo.');
			if (receipt.length === 1) {
				const r = receipt[0];
				if (
					r.id !== e.id ||
					r.modified !== e.modified ||
					r.revision !== e.revision ||
					rows[0].id !== e.id ||
					rows[0].modified !== r.modified ||
					rows[0].revision !== r.revision ||
					rows[0].deleted !== 0
				)
					throw Error('Importazione del diario da verificare.');
				inserted.push({ id: r.id, modified: r.modified, revision: r.revision });
			} else conflicts.push(ndRow(rows[0]));
		}
		return { saved: inserted.length, skipped: conflicts.length, conflicts, inserted };
	}
	let saved = 0,
		skipped = 0;
	for (const item of list) {
		const r = await saveFoodDiaryEntry(env, item);
		if (r.saved) saved++;
		else skipped++;
	}
	return { saved, skipped };
}

// LIFEOS_HUB_95 (SITE-ADMIN-HUB-2026-11-23): impostazioni condivise fra sito e app (obiettivi di
// nutrizione, regole degli avvisi, notifiche degli orari) e registro degli avvisi scattati.
// Tabelle create se mancanti; vale la modifica più recente.
