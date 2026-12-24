CREATE TABLE os_activity_tombstones (uid TEXT PRIMARY KEY,kind TEXT NOT NULL,source_id INTEGER NOT NULL,UNIQUE(kind,source_id));
