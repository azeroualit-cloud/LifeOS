import { readAlertSettings, writeAlertSettings } from './settings.mjs';
import { json, problem, writeGuard, boundedJSON } from '../common/http.mjs';
import { clientScope } from '../common/hash.mjs';
export async function handleAlertSettings(request, { DB, principal, ledgerScope }) {
	if (request.method === 'GET') {
		try {
			return json({ ...(await readAlertSettings(DB, principal, ledgerScope)), clientScope: await clientScope(principal) });
		} catch {
			return problem('Alert settings unavailable', 503);
		}
	}
	if (request.method !== 'POST') return problem('Method not allowed', 405);
	const guard = await writeGuard(request, new URL(request.url), principal);
	if (guard) return guard;
	let input;
	try {
		input = await boundedJSON(request, 64000);
	} catch {
		return problem('Invalid body', 400);
	}
	try {
		const r = await writeAlertSettings(DB, principal, ledgerScope, input);
		return json(r, r.status === 'applied' ? 200 : 409);
	} catch (e) {
		return e.message === 'Invalid alert rule' ? problem('Invalid alert rule', 400) : problem('Alert settings unavailable', 503);
	}
}
