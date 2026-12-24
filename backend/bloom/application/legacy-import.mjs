import { guardedImport, snapshotMatch } from '../../common/import-gate.mjs';
import { normalizeLegacyBloom } from '../../bloom-foods/legacy/bloom.mjs';
import { requireSinglePrincipal, scopeQuery } from '../../common/legacy-scope.mjs';
import { stableJSON } from '../../common/canonical-json.mjs';
import { itemFields } from '../domain/item.mjs';
import { itemSelect } from './read.mjs';
import { collectionInput } from './collection.mjs';
const record = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const merge = (a, b) => {
	const x = JSON.parse(a ?? '{}'),
		y = JSON.parse(b ?? '{}');
	if (!record(x) || !record(y)) throw Error('Invalid Bloom metadata');
	return JSON.stringify({ ...x, ...y });
};
const ids = (list) => {
	const out = list.map((v) => v?.id);
	if (out.some((id) => typeof id !== 'string' || !id || id.length > 120) || new Set(out).size !== out.length)
		throw Error('Invalid Bloom import identity');
	return out;
};
const groups = (list, n = 80) => {
	const out = [];
	for (let i = 0; i < list.length; i += n) out.push(list.slice(i, i + n));
	return out;
};
const sameJSON = (a, b) => stableJSON(JSON.parse(a)) === stableJSON(JSON.parse(b));
function importItem(input, old) {
	const { item, extras } = normalizeLegacyBloom(input),
		raw = Number(input.modifiedAt),
		stamp = raw < 1.5e9 ? raw + 978307200 : raw;
	if (item.id !== input.id || !Number.isFinite(raw) || raw <= 0 || stamp > Date.now() / 1000 + 86400)
		throw Error('Invalid Bloom import revision');
	const next = {
		id: item.id,
		kind: item.kind,
		title: item.title,
		url: item.url,
		body: item.body,
		notes: item.notes,
		tags: JSON.stringify(item.tags),
		place: item.place,
		archived: item.archived,
		trashed_at: item.trashedAt,
		modified_at: stamp,
		files: JSON.stringify(item.files),
		doc: item.doc,
		extra: extras,
	};
	if (old) {
		next.doc = merge(old.doc, next.doc);
		next.extra = merge(old.extra, next.extra);
		if (!Object.hasOwn(input, 'noteFiles') && !Object.hasOwn(input, 'fileName')) next.files = old.files;
		if (!Object.hasOwn(input, 'archived')) next.archived = old.archived;
		if (!Object.hasOwn(input, 'trashedAt')) next.trashed_at = old.trashed_at;
		if (!Object.hasOwn(input, 'place')) next.place = old.place;
	}
	return next;
}
const sameItem = (a, b) =>
	itemFields
		.filter((k) => k !== 'modified_at')
		.every((k) => (['tags', 'files', 'doc'].includes(k) ? sameJSON(a[k], b[k]) : (a[k] ?? null) === (b[k] ?? null))) &&
	sameJSON(a.extra ?? '{}', b.extra ?? '{}');
export async function legacyBloomImport(db, principal, scope, payload) {
	if (!record(payload)) throw Error('Invalid Bloom import');
	const collections = payload.collections ?? [],
		items = payload.items ?? [];
	if (
		!Array.isArray(collections) ||
		!Array.isArray(items) ||
		collections.length > 300 ||
		items.length > 60 ||
		!(collections.length + items.length)
	)
		throw Error('Invalid Bloom import size');
	const cids = ids(collections),
		iids = ids(items),
		cg = groups(cids),
		ig = groups(iids);
	const [owners, ...data] = await db.batch([
		db.prepare(scopeQuery),
		...cg.map((g) => db.prepare('SELECT * FROM web_bloom_collections WHERE id IN (' + g.map(() => '?').join(',') + ')').bind(...g)),
		...ig.map((g) => db.prepare(itemSelect + ' WHERE i.id IN (' + g.map(() => '?').join(',') + ')').bind(...g)),
	]);
	requireSinglePrincipal(scope, owners.results, principal);
	const currentC = new Map(
			data
				.slice(0, cg.length)
				.flatMap((r) => r.results)
				.map((r) => [r.id, r]),
		),
		currentI = new Map(
			data
				.slice(cg.length)
				.flatMap((r) => r.results)
				.map((r) => [r.id, r]),
		);
	const newC = [],
		newI = [];
	for (const c of collections) {
		const old = currentC.get(c.id),
			next = collectionInput(c, old?.doc ?? '{}');
		if (old) {
			if (old.name !== next.name || !sameJSON(old.doc, next.doc)) throw Error('Bloom import collection conflict');
		} else newC.push({ ...next, updated_at: new Date().toISOString() });
	}
	for (const input of items) {
		const old = currentI.get(input.id),
			next = importItem(input, old);
		if (old) {
			if (!sameItem(old, next)) throw Error('Bloom import item conflict');
		} else newI.push(next);
	}
	if (newC.length || newI.length) {
		const ccheck = snapshotMatch('web_bloom_collections c', 'c', ['id', 'name', 'doc', 'updated_at'], [...currentC.values()]);
		const icheck = snapshotMatch('web_bloom_items i', 'i', itemFields, [...currentI.values()], {
			column: 'a.app',
			key: 'extra',
			join: 'LEFT JOIN web_bloom_app a ON a.id=i.id',
		});
		await guardedImport(db, principal, ccheck.sql + ' AND ' + icheck.sql, [ccheck.args, icheck.args], (guard, proof) => {
			const steps = [];
			if (newC.length)
				steps.push(
					db
						.prepare(
							"INSERT INTO web_bloom_collections(id,name,doc,updated_at) SELECT json_extract(value,'$.id'),json_extract(value,'$.name'),json_extract(value,'$.doc'),json_extract(value,'$.updated_at') FROM json_each(?) WHERE " +
								guard,
						)
						.bind(JSON.stringify(newC), ...proof),
				);
			if (newI.length) {
				steps.push(
					db
						.prepare(
							'INSERT INTO web_bloom_items(' +
								itemFields.join(',') +
								') SELECT ' +
								itemFields.map((k) => `json_extract(value,'$.${k}')`).join(',') +
								' FROM json_each(?) WHERE ' +
								guard,
						)
						.bind(JSON.stringify(newI), ...proof),
				);
				steps.push(
					db
						.prepare(
							"INSERT INTO web_bloom_app(id,app) SELECT json_extract(value,'$.id'),json_extract(value,'$.extra') FROM json_each(?) WHERE " +
								guard,
						)
						.bind(JSON.stringify(newI.map(({ id, extra }) => ({ id, extra }))), ...proof),
				);
			}
			return steps;
		});
	}

	return {
		added: newI.length,
		updated: 0,
		skipped: items.length - newI.length,
		collections: collections.length,
		rejected: [],
		rejectedCount: 0,
	};
}
