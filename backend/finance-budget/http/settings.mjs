import { readBudgetSettings, writeBudgetSetting } from '../application/settings.mjs';
import { json, problem, writeGuard, boundedJSON } from '../../common/http.mjs';
import { clientScope } from '../../common/hash.mjs';
export async function handleBudgetSettings(request, { DB, principal, ledgerScope }) {
	if (request.method === 'GET') {
		try {
			return json({ ...(await readBudgetSettings(DB, principal, ledgerScope)), clientScope: await clientScope(principal) });
		} catch {
			return problem('Budget settings unavailable', 503);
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
		const r = await writeBudgetSetting(DB, principal, ledgerScope, input);
		return json(r, r.status === 'applied' ? 200 : 409);
	} catch (e) {
		return e.message === 'Invalid budget setting' ? problem('Invalid budget setting', 400) : problem('Budget settings unavailable', 503);
	}
}
