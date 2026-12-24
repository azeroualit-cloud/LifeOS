CREATE TABLE web_bloom_collections (id TEXT PRIMARY KEY, name TEXT NOT NULL, doc TEXT NOT NULL DEFAULT '{}', updated_at TEXT NOT NULL);
CREATE TABLE web_bloom_items (id TEXT PRIMARY KEY, kind TEXT NOT NULL DEFAULT 'note', title TEXT NOT NULL DEFAULT '', url TEXT NOT NULL DEFAULT '', body TEXT NOT NULL DEFAULT '', notes TEXT NOT NULL DEFAULT '', tags TEXT NOT NULL DEFAULT '[]', place TEXT NOT NULL DEFAULT '', archived INTEGER NOT NULL DEFAULT 0, trashed_at REAL, modified_at REAL NOT NULL DEFAULT 0, files TEXT NOT NULL DEFAULT '[]', doc TEXT NOT NULL DEFAULT '{}');
CREATE TABLE web_bloom_app (id TEXT PRIMARY KEY, app TEXT NOT NULL DEFAULT '{}');
INSERT INTO web_bloom_collections VALUES('personal','Personale','{}','2026-12-01T10:00:00Z');
INSERT INTO web_bloom_items(id,title,body,notes,tags,files,doc,modified_at) VALUES('note-existing','Nota esempio','Testo lungo originale','Appunti separati','["personal","unknown-tag"]','[{"name":"allegato.pdf","type":"pdf"}]','{"pinned":true}',1797900000);
INSERT INTO web_bloom_app VALUES('note-existing','{"unknownProperty":"preserved"}');
