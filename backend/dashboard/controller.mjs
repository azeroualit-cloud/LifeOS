import { activeHabitDay } from '../habits/domain/day.mjs';
import { civilDay, romeDay } from '../common/civil-date.mjs';
import { requireSinglePrincipal, scopeQuery } from '../common/legacy-scope.mjs';
import { getBudget } from '../finance-budget/application/get-budget.mjs';
import { readNutritionDay } from '../nutrition/application/read.mjs';
import { readActivities } from '../activities/application/read.mjs';
import { readHabits } from '../habits/application/read.mjs';
import { clientScope } from '../common/hash.mjs';
import { json, problem } from '../common/http.mjs';
const value = (r) => (r.status === 'fulfilled' ? r.value : null);
export async function readDashboard(db, principal, scope, rawDay) {
	const day = civilDay(rawDay),
		today = romeDay();
	const owners = await db.prepare(scopeQuery).all();
	requireSinglePrincipal(scope, owners.results, principal);
	const [b, n, a, h] = await Promise.allSettled([
			getBudget(db, principal, day.slice(0, 7), scope, today),
			readNutritionDay(db, principal, scope, day),
			readActivities(db, principal, scope, day.slice(0, 7), today),
			(day === today ? activeHabitDay(db) : Promise.resolve(day)).then((habitDay) => readHabits(db, principal, scope, habitDay)),
		]),
		budget = value(b),
		nutrition = value(n),
		activities = value(a),
		habits = value(h);
	return {
		day,
		today,
		budget: budget ? { remainingCents: budget.remainingCents, complete: budget.complete } : null,
		nutrition: nutrition ? { macros: nutrition.macros, entries: nutrition.entries.length } : null,
		activities: activities
			? {
					openTasks: activities.tasks.filter((t) => t.status !== 'done').length,
					events: activities.events
						.filter((e) => e.day === day)
						.map((e) => ({ uid: e.uid, title: e.title, startTime: e.startTime, endTime: e.endTime, status: e.status })),
					shift: activities.shifts.find((s) => s.day === day)?.kind ?? null,
				}
			: null,
		habits,
	};
}
export async function handleDashboard(request, { DB, principal, ledgerScope }) {
	if (typeof principal !== 'string' || !principal.trim()) return problem('Unauthorized', 401);
	if (request.method !== 'GET') return problem('Method not allowed', 405);
	try {
		return json({
			...(await readDashboard(DB, principal, ledgerScope, new URL(request.url).searchParams.get('day'))),
			clientScope: await clientScope(principal),
		});
	} catch (e) {
		return e.message === 'Invalid date' ? problem('Invalid date', 400) : problem('Dashboard unavailable', 503);
	}
}
