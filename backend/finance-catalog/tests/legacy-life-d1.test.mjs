import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startStageWorker } from '../local/stage-worker.mjs';
import { romeDay } from '../../common/civil-date.mjs';

test('legacy calendar reads adjacent months, skips occurrence, preserves raw tasks and checked routines', async () => {
	const stage = await startStageWorker();
	try {
		const base = 'http://localhost',
			headers = {
				authorization: 'Basic ' + Buffer.from('nas:' + stage.password).toString('base64'),
				origin: base,
				'content-type': 'application/json',
			};
		const post = (method, payload) =>
			stage.mf.dispatchFetch(base + '/api/' + method, { method: 'POST', headers, body: JSON.stringify([payload]) });
		const today = romeDay();
		await stage.DB.batch([
			stage.DB.prepare("INSERT INTO os_events(title,day,location) VALUES('Adiacente','2026-09-30','Casa')"),
			stage.DB.prepare("INSERT INTO os_events(title,day,location) VALUES('Futuro','2026-11-30','Casa')"),
			stage.DB.prepare("INSERT INTO os_tasks(title,list_kind,status,section_status) VALUES('Completata','action','done','done')"),
			stage.DB.prepare('INSERT INTO os_routine_checks(routine_id,day) VALUES(1,?)').bind(today),
			stage.DB.prepare("INSERT INTO os_shifts(day,kind) VALUES(?,'night')").bind(today),
		]);
		const response = await post('getLifeData', '2026-10');
		assert.equal(response.status, 200);
		const payload = await response.json();
		assert.equal(payload.month, '2026-10');
		assert.equal(payload.today, today);
		const series = payload.events.filter((x) => x.title === 'Serie prova');
		assert.deepEqual(
			series.map((x) => x.day),
			['2026-10-04', '2026-10-18', '2026-10-25'],
		);
		assert.ok(series.every((x) => x.series_day === '2026-10-04' && x.start_time === '09:00' && x.occurrence_status === 'done'));
		assert.ok(payload.events.some((x) => x.title === 'Adiacente'));
		assert.ok(payload.events.some((x) => x.title === 'Futuro'));
		assert.equal(payload.tasks.find((x) => x.title === 'Completata').status, 'done');
		assert.equal(payload.tasks.find((x) => x.title === 'Attivita prova').list_kind, 'action');
		assert.equal(payload.routines.find((x) => x.title === 'Allenamento').checked, 1);
		assert.deepEqual(payload.routines.find((x) => x.title === 'Solo lunedi').schedule.weekdays, [1]);
		assert.ok(payload.shifts.some((x) => x.day === today && x.kind === 'night'));
		assert.equal(payload.routineScheduleVersion, 1);
	} finally {
		await stage.close();
	}
});
test('native habit check uses same daily schedule and persisted row as web; yesterday cannot be changed by legacy action', async () => {
	const stage = await startStageWorker();
	try {
		const base = 'http://localhost',
			headers = {
				authorization: 'Basic ' + Buffer.from('nas:' + stage.password).toString('base64'),
				origin: base,
				'content-type': 'application/json',
			};
		const post = (method, payload) =>
			stage.mf.dispatchFetch(base + '/api/' + method, { method: 'POST', headers, body: JSON.stringify([payload]) });
		const snapshot = async () => await (await post('getLifeData', '2026-10')).json();
		const initial = await snapshot(),
			day = initial.habitDay;
		assert.equal((await post('setRoutineCheck', { id: 1, day, checked: true })).status, 409);
		const command = {
			id: 1,
			day,
			checked: true,
			requestId: crypto.randomUUID(),
			expectedToken: initial.routines.find((r) => r.id === 1).habit_revision,
		};
		assert.equal((await post('setRoutineCheck', command)).status, 200);
		assert.equal((await post('setRoutineCheck', command)).status, 200);
		assert.equal((await stage.DB.prepare('SELECT count(*) n FROM os_routine_checks WHERE routine_id=1 AND day=?').bind(day).first()).n, 1);
		const other = '2026-10-01';
		assert.equal((await post('setRoutineCheck', { id: 1, day: other, checked: true })).status, 409);
		assert.equal((await post('setRoutineCheck', { ...command, requestId: crypto.randomUUID(), checked: false })).status, 409);
		const fresh = await snapshot();
		assert.equal(
			(
				await post('setRoutineCheck', {
					...command,
					requestId: crypto.randomUUID(),
					checked: false,
					expectedToken: fresh.routines.find((r) => r.id === 1).habit_revision,
				})
			).status,
			200,
		);
		assert.equal((await stage.DB.prepare('SELECT count(*) n FROM os_routine_checks WHERE routine_id=1 AND day=?').bind(day).first()).n, 0);
	} finally {
		await stage.close();
	}
});
test('native unified activity keeps identity through task to encounter, web reads same row and stale source cannot overwrite converted event', async () => {
	const stage = await startStageWorker();
	try {
		const base = 'http://localhost',
			headers = {
				authorization: 'Basic ' + Buffer.from('nas:' + stage.password).toString('base64'),
				origin: base,
				'content-type': 'application/json',
			};
		const post = (method, payload) =>
			stage.mf.dispatchFetch(base + '/api/' + method, { method: 'POST', headers, body: JSON.stringify([payload]) });
		const p = {
			requestId: 'native-activity-01',
			uid: 'native:task-01',
			source: 'task',
			sourceId: 0,
			title: 'Native task',
			notes: 'Keep detail',
			list_kind: 'action',
			day: null,
			location: 'Casa',
			frequency: 'none',
		};
		assert.equal((await post('saveActivity', p)).status, 200);
		assert.equal((await post('saveActivity', p)).status, 200);
		let life = await (await post('getLifeData', '2026-10')).json();
		assert.equal(life.capabilities.unifiedActivities, 1);
		const task = life.tasks.find((t) => t.title === 'Native task');
		assert.equal(task.activity_uid, p.uid);
		assert.equal(task.location, 'Casa');
		const converted = {
			...p,
			requestId: 'native-convert-01',
			sourceId: task.id,
			expectedToken: task.activity_revision,
			day: '2026-10-12',
			start_time: '15:00',
			end_time: '16:00',
		};
		assert.equal((await post('saveActivity', converted)).status, 200);
		assert.equal((await post('saveActivity', converted)).status, 200);
		life = await (await post('getLifeData', '2026-10')).json();
		assert.ok(!life.tasks.find((t) => t.title === 'Native task'));
		assert.equal(life.events.find((e) => e.title === 'Native task').activity_uid, p.uid);
		const web = await (await stage.mf.dispatchFetch(base + '/api/v2/activities?month=2026-10', { headers })).json();
		assert.equal(web.events.find((e) => e.title === 'Native task').uid, p.uid);
		assert.equal(
			(await post('saveActivity', { ...p, sourceId: task.id, requestId: 'native-stale-01', title: 'Stale overwrite' })).status,
			409,
		);
	} finally {
		await stage.close();
	}
});
test('native shift paint and occurrence status share web calendar; invalid occurrence never writes', async () => {
	const stage = await startStageWorker();
	try {
		const base = 'http://localhost',
			headers = {
				authorization: 'Basic ' + Buffer.from('nas:' + stage.password).toString('base64'),
				origin: base,
				'content-type': 'application/json',
			};
		const post = (method, payload) =>
			stage.mf.dispatchFetch(base + '/api/' + method, { method: 'POST', headers, body: JSON.stringify([payload]) });
		const get = async () => await (await stage.mf.dispatchFetch(base + '/api/v2/activities?month=2026-10', { headers })).json();
		const nativeLife = async () => await (await post('getLifeData', '2026-10')).json();
		const snapshot = await nativeLife();
		assert.equal((await post('paintShift', { day: '2026-10-12', kind: 'afternoon' })).status, 409);
		const shift = { day: '2026-10-12', kind: 'afternoon', requestId: 'native-shift-01', expectedToken: snapshot.shiftTokens['2026-10-12'] };
		assert.equal((await post('paintShift', shift)).status, 200);
		assert.equal((await post('paintShift', shift)).status, 200);
		let web = await get();
		assert.equal(web.shifts.find((x) => x.day === '2026-10-12').kind, 'afternoon');
		assert.equal((await post('paintShift', { day: '2026-10-12', kind: 'invalid' })).status, 409);
		assert.equal((await post('setEventOccurrence', { id: 1, day: '2026-10-12', status: 'skipped' })).status, 409);
		assert.equal(
			(await stage.DB.prepare("SELECT count(*) n FROM os_event_occurrences WHERE event_id=1 AND day='2026-10-12'").first()).n,
			0,
		);
		const occurrence = {
			id: 1,
			day: '2026-10-18',
			status: 'skipped',
			requestId: 'native-occurrence-01',
			expectedToken: snapshot.occurrenceTokens['1:2026-10-18'],
		};
		assert.equal((await post('setEventOccurrence', occurrence)).status, 200);
		assert.equal((await post('setEventOccurrence', occurrence)).status, 200);
		web = await get();
		assert.ok(!web.events.some((x) => x.id === 1 && x.day === '2026-10-18'));
		const next = await nativeLife();
		assert.equal((await post('setEventOccurrence', { ...occurrence, requestId: 'native-occurrence-stale', status: 'open' })).status, 409);
		assert.equal(
			(
				await post('setEventOccurrence', {
					...occurrence,
					requestId: 'native-occurrence-open',
					status: 'open',
					expectedToken: next.occurrenceTokens['1:2026-10-18'],
				})
			).status,
			200,
		);
		web = await get();
		assert.ok(web.events.some((x) => x.id === 1 && x.day === '2026-10-18'));
		const stamp = web.shifts.find((x) => x.day === '2026-10-12').token;
		const body = { type: 'paint_shift', requestId: 'shift-web-erase', day: '2026-10-12', kind: 'erase', expectedToken: stamp };
		const write = () =>
			stage.mf.dispatchFetch(base + '/api/v2/activities', {
				method: 'POST',
				headers: { ...headers, 'x-lifeos-scope': web.clientScope },
				body: JSON.stringify(body),
			});
		assert.equal((await write()).status, 200);
		assert.equal((await write()).status, 200);
		assert.ok(!(await get()).shifts.some((x) => x.day === '2026-10-12'));
	} finally {
		await stage.close();
	}
});
test('private event RPC uses one document and rejects impossible dates or corrupt history instead of overwriting', async () => {
	const stage = await startStageWorker();
	try {
		const base = 'http://localhost',
			headers = {
				authorization: 'Basic ' + Buffer.from('nas:' + stage.password).toString('base64'),
				origin: base,
				'content-type': 'application/json',
			};
		const post = (method, args) => stage.mf.dispatchFetch(base + '/api/' + method, { method: 'POST', headers, body: JSON.stringify(args) });
		const added = await post('applyEventOps', [
			[{ op: 'add', entry: { id: 'personal-test', day: '2026-12-24', type: 'incontro', people: ['Persona di prova'], note: 'Sintetico' } }],
		]);
		assert.equal(added.status, 200);
		assert.equal((await added.json()).doc.entries[0].id, 'personal-test');
		const settings = await post('getSettings', ['private-log']);
		assert.equal(settings.status, 200);
		assert.equal((await settings.json()).doc.entries[0].people[0], 'Persona di prova');
		assert.equal(
			(await post('applyEventOps', [[{ op: 'add', entry: { id: 'invalid', day: '2026-02-31', type: 'incontro' } }]])).status,
			409,
		);
		await stage.DB.prepare("UPDATE web_settings SET doc='broken-json' WHERE key='private-log'").run();
		assert.equal((await post('applyEventOps', [[{ op: 'add', entry: { id: 'new', day: '2026-12-24', type: 'incontro' } }]])).status, 409);
		assert.equal((await stage.DB.prepare("SELECT doc FROM web_settings WHERE key='private-log'").first()).doc, 'broken-json');
	} finally {
		await stage.close();
	}
});

test('native activity editor conservative revision prevents stale task edit and stale calendar recurrence overwrite', async () => {
	const s = await startStageWorker();
	try {
		const base = 'https://localhost',
			headers = {
				authorization: 'Basic ' + Buffer.from('nas:' + s.password).toString('base64'),
				origin: base,
				'content-type': 'application/json',
			};
		const post = (method, payload) =>
			s.mf.dispatchFetch(base + '/api/' + method, { method: 'POST', headers, body: JSON.stringify([payload]) });
		const life = async () => await (await post('getLifeData', '2026-10')).json();
		const first = await life(),
			task = first.tasks.find((x) => x.title === 'Attivita prova');
		const draft = {
			uid: task.activity_uid,
			source: 'task',
			sourceId: task.id,
			title: 'Native draft',
			notes: task.notes ?? '',
			list_kind: task.list_kind,
			requestId: 'native-activity-stale-1',
			expectedToken: task.activity_revision,
		};
		await s.DB.prepare('UPDATE os_tasks SET title=? WHERE id=?').bind('Web edit', task.id).run();
		assert.equal((await post('saveActivity', draft)).status, 409);
		assert.equal((await s.DB.prepare('SELECT title FROM os_tasks WHERE id=?').bind(task.id).first()).title, 'Web edit');
		const fresh = (await life()).tasks.find((x) => x.id === task.id);
		assert.equal(
			(await post('saveActivity', { ...draft, requestId: 'new-native-activity-1', expectedToken: fresh.activity_revision })).status,
			200,
		);
		const event = (await life()).events.find((x) => x.title === 'Serie prova');
		const e = {
			uid: event.activity_uid,
			source: 'event',
			sourceId: event.id,
			title: 'Native event edit',
			notes: event.notes ?? '',
			day: event.series_day,
			start_time: event.start_time,
			end_time: event.end_time,
			list_kind: 'action',
			frequency: event.frequency,
			until_day: event.until_day,
			requestId: 'native-event-stale-1',
			expectedToken: event.series_revision,
		};
		await s.DB.prepare("UPDATE os_event_repeat SET until_day='2026-12-31' WHERE event_id=?").bind(event.id).run();
		assert.equal((await post('saveActivity', e)).status, 409);
		assert.equal(
			(await s.DB.prepare('SELECT until_day FROM os_event_repeat WHERE event_id=?').bind(event.id).first()).until_day,
			'2026-12-31',
		);
		const eventFresh = (await life()).events.find((x) => x.id === event.id);
		const success = { ...e, requestId: 'native-event-fresh-1', expectedToken: eventFresh.series_revision, until_day: eventFresh.until_day };
		assert.equal((await post('saveActivity', success)).status, 200);
		assert.equal((await post('saveActivity', success)).status, 200);
	} finally {
		await s.close();
	}
});
