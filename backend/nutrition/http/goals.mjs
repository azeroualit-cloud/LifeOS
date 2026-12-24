import { readGoalSettings, writeGoalSettings } from '../application/goals.mjs';
import { json, problem, boundedJSON, writeGuard } from '../../common/http.mjs';
import { clientScope } from '../../common/hash.mjs';
export async function handleGoals(request, { DB, principal, ledgerScope }) {
	if (request.method === 'GET') {
		try {
			return json({ ...(await readGoalSettings(DB, principal, ledgerScope)), clientScope: await clientScope(principal) });
		} catch {
			return problem('Nutrition goals unavailable', 503);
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
		const r = await writeGoalSettings(DB, principal, ledgerScope, input);
		return json(r, r.status === 'applied' ? 200 : 409);
	} catch (e) {
		return /^Invalid (goals|micronutrient)/.test(e.message)
			? problem('Invalid goals command', 400)
			: problem('Nutrition goals unavailable', 503);
	}
}
