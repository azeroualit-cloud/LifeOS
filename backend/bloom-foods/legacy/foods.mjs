import { nbTables } from './schema.mjs';
import { NB_FOOD_CANONICAL, nbExtras, nbExtrasMap, nbExtrasStatement, nbId, nbJson, nbNum, nbText } from './shared.mjs';
const NB_FAMILIES = [
	'bakery',
	'grain',
	'egg',
	'dairy',
	'cheese',
	'fat',
	'legume',
	'fruit',
	'nut',
	'poultry',
	'meat',
	'fish',
	'meal',
	'pantry',
	'drink',
	'sweet',
	'vegetable',
	'supplement',
];
/* ---------- Alimenti ---------- */
function nbCleanFood(input) {
	const o = input && typeof input === 'object' ? input : {};
	const notDeclared = o.notDeclared === true;
	const micro = {};
	for (const [key, value] of Object.entries(o.micro && typeof o.micro === 'object' ? o.micro : {}).slice(0, 60)) {
		if (!/^[A-Za-z0-9]{1,24}$/.test(key)) continue;
		const n = nbNum(value, 1e6);
		if (n !== null) micro[key] = n;
	}
	const aliases = (Array.isArray(o.aliases) ? o.aliases : [])
		.map((a) => nbText(a, 60))
		.filter(Boolean)
		.slice(0, 12);
	return {
		id: nbId(o.id, 'personal-'),
		name: nbText(o.name, 120, 'Il nome è obbligatorio.'),
		brand: nbText(o.brand, 80),
		family: NB_FAMILIES.includes(o.family) ? o.family : 'meal',
		basis: o.basis === 'ml' ? 'ml' : 'g',
		kcal: notDeclared ? null : nbNum(o.kcal, 2000),
		protein: notDeclared ? null : nbNum(o.protein, 100),
		carbs: notDeclared ? null : nbNum(o.carbs, 100),
		fat: notDeclared ? null : nbNum(o.fat, 100),
		fibre: notDeclared ? null : nbNum(o.fibre, 100),
		notDeclared,
		micro,
		aliases,
		note: nbText(o.note, 500),
	};
}
function nbFoodRow(r) {
	return {
		id: r.id,
		name: r.name,
		brand: r.brand,
		family: r.family,
		basis: r.basis,
		kcal: r.kcal,
		protein: r.protein,
		carbs: r.carbs,
		fat: r.fat,
		fibre: r.fibre,
		notDeclared: !!r.not_declared,
		micro: nbJson(r.micro, {}),
		aliases: nbJson(r.aliases, []),
		note: r.note,
		updatedAt: r.updated_at,
	};
}
function nbFoodStatement(env, f) {
	return env.DB.prepare(
		'INSERT INTO web_foods(id,name,brand,family,basis,kcal,protein,carbs,fat,fibre,not_declared,micro,aliases,note,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET name=excluded.name,brand=excluded.brand,family=excluded.family,basis=excluded.basis,kcal=excluded.kcal,protein=excluded.protein,carbs=excluded.carbs,fat=excluded.fat,fibre=excluded.fibre,not_declared=excluded.not_declared,micro=excluded.micro,aliases=excluded.aliases,note=excluded.note,updated_at=excluded.updated_at',
	).bind(
		f.id,
		f.name,
		f.brand,
		f.family,
		f.basis,
		f.kcal,
		f.protein,
		f.carbs,
		f.fat,
		f.fibre,
		f.notDeclared ? 1 : 0,
		JSON.stringify(f.micro),
		JSON.stringify(f.aliases),
		f.note,
		new Date().toISOString(),
	);
}
export async function listFoods(env) {
	await nbTables(env);
	const [{ results }, extras] = await Promise.all([
		env.DB.prepare('SELECT * FROM web_foods ORDER BY name COLLATE NOCASE LIMIT 5000').all(),
		nbExtrasMap(env, 'web_foods_app'),
	]);
	return { foods: results.map((r) => ({ ...nbFoodRow(r), app: extras.get(r.id) || {} })) };
}
// A phone persists stamp as an opaque string. The digest identifies the last
// millisecond already delivered, including app-only edits and deletions.
// ISO-only clients replay that boundary once. An older Worker sees a v2
// cursor as a first sync, so rolling back cannot silently skip a change.
async function nbFoodDigest(value) {
	const bytes = new TextEncoder().encode(JSON.stringify(value));
	const digest = await crypto.subtle.digest('SHA-256', bytes);
	return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

// Keep stamps bounded even for bulk imports. A changed large boundary can
// replay peers, which NativeOnlineSync.merge replaces by ID.
async function nbFoodBoundary(rows, gone, time, previous = '') {
	const items = rows.filter((r) => r.updated_at === time).concat(gone.filter((r) => r.at === time));
	items.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
	const known = new Set(previous.split(','));
	if (items.length > 16) {
		const token = await nbFoodDigest(items);
		return { token, skip: new Set(known.has(token) ? items : []) };
	}
	const hashes = await Promise.all(items.map(nbFoodDigest));
	return { token: hashes.join(','), skip: new Set(items.filter((_, i) => known.has(hashes[i]))) };
}

export async function listFoodChanges(env, since, project) {
	await nbTables(env);
	const raw = typeof since === 'string' ? since : '';
	const [, time, previous] = /^v2\|([^|]+)\|([a-f0-9,]{0,1039})$/.exec(raw) || [];
	const start = time || raw;
	const from = /^\d{4}-\d\d-\d\dT/.test(start) ? start : '';
	const select = 'SELECT f.*, a.app AS extra FROM web_foods f LEFT JOIN web_foods_app a ON a.id=f.id';
	// A single D1 batch gives rows and tombstones the same snapshot. Choose
	// a common upper bound for both streams and finish every tie at that time.
	const range = `WITH edge AS (
    SELECT COALESCE(MAX(t), ?1) AS last FROM (
      SELECT updated_at AS t FROM web_foods WHERE updated_at > ?1
      UNION ALL SELECT at AS t FROM web_food_tombstones WHERE at > ?1
      ORDER BY t LIMIT 2000
    )
  ) `;
	const [{ results: rows }, { results: gone }] = await env.DB.batch(
		from
			? [
					env.DB.prepare(range + select + ' WHERE f.updated_at BETWEEN ?1 AND (SELECT last FROM edge) ORDER BY f.updated_at, f.id').bind(
						from,
					),
					env.DB.prepare(
						range + 'SELECT id, at FROM web_food_tombstones WHERE at BETWEEN ?1 AND (SELECT last FROM edge) ORDER BY at, id',
					).bind(from),
				]
			: [
					env.DB.prepare(select + ' ORDER BY f.name COLLATE NOCASE'),
					env.DB.prepare('SELECT id, at FROM web_food_tombstones WHERE at=(SELECT MAX(at) FROM web_food_tombstones)'),
				],
	);
	let last = from || new Date(0).toISOString();
	for (const { updated_at } of rows) if (updated_at > last) last = updated_at;
	for (const { at } of gone) if (at > last) last = at;
	const boundary = await nbFoodBoundary(rows, gone, from, previous);
	const next = last === from ? boundary : await nbFoodBoundary(rows, gone, last);
	const foods = await Promise.all(
		rows
			.filter((r) => !boundary.skip.has(r))
			.map(async (r) => {
				const legacy = { ...nbFoodRow(r), app: nbJson(r.extra, {}) };
				return project ? project(r, legacy) : legacy;
			}),
	);
	const deleted = from ? gone.filter((r) => !boundary.skip.has(r)).map((r) => r.id) : [];
	return { full: !from, foods, deleted, stamp: 'v2|' + last + '|' + next.token };
}
/** FOOD-DB-RESET-2026-11-25: copia di sicurezza degli alimenti prima dell'azzeramento. Crea le tabelle di backup
 *  una sola volta (mai sovrascritte) e restituisce i conteggi. Non cancella nulla. */
export async function archiveFoods(env) {
	await nbTables(env);
	await env.DB.batch([
		env.DB.prepare('CREATE TABLE IF NOT EXISTS web_foods_backup_20261125 AS SELECT * FROM web_foods'),
		env.DB.prepare('CREATE TABLE IF NOT EXISTS web_foods_app_backup_20261125 AS SELECT * FROM web_foods_app'),
	]);
	const n = async (sql) => (await env.DB.prepare(sql).first())?.n ?? 0;
	return {
		backup: await n('SELECT COUNT(*) AS n FROM web_foods_backup_20261125'),
		backupSupplements: await n("SELECT COUNT(*) AS n FROM web_foods_backup_20261125 WHERE family = 'supplement'"),
		current: await n('SELECT COUNT(*) AS n FROM web_foods'),
	};
}
export async function saveFood(env, input) {
	await nbTables(env);
	const fromApp = input && input.calories !== undefined;
	const food = nbCleanFood(fromApp ? nbFoodFromApp(input) : input);
	await env.DB.batch([
		nbFoodStatement(env, food),
		...(fromApp ? [nbExtrasStatement(env, 'web_foods_app', food.id, nbExtras(input, NB_FOOD_CANONICAL))] : []),
	]);
	return food;
}
export async function deleteFood(env, id) {
	await nbTables(env);
	const key = nbId(id, 'x');
	await env.DB.batch([
		env.DB.prepare('DELETE FROM web_foods WHERE id=?').bind(key),
		env.DB.prepare('DELETE FROM web_foods_app WHERE id=?').bind(key),
	]);
	return { ok: true };
}
/** Accetta l'elenco degli alimenti personali dell'app (stesso formato JSON) e lo converte. */
function nbFoodFromApp(a) {
	const nv = a?.nutrientValues && typeof a.nutrientValues === 'object' ? a.nutrientValues : {};
	const micro = {};
	for (const [key, v] of Object.entries(nv)) {
		const amount = typeof v === 'number' ? v : Number(v?.amount);
		if (Number.isFinite(amount) && /^[A-Za-z0-9]{1,24}$/.test(key)) micro[key === 'folateMass' ? 'folate' : key] = amount;
	}
	return {
		id: a?.id,
		name: a?.name,
		brand: a?.brand,
		family: a?.family,
		basis: a?.measurementBasis === 'ml' ? 'ml' : 'g',
		kcal: Number(a?.calories),
		protein: Number(a?.protein),
		carbs: Number(a?.carbohydrate),
		fat: Number(a?.fat),
		fibre: a?.fibre == null ? null : Number(a.fibre),
		notDeclared: a?.nutritionNotDeclared === true,
		micro,
		aliases: a?.aliases || [],
		note: a?.dataNote || '',
	};
}
export async function importFoods(env, list) {
	await nbTables(env);
	if (!Array.isArray(list) || !list.length || list.length > 200) throw Error('Invia da 1 a 200 alimenti per volta.');
	const foods = list.map((item) => nbCleanFood(item && item.calories !== undefined ? nbFoodFromApp(item) : item));
	const extras = list
		.map((item, i) =>
			item && item.calories !== undefined ? nbExtrasStatement(env, 'web_foods_app', foods[i].id, nbExtras(item, NB_FOOD_CANONICAL)) : null,
		)
		.filter(Boolean);
	await env.DB.batch([...foods.map((f) => nbFoodStatement(env, f)), ...extras]);
	return { imported: foods.length };
}
