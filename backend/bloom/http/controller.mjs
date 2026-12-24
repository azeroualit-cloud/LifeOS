import { writeCollection } from '../application/collection.mjs';
import { clientScope } from '../../common/hash.mjs';
import { json, problem, boundedJSON, writeGuard } from '../../common/http.mjs';
import { readBloom, readBloomItem } from '../application/read.mjs';
import { writeBloom } from '../application/write.mjs';
export async function handleBloom(request, { DB, principal, ledgerScope }) {
	if (typeof principal !== 'string' || !principal.trim()) return problem('Unauthorized', 401);
	const url = new URL(request.url);
	if (request.method === 'GET') {
		try {
			const data = url.pathname.endsWith('/item')
				? await readBloomItem(DB, principal, ledgerScope, url.searchParams.get('id'))
				: await readBloom(DB, principal, ledgerScope, url.searchParams);
			return data ? json({ ...data, clientScope: await clientScope(principal) }) : problem('Not found', 404);
		} catch (e) {
			return /^Invalid Bloom (query|ID)$/.test(e.message) ? problem('Invalid query', 400) : problem('Bloom unavailable', 503);
		}
	}
	if (request.method !== 'POST' || (!url.pathname.endsWith('/item') && !url.pathname.endsWith('/collection')))
		return problem('Method not allowed', 405);
	const guard = await writeGuard(request, url, principal);
	if (guard) return guard;
	let input;
	try {
		input = await boundedJSON(request, url.pathname.endsWith('/collection') ? 16000 : 1500000);
	} catch {
		return problem('Invalid body', 400);
	}
	try {
		const r = await (url.pathname.endsWith('/collection') ? writeCollection : writeBloom)(DB, principal, ledgerScope, input);
		return json(r, r.status === 'applied' ? 200 : 409);
	} catch (e) {
		return /^Invalid Bloom/.test(e.message) ? problem('Invalid note', 400) : problem('Bloom unavailable', 503);
	}
}
