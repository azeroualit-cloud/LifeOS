CREATE TABLE web_food_catalog_receipts (request_id TEXT PRIMARY KEY, fingerprint TEXT NOT NULL, result TEXT NOT NULL, gate TEXT NOT NULL);
CREATE TABLE web_food_tombstones (id TEXT PRIMARY KEY, at TEXT NOT NULL);
CREATE INDEX web_foods_updated ON web_foods(updated_at);
CREATE INDEX web_food_tombstones_at ON web_food_tombstones(at);
