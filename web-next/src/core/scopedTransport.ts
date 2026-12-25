import { appAccessLease } from './appAccessLease';
import { RejectedMutation } from './transport';
import { READ_DEADLINE_MS } from './readDeadline';
type Decoder<T> = (value: unknown) => value is T;
// Explicit registry for migrated permission families. No implicit path
// grouping or trust in arbitrary DTOs from non-adapter fixture servers.
export const catalogAccess = Object.freeze({ family: 'finance.catalog', path: '/api/v2/finance/catalog' });
const movementPath = '/api/v2/finance/movements';
export const movementsAccess = Object.freeze({ family: 'finance.movements', path: movementPath });
export const movementCommands = Object.freeze({
	classify: { family: movementsAccess.family, path: movementPath + '/classify' },
	create: { family: movementsAccess.family, path: movementPath + '/create' },
	edit: { family: movementsAccess.family, path: movementPath + '/edit' },
	destination: { family: movementsAccess.family, path: movementPath + '/destination' },
	desk: { family: movementsAccess.family, path: '/api/v2/finance/desk' },
});
export const movementListRoute = (p: URLSearchParams) => ({ ...movementsAccess, path: movementPath + '?' + p });
export const movementQuoteRoute = (p: URLSearchParams) => ({
	family: 'finance.movements.quote',
	path: '/api/v2/finance/expense-routing?' + p,
});
export const movementSuggestionRoute = Object.freeze({ family: 'finance.movements.suggest', path: '/api/v2/finance/suggest' });
export const foodCatalogAccess = Object.freeze({ family: 'nutrition.food-catalog', path: '/api/v2/nutrition/foods' });
export const foodCatalogReadRoute = (p: URLSearchParams) => ({ ...foodCatalogAccess, path: foodCatalogAccess.path + '?' + p });
type AccessRoute = Readonly<{ family: string; path: string }>;
export async function readScoped<T>(
	route: AccessRoute,
	decode: Decoder<T>,
	recovery = false,
	signal?: AbortSignal,
	bound?: { parent: AccessRoute; scope: string; body?: unknown },
) {
	const gate = appAccessLease();
	if (bound && gate.acquire(bound.parent.family)?.scope !== bound.scope)
		return { kind: 'unavailable' as const, invalidProof: false, timedOut: false };
	const ticket = gate.beginRead(route.family, route.path, { recovery });
	if (!ticket) return { kind: 'denied' as const, invalidProof: false, timedOut: false };
	const controller = new AbortController();
	let timedOut = false;
	const cancel = () => controller.abort();
	signal?.addEventListener('abort', cancel, { once: true });
	if (signal?.aborted) cancel();
	// Bound the entire read (response headers AND JSON body) using the existing
	// interactive read budget. A timeout is not authorization denial or bad DTO.
	const timeout = setTimeout(() => {
		if (controller.signal.aborted) return;
		timedOut = true;
		controller.abort();
	}, READ_DEADLINE_MS);
	const failed = () => ({ ...gate.failRead(ticket), invalidProof: false, timedOut });
	try {
		const response = await fetch(ticket.url, {
			cache: 'no-store',
			signal: controller.signal,
			...(bound
				? { headers: { 'x-lifeos-scope': bound.scope, ...(bound.body !== undefined ? { 'content-type': 'application/json' } : {}) } }
				: {}),
			...(bound?.body !== undefined ? { method: 'POST', body: JSON.stringify(bound.body) } : {}),
		});
		let value: unknown = null;
		if (response.ok) {
			try {
				value = await response.json();
			} catch {
				/* decoder will reject unless the read was aborted */
			}
		}
		if (controller.signal.aborted) return failed();
		const validate: Decoder<T> = bound
			? (candidate): candidate is T => response.headers.get('x-lifeos-verified-scope') === bound.scope && decode(candidate)
			: decode;
		const result = gate.completeRead(ticket, response, value, validate);
		if (!response.ok) controller.abort(); // Do not continue consuming rejected response bodies.
		return {
			...result,
			invalidProof: (response.ok || response.status === 401 || response.status === 403) && result.kind === 'unavailable',
			timedOut: false,
		};
	} catch {
		return failed();
	} finally {
		clearTimeout(timeout);
		signal?.removeEventListener('abort', cancel);
	}
}
export function scopedReady(route: AccessRoute, scope: string) {
	return appAccessLease().acquire(route.family)?.scope === scope;
}
export async function writeScoped<T>(route: AccessRoute, body: unknown, decode: Decoder<T>, scope: string): Promise<T> {
	const gate = appAccessLease(),
		lease = gate.acquire(route.family);
	const ticket = lease?.scope === scope ? gate.beginWrite(lease, route.path) : null;
	if (!ticket) throw Error('Permesso non verificato. Nessun invio.');
	let response: Response;
	try {
		response = await fetch(ticket.url, {
			method: 'POST',
			cache: 'no-store',
			headers: { 'content-type': 'application/json', 'x-lifeos-scope': scope },
			body: JSON.stringify(body),
		});
	} catch (e) {
		gate.failWrite(ticket);
		throw e;
	}
	let value: unknown = null;
	if (response.ok || response.status === 409 || response.status === 404) {
		try {
			value = await response.json();
		} catch {
			/* decoder will reject */
		}
	}
	const result = gate.completeWrite(ticket, response, value, decode);
	if (result.kind === 'current' && gate.isCurrentScope(ticket)) return result.value;
	// 401/403 or unknown outcome do not clear a prior receipt journal. Only an
	// authoritative rejected input (rather than a permission loss) can clear it.
	if ([400, 415].includes(response.status) && response.url === ticket.url && !response.redirected && result.kind !== 'stale')
		throw new RejectedMutation('Richiesta rifiutata', response.status);
	throw Error('Salvataggio non confermato.');
}
