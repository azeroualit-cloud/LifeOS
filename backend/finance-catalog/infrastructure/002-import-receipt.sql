-- A one-shot receipt in the same D1 batch as catalog/ledger-link initialization.
-- No foreign key on account_id yet: claim is inserted immediately before revision.
CREATE TABLE IF NOT EXISTS finance_catalog_imports_v2 (
 account_id TEXT PRIMARY KEY NOT NULL,
 plan_hash TEXT NOT NULL,
 attempt_id TEXT NOT NULL UNIQUE,
 revision INTEGER NOT NULL CHECK(revision=1)
);
