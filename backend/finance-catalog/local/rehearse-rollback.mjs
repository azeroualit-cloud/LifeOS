import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolve, dirname } from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { collectModules } from './stage-worker.mjs';
import { initializeSyntheticDB } from './schema.mjs';
import assert from 'node:assert/strict';
const root = fileURLToPath(new URL('../../../', import.meta.url));
const parent = dirname(root);
const web = resolve(parent, 'LifeOS-dot-floating-glass-1223/web/local-preview/glass-paired-release/worker-release.mjs');
const native = resolve(parent, 'LifeOS-dot-web-ready-1223/web/local-preview/release-live-1223/lifeos-native-test/native-gateway.js');
const original = resolve(dirname(native), 'original-worker.js');
const pins = [
	[web, '12d13b32111eb4c20c330277d0a41872f12e4fccf7292c3a0f6634fc7317d044'],
	[native, '2d761c3803551ca282154d0a3e18c48937238e6db48dcd6d10da4d249d1429a6'],
	[original, 'ac82bbcc0a07b7fb5a720bf3f3865db963036409effddafd9c48340be26001f3'],
];
for (const [file, expected] of pins) {
	const bytes = await readFile(file);
	assert.equal(createHash('sha256').update(bytes).digest('hex'), expected, 'baseline bytes must match prior frozen deployment');
}
const password = 'synthetic-rollback-' + randomUUID(),
	id = 'synthetic-rollback-' + randomUUID();
const shared = { compatibilityDate: '2026-10-01', bindings: { APP_PASSWORD: password }, d1Databases: { DB: id } };
const candidate = {
	...shared,
	compatibilityDate: '2026-12-01',
	name: 'candidate',
	routes: ['candidate.invalid/*'],
	modulesRoot: root,
	modules: await collectModules(resolve(root, 'backend/stage/worker.mjs')),
	bindings: { APP_PASSWORD: password, LIFEOS_STAGE_MODE: 'synthetic', DATASET_PRINCIPAL: 'synthetic' },
};
const oldWeb = { ...shared, name: 'web', routes: ['old-web.invalid/*'], modules: true, scriptPath: web, modulesRoot: dirname(web) };
const oldNative = {
	...shared,
	name: 'native',
	modulesRoot: dirname(native),
	routes: ['old-native.invalid/*'],
	modules: [
		{ type: 'ESModule', path: native, contents: await readFile(native, 'utf8') },
		{ type: 'ESModule', path: original, contents: await readFile(original, 'utf8') },
	],
	bindings: { APP_PASSWORD: password, NATIVE_DATA_MODE: 'shared' },
};
// A fresh random D1 ID with persistence disabled by Miniflare default. No remote bindings, no credentials.
const mf = new Miniflare(convertV4MiniflareOptions({ workers: [candidate, oldWeb, oldNative], d1Persist: false }));
const results = [];
const report = (name, status, detail) => {
	results.push({ name, status, detail });
	console.log(status, name, detail ?? '');
};
const headers = (origin, scope) => ({
	authorization: 'Basic ' + Buffer.from('nas:' + password).toString('base64'),
	origin,
	'content-type': 'application/json',
	...(scope ? { 'x-lifeos-scope': scope } : {}),
});
async function call(host, path, input, scope) {
	const origin = 'https://' + host + '.invalid';
	const res = await mf.dispatchFetch(
		origin + path,
		input === undefined
			? { headers: headers(origin, scope) }
			: { method: 'POST', headers: headers(origin, scope), body: JSON.stringify(input) },
	);
	const body = res.headers.get('content-type')?.includes('application/json') ? await res.json() : null;
	return { status: res.status, body };
}
async function ok(...args) {
	const result = await call(...args);
	assert.equal(result.status, 200, 'expected HTTP 200: ' + args[0] + args[1]);
	return result.body;
}
async function check(name, run) {
	try {
		await run();
		report(name, 'PASS');
	} catch (e) {
		report(name, 'BLOCK', e.message);
	}
}
const day = '2026-12-21';
try {
	const db = await mf.getD1Database('DB', 'candidate');
	// Current stage fixture includes additive tables already. This is a rollback-code
	// rehearsal, NOT a proof of applying migrations to the exact production schema.
	await initializeSyntheticDB(db);
	await db.batch([
		db.prepare('CREATE TABLE lifeos_stage_identity(id TEXT PRIMARY KEY,kind TEXT NOT NULL)'),
		db.prepare("INSERT INTO lifeos_stage_identity VALUES('lifeos-rework-1224-synthetic','synthetic')"),
	]);
	await check('old native creates legacy food; candidate creates 2 capsules; both old workers read 70 mg after code switch', async () => {
		const food = {
			id: 'rollback-cap',
			name: 'Synthetic magnesium',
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
		await ok('old-native', '/api/saveFood', [food]);
		const cat = await ok('candidate', '/api/v2/nutrition/foods?id=rollback-cap');
		const f = cat.food ?? cat.foods?.[0];
		assert.equal(f.unit, 'capsule');
		assert.equal(f.per100.magnesium, 3500);
		const requestId = 'cc000000-0000-4000-8000-000000000022';
		const cmd = { requestId, type: 'create', foodId: food.id, foodToken: f.token, quantity: 2, day, time: '09:30' };
		await ok('candidate', '/api/v2/nutrition/day', cmd, cat.clientScope);
		await ok('candidate', '/api/v2/nutrition/day', cmd, cat.clientScope);
		const d = await ok('candidate', '/api/v2/nutrition/day?day=' + day);
		assert.equal(d.entries.length, 1);
		assert.equal(d.entries[0].kind, 'supplement');
		assert.equal(d.nutrients.find((x) => x.key === 'magnesium').amount, 70);
		for (const host of ['old-web', 'old-native']) {
			const data = await ok(host, '/api/listFoodDiaryDays', [day, day]);
			assert.equal(data.entries.length, 1);
			assert.equal(data.entries[0].app.supplementQuantity, 2);
			assert.equal(data.entries[0].app.nutrientValues.magnesium.amount, 70);
		}
	});
	await check('category rename preserves canonical id and exact historical ledger', async () => {
		const initial = {
			groups: [
				{ name: 'Auto e trasporti', items: ['Benzina', 'Manutenzione'] },
				{ name: 'Casa', items: ['Oggetti', 'Affitto', 'Acqua'] },
			],
			income: ['Stipendio'],
		};
		await db
			.prepare('INSERT INTO web_settings(key,doc,modified) VALUES(?,?,?)')
			.bind('finance-categories', JSON.stringify(initial), 1000)
			.run();
		const c = await ok('candidate', '/api/v2/finance/catalog');
		const command = {
			requestId: 'rollback-rename-1',
			expectedRevision: c.revision,
			command: { type: 'rename', id: 'fuel', name: 'Carburante', aliasPreviousName: true },
		};
		await ok('candidate', '/api/v2/finance/catalog', command, c.clientScope);
		const row = await db.prepare('SELECT category_id FROM finance_movement_category_v2 WHERE movement_source_row=1').first();
		assert.equal(row.category_id, 'fuel');
		assert.equal((await db.prepare('SELECT amount FROM movements WHERE source_row=1').first()).amount, -35);
		const current = await ok('candidate', '/api/getSettings', ['finance-categories']);
		assert.ok(current.doc.groups.flatMap((g) => g.items).includes('Carburante'));
	});
	for (const host of ['old-web', 'old-native']) {
		await check(host + ' reads renamed category after rollback', async () => {
			const r = await ok(host, '/api/getSettings', ['finance-categories']);
			assert.ok(r.doc.groups.flatMap((g) => g.items).includes('Carburante'), host + ' sees obsolete category after rollback');
		});
	}
	await check('rollback old native blind write cannot erase newer web stack settings', async () => {
		const stack = { id: 'x', name: 'Morning', items: [{ foodID: 'rollback-cap', name: 'Synthetic magnesium', quantity: 2 }] };
		await ok('candidate', '/api/saveSettings', ['supplement-stacks', { stacks: [stack] }, Date.now() - 100]);
		const s = await ok('candidate', '/api/v2/nutrition/stacks');
		await ok(
			'candidate',
			'/api/v2/nutrition/stacks',
			{ expectedToken: s.token, stacks: [{ ...stack, items: [{ ...stack.items[0], quantity: 3 }] }] },
			s.clientScope,
		);
		const old = await call('old-native', '/api/saveSettings', ['supplement-stacks', { stacks: [stack] }, Date.now() + 1000]);
		const after = await ok('candidate', '/api/v2/nutrition/stacks');
		assert.equal(after.stacks[0].items[0].quantity, 3, 'old blind write overwrote confirmed web dosage (HTTP ' + old.status + ')');
	});
} finally {
	await mf.dispose();
}
console.log(JSON.stringify({ kind: 'synthetic-code-rollback-only', results }, null, 2));
if (results.some((r) => r.status === 'BLOCK')) process.exitCode = 1;
