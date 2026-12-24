import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startStageWorker } from '../local/stage-worker.mjs';
import { activeHabitDay } from '../../habits/domain/day.mjs';
test('routine creation, scheduled edit and archive preserve historical checks and effective schedule', async () => {
	const s = await startStageWorker();
	try {
		const base = 'http://localhost',
			headers = {
				authorization: 'Basic ' + Buffer.from('nas:' + s.password).toString('base64'),
				origin: base,
				'content-type': 'application/json',
			};
		const get = async (path) => (await s.mf.dispatchFetch(base + path, { headers })).json();
		const post = (path, input, scope) =>
			s.mf.dispatchFetch(base + path, {
				method: 'POST',
				headers: { ...headers, ...(scope ? { 'x-lifeos-scope': scope } : {}) },
				body: JSON.stringify(input),
			});
		const today = await activeHabitDay(s.DB),
			tomorrow = new Date(Date.parse(today + 'T12:00:00Z') + 86400000).toISOString().slice(0, 10);
		await s.DB.prepare("INSERT INTO os_routine_checks(routine_id,day) VALUES(1,'2026-10-05')").run();
		const cat = await get('/api/v2/habits?catalog=1');
		const existing = cat.routines.find((r) => r.id === 1);
		assert.equal(typeof existing.configToken, 'string');
		const edit = {
			type: 'routine_edit',
			requestId: '00000000-0000-4000-8000-000000000401',
			id: 1,
			expectedToken: existing.configToken,
			title: 'Nuovo allenamento',
			schedule: { mode: 'daily' },
		};
		assert.equal((await post('/api/v2/habits', edit, cat.clientScope)).status, 200);
		assert.equal((await post('/api/v2/habits', edit, cat.clientScope)).status, 200);
		const old = await get('/api/v2/habits?day=2026-10-05');
		assert.equal(old.routines.find((r) => r.id === 1).title, 'Allenamento');
		assert.equal(old.routines.find((r) => r.id === 1).checked, true);
		assert.equal((await get('/api/v2/habits?day=' + today)).routines.find((r) => r.id === 1).title, 'Allenamento');
		assert.equal((await get('/api/v2/habits?day=' + tomorrow)).routines.find((r) => r.id === 1).title, 'Nuovo allenamento');
		const create = {
			type: 'routine_create',
			requestId: '00000000-0000-4000-8000-000000000402',
			title: 'Nuova routine',
			schedule: { mode: 'daily' },
		};
		assert.equal((await post('/api/v2/habits', create, cat.clientScope)).status, 200);
		assert.equal((await post('/api/v2/habits', create, cat.clientScope)).status, 200);
		assert.equal(
			(await get('/api/v2/habits?day=2026-10-05')).routines.some((r) => r.title === 'Nuova routine'),
			false,
		);
		const newest = await get('/api/v2/habits?catalog=1');
		assert.equal(newest.routines.filter((r) => r.title === 'Nuova routine').length, 1);
		const archived = newest.routines.find((r) => r.id === 1);
		assert.equal((await post('/api/deleteRoutine', [1])).status, 409);
		const del = { type: 'routine_archive', requestId: '00000000-0000-4000-8000-000000000403', id: 1, expectedToken: archived.configToken };
		assert.equal((await post('/api/v2/habits', del, cat.clientScope)).status, 200);
		assert.equal(
			(await get('/api/v2/habits?day=' + tomorrow)).routines.some((r) => r.id === 1),
			false,
		);
		assert.equal((await get('/api/v2/habits?day=2026-10-05')).routines.find((r) => r.id === 1).checked, true);
		assert.equal((await s.DB.prepare('SELECT COUNT(*) AS n FROM os_routine_checks WHERE routine_id=1').first()).n, 1);
	} finally {
		await s.close();
	}
});
import { habitDayAt } from '../../habits/domain/day.mjs';
test('Rome habit day uses 05:00 normal and 07:00 after night shift including DST', () => {
	assert.equal(habitDayAt(new Date('2026-03-29T02:59:00Z'), 'rest'), '2026-03-28');
	assert.equal(habitDayAt(new Date('2026-03-29T03:00:00Z'), 'rest'), '2026-03-29');
	assert.equal(habitDayAt(new Date('2026-10-25T05:30:00Z'), 'night'), '2026-10-24');
	assert.equal(habitDayAt(new Date('2026-10-25T06:00:00Z'), 'night'), '2026-10-25');
});

import { legacyLifeRead } from '../../activities/application/legacy-read.mjs';
test('native snapshot carries previous-day completion during overnight habit window', async () => {
	const s = await startStageWorker();
	try {
		await s.DB.prepare("INSERT INTO os_shifts(day,kind) VALUES('2026-03-28','night')").run();
		await s.DB.prepare("INSERT INTO os_routine_checks(routine_id,day) VALUES(1,'2026-03-28')").run();
		const life = await legacyLifeRead(s.DB, 'synthetic', 'single-principal', '2026-03', new Date('2026-03-29T04:30:00Z'));
		assert.equal(life.today, '2026-03-29');
		assert.equal(life.habitDay, '2026-03-28');
		assert.equal(life.routines.find((r) => r.id === 1).previousChecked, 1);
		assert.equal(life.routines.find((r) => r.id === 1).checked, 0);
	} finally {
		await s.close();
	}
});
