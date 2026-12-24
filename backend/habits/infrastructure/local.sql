CREATE TABLE os_routines (id INTEGER PRIMARY KEY AUTOINCREMENT,title TEXT NOT NULL,position INTEGER NOT NULL DEFAULT 0,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,schedule_json TEXT);
CREATE TABLE os_routine_checks (routine_id INTEGER NOT NULL,day TEXT NOT NULL,checked_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,PRIMARY KEY(routine_id,day));
INSERT INTO os_routines(title,position,schedule_json) VALUES('Allenamento',0,'{"mode":"daily","intervalDays":1,"weekdays":[],"startDate":""}'),('Solo lunedi',1,'{"mode":"weekdays","weekdays":[1],"startDate":"2026-10-01"}');
