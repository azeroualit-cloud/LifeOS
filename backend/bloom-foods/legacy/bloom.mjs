import { nbTables } from './schema.mjs';
import {
	NB_ITEM_CANONICAL,
	nbAppleTime,
	nbExtras,
	nbExtrasMap,
	nbExtrasStatement,
	nbId,
	nbJson,
	nbLenient,
	nbSetLenient,
	nbText,
} from './shared.mjs';
/* ---------- Bloom ---------- */
function nbCleanItem(input) {
	const o = input && typeof input === 'object' ? input : {};
	let url = nbText(o.urlString ?? o.url, 2000);
	let linkNote = '';
	if (url && !/^https?:\/\/[^\s]+$/i.test(url)) {
		if (!nbLenient) throw Error('Il link deve iniziare con http:// o https://');
		linkNote = url.slice(0, 500);
		url = '';
	}
	const tags = [
		...new Set(
			(Array.isArray(o.tagIDs ?? o.tags) ? (o.tagIDs ?? o.tags) : o.collectionID ? [o.collectionID] : [])
				.map((t) => nbText(t, 64))
				.filter(Boolean),
		),
	].slice(0, 40);
	const files = (Array.isArray(o.noteFiles) ? o.noteFiles : [])
		.slice(0, 40)
		.map((f) => ({ name: nbText(f?.name ?? f?.fileName, 160), type: nbText(f?.type, 80) }))
		.filter((f) => f.name);
	if (o.fileName && !files.length) files.push({ name: nbText(o.fileName, 160), type: nbText(o.type, 80) });
	const rest = {};
	for (const key of ['noteLinks', 'imageFraming', 'framing', 'pinned', 'createdAt', 'importance'])
		if (o[key] !== undefined) rest[key] = o[key];
	let doc = JSON.stringify(rest);
	if (doc.length > 8000) doc = '{}';
	let place = '';
	if (o.place && typeof o.place === 'object') {
		place = JSON.stringify(o.place);
		if (place.length > 4000) place = '';
	}
	const modified = nbAppleTime(o.modifiedAt) ?? 0;
	return {
		id: nbId(o.id, ''),
		kind: /^[a-z]{2,20}$/.test(String(o.kind || '')) ? String(o.kind) : url ? 'link' : 'note',
		title: nbText(o.title, 300),
		url,
		body: nbText(o.text ?? o.body, 200000),
		notes: nbText([linkNote, o.notes].filter(Boolean).join('\n'), 200000),
		tags,
		place,
		archived: o.archived ? 1 : 0,
		trashedAt: nbAppleTime(o.trashedAt),
		modifiedAt: Number.isFinite(modified) && modified > 0 ? modified : Math.floor(Date.now() / 1000),
		files,
		doc,
	};
}
export const nbItemRow = (r, full) => ({
	id: r.id,
	kind: r.kind,
	title: r.title,
	url: r.url,
	body: full ? r.body : r.body.slice(0, 300),
	bodyLength: r.body.length,
	notes: full ? r.notes : r.notes.slice(0, 300),
	tags: nbJson(r.tags, []),
	place: r.place ? nbJson(r.place, null) : null,
	archived: !!r.archived,
	trashedAt: r.trashed_at,
	modifiedAt: r.modified_at,
	files: nbJson(r.files, []),
	doc: full ? nbJson(r.doc, {}) : undefined,
});
function nbItemStatement(env, i, onlyNewer) {
	const base =
		'INSERT INTO web_bloom_items(id,kind,title,url,body,notes,tags,place,archived,trashed_at,modified_at,files,doc) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET kind=excluded.kind,title=excluded.title,url=excluded.url,body=excluded.body,notes=excluded.notes,tags=excluded.tags,place=excluded.place,archived=excluded.archived,trashed_at=excluded.trashed_at,modified_at=excluded.modified_at,files=excluded.files,doc=excluded.doc';
	return env.DB.prepare(base + (onlyNewer ? ' WHERE excluded.modified_at > web_bloom_items.modified_at' : '')).bind(
		i.id,
		i.kind,
		i.title,
		i.url,
		i.body,
		i.notes,
		JSON.stringify(i.tags),
		i.place,
		i.archived,
		i.trashedAt,
		i.modifiedAt,
		JSON.stringify(i.files),
		i.doc,
	);
}
function nbCleanCollection(input) {
	const o = input && typeof input === 'object' ? input : {};
	const rest = {};
	for (const key of ['color', 'icon', 'pinned', 'order', 'createdAt', 'kind'])
		if (o[key] !== undefined && String(JSON.stringify(o[key])).length < 200) rest[key] = o[key];
	return { id: nbId(o.id, 'tag-'), name: nbText(o.name, 80, 'Il nome è obbligatorio.'), doc: JSON.stringify(rest) };
}
export async function getBloom(env) {
	await nbTables(env);
	const [c, i, extras] = await Promise.all([
		env.DB.prepare('SELECT * FROM web_bloom_collections ORDER BY name COLLATE NOCASE LIMIT 500').all(),
		env.DB.prepare('SELECT * FROM web_bloom_items ORDER BY modified_at DESC LIMIT 5000').all(),
		nbExtrasMap(env, 'web_bloom_app'),
	]);
	return {
		collections: c.results.map((r) => ({ id: r.id, name: r.name, doc: nbJson(r.doc, {}) })),
		items: i.results.map((r) => ({ ...nbItemRow(r, false), app: extras.get(r.id) || {} })),
	};
}
export async function getBloomItem(env, id) {
	await nbTables(env);
	const row = await env.DB.prepare('SELECT * FROM web_bloom_items WHERE id=?').bind(nbId(id, 'x')).first();
	if (!row) throw Error('Elemento non trovato.');
	const extra = await env.DB.prepare('SELECT app FROM web_bloom_app WHERE id=?').bind(row.id).first();
	return { ...nbItemRow(row, true), app: extra ? nbJson(extra.app, {}) : {} };
}
export function normalizeLegacyBloom(input) {
	const item = nbCleanItem(input);
	return { item, extras: nbExtras(input, NB_ITEM_CANONICAL) };
}
export async function saveBloomItem(env, input) {
	await nbTables(env);
	const item = nbCleanItem({ ...input, modifiedAt: Math.floor(Date.now() / 1000) });
	const expected = nbAppleTime(input?.expectModifiedAt);
	if (expected !== null && input?.id) {
		const row = await env.DB.prepare('SELECT modified_at FROM web_bloom_items WHERE id=?').bind(item.id).first();
		if (row && row.modified_at > expected) return { id: item.id, conflict: true, current: await getBloomItem(env, item.id) };
	}
	await env.DB.batch([
		nbItemStatement(env, item, false),
		nbExtrasStatement(env, 'web_bloom_app', item.id, nbExtras(input, NB_ITEM_CANONICAL)),
	]);
	return { id: item.id, modifiedAt: item.modifiedAt };
}
export async function trashBloomItem(env, id, trashed) {
	await nbTables(env);
	await env.DB.prepare('UPDATE web_bloom_items SET trashed_at=?, modified_at=? WHERE id=?')
		.bind(trashed ? Math.floor(Date.now() / 1000) : null, Math.floor(Date.now() / 1000), nbId(id, 'x'))
		.run();
	return { ok: true };
}
export async function deleteBloomItem(env, id) {
	await nbTables(env);
	const key = nbId(id, 'x');
	const gone = await env.DB.prepare('DELETE FROM web_bloom_items WHERE id=? AND trashed_at IS NOT NULL').bind(key).run();
	if ((gone?.meta?.changes ?? gone?.changes ?? 0) > 0) await env.DB.prepare('DELETE FROM web_bloom_app WHERE id=?').bind(key).run();
	return { ok: true };
}
export async function saveBloomCollection(env, input) {
	await nbTables(env);
	const c = nbCleanCollection(input);
	await env.DB.prepare(
		'INSERT INTO web_bloom_collections(id,name,doc,updated_at) VALUES (?,?,?,?) ON CONFLICT(id) DO UPDATE SET name=excluded.name,doc=excluded.doc,updated_at=excluded.updated_at',
	)
		.bind(c.id, c.name, c.doc, new Date().toISOString())
		.run();
	return { id: c.id };
}
export async function deleteBloomCollection(env, id) {
	await nbTables(env);
	const key = nbId(id, 'x');
	const { results } = await env.DB.prepare('SELECT id,tags FROM web_bloom_items WHERE tags LIKE ?')
		.bind('%"' + key.replace(/[%_"\\]/g, '') + '"%')
		.all();
	const stmts = results
		.filter((r) => nbJson(r.tags, []).includes(key))
		.map((r) =>
			env.DB.prepare('UPDATE web_bloom_items SET tags=? WHERE id=?').bind(
				JSON.stringify(nbJson(r.tags, []).filter((t) => t !== key)),
				r.id,
			),
		);
	stmts.push(env.DB.prepare('DELETE FROM web_bloom_collections WHERE id=?').bind(key));
	await env.DB.batch(stmts);
	return { ok: true };
}
/** Importa un blocco della copia di Bloom dell'app. Non sovrascrive mai elementi modificati più di recente sul sito. */
export async function importBloom(env, payload) {
	await nbTables(env);
	const collections = Array.isArray(payload?.collections) ? payload.collections : [];
	const items = Array.isArray(payload?.items) ? payload.items : [];
	if (collections.length > 300 || items.length > 60 || !(collections.length + items.length))
		throw Error('Invia al massimo 60 elementi e 300 categorie per volta.');
	const cleanC = [],
		cleanI = [],
		rejected = [];
	nbSetLenient(true);
	try {
		for (const c of collections) {
			try {
				cleanC.push(nbCleanCollection(c));
			} catch (e) {
				rejected.push({ id: String(c?.id ?? ''), reason: String(e.message || e) });
			}
		}
		for (const i of items) {
			try {
				cleanI.push(nbCleanItem(i));
			} catch (e) {
				rejected.push({ id: String(i?.id ?? ''), reason: String(e.message || e) });
			}
		}
	} finally {
		nbSetLenient(false);
	}
	const existing = new Map();
	if (cleanI.length) {
		const { results } = await env.DB.prepare(
			'SELECT id,modified_at FROM web_bloom_items WHERE id IN (' + cleanI.map(() => '?').join(',') + ')',
		)
			.bind(...cleanI.map((i) => i.id))
			.all();
		for (const r of results) existing.set(r.id, r.modified_at);
	}
	const stmts = [
		...cleanC.map((c) =>
			env.DB.prepare('INSERT INTO web_bloom_collections(id,name,doc,updated_at) VALUES (?,?,?,?) ON CONFLICT(id) DO NOTHING').bind(
				c.id,
				c.name,
				c.doc,
				new Date().toISOString(),
			),
		),
		...cleanI.map((i) => nbItemStatement(env, i, true)),
		...cleanI
			.filter((i) => !existing.has(i.id) || i.modifiedAt > existing.get(i.id))
			.map((i) =>
				nbExtrasStatement(
					env,
					'web_bloom_app',
					i.id,
					nbExtras(
						items.find((x) => String(x?.id ?? '') === i.id),
						NB_ITEM_CANONICAL,
					),
				),
			),
	];
	if (stmts.length) await env.DB.batch(stmts);
	const added = cleanI.filter((i) => !existing.has(i.id)).length;
	const updated = cleanI.filter((i) => existing.has(i.id) && i.modifiedAt > existing.get(i.id)).length;
	return {
		added,
		updated,
		skipped: cleanI.length - added - updated,
		collections: cleanC.length,
		rejected: rejected.slice(0, 20),
		rejectedCount: rejected.length,
	};
}
