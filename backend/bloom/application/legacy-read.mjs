import { nbItemRow } from '../../bloom-foods/legacy/bloom.mjs';
import { requireSinglePrincipal, scopeQuery } from '../../common/legacy-scope.mjs';
import { collectionToken } from './collection.mjs';
import { itemToken } from '../domain/item.mjs';
import { itemSelect } from './read.mjs';
const record = (raw) => {
	const v = JSON.parse(raw ?? '{}');
	if (!v || typeof v !== 'object' || Array.isArray(v)) throw Error('Invalid Bloom metadata');
	return v;
};
export async function legacyBloomRead(db, principal, scope) {
	const [owners, collections, items] = await db.batch([
		db.prepare(scopeQuery),
		db.prepare('SELECT * FROM web_bloom_collections ORDER BY name COLLATE NOCASE,id LIMIT 501'),
		db.prepare(itemSelect + ' ORDER BY modified_at DESC,i.id LIMIT 5001'),
	]);
	requireSinglePrincipal(scope, owners.results, principal);
	if (collections.results.length > 500 || items.results.length > 5000) throw Error('Bloom capacity');
	return {
		collections: await Promise.all(
			collections.results.map(async (c) => ({ id: c.id, name: c.name, doc: record(c.doc), token: await collectionToken(c, principal) })),
		),
		items: await Promise.all(
			items.results.map(async (r) => ({ ...nbItemRow(r, false), app: record(r.extra), token: await itemToken(r, principal) })),
		),
		revisioned: true,
	};
}
export async function legacyBloomItemRead(db, principal, scope, id) {
	if (typeof id !== 'string' || !id || id.length > 120) throw Error('Invalid Bloom identity');
	const [owners, items] = await db.batch([db.prepare(scopeQuery), db.prepare(itemSelect + ' WHERE i.id=?').bind(id)]);
	requireSinglePrincipal(scope, owners.results, principal);
	const row = items.results[0];
	if (!row) throw Error('Bloom item unavailable');
	return { ...nbItemRow(row, true), app: record(row.extra), token: await itemToken(row, principal) };
}
