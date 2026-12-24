let nbReady = null;
export function resetBloomFoodsForTests() {
	nbReady = null;
	hubReady = null;
	hsReady = null;
}
export async function nbTables(env) {
	// The modular stage applies schema before accepting traffic; legacy bootstrap
	// must not alter tables, tombstones or timestamps during a request.
	if (env.LIFEOS_SCHEMA_READY === true) return;
	if (!nbReady) {
		nbReady = env.DB.batch([
			env.DB.prepare(
				"CREATE TABLE IF NOT EXISTS web_foods (id TEXT PRIMARY KEY, name TEXT NOT NULL, brand TEXT NOT NULL DEFAULT '', family TEXT NOT NULL DEFAULT 'meal', basis TEXT NOT NULL DEFAULT 'g', kcal REAL, protein REAL, carbs REAL, fat REAL, fibre REAL, not_declared INTEGER NOT NULL DEFAULT 0, micro TEXT NOT NULL DEFAULT '{}', aliases TEXT NOT NULL DEFAULT '[]', note TEXT NOT NULL DEFAULT '', updated_at TEXT NOT NULL)",
			),
			env.DB.prepare(
				"CREATE TABLE IF NOT EXISTS web_bloom_collections (id TEXT PRIMARY KEY, name TEXT NOT NULL, doc TEXT NOT NULL DEFAULT '{}', updated_at TEXT NOT NULL)",
			),
			env.DB.prepare(
				"CREATE TABLE IF NOT EXISTS web_bloom_items (id TEXT PRIMARY KEY, kind TEXT NOT NULL DEFAULT 'note', title TEXT NOT NULL DEFAULT '', url TEXT NOT NULL DEFAULT '', body TEXT NOT NULL DEFAULT '', notes TEXT NOT NULL DEFAULT '', tags TEXT NOT NULL DEFAULT '[]', place TEXT NOT NULL DEFAULT '', archived INTEGER NOT NULL DEFAULT 0, trashed_at REAL, modified_at REAL NOT NULL DEFAULT 0, files TEXT NOT NULL DEFAULT '[]', doc TEXT NOT NULL DEFAULT '{}')",
			),
			env.DB.prepare("CREATE TABLE IF NOT EXISTS web_foods_app (id TEXT PRIMARY KEY, app TEXT NOT NULL DEFAULT '{}')"),
			// FOOD-SYNC-DELTA-2026-11-25: il telefono chiede solo le modifiche dall'ultima volta. Le cancellazioni
			// (dal sito o dall'app) restano come tombstone grazie a un trigger, così vale per entrambi i Worker.
			env.DB.prepare('CREATE INDEX IF NOT EXISTS web_foods_updated ON web_foods(updated_at)'),
			env.DB.prepare('CREATE TABLE IF NOT EXISTS web_food_tombstones (id TEXT PRIMARY KEY, at TEXT NOT NULL)'),
			env.DB.prepare('CREATE INDEX IF NOT EXISTS web_food_tombstones_at ON web_food_tombstones(at)'),
			env.DB.prepare(
				"CREATE TRIGGER IF NOT EXISTS web_foods_tombstone AFTER DELETE ON web_foods BEGIN INSERT OR REPLACE INTO web_food_tombstones(id, at) VALUES (old.id, strftime('%Y-%m-%dT%H:%M:%fZ','now')); END",
			),
			env.DB.prepare(
				'CREATE TRIGGER IF NOT EXISTS web_foods_revive AFTER INSERT ON web_foods BEGIN DELETE FROM web_food_tombstones WHERE id = new.id; END',
			),
			env.DB.prepare("CREATE TABLE IF NOT EXISTS web_bloom_app (id TEXT PRIMARY KEY, app TEXT NOT NULL DEFAULT '{}')"),
			// FOOD-DIARY-SERVER-2026-11-22: diario alimentare condiviso (telefono e sito). Il peso resta in Apple Salute.
			env.DB.prepare(
				"CREATE TABLE IF NOT EXISTS web_food_diary (id TEXT PRIMARY KEY, day TEXT NOT NULL, at TEXT NOT NULL, name TEXT NOT NULL DEFAULT '', grams REAL, ml REAL, kcal REAL, protein REAL, carbs REAL, fat REAL, fibre REAL, revision INTEGER NOT NULL DEFAULT 0, modified REAL NOT NULL DEFAULT 0, deleted INTEGER NOT NULL DEFAULT 0, app TEXT NOT NULL DEFAULT '{}')",
			),
			env.DB.prepare('CREATE INDEX IF NOT EXISTS web_food_diary_modified ON web_food_diary(modified)'),
			env.DB.prepare('CREATE INDEX IF NOT EXISTS web_food_diary_day ON web_food_diary(day)'),
			// Nonunique: preserve historic case aliases, but index guarded UUID lookups.
			env.DB.prepare('CREATE INDEX IF NOT EXISTS web_food_diary_id_nocase ON web_food_diary(id COLLATE NOCASE)'),
			// Riparazione idempotente: cestinati importati con la data di riferimento Apple (2001).
			env.DB.prepare('UPDATE web_bloom_items SET trashed_at = trashed_at + 978307200 WHERE trashed_at > 0 AND trashed_at < 1500000000'),
		]).catch((error) => {
			nbReady = null;
			throw error;
		});
	}
	await nbReady;
}
let hubReady = null;
export async function hubTables(env) {
	// The modular stage applies schema before accepting traffic; legacy bootstrap
	// must not alter tables, tombstones or timestamps during a request.
	if (env.LIFEOS_SCHEMA_READY === true) return;
	if (!hubReady) {
		hubReady = env.DB.batch([
			env.DB.prepare(
				"CREATE TABLE IF NOT EXISTS web_settings (key TEXT PRIMARY KEY, doc TEXT NOT NULL DEFAULT '{}', modified REAL NOT NULL DEFAULT 0)",
			),
			env.DB.prepare(
				"CREATE TABLE IF NOT EXISTS web_alert_log (id TEXT PRIMARY KEY, rule TEXT NOT NULL DEFAULT '', at TEXT NOT NULL, title TEXT NOT NULL DEFAULT '', body TEXT NOT NULL DEFAULT '')",
			),
			env.DB.prepare('CREATE INDEX IF NOT EXISTS web_alert_log_at ON web_alert_log(at)'),
		]).catch((error) => {
			hubReady = null;
			throw error;
		});
	}
	await hubReady;
}
let hsReady = null;
export async function hsTables(env) {
	// The modular stage applies schema before accepting traffic; legacy bootstrap
	// must not alter tables, tombstones or timestamps during a request.
	if (env.LIFEOS_SCHEMA_READY === true) return;
	if (!hsReady) {
		hsReady = env.DB.batch([
			env.DB.prepare(
				"CREATE TABLE IF NOT EXISTS web_health_samples (uuid TEXT PRIMARY KEY, type TEXT NOT NULL, start TEXT NOT NULL, end TEXT NOT NULL, day TEXT NOT NULL, value REAL NOT NULL, unit TEXT NOT NULL, source TEXT NOT NULL DEFAULT '', sync_id TEXT NOT NULL DEFAULT '', sync_version INTEGER NOT NULL DEFAULT 0, food TEXT NOT NULL DEFAULT '', detail TEXT NOT NULL DEFAULT '{}', received REAL NOT NULL DEFAULT 0)",
			),
			env.DB.prepare('CREATE INDEX IF NOT EXISTS web_health_samples_type_day ON web_health_samples(type, day)'),
			env.DB.prepare('CREATE TABLE IF NOT EXISTS web_health_sample_tombstones(uuid TEXT PRIMARY KEY NOT NULL, deleted_at REAL NOT NULL)'),
		]).catch((error) => {
			hsReady = null;
			throw error;
		});
	}
	await hsReady;
}
