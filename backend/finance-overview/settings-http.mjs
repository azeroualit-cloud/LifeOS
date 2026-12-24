import { readForecastSettings, writeForecastSettings } from './forecast-settings.mjs';
import { readPlanningSettings, writePlanningSettings } from './planning-settings.mjs';
import { json, problem, writeGuard, boundedJSON } from '../common/http.mjs';
import { clientScope } from '../common/hash.mjs';
export async function handlePlanningSettings(request, { DB, principal, ledgerScope }) {
	const url = new URL(request.url),
		forecast = url.pathname.endsWith('/forecast-settings');
	if (request.method === 'GET') {
		try {
			return json({
				...(await (forecast ? readForecastSettings : readPlanningSettings)(DB, principal, ledgerScope)),
				clientScope: await clientScope(principal),
			});
		} catch {
			return problem('Planning settings unavailable', 503);
		}
	}
	if (request.method !== 'POST') return problem('Method not allowed', 405);
	const guard = await writeGuard(request, url, principal);
	if (guard) return guard;
	let input;
	try {
		input = await boundedJSON(request, 4000);
	} catch {
		return problem('Invalid body', 400);
	}
	try {
		const r = await (forecast ? writeForecastSettings : writePlanningSettings)(DB, principal, ledgerScope, input);
		return json(r, r.status === 'applied' ? 200 : 409);
	} catch (e) {
		return /^Invalid (forecast|planning) setting$/.test(e.message)
			? problem('Invalid planning setting', 400)
			: problem('Planning settings unavailable', 503);
	}
}
