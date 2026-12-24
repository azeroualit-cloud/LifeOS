import { civilDay } from '../../common/civil-date.mjs';
import { sha256 } from '../../common/hash.mjs';
import { requireSinglePrincipal, scopeQuery } from '../../common/legacy-scope.mjs';
import { habitDue, habitSchedule } from '../domain/schedule.mjs';
export const routineFields = ['id', 'title', 'position', 'created_at', 'schedule_json'];
export const routineToken = (r, day) => sha256(JSON.stringify([day, ...routineFields.map((k) => r[k] ?? null), r.checked_at ?? null]));
export const routineSelect = 'SELECT r.*,c.checked_at FROM os_routines r LEFT JOIN os_routine_checks c ON c.routine_id=r.id AND c.day=?';
export async function readHabits(db, principal, scope, rawDay) {
	const day = civilDay(rawDay),
		[owners, rows] = await db.batch([db.prepare(scopeQuery), db.prepare(routineSelect + ' ORDER BY r.position,r.id').bind(day)]);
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
