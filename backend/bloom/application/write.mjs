import { requireSinglePrincipal, scopeQuery } from '../../common/legacy-scope.mjs';
import { sha256 } from '../../common/hash.mjs';
import { itemFields, itemToken, contentCommand } from '../domain/item.mjs';
import { itemSelect, collectionsSelect } from './read.mjs';
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const receipt = (db) => db.prepare('SELECT fingerprint,result FROM web_bloom_v2_receipts WHERE request_id=?');
export async function writeBloom(db, principal, scope, input, { returnToken = false } = {}) {
	if (!input || !uuid.test(input.requestId ?? '') || !['create', 'edit', 'archive', 'unarchive', 'trash', 'restore'].includes(input.type))
		throw Error('Invalid Bloom command');
	const create = input.type === 'create',
		requestId = input.requestId.toUpperCase(),
		id = create ? requestId : input.id;
	if (
		typeof id !== 'string' ||
		!id ||
		id.length > 120 ||
		(!create && (typeof input.expectedToken !== 'string' || !/^[a-f0-9]{64}$/.test(input.expectedToken)))
	)
		throw Error('Invalid Bloom identity');
	const signature = await sha256(
		JSON.stringify([
			input.type,
			id,
			input.expectedToken ?? null,
			input.title ?? null,
			input.body ?? null,
			input.notes ?? null,
			input.url ?? null,
			input.tags ?? null,
		]),
	);
	const [owners, prior, items, collections] = await db.batch([
		db.prepare(scopeQuery),
		receipt(db).bind(requestId),
		db.prepare(itemSelect + ' WHERE i.id=?').bind(id),
		db.prepare(collectionsSelect),
	]);
	requireSinglePrincipal(scope, owners.results, principal);
	const previous = prior.results[0];
	if (previous) return previous.fingerprint === signature ? JSON.parse(previous.result) : { status: 'conflict' };
	const old = items.results[0];
	if ((create && old) || (!create && (!old || (await itemToken(old, principal)) !== input.expectedToken))) return { status: 'stale' };
	const content = ['create', 'edit'].includes(input.type) ? contentCommand(input, old, collections.results) : null;
	const now = Math.max(Date.now() / 1000, (old?.modified_at ?? 0) + 0.001),
		next = create
			? {
					id,
					kind: content.url ? 'link' : 'note',
					...content,
					place: '',
					archived: 0,
					trashed_at: null,
					modified_at: now,
					files: '[]',
					doc: '{}',
				}
			: { ...old, ...(content ?? {}), modified_at: now };
	if (!create) {
		if (input.type === 'edit' && old.trashed_at !== null) throw Error('Invalid Bloom trashed edit');
		if (input.type === 'archive') next.archived = 1;
		if (input.type === 'unarchive') next.archived = 0;
		if (input.type === 'trash') next.trashed_at = now;
		if (input.type === 'restore') next.trashed_at = null;
	}
	const scopeCheck =
		'(SELECT COUNT(*) FROM finance_catalog_revision)=1 AND EXISTS(SELECT 1 FROM finance_catalog_revision WHERE account_id=?) AND NOT EXISTS(SELECT 1 FROM web_bloom_v2_tombstones WHERE id=?)';
	const identityCheck = create
		? 'NOT EXISTS(SELECT 1 FROM web_bloom_items WHERE id=?) AND NOT EXISTS(SELECT 1 FROM web_bloom_app WHERE id=?)'
		: 'EXISTS(SELECT 1 FROM web_bloom_items WHERE ' +
			itemFields.map((k) => k + ' IS ?').join(' AND ') +
			') AND ' +
			(old.extra === null
				? 'NOT EXISTS(SELECT 1 FROM web_bloom_app WHERE id=?)'
				: 'EXISTS(SELECT 1 FROM web_bloom_app WHERE id=? AND app IS ?)');
	const identityArgs = create ? [id, id] : [...itemFields.map((k) => old[k] ?? null), id, ...(old.extra === null ? [] : [old.extra])];
	const selected = content ? JSON.parse(content.tags).filter((t) => collections.results.some((c) => c.id === t)) : [];
	const categoryCheck = selected.map(() => 'EXISTS(SELECT 1 FROM web_bloom_collections WHERE id=?)');
	const checks = [scopeCheck, identityCheck, ...categoryCheck].join(' AND '),
		gate = crypto.randomUUID(),
		result = { status: 'applied', id, ...(returnToken ? { modifiedAt: next.modified_at, token: await itemToken(next, principal) } : {}) };
	const steps = [
		db
			.prepare('INSERT OR IGNORE INTO web_bloom_v2_receipts(request_id,fingerprint,result,gate) SELECT ?,?,?,? WHERE ' + checks)
			.bind(requestId, signature, JSON.stringify(result), gate, principal, id, ...identityArgs, ...selected),
	];
	const gateSql = 'EXISTS(SELECT 1 FROM web_bloom_v2_receipts WHERE request_id=? AND gate=?)';
	if (create)
		steps.push(
			db
				.prepare(
					'INSERT INTO web_bloom_items(' + itemFields.join(',') + ') SELECT ' + itemFields.map(() => '?').join(',') + ' WHERE ' + gateSql,
				)
				.bind(...itemFields.map((k) => next[k] ?? null), requestId, gate),
		);
	else {
		const fields = ['title', 'body', 'notes', 'url', 'tags', 'archived', 'trashed_at', 'modified_at'];
		steps.push(
			db
				.prepare('UPDATE web_bloom_items SET ' + fields.map((k) => k + '=?').join(',') + ' WHERE id=? AND ' + gateSql)
				.bind(...fields.map((k) => next[k] ?? null), id, requestId, gate),
		);
	}
	await db.batch(steps);
	const stored = await receipt(db).bind(requestId).first();
	return stored ? (stored.fingerprint === signature ? JSON.parse(stored.result) : { status: 'conflict' }) : { status: 'stale' };
}
