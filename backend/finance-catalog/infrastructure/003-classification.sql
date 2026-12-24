CREATE TABLE IF NOT EXISTS finance_movement_classification_versions_v2 (
 account_id TEXT NOT NULL REFERENCES finance_catalog_revision(account_id),
 movement_source_row INTEGER NOT NULL REFERENCES movements(source_row) ON DELETE CASCADE,
 version INTEGER NOT NULL CHECK(version>0),
 PRIMARY KEY(account_id,movement_source_row)
);
CREATE TABLE IF NOT EXISTS finance_classification_receipts_v2 (
 account_id TEXT NOT NULL REFERENCES finance_catalog_revision(account_id),
 request_id TEXT NOT NULL,request_hash TEXT NOT NULL,attempt_id TEXT NOT NULL UNIQUE,
 movement_source_row INTEGER NOT NULL,prior_category_id TEXT,prior_label TEXT NOT NULL,new_category_id TEXT NOT NULL,new_label TEXT NOT NULL,
 version INTEGER NOT NULL CHECK(version>0),PRIMARY KEY(account_id,request_id)
);
