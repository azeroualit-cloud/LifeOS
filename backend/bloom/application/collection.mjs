import { sha256 } from '../../common/hash.mjs';
import { requireSinglePrincipal, scopeQuery } from '../../common/legacy-scope.mjs';
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const fields = ['id', 'name', 'doc', 'updated_at'];
export const collectionToken = (c) => sha256(JSON.stringify(fields.map((k) => c[k] ?? null)));
export async function writeCollection(db, principal, scope, input) {
	if (
		!input ||
		!uuid.test(input.requestId ?? '') ||
		!['create', 'rename'].includes(input.type) ||
		typeof input.name !== 'string' ||
		!input.name.trim() ||
		input.name.trim().length > 80
	)
		throw Error('Invalid Bloom collection');
	const create = input.type === 'create',
		requestId = input.requestId.toUpperCase(),
		id = create ? requestId : input.id,
		name = input.name.trim();
	if (typeof id !== 'string' || !id || id.length > 120 || (!create && typeof input.expectedToken !== 'string'))
		throw Error('Invalid Bloom collection identity');
	const signature = await sha256(JSON.stringify(['collection', input.type, id, name, input.expectedToken ?? null]));
	const receipt = db.prepare('SELECT fingerprint,result FROM web_bloom_v2_receipts WHERE request_id=?').bind(requestId);
	const [owners, prior, rows] = await db.batch([
		db.prepare(scopeQuery),
		receipt,
		db.prepare('SELECT * FROM web_bloom_collections WHERE id=?').bind(id),
	]);
	requireSinglePrincipal(scope, owners.results, principal);
	const previous = prior.results[0];
	if (previous) return previous.fingerprint === signature ? JSON.parse(previous.result) : { status: 'conflict' };
	const old = rows.results[0];
	if ((create && old) || (!create && (!old || (await collectionToken(old)) !== input.expectedToken))) return { status: 'stale' };
	const gate = crypto.randomUUID(),
		result = { status: 'applied', id },
		check =
			'(SELECT COUNT(*) FROM finance_catalog_revision)=1 AND EXISTS(SELECT 1 FROM finance_catalog_revision WHERE account_id=?) AND NOT EXISTS(SELECT 1 FROM web_bloom_collections WHERE name=? COLLATE NOCASE AND id<>?) AND ' +
			(create
				? 'NOT EXISTS(SELECT 1 FROM web_bloom_collections WHERE id=?)'
				: 'EXISTS(SELECT 1 FROM web_bloom_collections WHERE ' + fields.map((k) => k + ' IS ?').join(' AND ') + ')'),
		checkArgs = [principal, name, id, ...(create ? [id] : fields.map((k) => old[k] ?? null))],
		now = new Date().toISOString(),
		gateSql = 'EXISTS(SELECT 1 FROM web_bloom_v2_receipts WHERE request_id=? AND gate=?)';
	const steps = [
		db
			.prepare('INSERT OR IGNORE INTO web_bloom_v2_receipts(request_id,fingerprint,result,gate) SELECT ?,?,?,? WHERE ' + check)
			.bind(requestId, signature, JSON.stringify(result), gate, ...checkArgs),
		create
			? db
					.prepare('INSERT INTO web_bloom_collections(id,name,doc,updated_at) SELECT ?,?,?,? WHERE ' + gateSql)
					.bind(id, name, '{}', now, requestId, gate)
			: db.prepare('UPDATE web_bloom_collections SET name=?,updated_at=? WHERE id=? AND ' + gateSql).bind(name, now, id, requestId, gate),
	];
	await db.batch(steps);
	const stored = await receipt.first();
	return stored ? (stored.fingerprint === signature ? JSON.parse(stored.result) : { status: 'conflict' }) : { status: 'stale' };
}
