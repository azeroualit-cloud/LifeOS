import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startStageWorker } from '../local/stage-worker.mjs';

test('custom IF AND/OR rule drafts use real canonical observations, retain IDs through rename, never notify', async () => {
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
		const day = '2026-10-15';
		await stage.DB.prepare(
			'INSERT INTO web_food_diary(id,day,at,name,kcal,protein,carbs,fat,revision,modified,app) VALUES(?,?,?,?,0,0,0,0,1,1,?)',
		)
			.bind(
				'00000000-0000-4000-8000-000000000381',
				day,
				day + 'T09:00:00Z',
				'Synthetic supplement',
				JSON.stringify({ supplementUnit: 'capsule', supplementQuantity: 2, nutrientValues: { magnesium: { amount: 70 } } }),
			)
			.run();
		const path = '/api/v2/alerts/drafts',
			evalPath = '/api/v2/alerts/evaluate';
		const response = await get(path);
		assert.equal(response.status, 200);
		let initial = await response.json();
		const rule = {
			id: 'rule-one',
			name: 'Fuel and magnesium',
			operator: 'all',
			conditions: [
				{ variable: 'expense', period: 'day', category: 'fuel', comparison: 'gt', threshold: '30' },
				{ variable: 'magnesium', period: 'day', comparison: 'gte', threshold: '20' },
			],
		};
		assert.equal((await post(path, { expectedToken: initial.token, command: { type: 'upsert', rule } }, initial.clientScope)).status, 200);
		const saved = await (await get(path)).json();
		assert.deepEqual(saved.rules[0].conditions, rule.conditions);
		let observed = await post(evalPath, { id: rule.id, expectedToken: saved.token, day }, saved.clientScope);
		assert.equal(observed.status, 200);
		const o = await observed.json();
		assert.equal(o.result, 'match');
		assert.deepEqual(
			o.observations.map((x) => x.value),
			[35, 20],
		);
		let unknown = await (await post(evalPath, { id: rule.id, expectedToken: saved.token, day: '2026-10-16' }, saved.clientScope)).json();
		assert.equal(unknown.result, 'unknown');
		assert.deepEqual(
			unknown.observations.map((x) => x.value),
			[null, null],
		);
		await stage.DB.prepare(
			'INSERT INTO web_food_diary(id,day,at,name,kcal,protein,carbs,fat,revision,modified,app) VALUES(?,?,?,?,0,0,0,0,1,1,?)',
		)
			.bind(
				'00000000-0000-4000-8000-000000000382',
				'2026-10-17',
				'2026-10-17T09:00:00Z',
				'Known zero',
				JSON.stringify({ nutrientValues: { magnesium: { amount: 0 } } }),
			)
			.run();
		const zero = await (await post(evalPath, { id: rule.id, expectedToken: saved.token, day: '2026-10-17' }, saved.clientScope)).json();
		assert.equal(zero.result, 'no-match');
		assert.deepEqual(
			zero.observations.map((x) => x.value),
			[null, 0],
		);
		const injected = { ...rule, conditions: [{ ...rule.conditions[0], sample: '999' }] };
		assert.equal(
			(await post(path, { expectedToken: saved.token, command: { type: 'upsert', rule: injected } }, saved.clientScope)).status,
			400,
		);
		assert.deepEqual((await (await get(path)).json()).rules[0].conditions, rule.conditions);
		const catalog = await (await get('/api/v2/finance/catalog')).json();
		assert.equal(
			(
				await post(
					'/api/v2/finance/catalog',
					{
						requestId: 'custom-rule-rename',
						expectedRevision: catalog.revision,
						command: { type: 'rename', id: 'fuel', name: 'Carburante', aliasPreviousName: true },
					},
					catalog.clientScope,
				)
			).status,
			200,
		);
		assert.equal((await post(evalPath, { id: rule.id, expectedToken: saved.token, day }, saved.clientScope)).status, 409);
		const current = await (await get(path)).json();
		assert.equal(current.rules[0].conditions[0].category, 'fuel');
		assert.equal(
			(await (await post(evalPath, { id: rule.id, expectedToken: current.token, day }, current.clientScope)).json()).observations[0].label,
			'Carburante',
		);
		const or = {
			...rule,
			operator: 'any',
			conditions: [rule.conditions[0], { variable: 'potassium', period: 'day', comparison: 'gt', threshold: '10' }],
		};
		assert.equal(
			(await post(path, { expectedToken: current.token, command: { type: 'upsert', rule: or } }, current.clientScope)).status,
			200,
		);
		const latest = await (await get(path)).json();
		const mixed = await (await post(evalPath, { id: rule.id, expectedToken: latest.token, day }, latest.clientScope)).json();
		assert.equal(mixed.result, 'match');
		assert.deepEqual(
			mixed.observations.map((x) => x.value),
			[35, null],
		);
		assert.equal(mixed.notificationWrites, false);
		assert.equal((await stage.DB.prepare('SELECT count(*) n FROM web_alert_log').first()).n, 0);
		assert.equal(await stage.DB.prepare("SELECT key FROM web_settings WHERE key='alerts'").first(), null);
	} finally {
		await stage.close();
	}
});
