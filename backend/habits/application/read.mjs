import { civilDay } from '../../common/civil-date.mjs';
import { sha256 } from '../../common/hash.mjs';
import { requireSinglePrincipal, scopeQuery } from '../../common/legacy-scope.mjs';
import { habitDue, habitSchedule } from '../domain/schedule.mjs';
export const routineFields = ['id', 'title', 'position', 'created_at', 'schedule_json'];
export const rawRoutineField = (r, k) => (k === 'title' ? r.raw_title : k === 'schedule_json' ? r.raw_schedule_json : r[k]);
export const routineToken = (r, day) =>
	sha256(
		JSON.stringify([
			day,
			...routineFields.map((k) => r[k] ?? null),
			r.raw_title,
			r.raw_schedule_json,
			r.effective_day,
			r.archive_day,
			r.checked_at ?? null,
		]),
	);
export const routineSelect = `SELECT r.id,COALESCE(v.title,r.title) AS title,r.position,r.created_at,CASE WHEN v.effective_day IS NULL THEN r.schedule_json ELSE v.schedule_json END AS schedule_json,r.title AS raw_title,r.schedule_json AS raw_schedule_json,v.effective_day,a.archive_day,(SELECT MAX(effective_day) FROM os_routine_versions WHERE routine_id=r.id) AS latest_day,c.checked_at FROM os_routines r LEFT JOIN os_routine_checks c ON c.routine_id=r.id AND c.day=?1 LEFT JOIN os_routine_versions v ON v.routine_id=r.id AND v.effective_day=(SELECT MAX(effective_day) FROM os_routine_versions WHERE routine_id=r.id AND effective_day<=?1) LEFT JOIN os_routine_archive a ON a.routine_id=r.id WHERE (v.effective_day IS NOT NULL OR NOT EXISTS(SELECT 1 FROM os_routine_versions WHERE routine_id=r.id)) AND (a.archive_day IS NULL OR a.archive_day>?1)`;
export const routineDayQuery = (db, day, id) =>
	id === undefined
		? db.prepare(routineSelect + ' ORDER BY r.position,r.id').bind(day)
		: db.prepare(routineSelect + ' AND r.id=?').bind(day, id);
export async function readHabits(db, principal, scope, rawDay) {
	const day = civilDay(rawDay),
		[owners, rows] = await db.batch([db.prepare(scopeQuery), routineDayQuery(db, day)]);
	requireSinglePrincipal(scope, owners.results, principal);
	const routines = await Promise.all(
		rows.results
			.filter((r) => habitDue(r.schedule_json, day))
			.map(async (r) => ({
				id: r.id,
				title: r.title,
				schedule: habitSchedule(r.schedule_json),
				checked: r.checked_at !== null,
				token: await routineToken(r, day),
			})),
	);
	return { day, routines, total: routines.length, done: routines.filter((r) => r.checked).length };
}
