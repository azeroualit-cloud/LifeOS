import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { typedD1Statement } from '../local/d1-typed-transport.mjs';
test('REST transport casts integers only in real positional bindings, preserves quoted/comment question marks and rejects ambiguity', () => {
	const q = typedD1Statement({
		sql: "SELECT typeof(?) a,typeof(?) b,typeof(?) c,typeof(?) d,'it''s ?' e /* ? */ -- ?\n",
		params: [137, 1.25, null, '7'],
	});
	assert.equal(q.sql, "SELECT typeof(CAST(? AS INTEGER)) a,typeof(?) b,typeof(?) c,typeof(?) d,'it''s ?' e /* ? */ -- ?\n");
	const db = new DatabaseSync(':memory:');
	try {
		assert.deepEqual({ ...db.prepare(q.sql).get(...q.params) }, { a: 'integer', b: 'real', c: 'null', d: 'text', e: "it's ?" });
	} finally {
		db.close();
	}
	for (const x of [
		{ sql: 'SELECT ?1', params: [1] },
		{ sql: 'SELECT ?', params: [] },
		{ sql: 'SELECT 1', params: [1] },
		{ sql: 'SELECT ?', params: [true] },
	])
		assert.throws(() => typedD1Statement(x), /migration/i);
});
