import { civilDay } from '../../common/civil-date.mjs';
import { scopeQuery, requireSinglePrincipal } from '../../common/legacy-scope.mjs';
import { shiftKinds, shiftToken } from '../domain/calendar-token.mjs';
import { validCommandId, receiptQuery, calendarSignature, checkReceipt, calendarCommit } from './calendar-commit.mjs';
const readShift = (db, day) => db.prepare('SELECT * FROM os_shifts WHERE day=?').bind(day);
export async function writeShift(db, principal, scope, input) {
	if (!input || !validCommandId(input.requestId) || !shiftKinds.includes(input.kind) || !/^[a-f0-9]{64}$/.test(input.expectedToken ?? ''))
		throw Error('Invalid activity shift');
	const day = civilDay(input.day),
		kind = input.kind,
		id = 'v2-shift:' + input.requestId,
		fp = await calendarSignature([day, kind, input.expectedToken]);
	const [owners, prior, rows] = await db.batch([db.prepare(scopeQuery), receiptQuery(db, id), readShift(db, day)]);
	requireSinglePrincipal(scope, owners.results, principal);
	if (prior.results[0]) return checkReceipt(prior.results[0], fp);
	const row = rows.results[0];
	if ((await shiftToken(day, row)) !== input.expectedToken) return { status: 'stale' };
	const predicate = row
		? 'EXISTS(SELECT 1 FROM os_shifts WHERE day=? AND kind IS ? AND updated_at IS ?)'
		: 'NOT EXISTS(SELECT 1 FROM os_shifts WHERE day=?)';
	return calendarCommit(db, principal, id, fp, predicate, row ? [day, row.kind, row.updated_at] : [day], (guard, rid, token) =>
		kind === 'erase'
			? db.prepare('DELETE FROM os_shifts WHERE day=? AND ' + guard).bind(day, rid, token)
			: db
					.prepare(
						"INSERT INTO os_shifts(day,kind,updated_at) SELECT ?,?,strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE " +
							guard +
							' ON CONFLICT(day) DO UPDATE SET kind=excluded.kind,updated_at=excluded.updated_at',
					)
					.bind(day, kind, rid, token),
	);
}
export async function legacyShift(db, principal, scope, input) {
	const day = civilDay(input?.day);
	if (!shiftKinds.includes(input.kind)) throw Error('Invalid activity shift');
	const [owners, rows] = await db.batch([db.prepare(scopeQuery), readShift(db, day)]);
	requireSinglePrincipal(scope, owners.results, principal);
	const row = rows.results[0];
	if ((row?.kind ?? 'erase') === input.kind) return true;
	const result = await writeShift(db, principal, scope, {
		...input,
		requestId: crypto.randomUUID(),
		expectedToken: await shiftToken(day, row),
	});
	if (result.status !== 'applied') throw Error('Stale shift');
	return true;
}
