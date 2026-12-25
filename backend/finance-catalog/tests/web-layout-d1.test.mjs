import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startStageWorker } from '../local/stage-worker.mjs';

test('website layout settings are bounded, CAS persisted, isolated per page and independent of iPhone tab', async () => {
	const stage = await startStageWorker();
	try {
		const base = 'http://localhost',
			headers = {
				authorization: 'Basic ' + Buffer.from('nas:' + stage.password).toString('base64'),
				origin: base,
				'content-type': 'application/json',
			};
		const path = (page) => '/api/v2/settings/web-layout?page=' + page;
		const get = (page) => stage.mf.dispatchFetch(base + path(page), { headers });
		const post = (page, input, scope) =>
			stage.mf.dispatchFetch(base + path(page), {
				method: 'POST',
				headers: { ...headers, 'x-lifeos-scope': scope },
				body: JSON.stringify(input),
			});
		await stage.DB.prepare("INSERT INTO web_settings VALUES('app-layout',?,1000)")
			.bind(JSON.stringify({ tabSlot: 'bloom', future: 'preserved' }))
			.run();
		const r = await get('dashboard');
		assert.equal(r.status, 200);
		const d = await r.json();
		assert.deepEqual(d.layout, {
			version: 1,
			density: 'comfortable',
			groups: {
				metrics: { columns: 'auto', order: ['budget', 'calories', 'tasks', 'events'], hidden: [] },
				panels: { columns: 'auto', order: ['agenda', 'habits'], hidden: [] },
			},
		});
		assert.equal(
			(await stage.DB.prepare("SELECT count(*) n FROM web_settings WHERE key LIKE 'web-layout-v1:%'").first()).n,
			0,
			'GET stays read-only',
		);
		const edit = {
			...d.layout,
			density: 'compact',
			groups: { ...d.layout.groups, metrics: { columns: 2, order: ['calories', 'budget', 'tasks', 'events'], hidden: ['events'] } },
		};
		for (const bad of [
			{ ...edit, density: 'huge' },
			{ ...edit, groups: { ...edit.groups, metrics: { ...edit.groups.metrics, columns: 99 } } },
			{ ...edit, groups: { ...edit.groups, metrics: { ...edit.groups.metrics, hidden: ['secret'] } } },
			{ ...edit, groups: { ...edit.groups, metrics: { ...edit.groups.metrics, order: ['calories', 'budget', 'tasks', 'tasks'] } } },
			{ ...edit, groups: { ...edit.groups, foreign: { columns: 1, order: [], hidden: [] } } },
		])
			assert.equal((await post('dashboard', { expectedToken: d.token, layout: bad }, d.clientScope)).status, 400);
		assert.equal((await post('dashboard', { expectedToken: d.token, layout: edit }, 'wrong')).status, 403);
		assert.equal((await post('dashboard', { expectedToken: d.token, layout: edit }, d.clientScope)).status, 200);
		const latest = await (await get('dashboard')).json();
		assert.deepEqual(latest.layout, edit);
		assert.notEqual(latest.token, d.token);
		assert.equal(
			(await post('dashboard', { expectedToken: d.token, layout: edit }, d.clientScope)).status,
			200,
			'same retry is idempotent',
		);
		assert.equal(
			(await post('dashboard', { expectedToken: d.token, layout: d.layout }, d.clientScope)).status,
			409,
			'stale conflicting editor cannot reset',
		);
		assert.equal((await post('dashboard', { expectedToken: latest.token, layout: d.layout }, d.clientScope)).status, 200);
		assert.deepEqual((await (await get('dashboard')).json()).layout, d.layout);
		assert.equal((await get('unknown')).status, 400);
		const n = await (await get('nutrition')).json();
		assert.equal(n.layout.groups.macros.order.length, 5);
		assert.equal(n.layout.groups.rails.columns, 'auto');
		assert.deepEqual(JSON.parse((await stage.DB.prepare("SELECT doc FROM web_settings WHERE key='app-layout'").first()).doc), {
			tabSlot: 'bloom',
			future: 'preserved',
		});
	} finally {
		await stage.close();
	}
});
