CREATE TABLE movements(source_row INTEGER PRIMARY KEY, category TEXT, amount REAL, actual_date TEXT, account TEXT,status TEXT,movement_type TEXT,description TEXT DEFAULT '',merchant TEXT DEFAULT '',notes TEXT DEFAULT '');
CREATE INDEX idx_local_movements_date ON movements(actual_date,source_row);
