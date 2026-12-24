import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import { collectModules } from '../local/stage-worker.mjs';
import { initializeSyntheticDB } from '../local/schema.mjs';
const root = fileURLToPath(new URL('../../../', import.meta.url));
test('canonical emergency fallback switches code without reversing post-cutover writes; old and new writers rejected, reads keep canonical ID', async () => {
	const password = 'synthetic-freeze-' + randomUUID(),
		id = 'synthetic-freeze-' + randomUUID();
	const modules = await collectModules(fileURLToPath(new URL('../../stage/worker.mjs', import.meta.url)));
	const make = (name, readOnly) => ({
		name,
		routes: [name + '.invalid/*'],
		compatibilityDate: '2026-12-01',
		modulesRoot: root,
		modules,
		d1Databases: { DB: id },
		bindings: {
			APP_PASSWORD: password,
			LIFEOS_STAGE_MODE: 'synthetic',
			DATASET_PRINCIPAL: 'synthetic',
			...(readOnly ? { LIFEOS_STAGE_ACCESS: 'read-only' } : {}),
		},
	});
	const mf = new Miniflare(convertV4MiniflareOptions({ workers: [make('candidate', false), make('freeze', true)], d1Persist: false }));
	try {
		const db = await mf.getD1Database('DB', 'candidate');
		await initializeSyntheticDB(db);
		await db.batch([
			db.prepare('CREATE TABLE lifeos_stage_identity(id TEXT PRIMARY KEY,kind TEXT NOT NULL)'),
			db.prepare("INSERT INTO lifeos_stage_identity VALUES('lifeos-rework-1224-synthetic','synthetic')"),
		]);
		const call = async (host, path, payload, scope) => {
			const origin = 'https://' + host + '.invalid',
				headers = {
					authorization: 'Basic ' + Buffer.from('nas:' + password).toString('base64'),
					origin,
					'content-type': 'application/json',
					...(scope ? { 'x-lifeos-scope': scope } : {}),
				};
			const r = await mf.dispatchFetch(
				origin + path,
				payload === undefined ? { headers } : { method: 'POST', headers, body: JSON.stringify(payload) },
			);
			return { status: r.status, body: r.headers.get('content-type')?.includes('application/json') ? await r.json() : await r.text() };
		};
		const cat = (await call('candidate', '/api/v2/finance/catalog')).body;
		assert.equal(
			(
				await call(
					'candidate',
					'/api/v2/finance/catalog',
					{
						requestId: 'freeze-rename',
						expectedRevision: cat.revision,
						command: { type: 'rename', id: 'fuel', name: 'Carburante', aliasPreviousName: true },
					},
					cat.clientScope,
				)
			).status,
			200,
		);
		const stack = { id: 'freeze-stack', name: 'Morning', items: [{ foodID: 'fixture', name: 'Synthetic', quantity: 2 }] };
		assert.equal((await call('candidate', '/api/saveSettings', ['supplement-stacks', { stacks: [stack] }, 1000])).status, 200);
		const stacks = (await call('candidate', '/api/v2/nutrition/stacks')).body;
		assert.equal(
			(
				await call(
					'candidate',
					'/api/v2/nutrition/stacks',
					{ expectedToken: stacks.token, stacks: [{ ...stack, items: [{ ...stack.items[0], quantity: 3 }] }] },
					stacks.clientScope,
				)
			).status,
			200,
		);
		const food = {
			id: 'freeze-cap',
			name: 'Synthetic capsule',
			family: 'supplement',
			measurementBasis: 'g',
			nutritionNotDeclared: true,
			calories: 0,
			protein: 0,
			carbohydrate: 0,
			fat: 0,
			fibre: null,
			supplementUnit: 'capsule',
			nutrientValues: { magnesium: { amount: 3500 } },
		};
		assert.equal((await call('candidate', '/api/saveFood', [food])).status, 200);
		const catalog = (await call('candidate', '/api/v2/nutrition/foods?id=' + food.id)).body;
		const f = catalog.food ?? catalog.foods[0];
		const diaryCommand = {
			requestId: '00000000-0000-4000-8000-000000000959',
			type: 'create',
			foodId: food.id,
			foodToken: f.token,
			quantity: 2,
			day: '2026-10-15',
			time: '09:30',
		};
		assert.equal((await call('candidate', '/api/v2/nutrition/day', diaryCommand, catalog.clientScope)).status, 200);
		const legacyDiary = await call('freeze', '/api/listFoodDiaryDays', ['2026-10-15', '2026-10-15']);
		assert.equal(legacyDiary.status, 200, JSON.stringify(legacyDiary.body));
		assert.equal(legacyDiary.body.entries[0].app.nutrientValues.magnesium.amount, 70);
		const webDiary = await call('freeze', '/api/v2/nutrition/day?day=2026-10-15');
		assert.equal(webDiary.status, 200);
		assert.equal(webDiary.body.nutrients.find((n) => n.key === 'magnesium').amount, 70);
		for (const [method, args] of [
			['listFoodChanges', [null]],
			['getSettings', ['private-log']],
			['listHealthDays', ['2026-10-01', '2026-10-15']],
		])
			assert.equal((await call('freeze', '/api/' + method, args)).status, 200, method);
		assert.equal((await call('freeze', '/api/v2/nutrition/day', diaryCommand, catalog.clientScope)).status, 503);
		const frozen = await call('freeze', '/api/getSettings', ['finance-categories']);
		assert.equal(frozen.status, 200);
		assert.ok(frozen.body.doc.groups.flatMap((g) => g.items).includes('Carburante'));
		const denied = await call('freeze', '/api/saveSettings', ['supplement-stacks', { stacks: [stack] }, Date.now() + 1000]);
		assert.equal(denied.status, 503);
		assert.equal(
			(
				await call(
					'freeze',
					'/api/v2/finance/catalog',
					{
						requestId: 'freeze-blocked',
						expectedRevision: 2,
						command: { type: 'rename', id: 'fuel', name: 'WRONG', aliasPreviousName: true },
					},
					cat.clientScope,
				)
			).status,
			503,
		);
		const emergency = await call('freeze', '/');
		assert.equal(emergency.status, 503);
		assert.match(emergency.body, /sola lettura/i);
		const current = (await call('candidate', '/api/v2/nutrition/stacks')).body;
		assert.equal(current.stacks[0].items[0].quantity, 3);
		assert.equal((await db.prepare('SELECT amount FROM movements WHERE source_row=1').first()).amount, -35);
		const back = await call('candidate', '/api/v2/finance/catalog');
		assert.equal(back.body.categories.find((c) => c.id === 'fuel').name, 'Carburante');
		assert.equal((await call('candidate', '/api/v2/nutrition/day', diaryCommand, catalog.clientScope)).status, 200);
		assert.equal((await db.prepare('SELECT COUNT(*) n FROM web_food_diary WHERE deleted=0').first()).n, 1);
	} finally {
		await mf.dispose();
	}
});
