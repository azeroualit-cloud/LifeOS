import { readWebLayout, writeWebLayout } from './web-layout.mjs';
import { isLayoutPage } from './web-layout-spec.mjs';
import { json, problem, writeGuard, boundedJSON } from '../common/http.mjs';
import { clientScope } from '../common/hash.mjs';
export async function handleWebLayout(request, { DB, principal, ledgerScope }) {
	const url = new URL(request.url),
		page = url.searchParams.get('page');
	if (!isLayoutPage(page) || url.searchParams.getAll('page').length !== 1) return problem('Invalid layout page', 400);
	if (request.method === 'GET') {
		try {
			return json({ ...(await readWebLayout(DB, principal, ledgerScope, page)), clientScope: await clientScope(principal) });
		} catch {
			return problem('Web layout unavailable', 503);
		}
	}
	if (request.method !== 'POST') return problem('Method not allowed', 405);
	if (!request.headers.has('x-lifeos-scope')) return problem('Session scope required', 403);
	const guard = await writeGuard(request, url, principal);
	if (guard) return guard;
	let input;
	try {
		input = await boundedJSON(request, 4000);
	} catch {
		return problem('Invalid body', 400);
	}
	try {
		const r = await writeWebLayout(DB, principal, ledgerScope, page, input);
		return json(r, r.status === 'applied' ? 200 : 409);
	} catch (e) {
		return e.message === 'Invalid web layout' ? problem(e.message, 400) : problem('Web layout unavailable', 503);
	}
}
