import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createAccessLease } from '../src/core/accessLease.ts';

const origin = 'https://lifeos.test',
	A = 'a'.repeat(64),
	B = 'b'.repeat(64);
const catalog = '/api/v2/finance/catalog',
	personal = '/api/v2/personal-events?month=2026-09',
	calendar = '/api/v2/activities?month=2026-09';
const dto = (scope) => ({ rows: [], ...(scope === undefined ? {} : { clientScope: scope }) });
const valid = (value) => !!value && Array.isArray(value.rows);
const receipt = (value) => !!value && value.status === 'applied';
function response(path, status = 200, scope, denial, extra = {}) {
	return {
		status,
		url: new URL(path, origin).href,
		redirected: false,
		headers: new Headers({
			'content-type': 'application/json',
			...(scope === undefined ? {} : { 'x-lifeos-verified-scope': scope }),
			...(denial === undefined ? {} : { 'x-lifeos-access-denial': denial }),
		}),
		...extra,
	};
}
function read(gate, family, path, scope = A, options) {
	const t = gate.beginRead(family, path, options);
	assert.ok(t);
	return gate.completeRead(t, response(path, 200, scope), dto(scope), valid);
}
test('only validated exact same-origin JSON metadata authorizes; missing/forged scope never authorizes', () => {
	const gate = createAccessLease(origin);
	assert.equal(gate.snapshot().status, 'unknown');
	assert.equal(gate.beginRead('finance', 'https://other.invalid/api/v2/finance/catalog'), null);
	assert.equal(gate.beginRead('finance', '/login'), null);
	const variants = [
		[response(catalog, 200), dto(A), valid],
		[response(catalog, 200, A), dto(B), valid],
		[response(catalog, 200, 'not-a-hash'), dto('not-a-hash'), valid],
		[response(catalog, 200, A, 'session'), dto(A), valid],
		[response(catalog, 200, A, undefined, { redirected: true }), dto(A), valid],
		[response(catalog, 200, A, undefined, { url: catalog }), dto(A), valid],
		[response('https://other.invalid/api/v2/finance/catalog', 200, A), dto(A), valid],
		[response(personal, 200, A), dto(A), valid],
		[
			response(catalog, 200, A, undefined, { headers: new Headers({ 'content-type': 'text/html', 'x-lifeos-verified-scope': A }) }),
			dto(A),
			valid,
		],
		[response(catalog, 200, A), { invalid: true }, valid],
		[
			response(catalog, 200, A),
			dto(A),
			() => {
				throw Error('bad decoder');
			},
		],
	];
	for (const [res, body, decode] of variants) {
		const t = gate.beginRead('finance', catalog);
		assert.equal(gate.completeRead(t, res, body, decode).kind, 'unavailable');
		assert.equal(gate.snapshot().status, 'unknown');
		assert.equal(gate.acquire('finance'), null);
	}
	const t = gate.beginRead('finance', catalog);
	const result = gate.completeRead(t, response(catalog, 200, A), dto(), valid); // read-only DTO may lack scope
	assert.equal(result.kind, 'authorized');
	assert.equal(gate.snapshot().scope, A);
	assert.equal(gate.acquire('finance').scope, A);
	assert.equal(gate.completeRead(t, response(catalog, 200, B), dto(B), valid).kind, 'stale');
});
test('concurrent initial proof ordering and changed-scope generation prevent late A from restoring A', () => {
	const gate = createAccessLease(origin);
	const older = gate.beginRead('finance', catalog),
		newer = gate.beginRead('calendar', calendar);
	assert.equal(gate.completeRead(newer, response(calendar, 200, B), dto(B), valid).kind, 'authorized');
	assert.equal(gate.completeRead(older, response(catalog, 200, A), dto(A), valid).kind, 'stale');
	assert.equal(gate.snapshot().scope, B);
	const gate2 = createAccessLease(origin);
	const a = gate2.beginRead('finance', catalog),
		b = gate2.beginRead('calendar', calendar),
		lateA = gate2.beginRead('personal', personal);
	assert.equal(gate2.completeRead(a, response(catalog, 200, A), dto(A), valid).kind, 'authorized');
	const oldLease = gate2.acquire('finance'),
		oldWrite = gate2.beginWrite(oldLease, catalog);
	assert.equal(gate2.completeRead(b, response(calendar, 200, B), dto(B), valid).kind, 'authorized');
	assert.equal(gate2.completeRead(lateA, response(personal, 200, A), dto(A), valid).kind, 'stale');
	assert.equal(gate2.snapshot().scope, B);
	assert.equal(gate2.beginWrite(oldLease, catalog), null);
	assert.equal(gate2.completeWrite(oldWrite, response(catalog, 200, A), { status: 'applied' }, receipt).kind, 'stale');
	assert.equal(gate2.acquire('finance'), null);
});
test('global denial revokes all leases, ordinary failures cannot recover, explicit fresh proof can', () => {
	const gate = createAccessLease(origin);
	read(gate, 'finance', catalog);
	read(gate, 'calendar', calendar);
	const lease = gate.acquire('finance'),
		old = gate.beginRead('calendar', calendar),
		denial = gate.beginRead('finance', catalog);
	assert.equal(gate.completeRead(denial, response(catalog, 403, undefined, 'session'), null, valid).kind, 'denied');
	assert.equal(gate.snapshot().status, 'denied');
	assert.equal(gate.snapshot().scope, null);
	assert.equal(gate.acquire('calendar'), null);
	assert.equal(gate.beginWrite(lease, catalog), null);
	assert.equal(gate.completeRead(old, response(calendar, 200, A), dto(A), valid).kind, 'stale');
	assert.equal(gate.beginRead('finance', catalog), null);
	const failed = gate.beginRead('finance', catalog, { recovery: true });
	assert.equal(gate.completeRead(failed, response(catalog, 503), null, valid).kind, 'unavailable');
	assert.equal(gate.snapshot().status, 'denied');
	assert.equal(read(gate, 'finance', catalog, A, { recovery: true }).kind, 'authorized');
	assert.equal(gate.snapshot().scope, A);
	assert.equal(gate.beginWrite(lease, catalog), null); // same dataset is NOT same session epoch
});
test('resource denial is family-wide across keys; independent calendar remains usable; unknown 401/403 never infer global', () => {
	const gate = createAccessLease(origin);
	read(gate, 'calendar', calendar);
	read(gate, 'personal', personal);
	const stale = gate.beginRead('personal', '/api/v2/personal-events?month=2026-08');
	const t = gate.beginRead('personal', personal);
	assert.equal(gate.completeRead(t, response(personal, 403, undefined, 'resource'), null, valid).kind, 'denied');
	assert.equal(gate.snapshot().status, 'authorized');
	assert.ok(gate.acquire('calendar'));
	assert.equal(gate.beginRead('personal', '/api/v2/personal-events?month=2026-10'), null);
	assert.equal(gate.completeRead(stale, response('/api/v2/personal-events?month=2026-08', 200, A), dto(A), valid).kind, 'stale');
	for (const status of [401, 403]) {
		const retry = gate.beginRead('personal', personal, { recovery: true });
		assert.equal(gate.completeRead(retry, response(personal, status), null, valid).kind, 'denied');
		assert.equal(gate.snapshot().scope, A);
		assert.ok(gate.acquire('calendar'));
	}
	assert.equal(read(gate, 'personal', personal, A, { recovery: true }).kind, 'authorized');
	assert.ok(gate.acquire('personal'));
});
test('transient failure suspends only affected family; old write is not dispatched and no mutation may authorize another scope', () => {
	const gate = createAccessLease(origin);
	read(gate, 'finance', catalog);
	read(gate, 'calendar', calendar);
	const lease = gate.acquire('finance'),
		t = gate.beginRead('finance', catalog);
	assert.equal(gate.beginWrite(lease, catalog), null);
	assert.equal(gate.completeRead(t, response(catalog, 503), null, valid).kind, 'unavailable');
	assert.equal(gate.snapshot().scope, A);
	assert.ok(gate.acquire('calendar'));
	assert.equal(gate.acquire('finance'), null);
	read(gate, 'finance', catalog);
	const write = gate.beginWrite(gate.acquire('finance'), catalog);
	assert.ok(write);
	assert.equal(gate.completeWrite(write, response(catalog, 200, B), { status: 'applied' }, receipt).kind, 'unavailable');
	assert.equal(gate.snapshot().scope, A);
	assert.equal(gate.acquire('finance'), null);
	assert.equal(gate.completeWrite(write, response(catalog, 200, A), { status: 'applied' }, receipt).kind, 'stale');
	read(gate, 'finance', catalog);
	const exact = gate.beginWrite(gate.acquire('finance'), catalog);
	assert.equal(gate.completeWrite(exact, response(catalog, 200, A), { status: 'applied' }, receipt).kind, 'current');
	const denied = gate.beginWrite(gate.acquire('finance'), catalog);
	assert.equal(gate.completeWrite(denied, response(catalog, 401, undefined, 'session'), null, receipt).kind, 'denied');
	assert.equal(gate.snapshot().status, 'denied');
});
test('same-family later decisions win, unrelated concurrent same-scope reads can both authorize, leases are not forgeable', () => {
	const gate = createAccessLease(origin);
	const first = gate.beginRead('finance', catalog),
		other = gate.beginRead('calendar', calendar);
	assert.equal(gate.completeRead(other, response(calendar, 200, A), dto(A), valid).kind, 'authorized');
	assert.equal(gate.completeRead(first, response(catalog, 200, A), dto(A), valid).kind, 'authorized');
	const older = gate.beginRead('finance', catalog),
		newer = gate.beginRead('finance', catalog);
	assert.equal(gate.completeRead(newer, response(catalog, 200, A), dto(A), valid).kind, 'authorized');
	assert.equal(gate.completeRead(older, response(catalog, 403, undefined, 'resource'), null, valid).kind, 'stale');
	assert.equal(gate.beginWrite({ ...gate.acquire('finance') }, catalog), null);
	assert.equal(gate.beginWrite(gate.acquire('finance'), 'https://other.invalid/api/v2/finance/catalog'), null);
});

test('network failures suspend shared family without revoking session; subscribed snapshots are stable and never contain payloads', () => {
	const gate = createAccessLease(origin);
	const before = gate.snapshot();
	assert.equal(gate.snapshot(), before);
	let observed = 0;
	const unsub = gate.subscribe(() => observed++);
	read(gate, 'finance', catalog);
	const lease = gate.acquire('finance'),
		pending = gate.beginRead('finance', catalog);
	assert.equal(gate.failRead(pending).kind, 'unavailable');
	assert.equal(gate.snapshot().scope, A);
	assert.equal(gate.resourceStatus('finance'), 'unavailable');
	assert.equal(gate.beginWrite(lease, catalog), null);
	read(gate, 'finance', catalog);
	const write = gate.beginWrite(gate.acquire('finance'), catalog);
	assert.equal(gate.failWrite(write).kind, 'unavailable');
	assert.equal(gate.acquire('finance'), null);
	assert.equal(gate.failWrite(write).kind, 'stale');
	assert.equal(gate.snapshot().status, 'authorized');
	assert.deepEqual(Object.keys(gate.snapshot()).sort(), ['epoch', 'revision', 'scope', 'status']);
	assert.ok(observed >= 4);
	unsub();
	const count = observed;
	read(gate, 'finance', catalog);
	assert.equal(observed, count);
});

test('old same-family write cannot update newer read; conflict receipt remains explicit and requires revalidation', () => {
	const gate = createAccessLease(origin);
	read(gate, 'finance', catalog);
	const old = gate.beginWrite(gate.acquire('finance'), catalog);
	read(gate, 'finance', catalog);
	assert.equal(gate.completeWrite(old, response(catalog, 200, A), { status: 'applied' }, receipt).kind, 'stale');
	assert.equal(gate.isCurrentScope(old), false);
	const change = gate.beginWrite(gate.acquire('finance'), catalog);
	const result = gate.completeWrite(change, response(catalog, 409), { status: 'stale' }, (v) => v?.status === 'stale');
	assert.deepEqual(result, { kind: 'current', value: { status: 'stale' }, status: 409 });
	assert.equal(gate.acquire('finance'), null);
	assert.equal(gate.isCurrentScope(change), true);
	read(gate, 'finance', catalog);
	assert.equal(gate.isCurrentScope(change), true);
	read(gate, 'calendar', calendar, B);
	assert.equal(gate.isCurrentScope(change), false);
});
