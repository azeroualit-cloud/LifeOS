import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readonlyDB } from '../../stage/readonly-db.mjs';
test('emergency D1 wrapper permits bound reads and batches, rejects writes hidden in CTE/multiple statements', async () => {
	const seen = [];
	const fake = {
		prepare(sql) {
			const statement = {
				bind(...args) {
					seen.push(args);
					return statement;
				},
				first: async () => ({ ok: true }),
				all: async () => ({ results: [] }),
				raw: async () => [],
				run: async () => {
					throw Error('must not reach db');
				},
			};
			seen.push(sql);
			return statement;
		},
		batch: async (statements) => {
			seen.push(statements.length);
			return [];
		},
	};
	const db = readonlyDB(fake);
	assert.deepEqual(await db.prepare('SELECT * FROM t WHERE name=?').bind('DELETE').first(), { ok: true });
	await db.batch([db.prepare("WITH c AS (SELECT 'UPDATE') SELECT * FROM c"), db.prepare('SELECT 1')]);
	for (const sql of [
		'UPDATE t SET x=1',
		'DELETE FROM t',
		'CREATE TABLE a(x)',
		'WITH c AS (SELECT 1) DELETE FROM t',
		'SELECT 1; DELETE FROM t',
		'PRAGMA writable_schema=ON',
	])
		assert.throws(() => db.prepare(sql), /read.only/i);
	assert.throws(() => db.batch([fake.prepare('SELECT 1')]), /read.only/i);
	assert.throws(() => db.prepare('SELECT 1').run(), /read.only/i);
	assert.ok(seen.includes(2));
});
