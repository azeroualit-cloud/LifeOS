CREATE TABLE web_alert_log (id TEXT PRIMARY KEY, rule TEXT NOT NULL DEFAULT '', at TEXT NOT NULL DEFAULT '', title TEXT NOT NULL DEFAULT '', body TEXT NOT NULL DEFAULT '');
CREATE INDEX web_alert_log_at ON web_alert_log(at);
