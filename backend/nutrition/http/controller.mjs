import { readNutritionPeriod } from '../application/period.mjs';
import { changeDiary } from '../application/change.mjs';
import { clientScope } from '../../common/hash.mjs';
import { json, problem, boundedJSON, writeGuard } from '../../common/http.mjs';
import { readNutritionDay } from '../application/read.mjs';
import { searchFoods } from '../application/foods.mjs';
import { writeDiary } from '../application/write.mjs';
export async function handleNutrition(request, { DB, principal, ledgerScope }) {
	if (typeof principal !== 'string' || !principal.trim()) return problem('Unauthorized', 401);
	const url = new URL(request.url);
	if (request.method === 'GET') {
		try {
			const data = url.pathname.endsWith('/foods')
				? await searchFoods(DB, principal, ledgerScope, url.searchParams.get('q') ?? '')
				: url.pathname.endsWith('/period')
					? await readNutritionPeriod(DB, principal, ledgerScope, url.searchParams.get('from'), url.searchParams.get('to'))
					: await readNutritionDay(DB, principal, ledgerScope, url.searchParams.get('day'));
			return json({ ...data, clientScope: await clientScope(principal) });
		} catch (e) {
			return /^Invalid (date|food query|nutrition period)$/.test(e.message)
				? problem('Invalid query', 400)
				: problem('Nutrition unavailable', 503);
		}
	}
	if (request.method !== 'POST' || !url.pathname.endsWith('/day')) return problem('Method not allowed', 405);
	const guard = await writeGuard(request, url, principal);
	if (guard) return guard;
	let input;
	try {
		input = await boundedJSON(request);
	} catch {
		return problem('Invalid body', 400);
	}
	try {
		const r = await (input?.type === 'create' ? writeDiary : changeDiary)(DB, principal, ledgerScope, input);
		return json(r, r.status === 'applied' ? 200 : 409);
	} catch (e) {
		return /^Invalid (diary|food quantity|or ambiguous diary|date)/.test(e.message)
			? problem('Invalid diary command', 400)
			: problem('Nutrition unavailable', 503);
	}
}
