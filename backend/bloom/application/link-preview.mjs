import { requireSinglePrincipal, scopeQuery } from '../../common/legacy-scope.mjs';
import { json, problem } from '../../common/http.mjs';
function safeURL(input) {
	if (typeof input !== 'string' || input.length > 2000) throw Error('Invalid preview URL');
	const u = new URL(input.trim()),
		h = u.hostname.toLowerCase().replace(/\.$/, '');
	if (
		!['http:', 'https:'].includes(u.protocol) ||
		u.username ||
		u.password ||
		(u.port && !['80', '443'].includes(u.port)) ||
		!h.includes('.') ||
		h.length > 253 ||
		!/^[a-z0-9.-]+$/.test(h) ||
		/^[0-9.]+$/.test(h) ||
		/(^|\.)(localhost|local|localdomain|internal|intranet|lan|home|corp|test|invalid|example|onion)$/.test(h)
	)
		throw Error('Invalid preview URL');
	u.hash = '';
	return u;
}
const text = (v, n) => (typeof v === 'string' ? v.slice(0, n) : '');
// Cache-only stage. No external fetch, redirects, embedded active content or
// image URLs. Future production fetcher needs independent SSRF/egress review.
export async function readCachedPreview(db, principal, scope, input, refresh = false) {
	if (refresh === true) throw Error('External preview refresh unavailable in staging');
	const url = safeURL(input),
		[owner, results] = await db.batch([
			db.prepare(scopeQuery),
			db.prepare('SELECT data,ok,fetched_at FROM web_link_previews WHERE url=?').bind(url.href),
		]);
	requireSinglePrincipal(scope, owner.results, principal);
	const row = results.results[0],
		blank = {
			url: url.href,
			host: url.hostname,
			title: '',
			description: '',
			site: '',
			image: null,
			ok: false,
			cached: false,
			fetchedAt: null,
		};
	if (!row || row.ok !== 1) return blank;
	let data;
	try {
		data = JSON.parse(row.data);
	} catch {
		return blank;
	}
	if (!data || typeof data !== 'object') return blank;
	return {
		...blank,
		title: text(data.title, 300),
		description: text(data.description, 1000),
		site: text(data.site, 120),
		ok: true,
		cached: true,
		fetchedAt: row.fetched_at,
	};
}
export async function handleLinkPreview(request, { DB, principal, ledgerScope }) {
	if (request.method !== 'GET') return problem('Method not allowed', 405);
	try {
		const id = new URL(request.url).searchParams.get('id');
		if (!id || id.length > 120) return problem('Invalid note', 400);
		const [owner, rs] = await DB.batch([DB.prepare(scopeQuery), DB.prepare('SELECT url FROM web_bloom_items WHERE id=?').bind(id)]);
		requireSinglePrincipal(ledgerScope, owner.results, principal);
		if (!rs.results[0]) return problem('Not found', 404);
		return json(await readCachedPreview(DB, principal, ledgerScope, rs.results[0].url));
	} catch (e) {
		return /^Invalid|Invalid URL/.test(e.message) ? problem('Invalid preview URL', 400) : problem('Preview unavailable', 503);
	}
}
