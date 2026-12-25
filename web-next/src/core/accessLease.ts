export type AccessStatus = 'unknown' | 'authorized' | 'denied';
type FamilyStatus = AccessStatus | 'loading' | 'unavailable';
type Snapshot = Readonly<{ status: AccessStatus; scope: string | null; epoch: number; revision: number }>;
type ResponseMetadata = Pick<Response, 'status' | 'url' | 'redirected' | 'headers'>;
type Decoder<T> = (value: unknown) => value is T;
type Stamp = Readonly<{ family: string; epoch: number; familyEpoch: number; sequence: number }>;
export type ReadTicket = Stamp & Readonly<{ url: string; recovery: boolean }>;
export type AccessLease = Stamp & Readonly<{ scope: string }>;
export type WriteTicket = AccessLease & Readonly<{ url: string }>;
type Family = { status: FamilyStatus; epoch: number; issued: number; decided: number };
type Failure = { kind: 'stale' | 'unavailable' | 'denied' };
type ReadResult<T> = Failure | { kind: 'authorized'; value: T };
type WriteResult<T> = Failure | { kind: 'current'; value: T; status: number };

const scopeFormat = /^[a-f0-9]{64}$/;
const isJSON = (r: ResponseMetadata) => r.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase() === 'application/json';
function scopeProof<T>(response: ResponseMetadata, body: unknown, decode: Decoder<T>): { value: T; scope: string } | null {
	if (response.status < 200 || response.status >= 300 || !isJSON(response) || response.headers.has('x-lifeos-access-denial')) return null;
	// The adapter metadata is evidence only alongside the actual typed response.
	try {
		if (!decode(body)) return null;
	} catch {
		return null;
	}
	const scope = response.headers.get('x-lifeos-verified-scope');
	if (!scope || !scopeFormat.test(scope)) return null;
	if (body && typeof body === 'object' && 'clientScope' in body && body.clientScope !== scope) return null;
	return { value: body, scope };
}
function decodeBody<T>(value: unknown, decode: Decoder<T>): value is T {
	try {
		return decode(value);
	} catch {
		return false;
	}
}

// One instance per app; no storage, network calls, credentials, or payloads are held.
// The existing server still authorizes each operation. This is a UI/dispatch lease,
// not an authentication mechanism or a source of idempotency receipts.
export function createAccessLease(origin: string) {
	const base = new URL(origin);
	if (!['http:', 'https:'].includes(base.protocol) || base.origin !== origin) throw Error('Expected the app origin');
	const families = new Map<string, Family>(),
		reads = new WeakSet<ReadTicket>(),
		writes = new WeakSet<WriteTicket>(),
		completed = new WeakSet<WriteTicket>(),
		leases = new WeakSet<AccessLease>(),
		listeners = new Set<() => void>();
	let state: Snapshot = Object.freeze({ status: 'unknown', scope: null, epoch: 0, revision: 0 }),
		sequence = 0,
		latestProof = 0;
	function publish(next: Partial<Snapshot> = {}) {
		state = Object.freeze({ ...state, ...next, revision: state.revision + 1 });
		for (const listener of listeners) listener();
	}
	function resource(name: string) {
		let f = families.get(name);
		if (!f) {
			f = { status: 'unknown', epoch: 0, issued: 0, decided: 0 };
			families.set(name, f);
		}
		return f;
	}
	function endpoint(path: string) {
		try {
			const url = new URL(path, origin);
			return url.origin === origin && url.pathname.startsWith('/api/') && !url.username && !url.password && !url.hash ? url.href : null;
		} catch {
			return null;
		}
	}
	function matching(ticket: { url: string }, response: ResponseMetadata) {
		try {
			const actual = new URL(response.url);
			return !response.redirected && actual.origin === origin && endpoint(actual.href) === ticket.url;
		} catch {
			return false;
		}
	}
	function familyCurrent(ticket: Stamp) {
		return ticket.epoch === state.epoch && families.get(ticket.family)?.epoch === ticket.familyEpoch;
	}
	function revoke() {
		families.clear();
		// Keep no accessible prior scope after denial. Tickets from every
		// earlier epoch become invalid, even after reauth to the same dataset.
		publish({ status: 'denied', scope: null, epoch: state.epoch + 1 });
	}
	function denied(ticket: Stamp, response: ResponseMetadata): Failure | null {
		if (response.status !== 401 && response.status !== 403) return null;
		if (!familyCurrent(ticket)) return { kind: 'stale' };
		const f = resource(ticket.family);
		const reason = response.headers.get('x-lifeos-access-denial');
		// A contradictory response is not authority for global revocation.
		if (reason === 'session' && !response.headers.has('x-lifeos-verified-scope')) {
			if (ticket.sequence < latestProof) return { kind: 'stale' };
			revoke();
			return { kind: 'denied' };
		}
		if (ticket.sequence < f.decided) return { kind: 'stale' };
		// Explicit resource denial or unclassified gateway 401/403 is local.
		// Increment family epoch to cancel in-flight attempts started before it.
		f.status = 'denied';
		f.epoch++;
		f.decided = ticket.sequence;
		publish();
		return { kind: 'denied' };
	}
	function unavailable(ticket: Stamp): Failure {
		const f = resource(ticket.family);
		if (ticket.sequence >= f.decided && ticket.sequence === f.issued) {
			if (f.status !== 'denied') f.status = 'unavailable';
			f.decided = ticket.sequence;
			publish();
		}
		return { kind: 'unavailable' };
	}
	function beginRead(family: string, path: string, { recovery = false } = {}): ReadTicket | null {
		const url = endpoint(path);
		if (!url || !family.trim()) return null;
		const f = resource(family);
		if ((state.status === 'denied' || f.status === 'denied') && !recovery) return null;
		const ticket = Object.freeze({ url, family, epoch: state.epoch, familyEpoch: f.epoch, sequence: ++sequence, recovery });
		reads.add(ticket);
		f.issued = ticket.sequence;
		if (f.status !== 'denied') f.status = 'loading';
		publish();
		return ticket;
	}
	function completeRead<T>(ticket: ReadTicket, response: ResponseMetadata, body: unknown, decode: Decoder<T>): ReadResult<T> {
		if (!reads.delete(ticket) || !familyCurrent(ticket)) return { kind: 'stale' };
		if (!matching(ticket, response)) {
			return ticket.sequence === resource(ticket.family).issued ? unavailable(ticket) : { kind: 'stale' };
		}
		const rejection = denied(ticket, response);
		if (rejection) return rejection;
		let f = resource(ticket.family);
		if (ticket.sequence < f.decided || ticket.sequence !== f.issued) return { kind: 'stale' };
		const proof = scopeProof(response, body, decode);
		if (!proof) return unavailable(ticket);
		if ((state.status === 'denied' || f.status === 'denied') && !ticket.recovery) return { kind: 'stale' };
		if (state.scope !== null && state.scope !== proof.scope) {
			if (ticket.sequence < latestProof) {
				unavailable(ticket);
				return { kind: 'stale' };
			}
			// Only a newer dispatched validated proof can change scope. The
			// first proof keeps initial concurrent same-scope reads usable.
			families.clear();
			f = resource(ticket.family);
			state = Object.freeze({ ...state, scope: proof.scope, status: 'authorized', epoch: state.epoch + 1 });
		}
		f.status = 'authorized';
		f.issued = ticket.sequence;
		f.decided = ticket.sequence;
		latestProof = Math.max(latestProof, ticket.sequence);
		publish({ status: 'authorized', scope: proof.scope });
		return { kind: 'authorized', value: proof.value };
	}
	function failRead(ticket: ReadTicket): Failure {
		if (!reads.delete(ticket) || !familyCurrent(ticket) || ticket.sequence !== resource(ticket.family).issued) return { kind: 'stale' };
		return unavailable(ticket);
	}
	function acquire(family: string): AccessLease | null {
		const f = families.get(family);
		if (state.status !== 'authorized' || !state.scope || f?.status !== 'authorized' || f.decided !== f.issued) return null;
		const lease = Object.freeze({ family, epoch: state.epoch, familyEpoch: f.epoch, sequence: f.decided, scope: state.scope });
		leases.add(lease);
		return lease;
	}
	function beginWrite(lease: AccessLease, path: string): WriteTicket | null {
		const url = endpoint(path);
		if (!url || !leases.has(lease) || !familyCurrent(lease) || state.scope !== lease.scope || state.status !== 'authorized') return null;
		const f = resource(lease.family);
		if (f.status !== 'authorized' || f.issued !== lease.sequence || f.decided !== lease.sequence) return null;
		const ticket = Object.freeze({ ...lease, url, sequence: ++sequence });
		writes.add(ticket);
		return ticket;
	}
	function unavailableWrite(ticket: WriteTicket): Failure {
		const f = resource(ticket.family);
		// Keep the authenticated dataset, but don't dispatch another write
		// using this old snapshot. A newer read may already have verified it.
		if (ticket.sequence >= f.issued) {
			if (f.status !== 'denied') f.status = 'unavailable';
			f.decided = ticket.sequence;
			publish();
		}
		return { kind: 'unavailable' };
	}
	function completeWrite<T>(ticket: WriteTicket, response: ResponseMetadata, body: unknown, decode: Decoder<T>): WriteResult<T> {
		if (!writes.delete(ticket) || !familyCurrent(ticket) || state.scope !== ticket.scope || state.status !== 'authorized')
			return { kind: 'stale' };
		if (!matching(ticket, response)) return unavailableWrite(ticket);
		const rejection = denied(ticket, response);
		if (rejection) return rejection;
		// A newer same-family read means this receipt is not a current view
		// result. The originating journal may still reconcile the exact ID.
		if (resource(ticket.family).issued > ticket.sequence) return { kind: 'stale' };
		// A mutation result is never proof of a new authenticated scope.
		if (response.status >= 200 && response.status < 300) {
			const proof = scopeProof(response, body, decode);
			if (proof?.scope !== ticket.scope) return unavailableWrite(ticket);
			completed.add(ticket);
			return { kind: 'current', value: proof.value, status: response.status };
		}
		if ((response.status === 409 || response.status === 404) && isJSON(response) && decodeBody(body, decode)) {
			unavailableWrite(ticket); // Revision/identity conflict needs fresh authoritative read.
			completed.add(ticket);
			return { kind: 'current', value: body, status: response.status };
		}
		return unavailableWrite(ticket);
	}
	function failWrite(ticket: WriteTicket): Failure {
		if (!writes.delete(ticket) || !familyCurrent(ticket) || state.scope !== ticket.scope || state.status !== 'authorized')
			return { kind: 'stale' };
		return unavailableWrite(ticket);
	}
	return {
		snapshot: () => state,
		subscribe(listener: () => void) {
			listeners.add(listener);
			return () => {
				listeners.delete(listener);
			};
		},
		resourceStatus: (family: string): FamilyStatus => (state.status === 'denied' ? 'denied' : (families.get(family)?.status ?? 'unknown')),
		// Recheck after further asynchronous work (e.g. refresh): this checks
		// authorization epoch, not data freshness or an editor's selected key.
		isCurrentScope: (ticket: WriteTicket) =>
			completed.has(ticket) && familyCurrent(ticket) && state.status === 'authorized' && state.scope === ticket.scope,
		beginRead,
		completeRead,
		failRead,
		acquire,
		beginWrite,
		completeWrite,
		failWrite,
	};
}
