import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startStageWorker } from '../local/stage-worker.mjs';

test('alert settings preserve system/unknown fields, canonical category id and exact token across web/native', async () => {
	const stage = await startStageWorker();
	try {
		const base = 'http://localhost',
			headers = {
				authorization: 'Basic ' + Buffer.from('nas:' + stage.password).toString('base64'),
				origin: base,
				'content-type': 'application/json',
			};
		const get = (path) => stage.mf.dispatchFetch(base + path, { headers });
		const post = (path, input, scope) =>
			stage.mf.dispatchFetch(base + path, {
				method: 'POST',
				headers: { ...headers, ...(scope ? { 'x-lifeos-scope': scope } : {}) },
				body: JSON.stringify(input),
			});
		const doc = {
			version: 2,
			rules: [
				{
					id: 'fuel-threshold',
					name: 'Fuel',
					type: 'categoryOver',
					enabled: true,
					time: '19:00',
					days: [1, 3],
					delivery: 'quiet',
					params: { category: 'Benzina', amount: 150, futureParam: true },
					futureRule: 'keep',
				},
				{ id: 'unknown', name: 'Future rule', type: 'later-type', enabled: false, params: { x: 1 } },
			],
			system: { checked: '2026-12-24T11:00:00Z', checks: [{ key: 'synthetic', ok: true }] },
			weekly: { enabled: true },
			futureDoc: { keep: true },
		};
		await stage.DB.prepare("INSERT INTO web_settings(key,doc,modified) VALUES('alerts',?,1000)").bind(JSON.stringify(doc)).run();
		const path = '/api/v2/alerts/settings';
		let r = await get(path);
		assert.equal(r.status, 200);
		let initial = await r.json();
		assert.equal(initial.rules[0].params.categoryId, 'fuel');
		const c = await (await get('/api/v2/finance/catalog')).json();
		assert.equal(
			(
				await post(
					'/api/v2/finance/catalog',
					{
						requestId: 'alert-rename-fuel',
						expectedRevision: c.revision,
						command: { type: 'rename', id: 'fuel', name: 'Carburante', aliasPreviousName: true },
					},
					c.clientScope,
				)
			).status,
			200,
		);
		const n = await (await post('/api/getSettings', ['alerts'])).json();
		assert.equal(n.doc.rules[0].params.category, 'Carburante');
		assert.equal(n.doc.rules[0].params.categoryId, 'fuel');
		const next = {
			expectedToken: initial.token,
			command: { type: 'upsert', rule: { ...initial.rules[0], params: { ...initial.rules[0].params, amount: 180 } } },
		};
		assert.equal((await post(path, next, initial.clientScope)).status, 409);
		initial = await (await get(path)).json();
		next.expectedToken = initial.token;
		next.command.rule = { ...initial.rules[0], params: { categoryId: 'fuel', amount: 180 } };
		assert.equal((await post(path, next, initial.clientScope)).status, 200);
		const after = await (await post('/api/getSettings', ['alerts'])).json();
		assert.equal(after.doc.rules[0].params.amount, 180);
		assert.equal(after.doc.rules[0].params.futureParam, true);
		assert.equal(after.doc.rules[0].futureRule, 'keep');
		assert.deepEqual(after.doc.rules[1], doc.rules[1]);
		assert.deepEqual(after.doc.system, doc.system);
		assert.deepEqual(after.doc.futureDoc, doc.futureDoc);
		assert.equal((await post('/api/saveSettings', ['alerts', doc, Date.now() + 1])).status, 409);
		const edited = {
			...after.doc,
			rules: after.doc.rules.map((x, i) => (i === 0 ? { ...x, enabled: false } : x)),
			system: { checked: 'forged' },
		};
		const update = await post('/api/saveSettings', ['alerts', edited, 1, after.token]);
		assert.equal(update.status, 200, 'exact revision works even with an incorrect phone clock');
		const saved = await update.json();
		assert.ok(saved.modified > after.modified);
		const newest = saved.doc;
		assert.equal(newest.rules[0].enabled, false);
		assert.deepEqual(newest.system, doc.system);
		assert.equal((await stage.DB.prepare('SELECT count(*) n FROM web_alert_log').first()).n, 0);
		assert.equal((await (await get('/api/v2/alerts?month=2026-11')).json()).notificationWrites, false);
	} finally {
		await stage.close();
	}
});
test('canonical alert configuration rejects duplicate active threshold while keeping historical disabled duplicates', async () => {
	const stage = await startStageWorker();
	try {
		const base = 'http://localhost',
			headers = {
				authorization: 'Basic ' + Buffer.from('nas:' + stage.password).toString('base64'),
				origin: base,
				'content-type': 'application/json',
			};
		const post = (path, input, scope) =>
			stage.mf.dispatchFetch(base + path, {
				method: 'POST',
				headers: { ...headers, ...(scope ? { 'x-lifeos-scope': scope } : {}) },
				body: JSON.stringify(input),
			});
		const path = '/api/v2/alerts/settings',
			get = async () => (await stage.mf.dispatchFetch(base + path, { headers })).json();
		const existing = {
			id: 'a',
			name: 'Fuel',
			type: 'categoryOver',
			enabled: true,
			time: '19:00',
			delivery: 'sound',
			params: { category: 'Benzina', amount: 150 },
		};
		const disabled = { ...existing, id: 'b', enabled: false, days: [7, 6, 5, 4, 3, 2, 1] };
		await stage.DB.prepare("INSERT INTO web_settings VALUES('alerts',?,1000)")
			.bind(JSON.stringify({ version: 2, rules: [existing, disabled] }))
			.run();
		const old = await get();
		assert.equal(
			(await post(path, { expectedToken: old.token, command: { type: 'toggle', id: 'b', enabled: true } }, old.clientScope)).status,
			400,
		);
		assert.equal(
			(
				await post(
					path,
					{
						expectedToken: old.token,
						command: { type: 'upsert', rule: { ...existing, id: 'c', params: { categoryId: 'fuel', amount: 150 } } },
					},
					old.clientScope,
				)
			).status,
			400,
		);
		assert.equal((await get()).rules.length, 2);
		assert.equal(
			(
				await post(
					path,
					{
						expectedToken: old.token,
						command: { type: 'upsert', rule: { ...existing, id: 'c', params: { categoryId: 'fuel', amount: 151 } } },
					},
					old.clientScope,
				)
			).status,
			200,
		);
	} finally {
		await stage.close();
	}
});
