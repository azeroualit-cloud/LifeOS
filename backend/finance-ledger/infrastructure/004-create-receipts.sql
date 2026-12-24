CREATE TABLE IF NOT EXISTS finance_ledger_create_receipts_v2(
 account_id TEXT NOT NULL REFERENCES finance_catalog_revision(account_id),request_id TEXT NOT NULL,request_hash TEXT NOT NULL,attempt_id TEXT NOT NULL UNIQUE,
 row_ids_json TEXT NOT NULL DEFAULT '[]',PRIMARY KEY(account_id,request_id)
);
