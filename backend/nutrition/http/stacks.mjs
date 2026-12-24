import { readStacks, writeStacks } from '../application/stacks.mjs';
import { json, problem, boundedJSON, writeGuard } from '../../common/http.mjs';
import { clientScope } from '../../common/hash.mjs';
export async function handleStacks(request, { DB, principal, ledgerScope }) {
	if (request.method === 'GET') {
		try {
			return json({ ...(await readStacks(DB, principal, ledgerScope)), clientScope: await clientScope(principal) });
		} catch {
			return problem('Supplement stacks unavailable', 503);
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
		const r = await writeStacks(DB, principal, ledgerScope, input);
		return json(r, r.status === 'applied' ? 200 : 409);
	} catch (e) {
		return e.message === 'Invalid supplement stacks'
			? problem('Invalid supplement stacks', 400)
			: problem('Supplement stacks unavailable', 503);
	}
}
