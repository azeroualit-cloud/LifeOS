-- Additive local/legacy planning settings support; gate is empty outside its atomic batch.
CREATE TABLE IF NOT EXISTS os_meta(key TEXT PRIMARY KEY,value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS finance_planning_write_gates(account_id TEXT NOT NULL,gate TEXT NOT NULL,PRIMARY KEY(account_id,gate));
