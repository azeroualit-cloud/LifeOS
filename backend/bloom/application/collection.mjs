import { sha256 } from '../../common/hash.mjs';
import { requireSinglePrincipal, scopeQuery } from '../../common/legacy-scope.mjs';
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const fields = ['id', 'name', 'doc', 'updated_at'];
const record = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const validID = (id) => typeof id === 'string' && /^[A-Za-z0-9_.:-]{1,120}$/.test(id);
export const collectionToken = (c, principal) => sha256(JSON.stringify([principal, ...fields.map((k) => c[k] ?? null)]));
export function collectionInput(input, previousDoc = '{}') {
	if (!record(input) || !validID(input.id) || typeof input.name !== 'string' || !input.name.trim() || input.name.trim().length > 80)
		throw Error('Invalid Bloom collection');
	const prior = JSON.parse(previousDoc);
	if (!record(prior) || (input.doc != null && !record(input.doc))) throw Error('Invalid Bloom metadata');
	const doc = {
		...prior,
		...(input.doc ?? {}),
		...Object.fromEntries(Object.entries(input).filter(([k]) => !['id', 'name', 'doc', 'token', 'requestId', 'expectedToken'].includes(k))),
	};
	if (JSON.stringify(doc).length > 16000) throw Error('Invalid Bloom metadata');
	return { id: input.id, name: input.name.trim(), doc: JSON.stringify(doc) };
}
export async function collectionState(db, principal, scope, id) {
	if (!validID(id)) throw Error('Invalid Bloom collection identity');
	const [owners, rows, tombs] = await db.batch([
		db.prepare(scopeQuery),
		db.prepare('SELECT * FROM web_bloom_collections WHERE id=?').bind(id),
		db.prepare('SELECT id FROM web_bloom_collection_tombstones WHERE id=?').bind(id),
	]);
	requireSinglePrincipal(scope, owners.results, principal);
	return { row: rows.results[0] ?? null, tomb: tombs.results[0] ?? null };
}
export async function writeCollection(db, principal, scope, input, internal = {}) {
	if (!input || !uuid.test(input.requestId ?? '') || !['create', 'rename', 'delete'].includes(input.type))
		throw Error('Invalid Bloom collection');
	const create = input.type === 'create',
		del = input.type === 'delete',
		requestId = input.requestId.toUpperCase(),
		id = create ? (internal.id ?? requestId) : input.id,
		name = del ? '' : typeof input.name === 'string' ? input.name.trim() : '';
	if (!validID(id) || (!del && (!name || name.length > 80)) || (!create && typeof input.expectedToken !== 'string'))
		throw Error('Invalid Bloom collection identity');
	const signature = await sha256(JSON.stringify(['collection', input.type, id, name, input.expectedToken ?? null, internal.doc ?? null])),
		receipt = db.prepare('SELECT fingerprint,result FROM web_bloom_v2_receipts WHERE request_id=?').bind(requestId);
	const { row: old, tomb } = await collectionState(db, principal, scope, id),
		previous = await receipt.first();
	if (previous) return previous.fingerprint === signature ? JSON.parse(previous.result) : { status: 'conflict' };
	if (tomb || (create && old) || (!create && (!old || (await collectionToken(old, principal)) !== input.expectedToken)))
		return { status: 'stale' };
	const doc = internal.doc ?? old?.doc ?? '{}';
	if (!record(JSON.parse(doc))) throw Error('Invalid Bloom metadata');
	const gate = crypto.randomUUID(),
		result = { status: 'applied', id },
		check =
			'(SELECT COUNT(*) FROM finance_catalog_revision)=1 AND EXISTS(SELECT 1 FROM finance_catalog_revision WHERE account_id=?) AND NOT EXISTS(SELECT 1 FROM web_bloom_collection_tombstones WHERE id=?) AND ' +
			(del
				? "NOT EXISTS(SELECT 1 FROM web_bloom_items WHERE NOT json_valid(tags) OR json_type(tags)<>'array')"
				: 'NOT EXISTS(SELECT 1 FROM web_bloom_collections WHERE name=? COLLATE NOCASE AND id<>?)') +
			' AND ' +
			(create
				? 'NOT EXISTS(SELECT 1 FROM web_bloom_collections WHERE id=?)'
				: 'EXISTS(SELECT 1 FROM web_bloom_collections WHERE ' + fields.map((k) => k + ' IS ?').join(' AND ') + ')'),
		checkArgs = [principal, id, ...(del ? [] : [name, id]), ...(create ? [id] : fields.map((k) => old[k] ?? null))],
		now = new Date(Math.max(Date.now(), (Date.parse(old?.updated_at ?? '') || 0) + 1)).toISOString(),
		guard = 'EXISTS(SELECT 1 FROM web_bloom_v2_receipts WHERE request_id=? AND gate=?)';
	if (internal.returnToken && !del) result.token = await collectionToken({ id, name, doc, updated_at: now }, principal);
	const steps = [
		db
			.prepare('INSERT OR IGNORE INTO web_bloom_v2_receipts(request_id,fingerprint,result,gate) SELECT ?,?,?,? WHERE ' + check)
			.bind(requestId, signature, JSON.stringify(result), gate, ...checkArgs),
	];
	if (create)
		steps.push(
			db
				.prepare('INSERT INTO web_bloom_collections(id,name,doc,updated_at) SELECT ?,?,?,? WHERE ' + guard)
				.bind(id, name, doc, now, requestId, gate),
		);
	else if (del) {
		steps.push(
			db.prepare('INSERT INTO web_bloom_collection_tombstones(id,deleted_at) SELECT ?,? WHERE ' + guard).bind(id, now, requestId, gate),
			db
				.prepare(
					'UPDATE web_bloom_items SET tags=(SELECT json_group_array(value) FROM (SELECT value FROM json_each(web_bloom_items.tags) WHERE value<>? ORDER BY CAST(key AS INTEGER))),modified_at=MAX(modified_at+0.001,?) WHERE EXISTS(SELECT 1 FROM json_each(web_bloom_items.tags) WHERE value=?) AND ' +
						guard,
				)
				.bind(id, Date.now() / 1000, id, requestId, gate),
			db.prepare('DELETE FROM web_bloom_collections WHERE id=? AND ' + guard).bind(id, requestId, gate),
		);
	} else
		steps.push(
			db
				.prepare('UPDATE web_bloom_collections SET name=?,doc=?,updated_at=? WHERE id=? AND ' + guard)
				.bind(name, doc, now, id, requestId, gate),
		);
	await db.batch(steps);
	const stored = await receipt.first();
	return stored ? (stored.fingerprint === signature ? JSON.parse(stored.result) : { status: 'conflict' }) : { status: 'stale' };
}
export async function legacyCollectionSave(db, principal, scope, input, expectedToken) {
	const { row, tomb } = await collectionState(db, principal, scope, input?.id);
	if (tomb) throw Error('Bloom collection deleted');
	const next = collectionInput(input, row?.doc ?? '{}');
	if (row && row.name === next.name && row.doc === next.doc) return { id: next.id, token: await collectionToken(row, principal) };
	if (row && expectedToken !== (await collectionToken(row, principal))) throw Error('Bloom collection needs current revision');
	const r = await writeCollection(
		db,
		principal,
		scope,
		{ type: row ? 'rename' : 'create', requestId: crypto.randomUUID(), id: next.id, name: next.name, expectedToken },
		{ id: next.id, doc: next.doc, returnToken: true },
	);
	if (r.status !== 'applied') throw Error('Stale Bloom collection');
	return { id: next.id, token: r.token };
}
export async function legacyCollectionDelete(db, principal, scope, id, expectedToken, requestId) {
	const { row, tomb } = await collectionState(db, principal, scope, id);
	if (tomb) return { ok: true };
	if (!row || !uuid.test(requestId ?? '') || typeof expectedToken !== 'string') throw Error('Bloom collection delete needs revision');
	const r = await writeCollection(db, principal, scope, { type: 'delete', requestId, id, expectedToken });
	if (r.status !== 'applied') throw Error('Stale Bloom collection');
	return { ok: true };
}
