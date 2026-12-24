import { sha256 } from '../../common/hash.mjs';
import { requireSinglePrincipal, scopeQuery } from '../../common/legacy-scope.mjs';
const types = ['category_create', 'category_rename', 'category_delete', 'category_reorder'];
const keyValid = (k) => typeof k === 'string' && /^[-\w:]{1,100}$/.test(k);
const labelValid = (v) => typeof v === 'string' && v.trim().length > 0 && v.trim().length <= 60;
const labelKey = (v) => v.trim().normalize('NFC').toLocaleLowerCase('it-IT');
export const categorySQL = 'SELECT key,label,position FROM os_categories ORDER BY position,label,key';
export const categoryToken = (rows) => sha256(JSON.stringify(rows.map((r) => [r.key, r.label, r.position])));
export async function categorySnapshot(db, principal, scope) {
	const [owners, rows] = await db.batch([db.prepare(scopeQuery), db.prepare(categorySQL)]);
	requireSinglePrincipal(scope, owners.results, principal);
	if (rows.results.length > 500 || rows.results.some((r) => !keyValid(r.key) || !labelValid(r.label) || !Number.isSafeInteger(r.position)))
		throw Error('Invalid activity categories');
	return rows.results;
}
export async function writeActivityCategory(db, principal, scope, input, legacyKey = null) {
	if (
		!input ||
		!types.includes(input.type) ||
		typeof input.requestId !== 'string' ||
		!/^[-\w]{8,100}$/.test(input.requestId) ||
		typeof input.expectedToken !== 'string'
	)
		throw Error('Invalid activity category command');
	const rows = await categorySnapshot(db, principal, scope),
		id = 'category-v2-' + input.requestId,
		fp = await sha256(JSON.stringify(input)),
		receipt = db.prepare('SELECT fingerprint FROM os_activity_requests WHERE id=?').bind(id),
		prior = await receipt.first();
	if (prior) return { status: prior.fingerprint === fp ? 'applied' : 'conflict' };
	if (input.expectedToken !== (await categoryToken(rows))) return { status: 'stale' };
	const byKey = new Map(rows.map((r) => [r.key, r])),
		key = input.type === 'category_create' ? (legacyKey ?? 'cat-' + (await sha256(input.requestId))) : input.key;
	if (input.type !== 'category_reorder' && !keyValid(key)) throw Error('Invalid activity category key');
	if (input.type === 'category_create' || input.type === 'category_rename') {
		if (!labelValid(input.label)) throw Error('Invalid activity category label');
		if (rows.some((r) => r.key !== key && labelKey(r.label) === labelKey(input.label))) return { status: 'conflict' };
	}
	if (
		input.type === 'category_create' &&
		(byKey.has(key) || rows.length >= 500 || (await db.prepare('SELECT key FROM os_category_tombstones WHERE key=?').bind(key).first()))
	)
		return { status: 'conflict' };
	if (input.type === 'category_rename' && !byKey.has(key)) return { status: 'stale' };
	if (
		input.type === 'category_delete' &&
		(key === 'action' || !byKey.has(key) || !byKey.has(input.destination) || input.destination === key)
	)
		throw Error('Invalid activity category destination');
	if (
		input.type === 'category_reorder' &&
		(!Array.isArray(input.keys) ||
			input.keys.length !== rows.length ||
			new Set(input.keys).size !== rows.length ||
			input.keys.some((k) => !byKey.has(k)))
	)
		throw Error('Invalid activity category order');
	const gate = crypto.randomUUID(),
		guard = 'EXISTS(SELECT 1 FROM os_activity_requests WHERE id=? AND token=?)';
	const predicate =
		"(SELECT COUNT(*) FROM finance_catalog_revision)=1 AND EXISTS(SELECT 1 FROM finance_catalog_revision WHERE account_id=?) AND (SELECT COUNT(*) FROM os_categories)=? AND NOT EXISTS(SELECT 1 FROM json_each(?) j LEFT JOIN os_categories c ON c.key=json_extract(j.value,'$.key') WHERE c.key IS NULL OR c.label IS NOT json_extract(j.value,'$.label') OR c.position IS NOT json_extract(j.value,'$.position'))" +
		(input.type === 'category_delete' ? ' AND NOT EXISTS(SELECT 1 FROM os_activity_identity WHERE NOT json_valid(metadata))' : '') +
		(input.type === 'category_create' ? ' AND NOT EXISTS(SELECT 1 FROM os_category_tombstones WHERE key=?)' : '');
	const steps = [
		db
			.prepare('INSERT OR IGNORE INTO os_activity_requests(id,fingerprint,token) SELECT ?,?,? WHERE ' + predicate)
			.bind(id, fp, gate, principal, rows.length, JSON.stringify(rows), ...(input.type === 'category_create' ? [key] : [])),
	];
	const args = [id, gate];
	if (input.type === 'category_create')
		steps.push(
			db
				.prepare('INSERT INTO os_categories(key,label,position) SELECT ?,?,? WHERE ' + guard)
				.bind(key, input.label.trim(), Math.max(-1, ...rows.map((r) => r.position)) + 1, ...args),
		);
	if (input.type === 'category_rename')
		steps.push(db.prepare('UPDATE os_categories SET label=? WHERE key=? AND ' + guard).bind(input.label.trim(), key, ...args));
	if (input.type === 'category_reorder')
		steps.push(
			db
				.prepare(
					'UPDATE os_categories SET position=(SELECT CAST(j.key AS INTEGER) FROM json_each(?) j WHERE j.value=os_categories.key) WHERE ' +
						guard,
				)
				.bind(JSON.stringify(input.keys), ...args),
		);
	if (input.type === 'category_delete')
		steps.push(
			db
				.prepare('UPDATE os_tasks SET list_kind=?,updated_at=CURRENT_TIMESTAMP WHERE list_kind=? AND ' + guard)
				.bind(input.destination, key, ...args),
			db
				.prepare(
					"UPDATE os_activity_identity SET metadata=json_set(metadata,'$.list_kind',?) WHERE json_extract(metadata,'$.list_kind')=? AND " +
						guard,
				)
				.bind(input.destination, key, ...args),
			db.prepare('INSERT INTO os_category_tombstones(key) SELECT ? WHERE ' + guard).bind(key, ...args),
			db.prepare('DELETE FROM os_categories WHERE key=? AND ' + guard).bind(key, ...args),
		);
	await db.batch(steps);
	const saved = await receipt.first();
	return { status: saved ? (saved.fingerprint === fp ? 'applied' : 'conflict') : 'stale' };
}
const methods = {
	addCategory: 'category_create',
	renameCategory: 'category_rename',
	deleteCategory: 'category_delete',
	reorderCategories: 'category_reorder',
};
export const categoryMethod = (m) => Object.hasOwn(methods, m);
export async function legacyActivityCategory(db, principal, scope, method, input) {
	if (!input || !categoryMethod(method)) throw Error('Invalid activity category command');
	const rows = await categorySnapshot(db, principal, scope);
	if (method === 'addCategory' && !input.requestId) {
		if (!labelValid(input.label)) throw Error('Invalid activity category label');
		const key = 'legacy-cat-' + (await sha256(labelKey(input.label)));
		if (rows.some((r) => r.key === key || labelKey(r.label) === labelKey(input.label))) return true;
		if (await db.prepare('SELECT key FROM os_category_tombstones WHERE key=?').bind(key).first())
			throw Error('Category previously deleted');
		const result = await writeActivityCategory(
			db,
			principal,
			scope,
			{ type: methods[method], requestId: crypto.randomUUID(), expectedToken: await categoryToken(rows), label: input.label },
			key,
		);
		if (result.status !== 'applied') throw Error('Stale activity category');
		return true;
	}
	if (typeof input.requestId !== 'string' || typeof input.expectedToken !== 'string') throw Error('Category edit needs current revision');
	const result = await writeActivityCategory(db, principal, scope, { ...input, type: methods[method] });
	if (result.status !== 'applied') throw Error('Stale activity category');
	return true;
}
