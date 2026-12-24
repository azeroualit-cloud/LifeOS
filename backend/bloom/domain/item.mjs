import { sha256 } from '../../common/hash.mjs';
export const itemFields = [
	'id',
	'kind',
	'title',
	'url',
	'body',
	'notes',
	'tags',
	'place',
	'archived',
	'trashed_at',
	'modified_at',
	'files',
	'doc',
];
export const itemToken = (row, principal) =>
	sha256(JSON.stringify([principal, ...itemFields.map((k) => row[k] ?? null), row.extra ?? null]));
function parse(raw, fallback, type) {
	const val = raw ? JSON.parse(raw) : fallback;
	if (type === 'array' ? !Array.isArray(val) : !val || typeof val !== 'object' || Array.isArray(val)) throw Error('Invalid Bloom metadata');
	return val;
}
export function listItem(row) {
	return {
		id: row.id,
		kind: row.kind,
		title: row.title,
		url: row.url,
		preview: row.preview ?? '',
		bodyLength: row.bodyLength ?? 0,
		tags: parse(row.tags, [], 'array'),
		archived: !!row.archived,
		trashedAt: row.trashed_at,
		modifiedAt: row.modified_at,
	};
}
export async function fullItem(row, principal) {
	return {
		...listItem({ ...row, preview: row.body.slice(0, 160), bodyLength: row.body.length }),
		body: row.body,
		notes: row.notes,
		files: parse(row.files, [], 'array'),
		doc: parse(row.doc, {}, 'record'),
		place: row.place ? parse(row.place, {}, 'record') : null,
		token: await itemToken(row, principal),
	};
}
const text = (v, max) => {
	if (typeof v !== 'string' || v.length > max) throw Error('Invalid Bloom text');
	return v;
};
function safeURL(v, old) {
	text(v, 2000);
	if (v === '' || v === old) return v;
	let url;
	try {
		url = new URL(v);
	} catch {
		throw Error('Invalid Bloom link');
	}
	if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) throw Error('Invalid Bloom link');
	return v;
}
export function contentCommand(input, old, collections) {
	const tags = input.tags;
	if (
		!Array.isArray(tags) ||
		tags.length > 40 ||
		new Set(tags).size !== tags.length ||
		tags.some((t) => typeof t !== 'string' || !t || t.length > 64)
	)
		throw Error('Invalid Bloom tags');
	const known = new Set(collections.map((c) => c.id)),
		previous = old ? parse(old.tags, [], 'array') : [];
	if (tags.some((t) => !known.has(t) && !previous.includes(t))) throw Error('Invalid Bloom tag');
	const resultTags = [...new Set([...tags, ...previous.filter((t) => !known.has(t))])];
	if (resultTags.length > 40) throw Error('Invalid Bloom tags');
	return {
		title: text(input.title, 300),
		body: text(input.body, 200000),
		notes: text(input.notes, 200000),
		url: safeURL(input.url, old?.url),
		tags: JSON.stringify(resultTags),
	};
}
