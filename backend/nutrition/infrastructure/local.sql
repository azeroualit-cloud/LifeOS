CREATE TABLE web_food_diary (id TEXT PRIMARY KEY, day TEXT NOT NULL, at TEXT NOT NULL, name TEXT NOT NULL DEFAULT '', grams REAL, ml REAL, kcal REAL, protein REAL, carbs REAL, fat REAL, fibre REAL, revision INTEGER NOT NULL DEFAULT 0, modified REAL NOT NULL DEFAULT 0, deleted INTEGER NOT NULL DEFAULT 0, app TEXT NOT NULL DEFAULT '{}');
CREATE INDEX web_food_diary_modified ON web_food_diary(modified);
CREATE INDEX web_food_diary_day ON web_food_diary(day);
CREATE INDEX web_food_diary_id_nocase ON web_food_diary(id COLLATE NOCASE);
CREATE TABLE web_settings (key TEXT PRIMARY KEY, doc TEXT NOT NULL DEFAULT '{}', modified REAL NOT NULL DEFAULT 0);
CREATE TABLE web_health_samples (uuid TEXT PRIMARY KEY, type TEXT NOT NULL, start TEXT NOT NULL, end TEXT NOT NULL, day TEXT NOT NULL, value REAL NOT NULL, unit TEXT NOT NULL, source TEXT NOT NULL DEFAULT '', sync_id TEXT NOT NULL DEFAULT '', sync_version INTEGER NOT NULL DEFAULT 0, food TEXT NOT NULL DEFAULT '', detail TEXT NOT NULL DEFAULT '{}', received REAL NOT NULL DEFAULT 0);
CREATE INDEX web_health_samples_type_day ON web_health_samples(type,day);
CREATE TABLE web_foods (id TEXT PRIMARY KEY, name TEXT NOT NULL, brand TEXT NOT NULL DEFAULT '', family TEXT NOT NULL DEFAULT 'meal', basis TEXT NOT NULL DEFAULT 'g', kcal REAL, protein REAL, carbs REAL, fat REAL, fibre REAL, not_declared INTEGER NOT NULL DEFAULT 0, micro TEXT NOT NULL DEFAULT '{}', aliases TEXT NOT NULL DEFAULT '[]', note TEXT NOT NULL DEFAULT '', updated_at TEXT NOT NULL);
CREATE TABLE web_foods_app (id TEXT PRIMARY KEY, app TEXT NOT NULL DEFAULT '{}');
