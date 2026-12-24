import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startStageWorker } from '../local/stage-worker.mjs';
test('series revision includes exceptions outside displayed month, rejects stale split and preserves parent cutoff and metadata', async () => {
	const s = await startStageWorker();
	try {
		const base = 'http://localhost',
			headers = {
				authorization: 'Basic ' + Buffer.from('nas:' + s.password).toString('base64'),
				origin: base,
				'content-type': 'application/json',
			};
		const get = async (month) => (await s.mf.dispatchFetch(base + '/api/v2/activities?month=' + month, { headers })).json();
		const post = (path, input, scope) =>
			s.mf.dispatchFetch(base + path, {
				method: 'POST',
				headers: { ...headers, ...(scope ? { 'x-lifeos-scope': scope } : {}) },
				body: JSON.stringify(input),
			});
		await s.DB.prepare("INSERT INTO os_activity_identity(uid,kind,source_id,metadata) VALUES('series-uid','event',1,?)")
			.bind(JSON.stringify({ list_kind: 'wishlist', due_date: '2026-11-15', unknown: 'keep' }))
			.run();
		await s.DB.prepare("UPDATE os_event_repeat SET until_day='2026-11-15' WHERE event_id=1").run();
		let a = await get('2026-10');
		const original = a.events.find((e) => e.id === 1 && e.day === '2026-10-18');
		assert.equal(typeof original.seriesToken, 'string');
		const split = {
			type: 'event_split',
			requestId: 'synthetic-event-split-1',
			sourceId: 1,
			uid: original.uid,
			expectedToken: original.seriesToken,
			from: '2026-10-18',
			day: '2026-10-18',
			title: 'New series',
			notes: 'Preserved',
			location: 'Casa',
			category: 'wishlist',
			dueDate: '2026-11-15',
			startTime: '09:00',
			endTime: '10:00',
			frequency: 'weekly',
			untilDay: '2026-11-15',
		};
		await s.DB.prepare("INSERT INTO os_event_occurrences(event_id,day,status) VALUES(1,'2026-11-01','done')").run();
		assert.equal((await post('/api/v2/activities', split, a.clientScope)).status, 409);
		// The next version is still rejected if a future exception exists, even with its latest token.
		const newer = (await get('2026-10')).events.find((e) => e.id === 1 && e.day === '2026-10-18');
		assert.notEqual(newer.seriesToken, original.seriesToken);
		assert.equal(
			(
				await post(
					'/api/v2/activities',
					{ ...split, expectedToken: newer.seriesToken, requestId: 'synthetic-event-split-2' },
					a.clientScope,
				)
			).status,
			400,
		);
		await s.DB.prepare("DELETE FROM os_event_occurrences WHERE event_id=1 AND day='2026-11-01'").run();
		const valid = (await get('2026-10')).events.find((e) => e.id === 1 && e.day === '2026-10-18');
		const command = { ...split, expectedToken: valid.seriesToken, requestId: 'synthetic-event-split-3' };
		assert.equal((await post('/api/v2/activities', { ...command, endTime: '08:00' }, a.clientScope)).status, 400);
		assert.equal((await s.DB.prepare('SELECT until_day FROM os_event_repeat WHERE event_id=1').first()).until_day, '2026-11-15');
		assert.equal((await post('/api/v2/activities', command, a.clientScope)).status, 200);
		assert.equal((await post('/api/v2/activities', command, a.clientScope)).status, 200);
		assert.equal((await s.DB.prepare('SELECT until_day FROM os_event_repeat WHERE event_id=1').first()).until_day, '2026-10-17');
		const child = (await get('2026-11')).events.find((e) => e.title === 'New series');
		assert.equal(child.category, 'wishlist');
		assert.equal(child.dueDate, '2026-11-15');
		assert.equal(
			JSON.parse((await s.DB.prepare('SELECT metadata FROM os_activity_identity WHERE uid=?').bind(child.uid).first()).metadata).unknown,
			'keep',
		);
		assert.equal((await s.DB.prepare('SELECT COUNT(*) AS n FROM os_events').first()).n, 2);
		const del = {
			type: 'event_delete',
			requestId: 'synthetic-event-delete-1',
			sourceId: child.id,
			uid: child.uid,
			expectedToken: child.seriesToken,
		};
		assert.equal((await post('/api/deleteEvent', [child.id])).status, 409);
		assert.equal((await post('/api/v2/activities', del, a.clientScope)).status, 200);
		assert.equal((await post('/api/v2/activities', del, a.clientScope)).status, 200);
		assert.equal((await s.DB.prepare('SELECT COUNT(*) AS n FROM os_events').first()).n, 1);
	} finally {
		await s.close();
	}
});
