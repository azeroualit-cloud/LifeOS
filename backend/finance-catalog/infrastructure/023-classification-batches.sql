CREATE TABLE IF NOT EXISTS finance_classification_batches_v2 (
 account_id TEXT NOT NULL REFERENCES finance_catalog_revision(account_id),
 request_id TEXT NOT NULL,
 request_hash TEXT NOT NULL,
 attempt_id TEXT NOT NULL UNIQUE,
 row_count INTEGER NOT NULL CHECK(row_count BETWEEN 1 AND 100),
 PRIMARY KEY(account_id,request_id)
);
