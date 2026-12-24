CREATE TABLE IF NOT EXISTS finance_ledger_edit_receipts_v2(
 account_id TEXT NOT NULL REFERENCES finance_catalog_revision(account_id),request_id TEXT NOT NULL,request_hash TEXT NOT NULL,attempt_id TEXT NOT NULL UNIQUE,
 movement_source_row INTEGER NOT NULL,action TEXT NOT NULL CHECK(action IN ('edit','delete')),prior_token TEXT NOT NULL,prior_amount_cents INTEGER NOT NULL,new_amount_cents INTEGER,prior_category_id TEXT,new_category_id TEXT,
 PRIMARY KEY(account_id,request_id)
);
