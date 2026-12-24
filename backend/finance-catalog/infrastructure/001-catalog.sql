-- Additive, staging only. Existing ledger and category tables untouched.
-- account_id is authenticated application principal, NOT a bank account label.
CREATE TABLE IF NOT EXISTS finance_catalog_revision (
  account_id TEXT PRIMARY KEY NOT NULL,
  revision INTEGER NOT NULL CHECK(revision >= 0)
);
CREATE TABLE IF NOT EXISTS finance_category_groups_v2 (
  account_id TEXT NOT NULL REFERENCES finance_catalog_revision(account_id),
  id TEXT NOT NULL,
  name TEXT NOT NULL CHECK(length(trim(name)) > 0),
  sort_order INTEGER NOT NULL DEFAULT 0,
  archived INTEGER NOT NULL DEFAULT 0 CHECK(archived IN (0,1)),
  PRIMARY KEY(account_id,id)
);
CREATE TABLE IF NOT EXISTS finance_categories_v2 (
  account_id TEXT NOT NULL,
  id TEXT NOT NULL,
  group_id TEXT NOT NULL,
  name TEXT NOT NULL CHECK(length(trim(name)) > 0),
  normalized_name TEXT NOT NULL CHECK(length(normalized_name) > 0),
  kind TEXT NOT NULL CHECK(kind IN ('expense','income','transfer','other')),
  archived INTEGER NOT NULL DEFAULT 0 CHECK(archived IN (0,1)),
  redirect_to TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY(account_id,id),
  UNIQUE(account_id,normalized_name),
  FOREIGN KEY(account_id,group_id) REFERENCES finance_category_groups_v2(account_id,id),
  FOREIGN KEY(account_id,redirect_to) REFERENCES finance_categories_v2(account_id,id),
  CHECK(redirect_to IS NULL OR (archived=1 AND redirect_to<>id))
);
CREATE INDEX IF NOT EXISTS idx_finance_categories_group_v2 ON finance_categories_v2(account_id,group_id,sort_order);
CREATE TABLE IF NOT EXISTS finance_category_aliases_v2 (
  account_id TEXT NOT NULL,
  category_id TEXT NOT NULL,
  alias_key TEXT NOT NULL CHECK(length(trim(alias_key)) > 0),
  alias_type TEXT NOT NULL CHECK(alias_type IN ('historical','suggestion')),
  PRIMARY KEY(account_id,alias_type,alias_key),
  FOREIGN KEY(account_id,category_id) REFERENCES finance_categories_v2(account_id,id)
);
CREATE INDEX IF NOT EXISTS idx_finance_alias_category_v2 ON finance_category_aliases_v2(account_id,category_id);
CREATE TABLE IF NOT EXISTS finance_category_rules_v2 (
  account_id TEXT NOT NULL,
  id TEXT NOT NULL,
  category_id TEXT NOT NULL,
  pattern TEXT NOT NULL CHECK(length(trim(pattern))>0),
  priority INTEGER NOT NULL,
  enabled INTEGER NOT NULL DEFAULT 1 CHECK(enabled IN (0,1)),
  PRIMARY KEY(account_id,id),
  FOREIGN KEY(account_id,category_id) REFERENCES finance_categories_v2(account_id,id)
);
CREATE INDEX IF NOT EXISTS idx_finance_rules_priority_v2 ON finance_category_rules_v2(account_id,enabled,priority);
CREATE TABLE IF NOT EXISTS finance_movement_category_v2 (
  account_id TEXT NOT NULL,
  movement_source_row INTEGER NOT NULL UNIQUE REFERENCES movements(source_row) ON DELETE CASCADE,
  category_id TEXT NOT NULL,
  label_at_write TEXT NOT NULL,
  provenance TEXT NOT NULL CHECK(provenance IN ('manual','rule','legacy','import')),
  catalog_revision INTEGER NOT NULL CHECK(catalog_revision>=0),
  PRIMARY KEY(account_id,movement_source_row),
  FOREIGN KEY(account_id,category_id) REFERENCES finance_categories_v2(account_id,id)
);
CREATE INDEX IF NOT EXISTS idx_finance_movement_category_v2 ON finance_movement_category_v2(account_id,category_id);
CREATE TABLE IF NOT EXISTS finance_catalog_receipts_v2 (
  account_id TEXT NOT NULL REFERENCES finance_catalog_revision(account_id),
  request_id TEXT NOT NULL,
  request_hash TEXT NOT NULL,
  revision INTEGER NOT NULL CHECK(revision>0),
  PRIMARY KEY(account_id,request_id),
  UNIQUE(account_id,revision)
);
