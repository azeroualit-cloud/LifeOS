import { readDesk } from '../infrastructure/desk-read.mjs';
import { classifyDesk } from '../application/desk-classify.mjs';
import { json, problem, boundedJSON, writeGuard } from '../../common/http.mjs';
import { clientScope } from '../../common/hash.mjs';
export async function handleDesk(request, { DB, principal, ledgerScope }) {
	const url = new URL(request.url);
	try {
		if (request.method === 'GET')
			return json({
				...(await readDesk(
					DB,
					principal,
					ledgerScope,
					url.searchParams.get('from'),
					url.searchParams.get('to'),
					Number(url.searchParams.get('after') ?? 0),
				)),
				clientScope: await clientScope(principal),
			});
		if (request.method !== 'POST') return problem('Method not allowed', 405);
		const guard = await writeGuard(request, url, principal);
		if (guard) return guard;
		let input;
		try {
			input = await boundedJSON(request, 25000);
		} catch {
			return problem('Invalid body', 400);
		}
		const result = await classifyDesk(DB, principal, ledgerScope, input);
		return json(result, result.status === 'applied' ? 200 : 409);
	} catch (e) {
		return /^Invalid/.test(e.message) ? problem('Invalid Desk request', 400) : problem('Desk unavailable', 503);
	}
}
export async function legacyDeskWrite(DB, principal, scope, input) {
	if (!input?.requestId || !Array.isArray(input.items)) throw Error('Desk classification needs current revision');
	const result = await classifyDesk(DB, principal, scope, input);
	if (result.status !== 'applied') throw Error('Stale Desk classification');
	return { saved: true, refresh: true, count: result.count };
}
