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
		const day = romeDay();
		assert.equal((await post('setRoutineCheck', { id: 1, day, checked: true })).status, 200);
		assert.equal((await post('setRoutineCheck', { id: 1, day, checked: true })).status, 200);
		assert.equal((await stage.DB.prepare('SELECT count(*) n FROM os_routine_checks WHERE routine_id=1 AND day=?').bind(day).first()).n, 1);
		const other = '2026-10-01';
		assert.equal((await post('setRoutineCheck', { id: 1, day: other, checked: true })).status, 409);
		assert.equal((await post('setRoutineCheck', { id: 1, day, checked: false })).status, 200);
		assert.equal((await stage.DB.prepare('SELECT count(*) n FROM os_routine_checks WHERE routine_id=1 AND day=?').bind(day).first()).n, 0);
	} finally {
		await stage.close();
	}
});
