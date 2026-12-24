import { seriesTokens } from '../domain/series-token.mjs';
import { taskOrderTokens } from './task-commands.mjs';
import { categorySQL, categoryToken } from './categories.mjs';
import { shiftToken, eventToken } from '../domain/calendar-token.mjs';
import { taskToken } from '../domain/task-token.mjs';
import { monthBounds, expandEvents } from '../domain/recurrence.mjs';
import { romeDay } from '../../common/civil-date.mjs';
import { requireSinglePrincipal, scopeQuery } from '../../common/legacy-scope.mjs';
export async function readActivities(db, principal, scope, month, today = romeDay()) {
	const { low, high } = monthBounds(month);
	const [owners, tasks, events, states, categories, shifts, identities] = await db.batch([
		db.prepare(scopeQuery),
		db.prepare('SELECT * FROM os_tasks ORDER BY sort_order,id'),
		db
			.prepare(
				'SELECT e.*,r.frequency,r.until_day FROM os_events e LEFT JOIN os_event_repeat r ON r.event_id=e.id WHERE e.day<? ORDER BY e.day',
			)
			.bind(high),
		db
			.prepare(
				'SELECT o.event_id,o.day,o.status,o.updated_at FROM os_event_occurrences o JOIN os_events e ON e.id=o.event_id WHERE e.day<? LIMIT 50001',
			)
			.bind(high),
		db.prepare(categorySQL),
		db.prepare('SELECT day,kind,updated_at FROM os_shifts WHERE day>=? AND day<? ORDER BY day').bind(low, high),
		db.prepare('SELECT uid,kind,source_id,metadata FROM os_activity_identity'),
	]);
	requireSinglePrincipal(scope, owners.results, principal);
	const identity = new Map(identities.results.map((r) => [r.kind + ':' + r.source_id, r]));
	if (states.results.length > 50000) throw Error('Activity series capacity');
	const series = await seriesTokens(events.results, identity, states.results);
	const status = new Map(states.results.map((r) => [r.event_id + ':' + r.day, r]));
	async function task(r) {
		const i = identity.get('task:' + r.id),
			m = i ? JSON.parse(i.metadata) : {};
		return {
			id: r.id,
			uid: i?.uid ?? 'task:' + r.id,
			token: await taskToken(r, i),
			title: r.title,
			notes: r.notes,
			category: r.list_kind,
			status: r.status,
			sectionStatus: r.section_status,
			dueDate: r.due_date,
			scheduledDate: r.scheduled_date,
			scheduledTime: r.scheduled_time,
			location: m.location ?? '',
		};
	}
	async function event(r) {
		const i = identity.get('event:' + r.id),
			m = i ? JSON.parse(i.metadata) : {};
		return {
			id: r.id,
			uid: i?.uid ?? 'event:' + r.id,
			title: r.title,
			notes: r.notes,
			category: m.list_kind ?? 'action',
			dueDate: m.due_date ?? null,
			day: r.day,
			seriesDay: r.series_day,
			seriesToken: series.get(r.id),
			token: await eventToken(r, status.get(r.id + ':' + r.day), i),
			startTime: r.start_time,
			endTime: r.end_time,
			location: r.location,
			frequency: r.frequency ?? 'none',
			untilDay: r.until_day,
			status: r.day < today ? 'done' : (status.get(r.id + ':' + r.day)?.status ?? 'open'),
		};
	}
	return {
		month,
		today,
		tasks: await Promise.all(tasks.results.map(task)),
		events: await Promise.all(
			expandEvents(events.results, low, high)
				.filter((r) => status.get(r.id + ':' + r.day)?.status !== 'skipped')
				.map(event),
		),
		categories: categories.results,
		categoryToken: await categoryToken(categories.results),
		taskOrderTokens: await taskOrderTokens(tasks.results, categories.results),
		shifts: await Promise.all(shifts.results.map(async (r) => ({ ...r, token: await shiftToken(r.day, r) }))),
		shiftTokens: Object.fromEntries(
			await Promise.all(
				Array.from({ length: Math.round((Date.parse(high) - Date.parse(low)) / 86400000) }, (_, i) =>
					new Date(Date.parse(low) + i * 86400000).toISOString().slice(0, 10),
				).map(async (day) => [
					day,
					await shiftToken(
						day,
						shifts.results.find((r) => r.day === day),
					),
				]),
			),
		),
	};
}
