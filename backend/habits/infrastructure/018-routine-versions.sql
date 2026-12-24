CREATE TABLE os_routine_versions (routine_id INTEGER NOT NULL,effective_day TEXT NOT NULL,title TEXT NOT NULL,schedule_json TEXT,PRIMARY KEY(routine_id,effective_day));
CREATE TABLE os_routine_archive (routine_id INTEGER PRIMARY KEY,archive_day TEXT NOT NULL);
CREATE TABLE os_routine_config_receipts (request_id TEXT PRIMARY KEY,fingerprint TEXT NOT NULL,result TEXT NOT NULL,gate TEXT NOT NULL);
