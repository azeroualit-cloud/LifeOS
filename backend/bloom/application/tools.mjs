import { requireSinglePrincipal, scopeQuery } from '../../common/legacy-scope.mjs';
import { sha256, clientScope } from '../../common/hash.mjs';
import { itemFields, itemToken } from '../domain/item.mjs';
import { itemSelect } from './read.mjs';
import { json, problem, writeGuard, boundedJSON } from '../../common/http.mjs';
const esc = (s) =>
	String(s ?? '').replace(/[<>&"']/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' })[c]);
export async function exportPlaces(db, principal, scope) {
	const [owner, rs] = await db.batch([
		db.prepare(scopeQuery),
		db.prepare(
			"SELECT id,title,url,place FROM web_bloom_items WHERE archived=0 AND trashed_at IS NULL AND place<>'' ORDER BY id LIMIT 10001",
		),
	]);
	requireSinglePrincipal(scope, owner.results, principal);
	if (rs.results.length > 10000) throw Error('Places capacity');
	const groups = new Map();
	let invalid = 0;
	for (const r of rs.results) {
		let p;
		try {
			p = JSON.parse(r.place);
		} catch {
			invalid++;
			continue;
		}
		const lat = p?.latitude,
			lon = p?.longitude;
		if (
			typeof lat !== 'number' ||
			typeof lon !== 'number' ||
			!Number.isFinite(lat) ||
			!Number.isFinite(lon) ||
			Math.abs(lat) > 90 ||
			Math.abs(lon) > 180
		) {
			invalid++;
			continue;
		}
		const key = lat.toFixed(5) + ',' + lon.toFixed(5),
			g = groups.get(key) ?? {
				lat: lat.toFixed(5),
				lon: lon.toFixed(5),
				name: typeof p.name === 'string' && p.name ? p.name : 'Luogo',
				titles: [],
			};
		let title = r.title;
		if (!title && r.url)
			try {
				title = new URL(r.url).hostname;
			} catch {}
		g.titles.push(title || 'Nota');
		groups.set(key, g);
	}
	const places = [...groups.values()].sort(
		(a, b) => a.name.localeCompare(b.name, 'it') || a.lat.localeCompare(b.lat) || a.lon.localeCompare(b.lon),
	);
	const kml =
		'<?xml version="1.0" encoding="UTF-8"?>\n<kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>Bloom</name>\n' +
		places
			.map(
				(p) =>
					`<Placemark><name>${esc(p.name)}</name><description>${esc(p.titles.join('; '))}</description><Point><coordinates>${p.lon},${p.lat},0</coordinates></Point></Placemark>`,
			)
			.join('\n') +
		'\n</Document></kml>';
	return { count: places.length, invalid, kml };
}
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const receipt = (db, id) => db.prepare('SELECT fingerprint,result FROM web_bloom_v2_receipts WHERE request_id=?').bind(id);
const where = (include) => (include ? '(i.trashed_at IS NOT NULL OR i.archived=1)' : 'i.trashed_at IS NOT NULL');
async function snapshot(db, principal, scope, include, requestId = null) {
	const costSQL = `SELECT COUNT(*) n,COALESCE(SUM(length(CAST(json_array(${itemFields.map((k) => 'i.' + k).join(',')},a.app) AS BLOB))),0) bytes FROM web_bloom_items i LEFT JOIN web_bloom_app a ON a.id=i.id WHERE ${where(include)}`;
	const [owner, cost, rows, prior] = await db.batch([
		db.prepare(scopeQuery),
		db.prepare(costSQL),
		db.prepare(
			itemSelect +
				' WHERE ' +
				where(include) +
				` AND EXISTS(SELECT 1 FROM (${costSQL}) cost WHERE cost.n<=500 AND cost.bytes<=1500000) ORDER BY i.id LIMIT 501`,
		),
		...(requestId ? [receipt(db, requestId)] : []),
	]);
	requireSinglePrincipal(scope, owner.results, principal);
	if (prior?.results[0]) return { rows: [], prior: prior.results[0] };
	if (cost.results[0].n > 500 || cost.results[0].bytes > 1500000 || rows.results.length !== cost.results[0].n)
		throw Error('Purge capacity');
	return { rows: rows.results, prior: prior?.results[0] };
}
export async function readPurge(db, principal, scope) {
	const s = await snapshot(db, principal, scope, true),
		items = await Promise.all(
			s.rows.map(async (r) => ({ id: r.id, title: r.title, token: await itemToken(r, principal), trashed: r.trashed_at !== null })),
		);
	return { trash: items.filter((i) => i.trashed), archive: items.filter((i) => !i.trashed) };
}
export async function purgeBloom(db, principal, scope, input) {
	if (
		!input ||
		!uuid.test(input.requestId ?? '') ||
		typeof input.includeArchive !== 'boolean' ||
		!Array.isArray(input.items) ||
		!input.items.length ||
		input.items.length > 500 ||
		input.items.some(
			(i) =>
				typeof i?.id !== 'string' ||
				!i.id ||
				i.id.length > 120 ||
				typeof i.expectedToken !== 'string' ||
				!/^[a-f0-9]{64}$/.test(i.expectedToken),
		) ||
		new Set(input.items.map((i) => i.id)).size !== input.items.length
	)
		throw Error('Invalid purge command');
	const id = input.requestId.toUpperCase(),
		items = input.items.map(({ id, expectedToken }) => ({ id, expectedToken })).sort((a, b) => a.id.localeCompare(b.id)),
		fp = await sha256(JSON.stringify(['purge', input.includeArchive, items])),
		s = await snapshot(db, principal, scope, input.includeArchive, id);
	if (s.prior) return s.prior.fingerprint === fp ? JSON.parse(s.prior.result) : { status: 'conflict' };
	if (s.rows.length !== items.length) return { status: 'stale' };
	const map = new Map(items.map((i) => [i.id, i.expectedToken]));
	for (const row of s.rows) if ((await itemToken(row, principal)) !== map.get(row.id)) return { status: 'stale' };
	const rows = JSON.stringify(s.rows.map((r) => [...itemFields.map((k) => r[k] ?? null), r.extra ?? null])),
		checks = itemFields.map((k, i) => `i.${k} IS NOT json_extract(j.value,'$[${i}]')`).join(' OR '),
		match = `(SELECT COUNT(*) FROM web_bloom_items i WHERE ${where(input.includeArchive)})=? AND NOT EXISTS(SELECT 1 FROM json_each(?) j LEFT JOIN web_bloom_items i ON i.id=json_extract(j.value,'$[0]') LEFT JOIN web_bloom_app a ON a.id=i.id WHERE i.id IS NULL OR ${checks} OR a.app IS NOT json_extract(j.value,'$[${itemFields.length}]'))`,
		gate = crypto.randomUUID(),
		guard = 'EXISTS(SELECT 1 FROM web_bloom_v2_receipts WHERE request_id=? AND gate=?)',
		result = { status: 'applied', count: items.length },
		now = Date.now() / 1000;
	const ids = JSON.stringify(s.rows.map((r) => ({ id: r.id, deletedAt: Math.max(now, r.modified_at + 0.001) })));
	await db.batch([
		db
			.prepare(
				`INSERT OR IGNORE INTO web_bloom_v2_receipts(request_id,fingerprint,result,gate) SELECT ?,?,?,? WHERE (SELECT COUNT(*) FROM finance_catalog_revision)=1 AND EXISTS(SELECT 1 FROM finance_catalog_revision WHERE account_id=?) AND ${match}`,
			)
			.bind(id, fp, JSON.stringify(result), gate, principal, items.length, rows),
		db
			.prepare(
				`INSERT INTO web_bloom_v2_tombstones(id,deleted_at) SELECT json_extract(value,'$.id'),json_extract(value,'$.deletedAt') FROM json_each(?) WHERE ${guard}`,
			)
			.bind(ids, id, gate),
		db
			.prepare(`DELETE FROM web_bloom_app WHERE id IN (SELECT json_extract(value,'$.id') FROM json_each(?)) AND ${guard}`)
			.bind(ids, id, gate),
		db
			.prepare(`DELETE FROM web_bloom_items WHERE id IN (SELECT json_extract(value,'$.id') FROM json_each(?)) AND ${guard}`)
			.bind(ids, id, gate),
	]);
	const final = await receipt(db, id).first();
	return final ? (final.fingerprint === fp ? JSON.parse(final.result) : { status: 'conflict' }) : { status: 'stale' };
}
export async function handleBloomTools(request, { DB, principal, ledgerScope }) {
	const url = new URL(request.url);
	try {
		if (request.method === 'GET')
			return json(
				url.pathname.endsWith('/places')
					? await exportPlaces(DB, principal, ledgerScope)
					: { ...(await readPurge(DB, principal, ledgerScope)), clientScope: await clientScope(principal) },
			);
		if (request.method !== 'POST' || !url.pathname.endsWith('/purge')) return problem('Method not allowed', 405);
		const guard = await writeGuard(request, url, principal);
		if (guard) return guard;
		let input;
		try {
			input = await boundedJSON(request, 120000);
		} catch {
			return problem('Invalid body', 400);
		}
		const r = await purgeBloom(DB, principal, ledgerScope, input);
		return json(r, r.status === 'applied' ? 200 : 409);
	} catch (e) {
		return /^Invalid/.test(e.message) ? problem('Invalid Bloom tool request', 400) : problem('Bloom tools unavailable', 503);
	}
}
