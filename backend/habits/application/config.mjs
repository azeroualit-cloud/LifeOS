import { sha256 } from '../../common/hash.mjs';
import { requireSinglePrincipal, scopeQuery } from '../../common/legacy-scope.mjs';
import { habitSchedule } from '../domain/schedule.mjs';
import { activeHabitDay, addHabitDays } from '../domain/day.mjs';
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const select =
	'SELECT r.*,a.archive_day,(SELECT MAX(effective_day) FROM os_routine_versions WHERE routine_id=r.id) AS latest_day FROM os_routines r LEFT JOIN os_routine_archive a ON a.routine_id=r.id';
const fields = ['id', 'title', 'position', 'created_at', 'schedule_json', 'archive_day', 'latest_day'];
export const configToken = (r) => sha256(JSON.stringify(fields.map((k) => r[k] ?? null)));
export async function routineCatalog(db, principal, scope) {
	const [owners, rows] = await db.batch([db.prepare(scopeQuery), db.prepare(select + ' ORDER BY r.position,r.id LIMIT 1001')]);
	requireSinglePrincipal(scope, owners.results, principal);
	if (rows.results.length > 1000) throw Error('Routine capacity');
	return {
		routines: await Promise.all(
			rows.results.map(async (r) => ({
				id: r.id,
				title: r.title,
				schedule: habitSchedule(r.schedule_json),
				archiveDay: r.archive_day ?? null,
				effectiveDay: r.latest_day ?? null,
				configToken: await configToken(r),
			})),
		),
	};
}
const receipt = (db, id) => db.prepare('SELECT fingerprint,result FROM os_routine_config_receipts WHERE request_id=?').bind(id);
export async function writeRoutineConfig(db, principal, scope, input) {
	if (!input || !uuid.test(input.requestId ?? '') || !['routine_create', 'routine_edit', 'routine_archive'].includes(input.type))
		throw Error('Invalid habit config');
	const creating = input.type === 'routine_create',
		archiving = input.type === 'routine_archive';
	if (!creating && (!Number.isSafeInteger(input.id) || input.id < 1 || typeof input.expectedToken !== 'string'))
		throw Error('Invalid habit config identity');
	const [owners, prior, rows] = await db.batch([
		db.prepare(scopeQuery),
		receipt(db, input.requestId.toUpperCase()),
		db.prepare(select + ' WHERE r.id=?').bind(input.id ?? 0),
	]);
	requireSinglePrincipal(scope, owners.results, principal);
	const fp = await sha256(JSON.stringify({ ...input, requestId: input.requestId.toUpperCase() })),
		previous = prior.results[0];
	if (previous) return previous.fingerprint === fp ? JSON.parse(previous.result) : { status: 'conflict' };
	const old = rows.results[0];
	if (!creating && (!old || old.archive_day || input.expectedToken !== (await configToken(old)))) return { status: 'stale' };
	let title = '',
		schedule = null;
	if (!archiving) {
		if (
			typeof input.title !== 'string' ||
			!input.title.trim() ||
			input.title.trim().length > 100 ||
			!input.schedule ||
			typeof input.schedule !== 'object'
		)
			throw Error('Invalid habit config title');
		title = input.title.trim();
		schedule = JSON.stringify(habitSchedule(JSON.stringify(input.schedule)));
	}
	const day = await activeHabitDay(db),
		effective = creating ? day : addHabitDays(day, 1),
		rid = input.requestId.toUpperCase(),
		gate = crypto.randomUUID(),
		guard = 'EXISTS(SELECT 1 FROM os_routine_config_receipts WHERE request_id=? AND gate=?)';
	const check = creating
		? '(SELECT COUNT(*) FROM os_routines)<1000'
		: 'EXISTS(SELECT 1 FROM os_routines r WHERE r.id=? AND r.title IS ? AND r.position IS ? AND r.created_at IS ? AND r.schedule_json IS ?) AND NOT EXISTS(SELECT 1 FROM os_routine_archive WHERE routine_id=?) AND (SELECT MAX(effective_day) FROM os_routine_versions WHERE routine_id=?) IS ?';
	const args = creating ? [] : [old.id, old.title, old.position, old.created_at, old.schedule_json, old.id, old.id, old.latest_day];
	const steps = [
		db
			.prepare(
				'INSERT OR IGNORE INTO os_routine_config_receipts(request_id,fingerprint,result,gate) SELECT ?,?,?,? WHERE (SELECT COUNT(*) FROM finance_catalog_revision)=1 AND EXISTS(SELECT 1 FROM finance_catalog_revision WHERE account_id=?) AND ' +
					check,
			)
			.bind(
				rid,
				fp,
				JSON.stringify({ status: 'applied', ...(creating ? {} : { id: old.id }), effectiveDay: effective }),
				gate,
				principal,
				...args,
			),
	];
	if (creating) {
		steps.push(
			db
				.prepare(
					'INSERT INTO os_routines(title,position,schedule_json) SELECT ?,(SELECT COALESCE(MAX(position),-1)+1 FROM os_routines),? WHERE ' +
						guard,
				)
				.bind(title, schedule, rid, gate),
			db
				.prepare("UPDATE os_routine_config_receipts SET result=json_set(result,'$.id',last_insert_rowid()) WHERE request_id=? AND gate=?")
				.bind(rid, gate),
			db
				.prepare(
					"INSERT INTO os_routine_versions(routine_id,effective_day,title,schedule_json) SELECT json_extract(result,'$.id'),?,?,? FROM os_routine_config_receipts WHERE request_id=? AND gate=?",
				)
				.bind(effective, title, schedule, rid, gate),
		);
	} else if (archiving)
		steps.push(
			db.prepare('INSERT INTO os_routine_archive(routine_id,archive_day) SELECT ?,? WHERE ' + guard).bind(old.id, effective, rid, gate),
		);
	else {
		steps.push(
			db
				.prepare(
					"INSERT INTO os_routine_versions(routine_id,effective_day,title,schedule_json) SELECT ?,'2000-01-01',?,? WHERE " +
						guard +
						' AND NOT EXISTS(SELECT 1 FROM os_routine_versions WHERE routine_id=?)',
				)
				.bind(old.id, old.title, old.schedule_json, rid, gate, old.id),
			db.prepare('UPDATE os_routines SET title=?,schedule_json=? WHERE id=? AND ' + guard).bind(title, schedule, old.id, rid, gate),
			db
				.prepare(
					'INSERT INTO os_routine_versions(routine_id,effective_day,title,schedule_json) SELECT ?,?,?,? WHERE ' +
						guard +
						' ON CONFLICT(routine_id,effective_day) DO UPDATE SET title=excluded.title,schedule_json=excluded.schedule_json',
				)
				.bind(old.id, effective, title, schedule, rid, gate),
		);
	}
	await db.batch(steps);
	const stored = await receipt(db, rid).first();
	return stored ? (stored.fingerprint === fp ? JSON.parse(stored.result) : { status: 'conflict' }) : { status: 'stale' };
}
export async function legacyRoutineSave(db, principal, scope, input) {
	if (!input || !uuid.test(input.requestId ?? '')) throw Error('Routine write needs request identity');
	const type = input.id > 0 ? 'routine_edit' : 'routine_create';
	const r = await writeRoutineConfig(db, principal, scope, { ...input, type });
	if (r.status !== 'applied') throw Error('Stale routine config');
	return true;
}
export async function legacyRoutineDelete(db, principal, scope, id, expectedToken, requestId) {
	if (!uuid.test(requestId ?? '') || typeof expectedToken !== 'string') throw Error('Routine archive needs current revision');
	const r = await writeRoutineConfig(db, principal, scope, { type: 'routine_archive', id, expectedToken, requestId });
	if (r.status !== 'applied') throw Error('Stale routine config');
	return true;
}
