// LIFEOS_BLOOM_FOODS_93
/** Nutrizione (alimenti personali) e Bloom (libreria di link e note) sul sito. Tabelle create se mancanti, nessuna modifica a quelle esistenti. */
const NB_FAMILIES = ["bakery", "grain", "egg", "dairy", "cheese", "fat", "legume", "fruit", "nut", "poultry", "meat", "fish", "meal", "pantry", "drink", "sweet", "vegetable", "supplement"];
let nbReady = null;
export function resetBloomFoodsForTests() { nbReady = null; hubReady = null; hsReady = null; }
async function nbTables(env) {
  if (!nbReady) {
    nbReady = env.DB.batch([
      env.DB.prepare("CREATE TABLE IF NOT EXISTS web_foods (id TEXT PRIMARY KEY, name TEXT NOT NULL, brand TEXT NOT NULL DEFAULT '', family TEXT NOT NULL DEFAULT 'meal', basis TEXT NOT NULL DEFAULT 'g', kcal REAL, protein REAL, carbs REAL, fat REAL, fibre REAL, not_declared INTEGER NOT NULL DEFAULT 0, micro TEXT NOT NULL DEFAULT '{}', aliases TEXT NOT NULL DEFAULT '[]', note TEXT NOT NULL DEFAULT '', updated_at TEXT NOT NULL)"),
      env.DB.prepare("CREATE TABLE IF NOT EXISTS web_bloom_collections (id TEXT PRIMARY KEY, name TEXT NOT NULL, doc TEXT NOT NULL DEFAULT '{}', updated_at TEXT NOT NULL)"),
      env.DB.prepare("CREATE TABLE IF NOT EXISTS web_bloom_items (id TEXT PRIMARY KEY, kind TEXT NOT NULL DEFAULT 'note', title TEXT NOT NULL DEFAULT '', url TEXT NOT NULL DEFAULT '', body TEXT NOT NULL DEFAULT '', notes TEXT NOT NULL DEFAULT '', tags TEXT NOT NULL DEFAULT '[]', place TEXT NOT NULL DEFAULT '', archived INTEGER NOT NULL DEFAULT 0, trashed_at REAL, modified_at REAL NOT NULL DEFAULT 0, files TEXT NOT NULL DEFAULT '[]', doc TEXT NOT NULL DEFAULT '{}')"),
      env.DB.prepare("CREATE TABLE IF NOT EXISTS web_foods_app (id TEXT PRIMARY KEY, app TEXT NOT NULL DEFAULT '{}')"),
      // FOOD-SYNC-DELTA-2026-11-25: il telefono chiede solo le modifiche dall'ultima volta. Le cancellazioni
      // (dal sito o dall'app) restano come tombstone grazie a un trigger, così vale per entrambi i Worker.
      env.DB.prepare("CREATE INDEX IF NOT EXISTS web_foods_updated ON web_foods(updated_at)"),
      env.DB.prepare("CREATE TABLE IF NOT EXISTS web_food_tombstones (id TEXT PRIMARY KEY, at TEXT NOT NULL)"),
      env.DB.prepare("CREATE INDEX IF NOT EXISTS web_food_tombstones_at ON web_food_tombstones(at)"),
      env.DB.prepare("CREATE TRIGGER IF NOT EXISTS web_foods_tombstone AFTER DELETE ON web_foods BEGIN INSERT OR REPLACE INTO web_food_tombstones(id, at) VALUES (old.id, strftime('%Y-%m-%dT%H:%M:%fZ','now')); END"),
      env.DB.prepare("CREATE TRIGGER IF NOT EXISTS web_foods_revive AFTER INSERT ON web_foods BEGIN DELETE FROM web_food_tombstones WHERE id = new.id; END"),
      env.DB.prepare("CREATE TABLE IF NOT EXISTS web_bloom_app (id TEXT PRIMARY KEY, app TEXT NOT NULL DEFAULT '{}')"),
      // FOOD-DIARY-SERVER-2026-11-22: diario alimentare condiviso (telefono e sito). Il peso resta in Apple Salute.
      env.DB.prepare("CREATE TABLE IF NOT EXISTS web_food_diary (id TEXT PRIMARY KEY, day TEXT NOT NULL, at TEXT NOT NULL, name TEXT NOT NULL DEFAULT '', grams REAL, ml REAL, kcal REAL, protein REAL, carbs REAL, fat REAL, fibre REAL, revision INTEGER NOT NULL DEFAULT 0, modified REAL NOT NULL DEFAULT 0, deleted INTEGER NOT NULL DEFAULT 0, app TEXT NOT NULL DEFAULT '{}')"),
      env.DB.prepare("CREATE INDEX IF NOT EXISTS web_food_diary_modified ON web_food_diary(modified)"),
      env.DB.prepare("CREATE INDEX IF NOT EXISTS web_food_diary_day ON web_food_diary(day)"),
      // Nonunique: preserve historic case aliases, but index guarded UUID lookups.
      env.DB.prepare("CREATE INDEX IF NOT EXISTS web_food_diary_id_nocase ON web_food_diary(id COLLATE NOCASE)"),
      // Riparazione idempotente: cestinati importati con la data di riferimento Apple (2001).
      env.DB.prepare("UPDATE web_bloom_items SET trashed_at = trashed_at + 978307200 WHERE trashed_at > 0 AND trashed_at < 1500000000"),
    ]).catch((error) => { nbReady = null; throw error; });
  }
  await nbReady;
}
let nbLenient = false;
const nbText = (v, max, required) => {
  const t = String(v ?? "").trim();
  if (required && !t) throw Error(required);
  if (t.length > max) { if (nbLenient) return t.slice(0, max); throw Error("Testo troppo lungo (massimo " + max + " caratteri)."); }
  return t;
};
const nbNum = (v, max) => {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(String(v).replace(",", "."));
  if (!Number.isFinite(n) || n < 0 || n > max) throw Error("Valore numerico non valido.");
  return Math.round(n * 1000) / 1000;
};
const nbId = (v, prefix) => {
  const id = v ? String(v) : prefix + crypto.randomUUID();
  if (!/^[A-Za-z0-9_.:-]{1,80}$/.test(id)) throw Error("Identificativo non valido.");
  return id;
};
/** Secondi unix; i valori sotto 1,5e9 arrivano dall'app come data di riferimento Apple (2001). */
const nbAppleTime = (v) => {
  if (v === null || v === undefined || v === "") return null;
  let n = Number(v);
  if (!Number.isFinite(n) || n <= 0) return null;
  if (n < 1.5e9) n += 978307200;
  return Math.floor(n);
};
/** Campi che esistono solo nell'app (pezzi, unità integratori, categorie fissate, allegati locali...). */
const NB_FOOD_CANONICAL = new Set(["id", "name", "brand", "family", "measurementBasis", "calories", "protein", "carbohydrate", "fat", "fibre", "nutritionNotDeclared", "nutrientValues", "aliases", "dataNote"]);
const NB_ITEM_CANONICAL = new Set(["id", "kind", "title", "urlString", "url", "text", "body", "notes", "tagIDs", "tags", "place", "archived", "trashedAt", "modifiedAt", "expectModifiedAt", "data"]);
function nbExtras(input, canonical) {
  const out = {};
  for (const [k, v] of Object.entries(input && typeof input === "object" ? input : {})) {
    if (canonical.has(k) || !/^[A-Za-z0-9_]{1,40}$/.test(k)) continue;
    out[k] = k === "noteFiles" && Array.isArray(v) ? v.map((f) => { if (!f || typeof f !== "object") return f; const { data, ...rest } = f; return rest; }) : v;
  }
  const text = JSON.stringify(out);
  return text.length > 16000 ? "{}" : text;
}
const nbExtrasStatement = (env, table, id, text) => env.DB.prepare("INSERT INTO " + table + "(id,app) VALUES (?,?) ON CONFLICT(id) DO UPDATE SET app=excluded.app").bind(id, text);
async function nbExtrasMap(env, table) {
  const { results } = await env.DB.prepare("SELECT id,app FROM " + table + " LIMIT 10000").all();
  return new Map(results.map((r) => [r.id, nbJson(r.app, {})]));
}
const nbJson = (text, fallback) => { try { const v = JSON.parse(text); return v ?? fallback; } catch { return fallback; } };

/* ---------- Alimenti ---------- */
function nbCleanFood(input) {
  const o = input && typeof input === "object" ? input : {};
  const notDeclared = o.notDeclared === true;
  const micro = {};
  for (const [key, value] of Object.entries(o.micro && typeof o.micro === "object" ? o.micro : {}).slice(0, 60)) {
    if (!/^[A-Za-z0-9]{1,24}$/.test(key)) continue;
    const n = nbNum(value, 1e6);
    if (n !== null) micro[key] = n;
  }
  const aliases = (Array.isArray(o.aliases) ? o.aliases : []).map((a) => nbText(a, 60)).filter(Boolean).slice(0, 12);
  return {
    id: nbId(o.id, "personal-"),
    name: nbText(o.name, 120, "Il nome è obbligatorio."),
    brand: nbText(o.brand, 80),
    family: NB_FAMILIES.includes(o.family) ? o.family : "meal",
    basis: o.basis === "ml" ? "ml" : "g",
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
  return { id: r.id, name: r.name, brand: r.brand, family: r.family, basis: r.basis, kcal: r.kcal, protein: r.protein, carbs: r.carbs, fat: r.fat, fibre: r.fibre, notDeclared: !!r.not_declared, micro: nbJson(r.micro, {}), aliases: nbJson(r.aliases, []), note: r.note, updatedAt: r.updated_at };
}
function nbFoodStatement(env, f) {
  return env.DB.prepare("INSERT INTO web_foods(id,name,brand,family,basis,kcal,protein,carbs,fat,fibre,not_declared,micro,aliases,note,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET name=excluded.name,brand=excluded.brand,family=excluded.family,basis=excluded.basis,kcal=excluded.kcal,protein=excluded.protein,carbs=excluded.carbs,fat=excluded.fat,fibre=excluded.fibre,not_declared=excluded.not_declared,micro=excluded.micro,aliases=excluded.aliases,note=excluded.note,updated_at=excluded.updated_at")
    .bind(f.id, f.name, f.brand, f.family, f.basis, f.kcal, f.protein, f.carbs, f.fat, f.fibre, f.notDeclared ? 1 : 0, JSON.stringify(f.micro), JSON.stringify(f.aliases), f.note, new Date().toISOString());
}
async function listFoods(env) {
  await nbTables(env);
  const [{ results }, extras] = await Promise.all([env.DB.prepare("SELECT * FROM web_foods ORDER BY name COLLATE NOCASE LIMIT 5000").all(), nbExtrasMap(env, "web_foods_app")]);
  return { foods: results.map((r) => ({ ...nbFoodRow(r), app: extras.get(r.id) || {} })) };
}
// A phone persists stamp as an opaque string. The digest identifies the last
// millisecond already delivered, including app-only edits and deletions.
// ISO-only clients replay that boundary once. An older Worker sees a v2
// cursor as a first sync, so rolling back cannot silently skip a change.
async function nbFoodDigest(value) {
  const bytes = new TextEncoder().encode(JSON.stringify(value));
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, "0")).join("");
}

// Keep stamps bounded even for bulk imports. A changed large boundary can
// replay peers, which NativeOnlineSync.merge replaces by ID.
async function nbFoodBoundary(rows, gone, time, previous = "") {
  const items = rows.filter(r => r.updated_at === time).concat(gone.filter(r => r.at === time));
  items.sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  const known = new Set(previous.split(","));
  if (items.length > 16) {
    const token = await nbFoodDigest(items);
    return { token, skip: new Set(known.has(token) ? items : []) };
  }
  const hashes = await Promise.all(items.map(nbFoodDigest));
  return { token: hashes.join(","), skip: new Set(items.filter((_, i) => known.has(hashes[i]))) };
}

async function listFoodChanges(env, since) {
  await nbTables(env);
  const raw = typeof since === "string" ? since : "";
  const [, time, previous] = /^v2\|([^|]+)\|([a-f0-9,]{0,1039})$/.exec(raw) || [];
  const start = time || raw;
  const from = /^\d{4}-\d\d-\d\dT/.test(start) ? start : "";
  const select = "SELECT f.*, a.app AS extra FROM web_foods f LEFT JOIN web_foods_app a ON a.id=f.id";
  // A single D1 batch gives rows and tombstones the same snapshot. Choose
  // a common upper bound for both streams and finish every tie at that time.
  const range = `WITH edge AS (
    SELECT COALESCE(MAX(t), ?1) AS last FROM (
      SELECT updated_at AS t FROM web_foods WHERE updated_at > ?1
      UNION ALL SELECT at AS t FROM web_food_tombstones WHERE at > ?1
      ORDER BY t LIMIT 2000
    )
  ) `;
  const [{results: rows}, {results: gone}] = await env.DB.batch(from ? [
    env.DB.prepare(range + select + " WHERE f.updated_at BETWEEN ?1 AND (SELECT last FROM edge) ORDER BY f.updated_at, f.id").bind(from),
    env.DB.prepare(range + "SELECT id, at FROM web_food_tombstones WHERE at BETWEEN ?1 AND (SELECT last FROM edge) ORDER BY at, id").bind(from)
  ] : [
    env.DB.prepare(select + " ORDER BY f.name COLLATE NOCASE"),
    env.DB.prepare("SELECT id, at FROM web_food_tombstones WHERE at=(SELECT MAX(at) FROM web_food_tombstones)")
  ]);
  let last = from || new Date(0).toISOString();
  for (const {updated_at} of rows) if (updated_at > last) last = updated_at;
  for (const {at} of gone) if (at > last) last = at;
  const boundary = await nbFoodBoundary(rows, gone, from, previous);
  const next = last === from ? boundary : await nbFoodBoundary(rows, gone, last);
  const foods = rows.filter(r => !boundary.skip.has(r))
    .map(r => ({ ...nbFoodRow(r), app: nbJson(r.extra, {}) }));
  const deleted = from ? gone.filter(r => !boundary.skip.has(r)).map(r => r.id) : [];
  return { full: !from, foods, deleted, stamp: "v2|" + last + "|" + next.token };
}
/** FOOD-DB-RESET-2026-11-25: copia di sicurezza degli alimenti prima dell'azzeramento. Crea le tabelle di backup
 *  una sola volta (mai sovrascritte) e restituisce i conteggi. Non cancella nulla. */
async function archiveFoods(env) {
  await nbTables(env);
  await env.DB.batch([
    env.DB.prepare("CREATE TABLE IF NOT EXISTS web_foods_backup_20261125 AS SELECT * FROM web_foods"),
    env.DB.prepare("CREATE TABLE IF NOT EXISTS web_foods_app_backup_20261125 AS SELECT * FROM web_foods_app"),
  ]);
  const n = async (sql) => (await env.DB.prepare(sql).first())?.n ?? 0;
  return {
    backup: await n("SELECT COUNT(*) AS n FROM web_foods_backup_20261125"),
    backupSupplements: await n("SELECT COUNT(*) AS n FROM web_foods_backup_20261125 WHERE family = 'supplement'"),
    current: await n("SELECT COUNT(*) AS n FROM web_foods"),
  };
}
async function saveFood(env, input) {
  await nbTables(env);
  const fromApp = input && input.calories !== undefined;
  const food = nbCleanFood(fromApp ? nbFoodFromApp(input) : input);
  await env.DB.batch([nbFoodStatement(env, food), ...(fromApp ? [nbExtrasStatement(env, "web_foods_app", food.id, nbExtras(input, NB_FOOD_CANONICAL))] : [])]);
  return food;
}
async function deleteFood(env, id) {
  await nbTables(env);
  const key = nbId(id, "x");
  await env.DB.batch([env.DB.prepare("DELETE FROM web_foods WHERE id=?").bind(key), env.DB.prepare("DELETE FROM web_foods_app WHERE id=?").bind(key)]);
  return { ok: true };
}
/** Accetta l'elenco degli alimenti personali dell'app (stesso formato JSON) e lo converte. */
function nbFoodFromApp(a) {
  const nv = a?.nutrientValues && typeof a.nutrientValues === "object" ? a.nutrientValues : {};
  const micro = {};
  for (const [key, v] of Object.entries(nv)) {
    const amount = typeof v === "number" ? v : Number(v?.amount);
    if (Number.isFinite(amount) && /^[A-Za-z0-9]{1,24}$/.test(key)) micro[key === "folateMass" ? "folate" : key] = amount;
  }
  return { id: a?.id, name: a?.name, brand: a?.brand, family: a?.family, basis: a?.measurementBasis === "ml" ? "ml" : "g", kcal: Number(a?.calories), protein: Number(a?.protein), carbs: Number(a?.carbohydrate), fat: Number(a?.fat), fibre: a?.fibre == null ? null : Number(a.fibre), notDeclared: a?.nutritionNotDeclared === true, micro, aliases: a?.aliases || [], note: a?.dataNote || "" };
}
async function importFoods(env, list) {
  await nbTables(env);
  if (!Array.isArray(list) || !list.length || list.length > 200) throw Error("Invia da 1 a 200 alimenti per volta.");
  const foods = list.map((item) => nbCleanFood(item && item.calories !== undefined ? nbFoodFromApp(item) : item));
  const extras = list.map((item, i) => item && item.calories !== undefined ? nbExtrasStatement(env, "web_foods_app", foods[i].id, nbExtras(item, NB_FOOD_CANONICAL)) : null).filter(Boolean);
  await env.DB.batch([...foods.map((f) => nbFoodStatement(env, f)), ...extras]);
  return { imported: foods.length };
}

/* ---------- Bloom ---------- */
function nbCleanItem(input) {
  const o = input && typeof input === "object" ? input : {};
  let url = nbText(o.urlString ?? o.url, 2000);
  let linkNote = "";
  if (url && !/^https?:\/\/[^\s]+$/i.test(url)) {
    if (!nbLenient) throw Error("Il link deve iniziare con http:// o https://");
    linkNote = url.slice(0, 500); url = "";
  }
  const tags = [...new Set((Array.isArray(o.tagIDs ?? o.tags) ? (o.tagIDs ?? o.tags) : o.collectionID ? [o.collectionID] : []).map((t) => nbText(t, 64)).filter(Boolean))].slice(0, 40);
  const files = (Array.isArray(o.noteFiles) ? o.noteFiles : []).slice(0, 40).map((f) => ({ name: nbText(f?.name ?? f?.fileName, 160), type: nbText(f?.type, 80) })).filter((f) => f.name);
  if (o.fileName && !files.length) files.push({ name: nbText(o.fileName, 160), type: nbText(o.type, 80) });
  const rest = {};
  for (const key of ["noteLinks", "imageFraming", "framing", "pinned", "createdAt", "importance"]) if (o[key] !== undefined) rest[key] = o[key];
  let doc = JSON.stringify(rest);
  if (doc.length > 8000) doc = "{}";
  let place = "";
  if (o.place && typeof o.place === "object") { place = JSON.stringify(o.place); if (place.length > 4000) place = ""; }
  const modified = nbAppleTime(o.modifiedAt) ?? 0;
  return {
    id: nbId(o.id, ""),
    kind: /^[a-z]{2,20}$/.test(String(o.kind || "")) ? String(o.kind) : url ? "link" : "note",
    title: nbText(o.title, 300), url,
    body: nbText(o.text ?? o.body, 200000), notes: nbText([linkNote, o.notes].filter(Boolean).join("\n"), 200000),
    tags, place, archived: o.archived ? 1 : 0,
    trashedAt: nbAppleTime(o.trashedAt),
    modifiedAt: Number.isFinite(modified) && modified > 0 ? modified : Math.floor(Date.now() / 1000),
    files, doc,
  };
}
export const nbItemRow = (r, full) => ({ id: r.id, kind: r.kind, title: r.title, url: r.url, body: full ? r.body : r.body.slice(0, 300), bodyLength: r.body.length, notes: full ? r.notes : r.notes.slice(0, 300), tags: nbJson(r.tags, []), place: r.place ? nbJson(r.place, null) : null, archived: !!r.archived, trashedAt: r.trashed_at, modifiedAt: r.modified_at, files: nbJson(r.files, []), doc: full ? nbJson(r.doc, {}) : undefined });
function nbItemStatement(env, i, onlyNewer) {
  const base = "INSERT INTO web_bloom_items(id,kind,title,url,body,notes,tags,place,archived,trashed_at,modified_at,files,doc) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET kind=excluded.kind,title=excluded.title,url=excluded.url,body=excluded.body,notes=excluded.notes,tags=excluded.tags,place=excluded.place,archived=excluded.archived,trashed_at=excluded.trashed_at,modified_at=excluded.modified_at,files=excluded.files,doc=excluded.doc";
  return env.DB.prepare(base + (onlyNewer ? " WHERE excluded.modified_at > web_bloom_items.modified_at" : ""))
    .bind(i.id, i.kind, i.title, i.url, i.body, i.notes, JSON.stringify(i.tags), i.place, i.archived, i.trashedAt, i.modifiedAt, JSON.stringify(i.files), i.doc);
}
function nbCleanCollection(input) {
  const o = input && typeof input === "object" ? input : {};
  const rest = {};
  for (const key of ["color", "icon", "pinned", "order", "createdAt", "kind"]) if (o[key] !== undefined && String(JSON.stringify(o[key])).length < 200) rest[key] = o[key];
  return { id: nbId(o.id, "tag-"), name: nbText(o.name, 80, "Il nome è obbligatorio."), doc: JSON.stringify(rest) };
}
async function getBloom(env) {
  await nbTables(env);
  const [c, i, extras] = await Promise.all([
    env.DB.prepare("SELECT * FROM web_bloom_collections ORDER BY name COLLATE NOCASE LIMIT 500").all(),
    env.DB.prepare("SELECT * FROM web_bloom_items ORDER BY modified_at DESC LIMIT 5000").all(),
    nbExtrasMap(env, "web_bloom_app"),
  ]);
  return { collections: c.results.map((r) => ({ id: r.id, name: r.name, doc: nbJson(r.doc, {}) })), items: i.results.map((r) => ({ ...nbItemRow(r, false), app: extras.get(r.id) || {} })) };
}
async function getBloomItem(env, id) {
  await nbTables(env);
  const row = await env.DB.prepare("SELECT * FROM web_bloom_items WHERE id=?").bind(nbId(id, "x")).first();
  if (!row) throw Error("Elemento non trovato.");
  const extra = await env.DB.prepare("SELECT app FROM web_bloom_app WHERE id=?").bind(row.id).first();
  return { ...nbItemRow(row, true), app: extra ? nbJson(extra.app, {}) : {} };
}
export function normalizeLegacyBloom(input) {
  const item=nbCleanItem(input);
  return {item,extras:nbExtras(input,NB_ITEM_CANONICAL)};
}
async function saveBloomItem(env, input) {
  await nbTables(env);
  const item = nbCleanItem({ ...input, modifiedAt: Math.floor(Date.now() / 1000) });
  const expected = nbAppleTime(input?.expectModifiedAt);
  if (expected !== null && input?.id) {
    const row = await env.DB.prepare("SELECT modified_at FROM web_bloom_items WHERE id=?").bind(item.id).first();
    if (row && row.modified_at > expected) return { id: item.id, conflict: true, current: await getBloomItem(env, item.id) };
  }
  await env.DB.batch([nbItemStatement(env, item, false), nbExtrasStatement(env, "web_bloom_app", item.id, nbExtras(input, NB_ITEM_CANONICAL))]);
  return { id: item.id, modifiedAt: item.modifiedAt };
}
async function trashBloomItem(env, id, trashed) {
  await nbTables(env);
  await env.DB.prepare("UPDATE web_bloom_items SET trashed_at=?, modified_at=? WHERE id=?").bind(trashed ? Math.floor(Date.now() / 1000) : null, Math.floor(Date.now() / 1000), nbId(id, "x")).run();
  return { ok: true };
}
async function deleteBloomItem(env, id) {
  await nbTables(env);
  const key = nbId(id, "x");
  const gone = await env.DB.prepare("DELETE FROM web_bloom_items WHERE id=? AND trashed_at IS NOT NULL").bind(key).run();
  if ((gone?.meta?.changes ?? gone?.changes ?? 0) > 0) await env.DB.prepare("DELETE FROM web_bloom_app WHERE id=?").bind(key).run();
  return { ok: true };
}
async function saveBloomCollection(env, input) {
  await nbTables(env);
  const c = nbCleanCollection(input);
  await env.DB.prepare("INSERT INTO web_bloom_collections(id,name,doc,updated_at) VALUES (?,?,?,?) ON CONFLICT(id) DO UPDATE SET name=excluded.name,doc=excluded.doc,updated_at=excluded.updated_at").bind(c.id, c.name, c.doc, new Date().toISOString()).run();
  return { id: c.id };
}
async function deleteBloomCollection(env, id) {
  await nbTables(env);
  const key = nbId(id, "x");
  const { results } = await env.DB.prepare("SELECT id,tags FROM web_bloom_items WHERE tags LIKE ?").bind('%"' + key.replace(/[%_"\\]/g, "") + '"%').all();
  const stmts = results.filter((r) => nbJson(r.tags, []).includes(key)).map((r) => env.DB.prepare("UPDATE web_bloom_items SET tags=? WHERE id=?").bind(JSON.stringify(nbJson(r.tags, []).filter((t) => t !== key)), r.id));
  stmts.push(env.DB.prepare("DELETE FROM web_bloom_collections WHERE id=?").bind(key));
  await env.DB.batch(stmts);
  return { ok: true };
}
/** Importa un blocco della copia di Bloom dell'app. Non sovrascrive mai elementi modificati più di recente sul sito. */
async function importBloom(env, payload) {
  await nbTables(env);
  const collections = Array.isArray(payload?.collections) ? payload.collections : [];
  const items = Array.isArray(payload?.items) ? payload.items : [];
  if (collections.length > 300 || items.length > 60 || !(collections.length + items.length)) throw Error("Invia al massimo 60 elementi e 300 categorie per volta.");
  const cleanC = [], cleanI = [], rejected = [];
  nbLenient = true;
  try {
    for (const c of collections) { try { cleanC.push(nbCleanCollection(c)); } catch (e) { rejected.push({ id: String(c?.id ?? ""), reason: String(e.message || e) }); } }
    for (const i of items) { try { cleanI.push(nbCleanItem(i)); } catch (e) { rejected.push({ id: String(i?.id ?? ""), reason: String(e.message || e) }); } }
  } finally { nbLenient = false; }
  const existing = new Map();
  if (cleanI.length) {
    const { results } = await env.DB.prepare("SELECT id,modified_at FROM web_bloom_items WHERE id IN (" + cleanI.map(() => "?").join(",") + ")").bind(...cleanI.map((i) => i.id)).all();
    for (const r of results) existing.set(r.id, r.modified_at);
  }
  const stmts = [
    ...cleanC.map((c) => env.DB.prepare("INSERT INTO web_bloom_collections(id,name,doc,updated_at) VALUES (?,?,?,?) ON CONFLICT(id) DO NOTHING").bind(c.id, c.name, c.doc, new Date().toISOString())),
    ...cleanI.map((i) => nbItemStatement(env, i, true)),
    ...cleanI.filter((i) => !existing.has(i.id) || i.modifiedAt > existing.get(i.id)).map((i) => nbExtrasStatement(env, "web_bloom_app", i.id, nbExtras(items.find((x) => String(x?.id ?? "") === i.id), NB_ITEM_CANONICAL))),
  ];
  if (stmts.length) await env.DB.batch(stmts);
  const added = cleanI.filter((i) => !existing.has(i.id)).length;
  const updated = cleanI.filter((i) => existing.has(i.id) && i.modifiedAt > existing.get(i.id)).length;
  return { added, updated, skipped: cleanI.length - added - updated, collections: cleanC.length, rejected: rejected.slice(0, 20), rejectedCount: rejected.length };
}


/* ---- Diario alimentare (FOOD-DIARY-SERVER-2026-11-22) ----
   Una riga per pasto. Campi leggibili dal sito (data, nome, quantità, macro) + `app`, la voce
   completa dell'app (micronutrienti, alcol, porzioni...). Vince la modifica più recente (`modified`,
   millisecondi). Le eliminazioni restano come righe `deleted` perché telefono e sito le ricevano. */
const ndDay = (iso) => {
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) throw Error("Data del pasto non valida.");
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Rome", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
};
const ndRow = (r) => ({ id: r.id, day: r.day, at: r.at, name: r.name, grams: r.grams, ml: r.ml, kcal: r.kcal, protein: r.protein, carbs: r.carbs, fat: r.fat, fibre: r.fibre, revision: r.revision, modified: r.modified, deleted: r.deleted === 1, app: (() => { try { return JSON.parse(r.app || "{}"); } catch { return {}; } })() });
const diaryUUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
// UUID.uuidString uses uppercase, while old browser UUIDs can be lowercase.
// Keep the original primary key. Arbitrary legacy keys remain case-sensitive.
async function previousDiaryRow(env, id) {
  if (!diaryUUID.test(id)) {
    return env.DB.prepare("SELECT * FROM web_food_diary WHERE id = ?").bind(id).first();
  }
  return env.DB.prepare("SELECT * FROM web_food_diary WHERE id IN (?,?,?) ORDER BY (id = ?) DESC, modified DESC LIMIT 1")
    .bind(id, id.toLowerCase(), id.toUpperCase(), id).first();
}
function ndClean(input) {
  const v = input && typeof input === "object" ? input : {};
  const id = nbId(v.id, "diary-");
  // Legacy entries may omit app.id. An explicitly supplied ID must match the row.
  if (v.app && Object.hasOwn(v.app, "id") &&
      (typeof v.app.id !== "string" || (v.app.id !== id && (!diaryUUID.test(id) || v.app.id.toLowerCase() !== id.toLowerCase())))) {
    throw Error("Identificativo della voce discordante.");
  }
  const at = new Date(v.at || "");
  if (!Number.isFinite(at.getTime())) throw Error("Data del pasto non valida.");
  const modified = Number(v.modified);
  if (!Number.isFinite(modified) || modified <= 0) throw Error("Data di modifica non valida.");
  const app = v.app && typeof v.app === "object" ? JSON.stringify(v.app) : "{}";
  if (app.length > 24000) throw Error("Voce del diario troppo grande.");
  return { id, at: at.toISOString(), day: ndDay(at.toISOString()), name: nbText(v.name, 160, ""), grams: nbNum(v.grams, 100000), ml: nbNum(v.ml, 100000), kcal: nbNum(v.kcal, 100000), protein: nbNum(v.protein, 10000), carbs: nbNum(v.carbs, 10000), fat: nbNum(v.fat, 10000), fibre: nbNum(v.fibre, 10000), revision: Math.max(0, Math.floor(Number(v.revision) || 0)), modified, app };
}
/** Modifiche dal momento `since` (millisecondi, 0 = tutto), eliminazioni comprese. */
async function listFoodDiary(env, since, lookup) {
  await nbTables(env);
  const from = Number(since) > 0 ? Number(since) : 0;
  if (from === Number.MAX_VALUE && lookup !== undefined) {
    if (!Array.isArray(lookup) || !lookup.length || lookup.length > 80 ||
        lookup.some(id=>typeof id !== 'string' || !diaryUUID.test(id)) ||
        new Set(lookup.map(id=>id.toLowerCase())).size !== lookup.length)
      throw Error("Identificativi del diario non validi.");
    const marks=lookup.map(()=>'?').join(',');
    const {results}=await env.DB.prepare(`SELECT * FROM web_food_diary WHERE id COLLATE NOCASE IN (${marks})`).bind(...lookup).all();
    if (!Array.isArray(results) || new Set(results.map(r=>r.id.toLowerCase())).size !== results.length)
      throw Error("Risposta del diario ambigua.");
    return {importLookup:true,entries:results.map(ndRow)};
  }
  const { results } = await env.DB.prepare("SELECT * FROM web_food_diary WHERE modified > ? ORDER BY modified LIMIT 5000").bind(from).all();
  return { version: 1, now: Date.now(), entries: results.map(ndRow),
    ...(from === Number.MAX_VALUE ? {missingOnly:true,missingOnlyReceipts:1,importLookup:true} : {}) };
}
async function listFoodDiaryDays(env, fromDay, toDay) {
  await nbTables(env);
  const re = /^\d{4}-\d{2}-\d{2}$/;
  if (!re.test(String(fromDay)) || !re.test(String(toDay))) throw Error("Intervallo di giorni non valido.");
  const { results } = await env.DB.prepare("SELECT * FROM web_food_diary WHERE deleted = 0 AND day >= ? AND day <= ? ORDER BY at LIMIT 5000").bind(fromDay, toDay).all();
  return { version: 1, entries: results.map(ndRow) };
}
/** Salva se è più recente della copia sul server; restituisce sempre la copia valida. */
function diaryExpectedRevision(value) {
  if (value === undefined) return null;
  if (!Number.isSafeInteger(value) || value < 0) throw Error("Revisione del diario non valida.");
  return value;
}
const diaryWriteApplied = result => Number(result?.meta?.changes ?? result?.changes ?? 0) > 0;
async function saveFoodDiaryEntry(env, input) {
  await nbTables(env);
  const e = ndClean(input), expected = diaryExpectedRevision(input?.expectRevision);
  const old = await previousDiaryRow(env, e.id);
  if (expected !== null && (!old || old.revision !== expected)) {
    return old ? { saved: false, entry: ndRow(old) } : { saved: false };
  }
  if (old) e.id = old.id;
  if (old && Number(old.modified) > e.modified) return { saved: false, entry: ndRow(old) };
  // Compare at the atomic mutation, not only at the earlier identity lookup.
  // Optional revision checks allow newer clients to reject stale drafts while
  // older clients retain their original timestamp protocol.
  const write = await env.DB.prepare("INSERT INTO web_food_diary(id,day,at,name,grams,ml,kcal,protein,carbs,fat,fibre,revision,modified,deleted,app) SELECT ?,?,?,?,?,?,?,?,?,?,?,?,?,0,? WHERE ? IS NULL OR EXISTS (SELECT 1 FROM web_food_diary WHERE id=? AND revision=?) ON CONFLICT(id) DO UPDATE SET day=excluded.day,at=excluded.at,name=excluded.name,grams=excluded.grams,ml=excluded.ml,kcal=excluded.kcal,protein=excluded.protein,carbs=excluded.carbs,fat=excluded.fat,fibre=excluded.fibre,revision=MAX(web_food_diary.revision+1,excluded.revision),modified=excluded.modified,deleted=0,app=excluded.app WHERE web_food_diary.modified<=excluded.modified AND (? IS NULL OR web_food_diary.revision=?)")
    .bind(e.id, e.day, e.at, e.name, e.grams, e.ml, e.kcal, e.protein, e.carbs, e.fat, e.fibre, e.revision, e.modified, e.app, expected, e.id, expected, expected, expected).run();
  const current = await env.DB.prepare("SELECT * FROM web_food_diary WHERE id = ?").bind(e.id).first();
  return current ? { saved: diaryWriteApplied(write), entry: ndRow(current) } : { saved: false };
}
// Only retry an already issued create intent. Never replace, resurrect or bump
// an existing row; even a deleted or moved row reserves the UUID.
async function retryFoodDiaryCreate(env, input) {
  await nbTables(env);
  if (!diaryUUID.test(input?.id || "") || input?.revision !== 0) throw Error("Creazione del diario non valida.");
  const e = ndClean(input);
  await env.DB.prepare("INSERT INTO web_food_diary(id,day,at,name,grams,ml,kcal,protein,carbs,fat,fibre,revision,modified,deleted,app) SELECT ?,?,?,?,?,?,?,?,?,?,?,?,?,0,? WHERE NOT EXISTS (SELECT 1 FROM web_food_diary WHERE id=? COLLATE NOCASE) ON CONFLICT(id) DO NOTHING")
    .bind(e.id,e.day,e.at,e.name,e.grams,e.ml,e.kcal,e.protein,e.carbs,e.fat,e.fibre,e.revision,e.modified,e.app,e.id).run();
  const {results}=await env.DB.prepare("SELECT * FROM web_food_diary WHERE id=? COLLATE NOCASE LIMIT 2").bind(e.id).all();
  if (results.length !== 1) return {saved:false, retryOnly:1};
  const row=results[0];
  const app=JSON.parse(e.app), previous=ndRow(row).app;
  const equivalentApp=app?.id && previous?.id && typeof app.id==="string" && typeof previous.id==="string" && app.id.toLowerCase()===previous.id.toLowerCase()
    ? JSON.stringify({...previous,id:app.id})===e.app : row.app===e.app;
  const same=row.deleted===0 && row.id.toLowerCase()===e.id.toLowerCase() && equivalentApp && Object.keys(e).filter(k=>k!=="id"&&k!=="app").every(k=>row[k]===e[k]);
  return {saved:same,entry:ndRow(row),retryOnly:1};
}
async function deleteFoodDiaryEntry(env, id, modified, expectRevision) {
  await nbTables(env);
  const expected = diaryExpectedRevision(expectRevision);
  const key = nbId(id, "diary-"), when = Number(modified);
  if (!Number.isFinite(when) || when <= 0) throw Error("Data di modifica non valida.");
  const old = await previousDiaryRow(env, key);
  if (!old) return { deleted: false };
  if (Number(old.modified) > when || (expected !== null && old.revision !== expected)) return { deleted: false, entry: ndRow(old) };
  const write = await env.DB.prepare("UPDATE web_food_diary SET deleted = 1, modified = ?, revision = revision + 1 WHERE id = ? AND modified <= ? AND (? IS NULL OR revision=?)").bind(when, old.id, when, expected, expected).run();
  if (diaryWriteApplied(write)) return { deleted: true };
  const current = await env.DB.prepare("SELECT * FROM web_food_diary WHERE id = ?").bind(old.id).first();
  return current ? { deleted: false, entry: ndRow(current) } : { deleted: false };
}
/** Trasferimento una tantum dello storico dell'app, ripetibile senza doppioni. */
async function importFoodDiary(env, list, options) {
  await nbTables(env);
  if (!Array.isArray(list) || list.length > 500) throw Error("Elenco del diario non valido.");
  if (options?.missingOnly === true) {
    // Reject malformed/duplicate persistent identities before the first write.
    const identities = new Set(), entries = list.map(item => {
      if (typeof item?.id !== "string" || !item.id) throw Error("Identificativo del diario necessario per l'importazione.");
      const e = ndClean(item), key = diaryUUID.test(e.id) ? e.id.toLowerCase() : e.id;
      if (!Number.isSafeInteger(e.revision)) throw Error("Revisione del diario non valida.");
      if (identities.has(key)) throw Error("Identificativo del diario duplicato.");
      identities.add(key);
      return e;
    });
    // Fail closed on ambiguous historical UUIDs rather than selecting one.
    // Chunk the indexed query to avoid large bind lists on D1. No alias rewrites.
    const uuidIDs = entries.filter(e => diaryUUID.test(e.id)).map(e => e.id);
    for (let start=0; start<uuidIDs.length; start+=80) {
      const slice=uuidIDs.slice(start,start+80), marks=slice.map(()=>"?").join(",");
      const ambiguous=await env.DB.prepare(`SELECT id FROM web_food_diary WHERE id COLLATE NOCASE IN (${marks}) GROUP BY id COLLATE NOCASE HAVING COUNT(*)>1 LIMIT 1`).bind(...slice).first();
      if(ambiguous)throw Error("Identificativo del diario ambiguo.");
    }
    const conflicts=[], inserted=[];
    for(const e of entries){
      const match=diaryUUID.test(e.id) ? "id COLLATE NOCASE=?" : "id=?";
      // Insert-only, and exact receipt plus conflict snapshot in the same row
      // transaction. A later write cannot masquerade as our inserted version.
      const results=await env.DB.batch([
        env.DB.prepare(`INSERT INTO web_food_diary(id,day,at,name,grams,ml,kcal,protein,carbs,fat,fibre,revision,modified,deleted,app) SELECT ?,?,?,?,?,?,?,?,?,?,?,?,?,0,? WHERE NOT EXISTS (SELECT 1 FROM web_food_diary WHERE ${match}) RETURNING id,modified,revision`)
          .bind(e.id,e.day,e.at,e.name,e.grams,e.ml,e.kcal,e.protein,e.carbs,e.fat,e.fibre,e.revision,e.modified,e.app,e.id),
        env.DB.prepare(`SELECT * FROM web_food_diary WHERE ${match} LIMIT 2`).bind(e.id)
      ]);
      const receipt=results?.[0]?.results, rows=results?.[1]?.results;
      if(!Array.isArray(receipt)||!Array.isArray(rows)||receipt.length>1||rows.length===0)throw Error("Importazione del diario da verificare.");
      if(rows.length!==1)throw Error("Identificativo del diario ambiguo.");
      if(receipt.length===1){
        const r=receipt[0];
        if(r.id!==e.id||r.modified!==e.modified||r.revision!==e.revision||rows[0].id!==e.id||rows[0].modified!==r.modified||rows[0].revision!==r.revision||rows[0].deleted!==0)throw Error("Importazione del diario da verificare.");
        inserted.push({id:r.id,modified:r.modified,revision:r.revision});
      }else conflicts.push(ndRow(rows[0]));
    }
    return {saved:inserted.length,skipped:conflicts.length,conflicts,inserted};
  }
  let saved = 0, skipped = 0;
  for (const item of list) { const r = await saveFoodDiaryEntry(env, item); if (r.saved) saved++; else skipped++; }
  return { saved, skipped };
}

// LIFEOS_HUB_95 (SITE-ADMIN-HUB-2026-11-23): impostazioni condivise fra sito e app (obiettivi di
// nutrizione, regole degli avvisi, notifiche degli orari) e registro degli avvisi scattati.
// Tabelle create se mancanti; vale la modifica più recente.
let hubReady = null;
async function hubTables(env) {
  if (!hubReady) {
    hubReady = env.DB.batch([
      env.DB.prepare("CREATE TABLE IF NOT EXISTS web_settings (key TEXT PRIMARY KEY, doc TEXT NOT NULL DEFAULT '{}', modified REAL NOT NULL DEFAULT 0)"),
      env.DB.prepare("CREATE TABLE IF NOT EXISTS web_alert_log (id TEXT PRIMARY KEY, rule TEXT NOT NULL DEFAULT '', at TEXT NOT NULL, title TEXT NOT NULL DEFAULT '', body TEXT NOT NULL DEFAULT '')"),
      env.DB.prepare("CREATE INDEX IF NOT EXISTS web_alert_log_at ON web_alert_log(at)"),
    ]).catch((error) => { hubReady = null; throw error; });
  }
  await hubReady;
}
const HUB_KEYS = ["nutrition-goals", "nutrition-targets", "alerts", "supplement-stacks", "finance-categories", "private-log", "app-layout", "event-types"]; // CATEGORY-ADMIN-2026-11-24, NAV-E-SLOT-2026-11-25
function hubKey(key) {
  const k = String(key || "");
  if (!HUB_KEYS.includes(k)) throw Error("Impostazione sconosciuta.");
  return k;
}
async function getSettings(env, key) {
  await hubTables(env);
  const k = hubKey(key);
  const row = await env.DB.prepare("SELECT doc, modified FROM web_settings WHERE key = ?").bind(k).first();
  let doc = {};
  try { doc = row ? JSON.parse(row.doc || "{}") : {}; } catch { doc = {}; }
  return { key: k, doc, modified: row ? Number(row.modified) : 0, ...(k === "finance-categories" ? {financeCategoryRevision:1} : {}) };
}
/** Salva se più recente della copia sul server; restituisce sempre la copia valida. */
// The web and native category readers share the same historical string shape.
// Validate new documents, never normalize/relabel existing movement identities
// or remove unknown metadata. An explicitly empty document resets to built-ins.
function validateFinanceCategoryDoc(doc) {
  if (Object.keys(doc).length === 0) return;
  const label = value => typeof value === "string" && value.trim().length > 0;
  if (!Array.isArray(doc.groups) || !doc.groups.some(group => Array.isArray(group?.items) && group.items.length > 0) ||
      !doc.groups.every(group => group && typeof group === "object" && !Array.isArray(group) && label(group.name) &&
        Array.isArray(group.items) && group.items.every(label)) ||
      (doc.income != null && (!Array.isArray(doc.income) || !doc.income.every(label)))) {
    throw Error("Categorie non valide: servono gruppi e voci testuali.");
  }
}
async function saveFinanceCategorySettings(env, key, doc, text, when, expectModified) {
  validateFinanceCategoryDoc(doc);
  if (!Number.isSafeInteger(when) || when >= Number.MAX_SAFE_INTEGER) throw Error("Data di modifica non valida.");
  const expected = expectModified === undefined ? null : expectModified;
  if (expectModified !== undefined && (typeof expected !== "number" || !Number.isFinite(expected) || expected < 0))
    throw Error("Versione delle categorie non valida.");
  // A stale pre-read is not authoritative. Check inside the atomic upsert.
  // Category-only modified tokens advance even for two writes in one ms;
  // legacy clients still supply just the existing timestamp argument.
  const write = await env.DB.prepare("INSERT INTO web_settings(key,doc,modified) SELECT ?,?,? WHERE ? IS NULL OR ?=0 OR EXISTS (SELECT 1 FROM web_settings WHERE key=? AND modified=?) ON CONFLICT(key) DO UPDATE SET doc=excluded.doc,modified=MAX(excluded.modified,web_settings.modified+1) WHERE web_settings.modified<=excluded.modified AND (? IS NULL OR web_settings.modified=?)")
    .bind(key,text,when,expected,expected,key,expected,expected,expected).run();
  const saved = Number(write?.meta?.changes ?? write?.changes ?? 0) > 0;
  return {saved, ...(await getSettings(env,key)), ...(expectModified === undefined ? {} : {checkedModified:expected})};
}
async function saveSettings(env, key, doc, modified, expectModified) {
  await hubTables(env);
  const k = hubKey(key), when = Number(modified);
  if (!Number.isFinite(when) || when <= 0) throw Error("Data di modifica non valida.");
  if (!doc || typeof doc !== "object" || Array.isArray(doc)) throw Error("Impostazioni non valide.");
  const text = JSON.stringify(doc);
  if (text.length > (k === "private-log" ? 400000 : 64000)) throw Error("Impostazioni troppo grandi."); // LIFEOS_EVENT_TYPES_97
  if (k === "finance-categories") return saveFinanceCategorySettings(env,k,doc,text,when,expectModified);
  const old = await env.DB.prepare("SELECT modified FROM web_settings WHERE key = ?").bind(k).first();
  if (old && Number(old.modified) > when) return { saved: false, ...(await getSettings(env, k)) };
  await env.DB.prepare("INSERT INTO web_settings(key, doc, modified) VALUES (?,?,?) ON CONFLICT(key) DO UPDATE SET doc = excluded.doc, modified = excluded.modified").bind(k, text, when).run();
  return { saved: true, ...(await getSettings(env, k)) };
}
/** Avvisi mostrati dall'iPhone, per vederli sul sito; ne restano gli ultimi 500. */
async function addAlertLog(env, list) {
  await hubTables(env);
  if (!Array.isArray(list) || list.length > 100) throw Error("Elenco degli avvisi non valido.");
  let saved = 0;
  for (const item of list) {
    const v = item && typeof item === "object" ? item : {};
    const at = new Date(v.at || "");
    if (!Number.isFinite(at.getTime())) continue;
    const id = String(v.id || "").slice(0, 80) || "log-" + at.getTime();
    await env.DB.prepare("INSERT OR IGNORE INTO web_alert_log(id, rule, at, title, body) VALUES (?,?,?,?,?)")
      .bind(id, String(v.rule || "").slice(0, 80), at.toISOString(), String(v.title || "").slice(0, 160), String(v.body || "").slice(0, 600)).run();
    saved++;
  }
  await env.DB.prepare("DELETE FROM web_alert_log WHERE id NOT IN (SELECT id FROM web_alert_log ORDER BY at DESC LIMIT 500)").run();
  return { saved };
}
async function listAlertLog(env, limit) {
  await hubTables(env);
  const n = Math.max(1, Math.min(500, Math.floor(Number(limit) || 100)));
  const { results } = await env.DB.prepare("SELECT * FROM web_alert_log ORDER BY at DESC LIMIT ?").bind(n).all();
  return { entries: results };
}

// LIFEOS_EVENT_OPS_107 (Nas 13/12 sera, «eventi personali non caricano»): il Worker dell'app riceve le stesse operazioni per id
// del sito (applyEventOps / applyTypeOps, da web/events-api.js del ramo eventi 81a0c10), così l'app non deve più riscrivere
// tutto il registro con saveSettings. Stesse righe di web_settings («private-log», «event-types»).
const EV_DAY = /^\d{4}-\d{2}-\d{2}$/, EV_TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const EV_PEOPLE_MODES = ["none", "optional", "required"];
const EV_KINDS = ["text", "number", "duration", "choice", "multi", "bool", "rating"];
export function evStr(v, max) { return String(v ?? "").trim().slice(0, max); }
export function evPeopleList(v) {
  const seen = new Set(), out = [];
  for (const n of Array.isArray(v) ? v : []) { const s = evStr(n, 60); if (s && !seen.has(s)) { seen.add(s); out.push(s); } if (out.length >= 12) break; }
  return out;
}
function evValues(v) {
  const out = {};
  if (!v || typeof v !== "object" || Array.isArray(v)) return out;
  for (const [k, x] of Object.entries(v).slice(0, 24)) {
    const id = evStr(k, 40); if (!id) continue;
    if (Array.isArray(x)) { const l = x.map((i) => evStr(i, 80)).filter(Boolean).slice(0, 30); if (l.length) out[id] = l; }
    else if (typeof x === "boolean") out[id] = x;
    else if (typeof x === "number" && Number.isFinite(x)) out[id] = x;
    else if (typeof x === "string" && x.trim()) out[id] = x.trim().slice(0, 400);
  }
  return out;
}
/** Normalizza un evento. Con partial=true restituisce solo i campi presenti (null = toglie il campo). */
export function evCleanEntry(e, partial) {
  if (!e || typeof e !== "object") throw Error("Evento non valido.");
  const out = {}, has = (k) => Object.prototype.hasOwnProperty.call(e, k);
  if (!partial || has("day")) { const d = evStr(e.day, 10); if (!EV_DAY.test(d) || !Number.isFinite(Date.parse(d+"T12:00:00Z")) || new Date(d+"T12:00:00Z").toISOString().slice(0,10)!==d) throw Error("Giorno non valido."); out.day = d; }
  if (!partial || has("type")) { out.type = evStr(e.type, 60) || "incontro"; }
  if (has("time")) { const t = evStr(e.time, 5); if (t && !EV_TIME.test(t)) throw Error("Ora non valida."); out.time = t || null; }
  if (has("people") || has("person")) { const p = evPeopleList(has("people") ? e.people : [e.person]); out.people = p; out.person = p[0] || null; }
  if (has("values")) out.values = evValues(e.values);
  if (has("labels")) out.labels = (Array.isArray(e.labels) ? e.labels : []).map((l) => evStr(l, 60)).filter(Boolean).slice(0, 20);
  if (has("note")) out.note = evStr(e.note, 400) || null;
  if (!partial) {
    for (const k of ["time", "note", "person"]) if (out[k] == null) delete out[k];
    if (!out.people) out.people = [];
    if (!out.values || !Object.keys(out.values).length) delete out.values;
    if (!out.labels || !out.labels.length) delete out.labels;
  }
  return out;
}
export function evApply(entry, patch) {
  const next = { ...entry };
  for (const [k, v] of Object.entries(patch)) {
    if (v == null || (Array.isArray(v) && !v.length && k === "labels") || (k === "values" && !Object.keys(v).length)) delete next[k]; else next[k] = v;
  }
  if (!next.people) next.people = [];
  return next;
}
async function evMutate(env, key, limit, fn) {
  await hubTables(env);
  for (let attempt = 0; attempt < 5; attempt++) {
    const row = await env.DB.prepare("SELECT doc, modified FROM web_settings WHERE key = ?").bind(key).first();
    let doc = {}; try { doc = row ? JSON.parse(row.doc || "{}") : {}; } catch { throw Error("Registro non valido: ripristina prima i dati."); }
    if (!doc || typeof doc !== "object" || Array.isArray(doc)) throw Error("Registro non valido: ripristina prima i dati.");
    const before = row ? Number(row.modified) : 0, out = fn(doc);
    if (!out.changed) return { saved: true, doc, modified: before, ...out.result };
    const text = JSON.stringify(out.doc);
    if (text.length > limit) throw Error("Troppi dati: il limite e' stato raggiunto.");
    const when = Math.max(Date.now(), before + 1);
    const r = row
      ? await env.DB.prepare("UPDATE web_settings SET doc = ?, modified = ? WHERE key = ? AND modified = ? AND doc IS ?").bind(text, when, key, before, row.doc).run()
      : await env.DB.prepare("INSERT OR IGNORE INTO web_settings(key, doc, modified) VALUES (?,?,?)").bind(key, text, when).run();
    if (r?.meta?.changes ?? r?.changes) return { saved: true, doc: out.doc, modified: when, ...out.result };
  }
  throw Error("Troppe modifiche contemporanee: riprova.");
}
/** ops: [{op:"add", entry}, {op:"update", id, patch}, {op:"remove", id}] (max 100). */
async function applyEventOps(env, ops) {
  if (!Array.isArray(ops) || !ops.length || ops.length > 100) throw Error("Operazioni non valide.");
  const parsed = ops.map((o) => {
    const op = evStr(o?.op, 10);
    if (op === "add") { const entry = evCleanEntry(o.entry); const id = evStr(o.entry?.id, 80); if (!id) throw Error("Manca l'id dell'evento."); return { op, id, entry }; }
    if (op === "update") { const id = evStr(o.id, 80); if (!id) throw Error("Manca l'id."); return { op, id, patch: evCleanEntry(o.patch || {}, true) }; }
    if (op === "remove") { const id = evStr(o.id, 80); if (!id) throw Error("Manca l'id."); return { op, id }; }
    throw Error("Operazione sconosciuta.");
  });
  return evMutate(env, "private-log", 400000, (doc) => {
    let entries = Array.isArray(doc.entries) ? doc.entries.slice() : [], changed = false;
    const missing = [];
    for (const o of parsed) {
      const i = entries.findIndex((x) => x && x.id === o.id);
      if (o.op === "add") { const e = { id: o.id, ...o.entry }; if (i >= 0) entries[i] = e; else entries.push(e); changed = true; }
      else if (i < 0) missing.push(o.id);
      else if (o.op === "update") { entries[i] = evApply(entries[i], o.patch); changed = true; }
      else { entries.splice(i, 1); changed = true; }
    }
    return { changed, doc: { ...doc, entries }, result: { missing } };
  });
}
export function evCleanType(t, old) {
  if (!t || typeof t !== "object") throw Error("Tipo non valido.");
  const name = evStr(t.name, 40); if (!name) throw Error("Il tipo ha bisogno di un nome.");
  const id = evStr(t.id, 60) || (name.toLowerCase().normalize("NFD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 24) || "tipo") + "-" + Math.random().toString(36).slice(2, 6);
  const used = new Set();
  const fields = (Array.isArray(t.fields) ? t.fields : []).slice(0, 12).map((f) => {
    const fname = evStr(f?.name, 40), kind = EV_KINDS.includes(f?.kind) ? f.kind : "text";
    if (!fname) return null;
    let fid = evStr(f.id, 40) || "f" + Math.random().toString(36).slice(2, 8); while (used.has(fid)) fid += "x"; used.add(fid);
    const out = { id: fid, name: fname, kind };
    if (kind === "choice" || kind === "multi") out.options = (Array.isArray(f.options) ? f.options : []).map((o) => evStr(o, 40)).filter(Boolean).slice(0, 30);
    if (kind === "number" || kind === "duration") { const u = evStr(f.unit, 12); if (u) out.unit = u; }
    return out;
  }).filter(Boolean);
  const out = { ...(old || {}), id, name, icon: evStr(t.icon, 40) || "sparkles", color: evStr(t.color, 20) || "violet", private: t.private !== false, brush: !!t.brush, archived: !!t.archived, fields };
  // PERSONAL-DYNAMIC-105: chi partecipa (none / optional / required), scelto nel tipo dall'app
  if (EV_PEOPLE_MODES.includes(t.people)) out.people = t.people; else if (!EV_PEOPLE_MODES.includes(out.people)) delete out.people;
  return out;
}
/** ops: {op:"upsertType", type}, {op:"removeType", id}, {op:"addPeople", names}, {op:"renamePerson", from, to}, {op:"archivePerson", name, archived?}. */
async function applyTypeOps(env, ops) {
  if (!Array.isArray(ops) || !ops.length || ops.length > 40) throw Error("Operazioni non valide.");
  await hubTables(env);
  // le rinomine delle persone toccano anche gli eventi: prima li riscrivo (operazione ripetibile), poi il documento dei tipi
  for (const o of ops) {
    if (o?.op !== "renamePerson") continue;
    const from = evStr(o.from, 60), to = evStr(o.to, 60);
    if (!from || !to || from === to) continue;
    await evMutate(env, "private-log", 400000, (doc) => {
      let changed = false;
      const entries = (Array.isArray(doc.entries) ? doc.entries : []).map((e) => {
        const list = Array.isArray(e.people) && e.people.length ? e.people : e.person ? [e.person] : [];
        if (!list.includes(from)) return e;
        changed = true; const people = [...new Set(list.map((n) => (n === from ? to : n)))];
        return { ...e, people, person: people[0] };
      });
      return { changed, doc: { ...doc, entries }, result: {} };
    });
  }
  const log = await env.DB.prepare("SELECT doc FROM web_settings WHERE key = 'private-log'").first();
  let entries = []; try { entries = JSON.parse(log?.doc || "{}").entries || []; } catch { entries = []; }
  return evMutate(env, "event-types", 64000, (doc) => {
    const d = { version: 1, types: Array.isArray(doc.types) ? doc.types.slice() : [], labels: Array.isArray(doc.labels) ? doc.labels : [], people: Array.isArray(doc.people) ? doc.people.slice() : [] };
    let changed = false; const result = { archived: [], types: [] };
    for (const o of ops) {
      if (o.op === "upsertType") {
        const i = o.type?.id ? d.types.findIndex((t) => t.id === o.type.id) : -1, t = evCleanType(o.type, i >= 0 ? d.types[i] : null);
        if (i >= 0) d.types[i] = t; else d.types.push(t);
        result.types.push(t.id); changed = true;
      } else if (o.op === "removeType") {
        const i = d.types.findIndex((t) => t.id === o.id); if (i < 0) continue;
        // un tipo con eventi non si cancella: sparisce dai menu, gli eventi restano
        if (entries.some((e) => (e.type || "incontro") === o.id)) { d.types[i] = { ...d.types[i], archived: true }; result.archived.push(o.id); }
        else d.types.splice(i, 1);
        changed = true;
      } else if (o.op === "addPeople") {
        for (const n of evPeopleList(o.names)) if (!d.people.some((p) => p.name === n)) { d.people.push({ name: n }); changed = true; }
      } else if (o.op === "renamePerson") {
        const from = evStr(o.from, 60), to = evStr(o.to, 60); if (!from || !to || from === to) continue;
        d.people = d.people.filter((p) => p.name !== from); if (!d.people.some((p) => p.name === to)) d.people.push({ name: to }); changed = true;
      } else if (o.op === "archivePerson") {
        // archiviata: sparisce dai menu, gli eventi restano. archived:false la ripristina
        const name = evStr(o.name, 60); if (!name) continue;
        const archived = o.archived !== false, i = d.people.findIndex((p) => p.name === name);
        if (i >= 0) { const { archived: _old, ...rest } = d.people[i]; d.people[i] = archived ? { ...rest, archived: true } : rest; }
        else d.people.push(archived ? { name, archived: true } : { name });
        changed = true;
      } else throw Error("Operazione sconosciuta.");
    }
    return { changed, doc: d, result };
  });
}

// LIFEOS_HEALTH_SYNC_106 (HEALTH-SYNC-106, Nas 13/12): copia 1:1 dei campioni di Apple Salute letti dall'iPhone
// (peso, nutrizione, allenamenti, passi come totale del giorno), tutto lo storico. Una riga per campione (uuid di Salute); quando un campione
// sparisce da Salute l'app manda il suo uuid e la riga viene tolta. Le righe con sync_id «lifeos-nutrition-…»
// sono le copie in Salute dei pasti del diario (web_food_diary): non sommarle al diario.
let hsReady = null;
async function hsTables(env) {
  if (!hsReady) {
    hsReady = env.DB.batch([
      env.DB.prepare("CREATE TABLE IF NOT EXISTS web_health_samples (uuid TEXT PRIMARY KEY, type TEXT NOT NULL, start TEXT NOT NULL, end TEXT NOT NULL, day TEXT NOT NULL, value REAL NOT NULL, unit TEXT NOT NULL, source TEXT NOT NULL DEFAULT '', sync_id TEXT NOT NULL DEFAULT '', sync_version INTEGER NOT NULL DEFAULT 0, food TEXT NOT NULL DEFAULT '', detail TEXT NOT NULL DEFAULT '{}', received REAL NOT NULL DEFAULT 0)"),
      env.DB.prepare("CREATE INDEX IF NOT EXISTS web_health_samples_type_day ON web_health_samples(type, day)"),
    ]).catch((error) => { hsReady = null; throw error; });
  }
  await hsReady;
}
const HS_UUID = /^[0-9A-Fa-f]{8}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{12}$/;
const hsDayFormat = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Rome", year: "numeric", month: "2-digit", day: "2-digit" });
const hsText = (v, max) => String(v ?? "").slice(0, max);
/** Dati in più di un allenamento (attività, kcal, distanza): oggetto piccolo, altrimenti vuoto. */
const hsDetail = (v) => {
  if (!v || typeof v !== "object" || Array.isArray(v)) return "{}";
  const text = JSON.stringify(v);
  return text.length > 2000 ? "{}" : text;
};
function hsClean(input) {
  const v = input && typeof input === "object" ? input : {};
  const uuid = String(v.uuid || "");
  if (!HS_UUID.test(uuid)) throw Error("Campione di Salute senza identificativo valido.");
  const type = String(v.type || "");
  // HEALTH-B6-109: «VitaminB6» e «VitaminB12» hanno cifre; prima venivano rifiutati e la sync dell'app si fermava lì.
  if (!/^HK[A-Za-z0-9]{3,80}$/.test(type)) throw Error("Tipo di dato di Salute non valido.");
  const start = new Date(v.start || ""), end = new Date(v.end || v.start || "");
  if (!Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime())) throw Error("Data del campione di Salute non valida.");
  const value = Number(v.value);
  if (!Number.isFinite(value) || Math.abs(value) > 1e9) throw Error("Valore del campione di Salute non valido.");
  return { uuid: uuid.toUpperCase(), type, start: start.toISOString(), end: end.toISOString(), day: hsDayFormat.format(start), value,
    unit: hsText(v.unit, 16), source: hsText(v.source, 120), sync_id: hsText(v.syncId, 160),
    sync_version: Math.max(0, Math.floor(Number(v.syncVersion) || 0)), food: hsText(v.food, 160), detail: hsDetail(v.detail) };
}
/** Salva o aggiorna fino a 1000 campioni con una sola query (json_each): ripetibile senza doppioni. */
async function importHealthSamples(env, list) {
  await hsTables(env);
  if (!Array.isArray(list) || list.length > 1000) throw Error("Elenco dei campioni di Salute non valido.");
  if (!list.length) return { saved: 0 };
  const rows = list.map(hsClean), now = Date.now();
  await env.DB.prepare("INSERT INTO web_health_samples(uuid,type,start,end,day,value,unit,source,sync_id,sync_version,food,detail,received) SELECT json_extract(value,'$.uuid'),json_extract(value,'$.type'),json_extract(value,'$.start'),json_extract(value,'$.end'),json_extract(value,'$.day'),json_extract(value,'$.value'),json_extract(value,'$.unit'),json_extract(value,'$.source'),json_extract(value,'$.sync_id'),json_extract(value,'$.sync_version'),json_extract(value,'$.food'),json_extract(value,'$.detail'),? FROM json_each(?) WHERE true ON CONFLICT(uuid) DO UPDATE SET type=excluded.type,start=excluded.start,end=excluded.end,day=excluded.day,value=excluded.value,unit=excluded.unit,source=excluded.source,sync_id=excluded.sync_id,sync_version=excluded.sync_version,food=excluded.food,detail=excluded.detail,received=excluded.received")
    .bind(now, JSON.stringify(rows)).run();
  return { saved: rows.length };
}
/** Toglie i campioni cancellati in Salute (uuid); quelli già assenti sono ignorati. */
async function deleteHealthSamples(env, list) {
  await hsTables(env);
  if (!Array.isArray(list) || list.length > 1000) throw Error("Elenco dei campioni di Salute non valido.");
  const ids = list.map((v) => String(v || "")).filter((v) => HS_UUID.test(v)).map((v) => v.toUpperCase());
  if (!ids.length) return { removed: 0 };
  await env.DB.prepare("DELETE FROM web_health_samples WHERE uuid IN (SELECT value FROM json_each(?))").bind(JSON.stringify(ids)).run();
  return { removed: ids.length };
}
/** Quanti campioni ci sono per tipo, con il primo e l'ultimo giorno. */
async function healthSyncSummary(env) {
  await hsTables(env);
  const { results } = await env.DB.prepare("SELECT type, COUNT(*) AS count, MIN(day) AS first, MAX(day) AS last FROM web_health_samples GROUP BY type ORDER BY type").all();
  return { version: 1, types: results.map((r) => ({ type: r.type, count: Number(r.count), first: r.first, last: r.last })) };
}
/** Totali per giorno e tipo fra due giorni compresi; `lifeos` = parte che viene dai pasti del diario (già in web_food_diary). */
/** Allenamenti fra due giorni compresi, per il calendario. */
async function listHealthWorkouts(env, fromDay, toDay) {
  await hsTables(env);
  const re = /^\d{4}-\d{2}-\d{2}$/;
  if (!re.test(String(fromDay)) || !re.test(String(toDay))) throw Error("Intervallo di giorni non valido.");
  const { results } = await env.DB.prepare("SELECT uuid, start, end, day, value, unit, source, detail FROM web_health_samples WHERE type = 'HKWorkoutTypeIdentifier' AND day >= ? AND day <= ? ORDER BY start LIMIT 5000").bind(fromDay, toDay).all();
  return { version: 1, workouts: results.map((r) => ({ ...r, detail: (() => { try { return JSON.parse(r.detail || "{}"); } catch { return {}; } })() })) };
}
async function listHealthDays(env, fromDay, toDay) {
  await hsTables(env);
  const re = /^\d{4}-\d{2}-\d{2}$/;
  if (!re.test(String(fromDay)) || !re.test(String(toDay))) throw Error("Intervallo di giorni non valido.");
  const { results } = await env.DB.prepare("SELECT day, type, unit, SUM(value) AS sum, MIN(value) AS min, MAX(value) AS max, COUNT(*) AS count, SUM(CASE WHEN sync_id LIKE 'lifeos-nutrition-%' THEN value ELSE 0 END) AS lifeos FROM web_health_samples WHERE day >= ? AND day <= ? GROUP BY day, type, unit ORDER BY day, type LIMIT 20000").bind(fromDay, toDay).all();
  return { version: 1, days: results };
}

/** Gateway dell'app: stesse tabelle del sito, nessun metodo arbitrario. Restituisce undefined se il metodo non è suo. */
const BLOOM_FOODS_METHODS = {
  listFoods: (env) => listFoods(env),
  listFoodChanges: (env, a) => listFoodChanges(env, a[0]),
  archiveFoods: (env) => archiveFoods(env),
  saveFood: (env, a) => saveFood(env, a[0]),
  deleteFood: (env, a) => deleteFood(env, a[0]),
  importFoods: (env, a) => importFoods(env, a[0]),
  getBloom: (env) => getBloom(env),
  getBloomItem: (env, a) => getBloomItem(env, a[0]),
  saveBloomItem: (env, a) => saveBloomItem(env, a[0]),
  trashBloomItem: (env, a) => trashBloomItem(env, a[0], a[1] !== false),
  deleteBloomItem: (env, a) => deleteBloomItem(env, a[0]),
  saveBloomCollection: (env, a) => saveBloomCollection(env, a[0]),
  deleteBloomCollection: (env, a) => deleteBloomCollection(env, a[0]),
  importBloom: (env, a) => importBloom(env, a[0]),
  listFoodDiary: (env, a) => listFoodDiary(env, a[0], a[1]),
  listFoodDiaryDays: (env, a) => listFoodDiaryDays(env, a[0], a[1]),
  saveFoodDiaryEntry: (env, a) => saveFoodDiaryEntry(env, a[0]),
  retryFoodDiaryCreate: (env, a) => retryFoodDiaryCreate(env, a[0]),
  deleteFoodDiaryEntry: (env, a) => deleteFoodDiaryEntry(env, a[0], a[1], a[2]),
  importFoodDiary: (env, a) => importFoodDiary(env, a[0], a[1]),
  getSettings: (env, a) => getSettings(env, a[0]),
  saveSettings: (env, a) => saveSettings(env, a[0], a[1], a[2], a[3]),
  addAlertLog: (env, a) => addAlertLog(env, a[0]),
  listAlertLog: (env, a) => listAlertLog(env, a[0]),
  importHealthSamples: (env, a) => importHealthSamples(env, a[0]),
  deleteHealthSamples: (env, a) => deleteHealthSamples(env, a[0]),
  healthSyncSummary: (env) => healthSyncSummary(env),
  listHealthDays: (env, a) => listHealthDays(env, a[0], a[1]),
  listHealthWorkouts: (env, a) => listHealthWorkouts(env, a[0], a[1]),
  applyEventOps: (env, a) => applyEventOps(env, a[0]),
  applyTypeOps: (env, a) => applyTypeOps(env, a[0]),
};
export async function bloomFoodsAction(env, method, args) {
  if (!Object.prototype.hasOwnProperty.call(BLOOM_FOODS_METHODS, method)) return undefined;
  return BLOOM_FOODS_METHODS[method](env, Array.isArray(args) ? args : []);
}
