import { collectionToken } from './collection.mjs';
import { requireSinglePrincipal, scopeQuery } from '../../common/legacy-scope.mjs';
import { listItem, fullItem } from '../domain/item.mjs';
export const itemSelect = 'SELECT i.*,a.app AS extra FROM web_bloom_items i LEFT JOIN web_bloom_app a ON a.id=i.id';
export const collectionsSelect = 'SELECT id,name,doc,updated_at FROM web_bloom_collections ORDER BY name COLLATE NOCASE,id';
export async function readBloom(db, principal, scope, params) {
	const view = params.get('view') ?? 'active',
		q = params.get('q') ?? '',
		collection = params.get('collection') ?? '',
		uncategorized = params.get('uncategorized') ?? '0',
		offset = Number(params.get('offset') ?? 0);
	if (
		!['active', 'archive', 'trash'].includes(view) ||
		q.length > 120 ||
		collection.length > 120 ||
		!['0', '1'].includes(uncategorized) ||
		(uncategorized === '1' && collection !== '') ||
		!Number.isSafeInteger(offset) ||
		offset < 0 ||
		offset > 10000
	)
		throw Error('Invalid Bloom query');
	const where =
		view === 'trash'
			? 'trashed_at IS NOT NULL'
			: view === 'archive'
				? 'trashed_at IS NULL AND archived=1'
				: 'trashed_at IS NULL AND archived=0';
	const [owners, collections, items] = await db.batch([
		db.prepare(scopeQuery),
		db.prepare(collectionsSelect),
		db
			.prepare(
				'SELECT id,kind,title,url,substr(body,1,160) preview,length(body) bodyLength,tags,archived,trashed_at,modified_at FROM web_bloom_items WHERE ' +
					where +
					(uncategorized === '1' ? ' AND json_array_length(tags)=0' : '') +
					' AND (length(?)=0 OR EXISTS(SELECT 1 FROM json_each(web_bloom_items.tags) WHERE value=?)) AND (instr(lower(title),lower(?))>0 OR instr(lower(body),lower(?))>0 OR instr(lower(notes),lower(?))>0) ORDER BY modified_at DESC,id LIMIT 101 OFFSET ?',
			)
			.bind(collection, collection, q, q, q, offset),
	]);
	requireSinglePrincipal(scope, owners.results, principal);
	return {
		collections: await Promise.all(
			collections.results.map(async (c) => ({ id: c.id, name: c.name, token: await collectionToken(c, principal) })),
		),
		items: items.results.slice(0, 100).map(listItem),
		nextOffset: items.results.length > 100 ? offset + 100 : null,
	};
}
export async function readBloomItem(db, principal, scope, id) {
	if (typeof id !== 'string' || !id || id.length > 120) throw Error('Invalid Bloom ID');
	const [owners, items] = await db.batch([db.prepare(scopeQuery), db.prepare(itemSelect + ' WHERE i.id=?').bind(id)]);
	requireSinglePrincipal(scope, owners.results, principal);
	return items.results[0] ? { item: await fullItem(items.results[0], principal) } : null;
}
