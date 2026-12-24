import { DatabaseSync } from 'node:sqlite';
import { resolve, dirname, basename } from 'node:path';
import { readFileSync, copyFileSync, constants } from 'node:fs';
import { createHash } from 'node:crypto';
// Local-only D1-like adapter over a private copy. No network or remote database
// credentials. The backup file and verification clone are never overwritten.
export function openBackupClone(folder, { candidateName = 'migration-candidate.sqlite', capture } = {}) {
	if (!/^migration-candidate(?:-[a-zA-Z0-9-]+)?\.sqlite$/.test(candidateName)) throw Error('Unexpected clone name');
	const expected = JSON.parse(readFileSync(resolve(folder, 'manifest.json'), 'utf8').replace(/^\uFEFF/, '')).sha256;
	const dump = readFileSync(resolve(folder, 'production-export.sql'));
	if (createHash('sha256').update(dump).digest('hex').toUpperCase() !== expected) throw Error('Backup checksum mismatch');
	const source = resolve(folder, 'verification-clone.sqlite'),
		file = resolve(folder, candidateName);
	if (dirname(file) !== resolve(folder) || basename(file) !== candidateName) throw Error('Unexpected clone path');
	copyFileSync(source, file, constants.COPYFILE_EXCL);
	const db = new DatabaseSync(file);
	db.exec('PRAGMA foreign_keys=ON;PRAGMA journal_mode=MEMORY;PRAGMA synchronous=OFF;');
	if (db.prepare('PRAGMA integrity_check').get().integrity_check !== 'ok') throw Error('Invalid clone');
	db.exec('CREATE TABLE lifeos_clone_identity(kind TEXT PRIMARY KEY,backup_hash TEXT NOT NULL)');
	db.prepare("INSERT INTO lifeos_clone_identity VALUES('backup-clone',?)").run(expected);
	const adapter = sqliteAdapter(db, { capture });
	return { db, adapter, file, expectedHash: expected, close: () => db.close() };
}

export function sqliteAdapter(db, { readOnly = false, capture } = {}) {
	function prepared(sql, args = []) {
		const stmt = () => db.prepare(sql);
		return {
			statement: { sql, params: args },
			bind(...values) {
				return prepared(sql, values);
			},
			async all() {
				return { results: stmt().all(...args) };
			},
			async first(column) {
				const r = stmt().get(...args);
				return r == null ? null : column ? r[column] : r;
			},
			async run() {
				const r = stmt().run(...args);
				return { success: true, results: [], meta: { changes: Number(r.changes), last_row_id: Number(r.lastInsertRowid) } };
			},
			async raw() {
				return stmt()
					.all(...args)
					.map((r) => Object.values(r));
			},
			execute() {
				if (stmt().columns().length) return { success: true, results: stmt().all(...args), meta: { changes: 0 } };
				const r = stmt().run(...args);
				return { success: true, results: [], meta: { changes: Number(r.changes), last_row_id: Number(r.lastInsertRowid) } };
			},
		};
	}
	const adapter = {
		localBackupClone: true,
		prepare: prepared,
		async batch(statements) {
			db.exec(readOnly ? 'BEGIN' : 'BEGIN IMMEDIATE');
			try {
				const results = statements.map((s) => s.execute());
				db.exec('COMMIT');
				if (capture && statements.some((s) => !/^\s*(?:SELECT|PRAGMA)\b/i.test(s.statement.sql)))
					capture(statements.map((s) => s.statement));
				return results;
			} catch (e) {
				db.exec('ROLLBACK');
				throw e;
			}
		},
	};

	return adapter;
}

export function openExistingPrivateClone(folder, { migrated = true, readOnly = true } = {}) {
	const expected = JSON.parse(readFileSync(resolve(folder, 'manifest.json'), 'utf8').replace(/^\uFEFF/, '')).sha256;
	const file = resolve(folder, migrated ? 'migration-candidate.sqlite' : 'verification-clone.sqlite');
	const db = new DatabaseSync(file, { readOnly });
	if (migrated) {
		const marker = db.prepare('SELECT kind,backup_hash FROM lifeos_clone_identity').get();
		if (marker?.kind !== 'backup-clone' || marker.backup_hash !== expected) {
			db.close();
			throw Error('Missing private clone identity');
		}
	}
	if (readOnly) db.exec('PRAGMA query_only=ON;');
	return { db, adapter: sqliteAdapter(db, { readOnly }), file, expectedHash: expected, close: () => db.close() };
}
