CREATE TABLE IF NOT EXISTS personal_event_v2_receipts(request_id TEXT PRIMARY KEY,fingerprint TEXT NOT NULL,result TEXT NOT NULL,gate TEXT NOT NULL UNIQUE);
