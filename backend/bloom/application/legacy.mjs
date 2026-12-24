import { normalizeLegacyBloom } from '../../bloom-foods/legacy/bloom.mjs';
import { scopeQuery, requireSinglePrincipal } from '../../common/legacy-scope.mjs';
import { itemFields, itemToken } from '../domain/item.mjs';
import { itemSelect } from './read.mjs';
import { legacyBloomItemRead } from './legacy-read.mjs';
import { writeBloom } from './write.mjs';
import { sha256 } from '../../common/hash.mjs';

const stamp = (v) => {
	if (v === null || v === undefined || v === '') return null;
	const n = Number(v);
	return Number.isFinite(n) && n > 0 ? (n < 1.5e9 ? n + 978307200 : n) : null;
};
const merge = (a, b) => {
	const x = JSON.parse(a ?? '{}'),
		y = JSON.parse(b ?? '{}');
	if (!x || !y || typeof x !== 'object' || typeof y !== 'object' || Array.isArray(x) || Array.isArray(y))
		throw Error('Invalid Bloom metadata');
	return JSON.stringify({ ...x, ...y });
};
const state = async (db, principal, scope, id) => {
	const [owners, rows, tombs] = await db.batch([
		db.prepare(scopeQuery),
		db.prepare(itemSelect + ' WHERE i.id=?').bind(id),
		db.prepare('SELECT * FROM web_bloom_v2_tombstones WHERE id=?').bind(id),
	]);
	requireSinglePrincipal(scope, owners.results, principal);
	return { old: rows.results[0], tomb: tombs.results[0] };
};
function predicate(old, id) {
	return old
		? {
				sql:
					'EXISTS(SELECT 1 FROM web_bloom_items WHERE ' +
					itemFields.map((k) => k + ' IS ?').join(' AND ') +
					') AND ' +
					(old.extra == null
						? 'NOT EXISTS(SELECT 1 FROM web_bloom_app WHERE id=?)'
						: 'EXISTS(SELECT 1 FROM web_bloom_app WHERE id=? AND app IS ?)'),
				args: [...itemFields.map((k) => old[k] ?? null), id, ...(old.extra == null ? [] : [old.extra])],
			}
		: {
				sql: 'NOT EXISTS(SELECT 1 FROM web_bloom_items WHERE id=?) AND NOT EXISTS(SELECT 1 FROM web_bloom_app WHERE id=?)',
				args: [id, id],
			};
}
function guardCommit(db, principal, old, id, signature) {
	const requestId = 'native-' + crypto.randomUUID(),
		gate = crypto.randomUUID(),
		guard = 'EXISTS(SELECT 1 FROM web_bloom_v2_receipts WHERE request_id=? AND gate=?)',
		p = predicate(old, id);
	const step = db
		.prepare(
			'INSERT INTO web_bloom_v2_receipts(request_id,fingerprint,result,gate) SELECT ?,?,?,? WHERE (SELECT COUNT(*) FROM finance_catalog_revision)=1 AND EXISTS(SELECT 1 FROM finance_catalog_revision WHERE account_id=?) AND NOT EXISTS(SELECT 1 FROM web_bloom_v2_tombstones WHERE id=?) AND ' +
				p.sql,
		)
		.bind(requestId, signature, JSON.stringify({ status: 'applied', id }), gate, principal, id, ...p.args);
	return { steps: [step], requestId, gate, guard };
}
const committed = (db, x) =>
	db.prepare('SELECT 1 FROM web_bloom_v2_receipts WHERE request_id=? AND gate=?').bind(x.requestId, x.gate).first();
async function conflict(db, principal, scope, id, tomb) {
	return {
		id,
		conflict: true,
		current: tomb ? { id, modifiedAt: tomb.deleted_at, deleted: true } : await legacyBloomItemRead(db, principal, scope, id),
	};
}
export async function legacySaveBloom(db, principal, scope, input) {
	if (!input || typeof input.id !== 'string' || !input.id || input.id.length > 120) throw Error('Invalid Bloom identity');
	const { item, extras } = normalizeLegacyBloom(input),
		id = item.id;
	if (id !== input.id) throw Error('Invalid Bloom identity');
	const { old, tomb } = await state(db, principal, scope, id);
	if (tomb) return conflict(db, principal, scope, id, tomb);
	if (
		item.tags.length &&
		(
			await db
				.prepare('SELECT COUNT(*) AS n FROM web_bloom_collection_tombstones WHERE id IN (SELECT value FROM json_each(?))')
				.bind(JSON.stringify(item.tags))
				.first()
		).n
	)
		throw Error('Bloom collection deleted');
	const expected = stamp(input.expectModifiedAt),
		expectedToken = input.expectToken;
	const next = {
		id,
		kind: item.kind,
		title: item.title,
		url: item.url,
		body: item.body,
		notes: item.notes,
		tags: JSON.stringify(item.tags),
		place: item.place,
		archived: item.archived,
		trashed_at: item.trashedAt,
		modified_at: Math.max(Date.now() / 1000, (old?.modified_at ?? 0) + 0.001),
		files: JSON.stringify(item.files),
		doc: item.doc,
	};
	if (old) {
		// Older payloads may omit local-only metadata and attachments. Preserve
		// fields not supplied rather than replacing them with empty defaults.
		next.doc = merge(old.doc, item.doc);
		if (!Object.hasOwn(input, 'noteFiles') && !Object.hasOwn(input, 'fileName')) next.files = old.files;
		if (!Object.hasOwn(input, 'place')) next.place = old.place;
		if (!Object.hasOwn(input, 'archived')) next.archived = old.archived;
		if (!Object.hasOwn(input, 'trashedAt')) next.trashed_at = old.trashed_at;
	}
	const nextExtra = merge(old?.extra, extras);
	if (
		old &&
		itemFields.filter((k) => k !== 'modified_at').every((k) => (old[k] ?? null) === (next[k] ?? null)) &&
		merge(old.extra, '{}') === nextExtra
	)
		return { id, modifiedAt: old.modified_at, token: await itemToken(old, principal) };
	if (old && (expectedToken !== undefined ? expectedToken !== (await itemToken(old, principal)) : expected !== old.modified_at))
		return conflict(db, principal, scope, id, null);
	if (!old && (expected !== null || expectedToken !== undefined)) return { id, conflict: true, current: { id, deleted: true } };
	const x = guardCommit(db, principal, old, id, await sha256(JSON.stringify([input, old?.modified_at ?? null])));
	const guard = x.guard,
		values = itemFields.map((k) => next[k] ?? null);
	x.steps.push(
		db
			.prepare(
				'INSERT INTO web_bloom_items(' +
					itemFields.join(',') +
					') SELECT ' +
					itemFields.map(() => '?').join(',') +
					' WHERE ' +
					guard +
					' ON CONFLICT(id) DO UPDATE SET ' +
					itemFields
						.filter((k) => k !== 'id')
						.map((k) => k + '=excluded.' + k)
						.join(','),
			)
			.bind(...values, x.requestId, x.gate),
	);
	x.steps.push(
		db
			.prepare('INSERT INTO web_bloom_app(id,app) SELECT ?,? WHERE ' + guard + ' ON CONFLICT(id) DO UPDATE SET app=excluded.app')
			.bind(id, nextExtra, x.requestId, x.gate),
	);
	await db.batch(x.steps);
	return (await committed(db, x))
		? { id, modifiedAt: next.modified_at, token: await itemToken({ ...next, extra: nextExtra }, principal) }
		: conflict(db, principal, scope, id, null);
}
export async function legacyTrashBloom(db, principal, scope, id, trashed, expectedToken) {
	if (typeof id !== 'string' || !id) throw Error('Invalid Bloom identity');
	const { old, tomb } = await state(db, principal, scope, id);
	if (tomb) return { ok: true };
	if (!old) throw Error('Invalid Bloom identity');
	if ((old.trashed_at !== null) === trashed && expectedToken === (await itemToken(old, principal)))
		return { ok: true, token: expectedToken, modifiedAt: old.modified_at };
	if (expectedToken !== (await itemToken(old, principal))) throw Error('Stale Bloom trash');
	const result = await writeBloom(
		db,
		principal,
		scope,
		{
			requestId: crypto.randomUUID(),
			type: trashed ? 'trash' : 'restore',
			id,
			expectedToken,
		},
		{ returnToken: true },
	);
	if (result.status !== 'applied') throw Error('Stale Bloom item');
	return { ok: true, token: result.token, modifiedAt: result.modifiedAt };
}
export async function legacyDeleteBloom(db, principal, scope, id, expectedToken) {
	if (typeof id !== 'string' || !id) throw Error('Invalid Bloom identity');
	const { old, tomb } = await state(db, principal, scope, id);
	if (tomb) return { ok: true };
	if (!old || old.trashed_at == null) throw Error('Only trashed Bloom items can be deleted');
	if (expectedToken !== (await itemToken(old, principal))) throw Error('Stale Bloom deletion');
	const x = guardCommit(db, principal, old, id, await sha256(JSON.stringify(['delete', id, old.modified_at])));
	x.steps.push(
		db
			.prepare('INSERT INTO web_bloom_v2_tombstones(id,deleted_at) SELECT ?,? WHERE ' + x.guard)
			.bind(id, Math.max(Date.now() / 1000, old.modified_at + 0.001), x.requestId, x.gate),
	);
	x.steps.push(db.prepare('DELETE FROM web_bloom_app WHERE id=? AND ' + x.guard).bind(id, x.requestId, x.gate));
	x.steps.push(db.prepare('DELETE FROM web_bloom_items WHERE id=? AND ' + x.guard).bind(id, x.requestId, x.gate));
	await db.batch(x.steps);
	if (!(await committed(db, x))) throw Error('Stale Bloom deletion');
	return { ok: true };
}
