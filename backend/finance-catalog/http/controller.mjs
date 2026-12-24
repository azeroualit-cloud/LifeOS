import { clientScope } from '../../common/hash.mjs';
import { readCatalog } from '../infrastructure/read.mjs';
import { changeCatalog } from '../application/mutate.mjs';
import { legacyPicker } from '../application/legacy-picker.mjs';
const root = '/api/v2/finance/catalog';
import { json, problem, boundedJSON, writeGuard } from './json.mjs';
// Caller is a trusted auth adapter. No identity from query, body or headers.
// This controller is not yet attached to any deployed Worker.
export async function handleCatalog(request, { DB, principal }) {
	if (typeof principal !== 'string' || !principal.trim()) return problem('Unauthorized', 401);
	const url = new URL(request.url),
		path = url.pathname;
	if (path !== root && path !== root + '/legacy') return problem('Not found', 404);
	try {
		if (request.method === 'GET') {
			const catalog = await readCatalog(DB, principal);
			if (!catalog) return problem('Catalog not initialized', 404);
			return json(path.endsWith('/legacy') ? legacyPicker(catalog) : { ...catalog, clientScope: await clientScope(principal) });
		}
		if (request.method !== 'POST' || path !== root) return problem('Method not allowed', 405);
		const guard = await writeGuard(request, url, principal);
		if (guard) return guard;
		let input;
		try {
			input = await boundedJSON(request);
		} catch {
			return problem('Invalid or oversized body', 400);
		}
		if (
			!input ||
			typeof input !== 'object' ||
			Array.isArray(input) ||
			Object.keys(input).some((k) => !['requestId', 'expectedRevision', 'command'].includes(k))
		)
			return problem('Invalid request', 400);
		try {
			const reply = await changeCatalog(DB, principal, input);
			return json(reply, reply.status === 'applied' ? 200 : reply.status === 'not_initialized' ? 404 : 409);
		} catch (error) {
			if (/^(Invalid|Unknown or archived|Ambiguous|Missing authenticated)/i.test(error.message))
				return problem('Invalid category command', 400);
			throw error;
		}
	} catch {
		return problem('Catalog unavailable', 500);
	}
}
