import { requireSinglePrincipal, scopeQuery } from '../../common/legacy-scope.mjs';
import { civilDay } from '../../common/civil-date.mjs';
import { eventColumns } from '../domain/calendar-token.mjs';
import { expandEvents } from '../domain/recurrence.mjs';
import { seriesStates, seriesToken } from '../domain/series-token.mjs';
import { validCommandId, receiptQuery, checkReceipt, calendarCommit, calendarSignature } from './calendar-commit.mjs';
const plus = (day, n) => new Date(Date.parse(day + 'T12:00:00Z') + n * 86400000).toISOString().slice(0, 10);
const select = 'SELECT e.*,r.frequency,r.until_day FROM os_events e LEFT JOIN os_event_repeat r ON r.event_id=e.id WHERE e.id=?';
const text = (v, max, required = false) => {
	if (v == null && !required) return '';
	if (typeof v !== 'string' || v.length > max || (required && !v.trim())) throw Error('Invalid activity text');
	return v.trim();
};
const clock = (v) => {
	if (v == null || v === '') return null;
	if (typeof v !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(v)) throw Error('Invalid activity clock');
	return v;
};
const optionalDay = (v) => (v == null || v === '' ? null : civilDay(v));
async function snapshot(db, principal, scope, id) {
	const [owners, events, identities, states, deleted] = await db.batch([
		db.prepare(scopeQuery),
		db.prepare(select).bind(id),
		db.prepare("SELECT * FROM os_activity_identity WHERE kind='event' AND source_id=?").bind(id),
		db.prepare('SELECT day,status,updated_at FROM os_event_occurrences WHERE event_id=? ORDER BY day LIMIT 50001').bind(id),
		db.prepare("SELECT * FROM os_activity_tombstones WHERE kind='event' AND source_id=?").bind(id),
	]);
	requireSinglePrincipal(scope, owners.results, principal);
	if (states.results.length > 50000) throw Error('Activity series capacity');
	return { row: events.results[0], identity: identities.results[0], states: states.results, deleted: deleted.results[0] };
}
function predicate(row, identity, states) {
	const check =
		'EXISTS(SELECT 1 FROM os_events e LEFT JOIN os_event_repeat r ON r.event_id=e.id WHERE e.id=? AND ' +
		eventColumns.map((k) => 'e.' + k + ' IS ?').join(' AND ') +
		' AND r.frequency IS ? AND r.until_day IS ?) AND ' +
		(identity
			? 'EXISTS(SELECT 1 FROM os_activity_identity WHERE uid=? AND kind=? AND source_id=? AND metadata IS ?)'
			: "NOT EXISTS(SELECT 1 FROM os_activity_identity WHERE kind='event' AND source_id=?)") +
		" AND (SELECT COUNT(*) FROM os_event_occurrences WHERE event_id=?)=? AND NOT EXISTS(SELECT 1 FROM json_each(?) j LEFT JOIN os_event_occurrences o ON o.event_id=? AND o.day=json_extract(j.value,'$.day') WHERE o.day IS NULL OR o.status IS NOT json_extract(j.value,'$.status') OR o.updated_at IS NOT json_extract(j.value,'$.updated_at'))";
	const args = [
		row.id,
		...eventColumns.map((k) => row[k] ?? null),
		row.frequency ?? null,
		row.until_day ?? null,
		...(identity ? [identity.uid, identity.kind, identity.source_id, identity.metadata] : [row.id]),
		row.id,
		states.length,
		JSON.stringify(seriesStates(states)),
		row.id,
	];
	return { check, args };
}
function change(input, previous) {
	const day = civilDay(input.day),
		start = clock(input.startTime),
		end = clock(input.endTime),
		frequency = input.frequency ?? 'none',
		until = optionalDay(input.untilDay),
		due = Object.hasOwn(input, 'dueDate') ? optionalDay(input.dueDate) : (previous.due_date ?? null),
		category = input.category ?? previous.list_kind ?? 'action';
	if (
		(end && (!start || end < start)) ||
		(until && until < day) ||
		(due && due < day) ||
		!['none', 'weekly', 'monthly', 'yearly'].includes(frequency) ||
		typeof category !== 'string' ||
		!category
	)
		throw Error('Invalid activity series period');
	return {
		day,
		start,
		end,
		frequency,
		until,
		due,
		category,
		title: text(input.title, 160, true),
		notes: text(input.notes, 1000),
		location: text(input.location, 160),
	};
}
export async function writeSeries(db, principal, scope, input) {
	if (
		!input ||
		!['event_edit', 'event_split', 'event_delete'].includes(input.type) ||
		!validCommandId(input.requestId) ||
		!Number.isSafeInteger(input.sourceId) ||
		input.sourceId < 1 ||
		typeof input.uid !== 'string' ||
		typeof input.expectedToken !== 'string'
	)
		throw Error('Invalid activity series command');
	const id = input.sourceId,
		rid = 'series:' + input.requestId,
		fp = await calendarSignature(input),
		{ row, identity, states } = await snapshot(db, principal, scope, id),
		prior = await receiptQuery(db, rid).first();
	if (prior) return checkReceipt(prior, fp);
	if (!row || input.uid !== (identity?.uid ?? 'event:' + id) || input.expectedToken !== (await seriesToken(row, identity, states)))
		return { status: 'stale' };
	const { check, args } = predicate(row, identity, states);
	if (input.type === 'event_delete')
		return calendarCommit(db, principal, rid, fp, check, args, (guard, r, g) => [
			db.prepare("INSERT INTO os_activity_tombstones(uid,kind,source_id) SELECT ?,'event',? WHERE " + guard).bind(input.uid, id, r, g),
			db.prepare('DELETE FROM os_event_occurrences WHERE event_id=? AND ' + guard).bind(id, r, g),
			db.prepare('DELETE FROM os_event_repeat WHERE event_id=? AND ' + guard).bind(id, r, g),
			db.prepare("DELETE FROM os_activity_identity WHERE kind='event' AND source_id=? AND " + guard).bind(id, r, g),
			db.prepare('DELETE FROM os_events WHERE id=? AND ' + guard).bind(id, r, g),
		]);
	const previous = identity ? JSON.parse(identity.metadata) : {},
		v = change(input, previous),
		metadata = (uid) => JSON.stringify({ ...previous, uid, list_kind: v.category, due_date: v.due, location: v.location });
	const categoryCheck = check + ' AND EXISTS(SELECT 1 FROM os_categories WHERE key=?)',
		categoryArgs = [...args, v.category];
	if (input.type === 'event_edit') {
		if (
			states.length &&
			(row.day !== v.day || (row.frequency ?? 'none') !== v.frequency || (v.until && states.some((s) => s.day > v.until)))
		)
			throw Error('Invalid activity series with exceptions');
		return calendarCommit(db, principal, rid, fp, categoryCheck, categoryArgs, (guard, r, g) => [
			db
				.prepare(
					'UPDATE os_events SET title=?,day=?,start_time=?,end_time=?,location=?,notes=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND ' +
						guard,
				)
				.bind(v.title, v.day, v.start, v.end, v.location, v.notes, id, r, g),
			db
				.prepare(
					'INSERT INTO os_event_repeat(event_id,frequency,until_day) SELECT ?,?,? WHERE ' +
						guard +
						' ON CONFLICT(event_id) DO UPDATE SET frequency=excluded.frequency,until_day=excluded.until_day',
				)
				.bind(id, v.frequency, v.until, r, g),
			db
				.prepare(
					"INSERT INTO os_activity_identity(uid,kind,source_id,metadata) SELECT ?,'event',?,? WHERE " +
						guard +
						' ON CONFLICT(uid) DO UPDATE SET metadata=excluded.metadata',
				)
				.bind(input.uid, id, metadata(input.uid), r, g),
		]);
	}
	const from = civilDay(input.from);
	if (!['weekly', 'monthly', 'yearly'].includes(row.frequency)) throw Error('Invalid activity recurrence');
	const instances = expandEvents([row], row.day, plus(from, 1));
	if (!instances.some((e) => e.day === from) || states.some((s) => s.day >= from))
		throw Error('Invalid activity split or future exceptions');
	const previousDay = instances.filter((e) => e.day < from).at(-1)?.day;
	if (previousDay && v.day <= previousDay) throw Error('Invalid activity split date');
	const child = 'split:' + input.requestId;
	return calendarCommit(
		db,
		principal,
		rid,
		fp,
		categoryCheck +
			' AND NOT EXISTS(SELECT 1 FROM os_activity_identity WHERE uid=?) AND NOT EXISTS(SELECT 1 FROM os_activity_tombstones WHERE uid=?)',
		[...categoryArgs, child, child],
		(guard, r, g) => [
			db.prepare('UPDATE os_event_repeat SET until_day=? WHERE event_id=? AND ' + guard).bind(plus(from, -1), id, r, g),
			db
				.prepare('INSERT INTO os_events(title,day,start_time,end_time,location,notes) SELECT ?,?,?,?,?,? WHERE ' + guard)
				.bind(v.title, v.day, v.start, v.end, v.location, v.notes, r, g),
			db
				.prepare('INSERT INTO os_event_repeat(event_id,frequency,until_day) SELECT last_insert_rowid(),?,? WHERE ' + guard)
				.bind(v.frequency, v.until, r, g),
			db
				.prepare("INSERT INTO os_activity_identity(uid,kind,source_id,metadata) SELECT ?,'event',last_insert_rowid(),? WHERE " + guard)
				.bind(child, metadata(child), r, g),
		],
	);
}
export async function legacySeriesDelete(db, principal, scope, id, expectedToken, requestId) {
	if (!Number.isSafeInteger(id) || id < 1) throw Error('Invalid activity identity');
	const { row, identity, deleted } = await snapshot(db, principal, scope, id);
	if (deleted && !row) return true;
	if (!row || !validCommandId(requestId) || typeof expectedToken !== 'string') throw Error('Series delete needs current revision');
	const r = await writeSeries(db, principal, scope, {
		type: 'event_delete',
		sourceId: id,
		uid: identity?.uid ?? 'event:' + id,
		requestId,
		expectedToken,
	});
	if (r.status !== 'applied') throw Error('Stale series');
	return true;
}
export async function legacySeriesSplit(db, principal, scope, input) {
	if (!input || !validCommandId(input.requestId) || typeof input.expectedToken !== 'string')
		throw Error('Series split needs current revision');
	const id = Number(input.id),
		{ row, identity } = await snapshot(db, principal, scope, id);
	if (!row) throw Error('Invalid activity series');
	const r = await writeSeries(db, principal, scope, {
		type: 'event_split',
		sourceId: id,
		uid: identity?.uid ?? 'event:' + id,
		requestId: input.requestId,
		expectedToken: input.expectedToken,
		from: input.split_from,
		day: input.day,
		title: input.title,
		notes: input.notes,
		location: input.location,
		category: input.list_kind,
		...(Object.hasOwn(input, 'due_date') ? { dueDate: input.due_date } : {}),
		startTime: input.start_time,
		endTime: input.end_time,
		frequency: input.frequency,
		untilDay: input.until_day,
	});
	if (r.status !== 'applied') throw Error('Stale series');
	return true;
}
