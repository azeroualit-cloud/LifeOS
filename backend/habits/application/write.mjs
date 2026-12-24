import { civilDay } from '../../common/civil-date.mjs';
import { sha256 } from '../../common/hash.mjs';
import { requireSinglePrincipal, scopeQuery } from '../../common/legacy-scope.mjs';
import { habitDue } from '../domain/schedule.mjs';
import { routineDayQuery, routineFields, routineToken, rawRoutineField } from './read.mjs';
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
export async function writeHabit(db, principal, scope, input) {
	if (
		!input ||
		!uuid.test(input.requestId ?? '') ||
		!Number.isSafeInteger(input.id) ||
		input.id < 1 ||
		typeof input.checked !== 'boolean' ||
		typeof input.expectedToken !== 'string'
	)
		throw Error('Invalid habit command');
	const day = civilDay(input.day),
		id = input.id,
		requestId = input.requestId.toUpperCase(),
		fingerprint = await sha256(JSON.stringify([day, id, input.checked, input.expectedToken]));
	const receipt = db.prepare('SELECT fingerprint,result FROM os_habit_v2_receipts WHERE request_id=?').bind(requestId);
	const [owners, prior, rows] = await db.batch([db.prepare(scopeQuery), receipt, routineDayQuery(db, day, id)]);
	requireSinglePrincipal(scope, owners.results, principal);
	const previous = prior.results[0];
	if (previous) return previous.fingerprint === fingerprint ? JSON.parse(previous.result) : { status: 'conflict' };
	const r = rows.results[0];
	if (!r || (input.checked && !habitDue(r.schedule_json, day)) || (await routineToken(r, day)) !== input.expectedToken)
		return { status: 'stale' };
	const gate = crypto.randomUUID(),
		result = { status: 'applied', id },
		check =
			'(SELECT COUNT(*) FROM finance_catalog_revision)=1 AND EXISTS(SELECT 1 FROM finance_catalog_revision WHERE account_id=?) AND EXISTS(SELECT 1 FROM os_routines WHERE ' +
			routineFields.map((k) => k + ' IS ?').join(' AND ') +
			') AND (SELECT MAX(effective_day) FROM os_routine_versions WHERE routine_id=? AND effective_day<=?) IS ? AND (SELECT archive_day FROM os_routine_archive WHERE routine_id=?) IS ? AND ' +
			(r.effective_day === null
				? '1=1'
				: 'EXISTS(SELECT 1 FROM os_routine_versions WHERE routine_id=? AND effective_day=? AND title IS ? AND schedule_json IS ?)') +
			' AND ' +
			(r.checked_at === null
				? 'NOT EXISTS(SELECT 1 FROM os_routine_checks WHERE routine_id=? AND day=?)'
				: 'EXISTS(SELECT 1 FROM os_routine_checks WHERE routine_id=? AND day=? AND checked_at IS ?)');
	const checkArgs = [
			principal,
			...routineFields.map((k) => rawRoutineField(r, k) ?? null),
			id,
			day,
			r.effective_day,
			id,
			r.archive_day,
			...(r.effective_day === null ? [] : [id, r.effective_day, r.title, r.schedule_json]),
			id,
			day,
			...(r.checked_at === null ? [] : [r.checked_at]),
		],
		gateSql = 'EXISTS(SELECT 1 FROM os_habit_v2_receipts WHERE request_id=? AND gate=?)';
	const steps = [
		db
			.prepare('INSERT OR IGNORE INTO os_habit_v2_receipts(request_id,fingerprint,result,gate) SELECT ?,?,?,? WHERE ' + check)
			.bind(requestId, fingerprint, JSON.stringify(result), gate, ...checkArgs),
		input.checked
			? db.prepare('INSERT OR IGNORE INTO os_routine_checks(routine_id,day) SELECT ?,? WHERE ' + gateSql).bind(id, day, requestId, gate)
			: db.prepare('DELETE FROM os_routine_checks WHERE routine_id=? AND day=? AND ' + gateSql).bind(id, day, requestId, gate),
	];
	await db.batch(steps);
	const stored = await receipt.first();
	return stored ? (stored.fingerprint === fingerprint ? JSON.parse(stored.result) : { status: 'conflict' }) : { status: 'stale' };
}
