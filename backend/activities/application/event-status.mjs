import { civilDay } from '../../common/civil-date.mjs';
import { scopeQuery, requireSinglePrincipal } from '../../common/legacy-scope.mjs';
import { expandEvents } from '../domain/recurrence.mjs';
import { eventColumns, eventToken } from '../domain/calendar-token.mjs';
import { validCommandId, receiptQuery, calendarSignature, checkReceipt, calendarCommit } from './calendar-commit.mjs';
const statuses = ['open', 'done', 'skipped'];
const reads = (db, id, day) => [
	db.prepare('SELECT e.*,r.frequency,r.until_day FROM os_events e LEFT JOIN os_event_repeat r ON r.event_id=e.id WHERE e.id=?').bind(id),
	db.prepare('SELECT * FROM os_event_occurrences WHERE event_id=? AND day=?').bind(id, day),
	db.prepare("SELECT * FROM os_activity_identity WHERE kind='event' AND source_id=?").bind(id),
];
const validDate = (row, day) =>
	row && expandEvents([row], day, new Date(Date.parse(day + 'T12:00:00Z') + 86400000).toISOString().slice(0, 10)).length === 1;
export async function writeEventStatus(db, principal, scope, input) {
	if (
		!input ||
		!validCommandId(input.requestId) ||
		!Number.isSafeInteger(input.sourceId) ||
		input.sourceId < 1 ||
		!statuses.includes(input.status) ||
		!/^[a-f0-9]{64}$/.test(input.expectedToken ?? '')
	)
		throw Error('Invalid activity occurrence');
	const day = civilDay(input.day),
		id = input.sourceId,
		rid = 'v2-occurrence:' + input.requestId,
		fp = await calendarSignature([id, day, input.status, input.expectedToken]);
	const [owners, prior, events, states, identities] = await db.batch([
		db.prepare(scopeQuery),
		receiptQuery(db, rid),
		...reads(db, id, day),
	]);
	requireSinglePrincipal(scope, owners.results, principal);
	if (prior.results[0]) return checkReceipt(prior.results[0], fp);
	const e = events.results[0],
		o = states.results[0],
		identity = identities.results[0];
	if (!validDate(e, day) || (await eventToken(e, o, identity)) !== input.expectedToken) return { status: 'stale' };
	const predicate =
		'EXISTS(SELECT 1 FROM os_events e LEFT JOIN os_event_repeat r ON r.event_id=e.id WHERE e.id=? AND ' +
		eventColumns.map((k) => 'e.' + k + ' IS ?').join(' AND ') +
		' AND r.frequency IS ? AND r.until_day IS ?) AND ' +
		(o
			? 'EXISTS(SELECT 1 FROM os_event_occurrences WHERE event_id=? AND day=? AND status IS ? AND updated_at IS ?)'
			: 'NOT EXISTS(SELECT 1 FROM os_event_occurrences WHERE event_id=? AND day=?)') +
		' AND ' +
		(identity
			? 'EXISTS(SELECT 1 FROM os_activity_identity WHERE uid=? AND kind=? AND source_id=? AND metadata IS ?)'
			: "NOT EXISTS(SELECT 1 FROM os_activity_identity WHERE kind='event' AND source_id=?)");
	const values = [
		id,
		...eventColumns.map((k) => e[k] ?? null),
		e.frequency ?? null,
		e.until_day ?? null,
		id,
		day,
		...(o ? [o.status, o.updated_at] : []),
		...(identity ? [identity.uid, identity.kind, identity.source_id, identity.metadata] : [id]),
	];
	return calendarCommit(db, principal, rid, fp, predicate, values, (guard, requestId, token) =>
		input.status === 'open'
			? db.prepare('DELETE FROM os_event_occurrences WHERE event_id=? AND day=? AND ' + guard).bind(id, day, requestId, token)
			: db
					.prepare(
						"INSERT INTO os_event_occurrences(event_id,day,status,updated_at) SELECT ?,?,?,strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE " +
							guard +
							' ON CONFLICT(event_id,day) DO UPDATE SET status=excluded.status,updated_at=excluded.updated_at',
					)
					.bind(id, day, input.status, requestId, token),
	);
}
export async function legacyEventStatus(db, principal, scope, input) {
	const id = Number(input?.id),
		day = civilDay(input?.day);
	if (!Number.isSafeInteger(id) || id < 1 || !statuses.includes(input.status)) throw Error('Invalid activity occurrence');
	const [owners, events, states, identities] = await db.batch([db.prepare(scopeQuery), ...reads(db, id, day)]);
	requireSinglePrincipal(scope, owners.results, principal);
	const e = events.results[0],
		o = states.results[0];
	if (!validDate(e, day)) throw Error('Invalid activity occurrence');
	if ((o?.status ?? 'open') === input.status) return true;
	const result = await writeEventStatus(db, principal, scope, {
		requestId: crypto.randomUUID(),
		sourceId: id,
		day,
		status: input.status,
		expectedToken: await eventToken(e, o, identities.results[0]),
	});
	if (result.status !== 'applied') throw Error('Stale event occurrence');
	return true;
}
