import { readAppLayout, writeAppLayout } from './app-layout.mjs';
import { json, problem, writeGuard, boundedJSON } from '../common/http.mjs';
import { clientScope } from '../common/hash.mjs';
export async function handleAppLayout(request, { DB, principal, ledgerScope }) {
	if (request.method === 'GET') {
		try {
			return json({ ...(await readAppLayout(DB, principal, ledgerScope)), clientScope: await clientScope(principal) });
		} catch {
			return problem('App layout unavailable', 503);
		}
	}
	if (request.method !== 'POST') return problem('Method not allowed', 405);
	const guard = await writeGuard(request, new URL(request.url), principal);
	if (guard) return guard;
	let input;
	try {
		input = await boundedJSON(request, 4000);
	} catch {
		return problem('Invalid body', 400);
	}
	try {
		const r = await writeAppLayout(DB, principal, ledgerScope, input);
		return json(r, r.status === 'applied' ? 200 : 409);
	} catch (e) {
		return e.message === 'Invalid app layout' ? problem('Invalid app layout', 400) : problem('App layout unavailable', 503);
	}
}
