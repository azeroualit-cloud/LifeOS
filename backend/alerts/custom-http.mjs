import { readDrafts, writeDrafts } from './custom-drafts.mjs';
import { evaluateSavedDraft } from './custom-evaluate.mjs';
import { json, problem, writeGuard, boundedJSON } from '../common/http.mjs';
import { clientScope } from '../common/hash.mjs';
export async function handleCustomDrafts(request, { DB, principal, ledgerScope }) {
	const url = new URL(request.url),
		evaluation = url.pathname.endsWith('/evaluate');
	if (request.method === 'GET' && !evaluation) {
		try {
			return json({ ...(await readDrafts(DB, principal, ledgerScope)), clientScope: await clientScope(principal) });
		} catch {
			return problem('Custom rules unavailable', 503);
		}
	}
	if (request.method !== 'POST') return problem('Method not allowed', 405);
	const guard = await writeGuard(request, url, principal);
	if (guard) return guard;
	let input;
	try {
		input = await boundedJSON(request, 64000);
	} catch {
		return problem('Invalid body', 400);
	}
	try {
		const r = await (evaluation ? evaluateSavedDraft : writeDrafts)(DB, principal, ledgerScope, input);
		return json(r, r.status === 'applied' ? 200 : 409);
	} catch (e) {
		return /^Invalid (custom rule|date)/.test(e.message) ? problem('Invalid custom rule', 400) : problem('Custom rules unavailable', 503);
	}
}
