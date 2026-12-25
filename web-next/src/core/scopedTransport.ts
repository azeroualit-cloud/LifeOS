import { appAccessLease } from './appAccessLease';
import { RejectedMutation } from './transport';
import { READ_DEADLINE_MS } from './readDeadline';
type Decoder<T> = (value: unknown) => value is T;
// Explicit registry for the one migrated permission family. No implicit path
// grouping or trust in arbitrary DTOs from non-adapter fixture servers.
export const catalogAccess = Object.freeze({ family: 'finance.catalog', path: '/api/v2/finance/catalog' });
type AccessRoute = typeof catalogAccess;
export async function readScoped<T>(route: AccessRoute, decode: Decoder<T>, recovery = false, signal?: AbortSignal) {
	const gate = appAccessLease();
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
		const response = await fetch(ticket.url, { cache: 'no-store', signal: controller.signal });
		let value: unknown = null;
		if (response.ok) {
			try {
				value = await response.json();
			} catch {
				/* decoder will reject unless the read was aborted */
			}
		}
		if (controller.signal.aborted) return failed();
		const result = gate.completeRead(ticket, response, value, decode);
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
