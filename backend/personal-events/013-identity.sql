CREATE TABLE IF NOT EXISTS personal_event_identity(id TEXT PRIMARY KEY,created_hash TEXT,deleted INTEGER NOT NULL DEFAULT 0 CHECK(deleted IN (0,1)));
