import { activeHabitDay, addHabitDays } from '../../habits/domain/day.mjs';
import { routineDayQuery } from '../../habits/application/read.mjs';
import { configToken } from '../../habits/application/config.mjs';
import { seriesTokens } from '../domain/series-token.mjs';
import { taskOrderTokens } from './task-commands.mjs';
import { taskToken } from '../domain/task-token.mjs';
import { categorySQL, categoryToken } from './categories.mjs';
import { monthBounds, expandEvents } from '../domain/recurrence.mjs';
import { romeDay } from '../../common/civil-date.mjs';
import { scopeQuery, requireSinglePrincipal } from '../../common/legacy-scope.mjs';
import { habitSchedule } from '../../habits/domain/schedule.mjs';

const plusDays = (day, n) => new Date(Date.parse(day + 'T12:00:00Z') + n * 86400000).toISOString().slice(0, 10);
const eventSelect = 'SELECT e.*,r.frequency,r.until_day FROM os_events e LEFT JOIN os_event_repeat r ON r.event_id=e.id';
export async function legacyLifeRead(db, principal, scope, rawMonth, now = new Date()) {
	const today = romeDay(now);
	const month = typeof rawMonth === 'string' && /^20\d\d-(0[1-9]|1[0-2])$/.test(rawMonth) ? rawMonth : today.slice(0, 7);
	const { low: currentLow } = monthBounds(month);
	const first = new Date(currentLow + 'T12:00:00Z');
	const low = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() - 1, 1)).toISOString().slice(0, 10);
	const high = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 2, 1)).toISOString().slice(0, 10);
	const next = plusDays(today, 8),
		tomorrow = plusDays(today, 1);
	const clock = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Rome', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(
		now,
	);
	const habitDay = await activeHabitDay(db, now),
		yesterday = addHabitDays(today, -1);
	const [owners, tasks, categories, shifts, events, routines, occurrences, identities, habitChecks] = await db.batch([
		db.prepare(scopeQuery),
		db.prepare("SELECT * FROM os_tasks ORDER BY CASE status WHEN 'todo' THEN 0 WHEN 'waiting' THEN 1 ELSE 2 END,sort_order,id"),
		db.prepare('SELECT * FROM os_categories ORDER BY position,label'),
		db.prepare('SELECT * FROM os_shifts WHERE (day>=? AND day<?) OR day=? OR day=? ORDER BY day').bind(low, high, today, tomorrow),
		db.prepare(eventSelect + ' WHERE e.day<? ORDER BY e.day').bind(high > next ? high : next),
		routineDayQuery(db, habitDay),
		db
			.prepare(
				'SELECT o.event_id,o.day,o.status,o.updated_at FROM os_event_occurrences o JOIN os_events e ON e.id=o.event_id WHERE e.day<? LIMIT 50001',
			)
			.bind(high > next ? high : next),
		db.prepare('SELECT * FROM os_activity_identity'),
		db.prepare('SELECT routine_id,day FROM os_routine_checks WHERE day IN (?,?)').bind(today, yesterday),
	]);
	requireSinglePrincipal(scope, owners.results, principal);
	const habitChecked = new Set(habitChecks.results.map((r) => r.routine_id + ':' + r.day));
	const identity = new Map(identities.results.map((r) => [r.kind + ':' + r.source_id, r]));
	if (occurrences.results.length > 50000) throw Error('Activity series capacity');
	const series = await seriesTokens(events.results, identity, occurrences.results);
	const enrich = (row, kind) => {
		const entry = identity.get(kind + ':' + row.id);
		return {
			...(entry ? JSON.parse(entry.metadata) : {}),
			...row,
			activity_uid: entry?.uid ?? kind + ':' + row.id,
			activity_source: kind,
			...(kind === 'event' ? { series_revision: series.get(row.id) } : {}),
		};
	};
	const status = new Map(occurrences.results.map((o) => [o.event_id + ':' + o.day, o.status]));
	const project = (row) => ({
		...row,
		occurrence_status:
			status.get(row.id + ':' + row.day) === 'skipped'
				? 'skipped'
				: row.day < today
					? 'done'
					: status.get(row.id + ':' + row.day) || 'open',
	});
	const activityEvents = expandEvents(events.results, today, next)
		.map(project)
		.filter((e) => e.occurrence_status === 'open');
	return {
		month,
		today,
		tasks: await Promise.all(
			tasks.results.map(async (r) => ({ ...enrich(r, 'task'), activity_revision: await taskToken(r, identity.get('task:' + r.id)) })),
		),
		categories: categories.results,
		categoryToken: await categoryToken(categories.results),
		taskOrderTokens: await taskOrderTokens(tasks.results, categories.results),
		shifts: shifts.results,
		events: expandEvents(events.results, low, high)
			.map(project)
			.filter((e) => e.occurrence_status !== 'skipped')
			.map((r) => enrich(r, 'event')),
		activityEvents: activityEvents.map((r) => enrich(r, 'event')),
		upcomingEvents: activityEvents
			.filter((e) => e.day > today || !e.start_time || e.start_time >= clock)
			.slice(0, 48)
			.map((r) => enrich(r, 'event')),
		habitDay,
		routines: await Promise.all(
			routines.results.map(async (r) => ({
				id: r.id,
				title: r.title,
				position: r.position,
				schedule: habitSchedule(r.schedule_json),
				checked: habitChecked.has(r.id + ':' + today) ? 1 : 0,
				previousChecked: habitChecked.has(r.id + ':' + yesterday) ? 1 : 0,
				routine_revision: await configToken({ ...r, title: r.raw_title, schedule_json: r.raw_schedule_json }),
				...(r.raw_title !== r.title || r.raw_schedule_json !== r.schedule_json
					? { pendingTitle: r.raw_title, pendingSchedule: habitSchedule(r.raw_schedule_json), effectiveDay: r.latest_day }
					: {}),
			})),
		),
		routineScheduleVersion: 1,
		capabilities: { routineSchedules: true, taskNotificationTimes: true, unifiedActivities: 1 },
	};
}
