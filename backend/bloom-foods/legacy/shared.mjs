export let nbLenient = false;
export const nbText = (v, max, required) => {
	const t = String(v ?? '').trim();
	if (required && !t) throw Error(required);
	if (t.length > max) {
		if (nbLenient) return t.slice(0, max);
		throw Error('Testo troppo lungo (massimo ' + max + ' caratteri).');
	}
	return t;
};
export const nbNum = (v, max) => {
	if (v === null || v === undefined || v === '') return null;
	const n = Number(String(v).replace(',', '.'));
	if (!Number.isFinite(n) || n < 0 || n > max) throw Error('Valore numerico non valido.');
	return Math.round(n * 1000) / 1000;
};
export const nbId = (v, prefix) => {
	const id = v ? String(v) : prefix + crypto.randomUUID();
	if (!/^[A-Za-z0-9_.:-]{1,80}$/.test(id)) throw Error('Identificativo non valido.');
	return id;
};
/** Secondi unix; i valori sotto 1,5e9 arrivano dall'app come data di riferimento Apple (2001). */
export const nbAppleTime = (v) => {
	if (v === null || v === undefined || v === '') return null;
	let n = Number(v);
	if (!Number.isFinite(n) || n <= 0) return null;
	if (n < 1.5e9) n += 978307200;
	return Math.floor(n);
};
/** Campi che esistono solo nell'app (pezzi, unità integratori, categorie fissate, allegati locali...). */
export const NB_FOOD_CANONICAL = new Set([
	'id',
	'name',
	'brand',
	'family',
	'measurementBasis',
	'calories',
	'protein',
	'carbohydrate',
	'fat',
	'fibre',
	'nutritionNotDeclared',
	'nutrientValues',
	'aliases',
	'dataNote',
]);
export const NB_ITEM_CANONICAL = new Set([
	'id',
	'kind',
	'title',
	'urlString',
	'url',
	'text',
	'body',
	'notes',
	'tagIDs',
	'tags',
	'place',
	'archived',
	'trashedAt',
	'modifiedAt',
	'expectModifiedAt',
	'expectToken',
	'data',
]);
export function nbExtras(input, canonical) {
	const out = {};
	for (const [k, v] of Object.entries(input && typeof input === 'object' ? input : {})) {
		if (canonical.has(k) || !/^[A-Za-z0-9_]{1,40}$/.test(k)) continue;
		out[k] =
			k === 'noteFiles' && Array.isArray(v)
				? v.map((f) => {
						if (!f || typeof f !== 'object') return f;
						const { data, ...rest } = f;
						return rest;
					})
				: v;
	}
	const text = JSON.stringify(out);
	return text.length > 16000 ? '{}' : text;
}
export const nbExtrasStatement = (env, table, id, text) =>
	env.DB.prepare('INSERT INTO ' + table + '(id,app) VALUES (?,?) ON CONFLICT(id) DO UPDATE SET app=excluded.app').bind(id, text);
export async function nbExtrasMap(env, table) {
	const { results } = await env.DB.prepare('SELECT id,app FROM ' + table + ' LIMIT 10000').all();
	return new Map(results.map((r) => [r.id, nbJson(r.app, {})]));
}
export const nbJson = (text, fallback) => {
	try {
		const v = JSON.parse(text);
		return v ?? fallback;
	} catch {
		return fallback;
	}
};

export function nbSetLenient(value) {
	nbLenient = value;
}
