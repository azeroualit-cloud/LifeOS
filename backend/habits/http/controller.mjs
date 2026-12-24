import { routineCatalog, writeRoutineConfig } from '../application/config.mjs';
import { clientScope } from '../../common/hash.mjs';
import { json, problem, boundedJSON, writeGuard } from '../../common/http.mjs';
import { readHabits } from '../application/read.mjs';
import { writeHabit } from '../application/write.mjs';
export async function handleHabits(request, { DB, principal, ledgerScope }) {
	if (typeof principal !== 'string' || !principal.trim()) return problem('Unauthorized', 401);
	const url = new URL(request.url);
	if (request.method === 'GET') {
		try {
			return json({
				...(url.searchParams.get('catalog') === '1'
					? await routineCatalog(DB, principal, ledgerScope)
					: await readHabits(DB, principal, ledgerScope, url.searchParams.get('day'))),
				clientScope: await clientScope(principal),
			});
		} catch (e) {
			return e.message === 'Invalid date' ? problem('Invalid date', 400) : problem('Habits unavailable', 503);
		}
	}
	if (request.method !== 'POST') return problem('Method not allowed', 405);
	const guard = await writeGuard(request, url, principal);
	if (guard) return guard;
	let input;
	try {
		input = await boundedJSON(request);
	} catch {
		return problem('Invalid body', 400);
	}
	try {
		const r = await (typeof input?.type === 'string' && input.type.startsWith('routine_') ? writeRoutineConfig : writeHabit)(
			DB,
			principal,
			ledgerScope,
			input,
		);
		return json(r, r.status === 'applied' ? 200 : 409);
	} catch (e) {
		return /^Invalid (habit|date)/.test(e.message) ? problem('Invalid habit', 400) : problem('Habits unavailable', 503);
	}
}
