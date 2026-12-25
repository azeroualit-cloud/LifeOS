import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startStageWorker } from '../local/stage-worker.mjs';
import production from '../../production/worker.mjs';
import { runServerAlerts } from '../../alerts/scheduler.mjs';
const now = new Date('2026-12-25T06:00:00Z');
const rule = {
	id: 'mg',
	name: 'Magnesio basso',
	type: 'micronutrientBelow',
	enabled: true,
	time: '20:00',
	days: [5],
	delivery: 'quiet',
	params: { nutrient: 'magnesium', percent: 40, days: 2 },
};
const doc = { version: 2, rules: [rule], weekly: { enabled: false }, futureField: 'preserve' };
async function seed(db, document = doc) {
	await db.prepare("INSERT INTO web_settings(key,doc,modified) VALUES('alerts',?,1)").bind(JSON.stringify(document)).run();
	for (const [index, day] of ['2026-12-23', '2026-12-24'].entries()) {
		await db
			.prepare('INSERT INTO web_food_diary(id,day,at,name,app) VALUES(?,?,?,?,?)')
			.bind(
				`10000000-0000-4000-8000-00000000000${index}`,
				day,
				day + 'T11:00:00Z',
				'Fixture',
				JSON.stringify({ nutrientValues: { magnesium: { amount: 50 } } }),
			)
			.run();
	}
}
const raw = async (db) => await db.prepare("SELECT doc,modified FROM web_settings WHERE key='alerts'").first();
const read = async (db) => JSON.parse((await raw(db)).doc);
test('canonical cron prepares native inbox once, uses shared micronutrient reference, never logs dispatch', async () => {
	const s = await startStageWorker();
	try {
		await seed(s.DB);
		assert.equal((await runServerAlerts(s.DB, 'synthetic', 'single-principal', now)).status, 'written');
		const d = await read(s.DB),
			item = d.inbox.items[0];
		assert.equal(d.futureField, 'preserve');
		assert.equal(item.id, 'srv-mg-2026-12-25');
		assert.equal(item.at, '2026-12-25T19:00:00.000Z');
		assert.equal(item.delivery, 'quiet');
		assert.match(item.body, /14%/);
		const previous = await raw(s.DB);
		assert.equal((await runServerAlerts(s.DB, 'synthetic', 'single-principal', new Date('2026-12-25T07:00:00Z'))).status, 'unchanged');
		assert.deepEqual(await raw(s.DB), previous);
		assert.equal((await s.DB.prepare('SELECT count(*) n FROM web_alert_log').first()).n, 0);
	} finally {
		await s.close();
	}
});
test('unknown or estimated observations, disabled rule, quiet hours and mismatched owner fail closed', async () => {
	const s = await startStageWorker();
	try {
		await seed(s.DB);
		await s.DB.prepare("UPDATE web_food_diary SET app='{}' WHERE day='2026-12-24'").run();
		await runServerAlerts(s.DB, 'synthetic', 'single-principal', now);
		assert.equal((await read(s.DB)).inbox.items.length, 0);
		await s.DB.prepare("UPDATE web_food_diary SET app=? WHERE day='2026-12-24'")
			.bind(JSON.stringify({ nutrientValues: { magnesium: { amount: 50, estimateSource: 'fixture' } } }))
			.run();
		await runServerAlerts(s.DB, 'synthetic', 'single-principal', now);
		assert.equal((await read(s.DB)).inbox.items.length, 0);
		await s.DB.prepare("UPDATE web_food_diary SET app=? WHERE day='2026-12-24'")
			.bind(JSON.stringify({ nutrientValues: { magnesium: { amount: 0 } } }))
			.run();
		await runServerAlerts(s.DB, 'synthetic', 'single-principal', now);
		assert.match((await read(s.DB)).inbox.items[0].body, /7%/);
		const current = await read(s.DB);
		current.quiet = { from: '19:00', to: '07:00' };
		await s.DB.prepare("UPDATE web_settings SET doc=?,modified=modified+1 WHERE key='alerts'").bind(JSON.stringify(current)).run();
		await runServerAlerts(s.DB, 'synthetic', 'single-principal', now);
		assert.equal((await read(s.DB)).inbox.items.length, 0);
		await assert.rejects(() => runServerAlerts(s.DB, 'another', 'single-principal', now));
	} finally {
		await s.close();
	}
});
test('production handler exists and native/read-only scheduled invocation never opens DB', async () => {
	assert.equal(typeof production.scheduled, 'function');
	const guarded = (access, mode) => ({
		LIFEOS_RELEASE_ACCESS: access,
		LIFEOS_AUTH_MODE: mode,
		get DB() {
			throw Error('must not touch DB');
		},
	});
	await production.scheduled({}, guarded('read-only', 'cloudflare-access'));
	await production.scheduled({}, guarded('normal', 'password'));
});

test('native cannot forge server inbox and changing a rule invalidates its obsolete notification', async () => {
	const s = await startStageWorker();
	try {
		await seed(s.DB);
		await runServerAlerts(s.DB, 'synthetic', 'single-principal', now);
		const base = 'http://localhost',
			headers = {
				authorization: 'Basic ' + Buffer.from('nas:' + s.password).toString('base64'),
				origin: base,
				'content-type': 'application/json',
			};
		const post = (path, input) => s.mf.dispatchFetch(base + path, { method: 'POST', headers, body: JSON.stringify(input) });
		let result = await (await post('/api/getSettings', ['alerts'])).json();
		const forged = { ...result.doc, inbox: { items: [{ id: 'forged', rule: 'mg' }] } };
		assert.equal((await post('/api/saveSettings', ['alerts', forged, 100, result.token])).status, 200);
		assert.equal((await read(s.DB)).inbox.items[0].id, 'srv-mg-2026-12-25');
		result = await (await post('/api/getSettings', ['alerts'])).json();
		const changed = { ...result.doc, rules: [{ ...rule, enabled: false }] };
		assert.equal((await post('/api/saveSettings', ['alerts', changed, 101, result.token])).status, 200);
		assert.deepEqual((await read(s.DB)).inbox.items, []);
	} finally {
		await s.close();
	}
});

test('concurrent cron ticks converge, goals change before atomic write causes conflict', async () => {
	const s = await startStageWorker();
	try {
		await seed(s.DB);
		const results = await Promise.all([
			runServerAlerts(s.DB, 'synthetic', 'single-principal', now),
			runServerAlerts(s.DB, 'synthetic', 'single-principal', now),
		]);
		assert.equal(results.filter((x) => x.status === 'written').length, 1);
		assert.equal((await read(s.DB)).inbox.items.length, 1);
		await s.DB.prepare("UPDATE web_food_diary SET app='{}' WHERE day='2026-12-24'").run();
		const proxy = {
			batch: (x) => s.DB.batch(x),
			prepare(sql) {
				const stmt = s.DB.prepare(sql);
				if (!sql.startsWith('UPDATE web_settings SET doc=')) return stmt;
				return {
					bind(...args) {
						const bound = stmt.bind(...args);
						return {
							async run() {
								await s.DB.prepare("INSERT INTO web_settings VALUES('nutrition-goals','{}',2)").run();
								return bound.run();
							},
						};
					},
				};
			},
		};
		const stale = await runServerAlerts(proxy, 'synthetic', 'single-principal', new Date('2026-12-25T07:00:00Z'));
		assert.equal(stale.status, 'conflict');
		assert.equal((await read(s.DB)).inbox.items.length, 1);
	} finally {
		await s.close();
	}
});

import { systemPlan, romeInstant } from '../../alerts/scheduler-plan.mjs';
import { initializeLegacySyntheticDB } from '../local/schema.mjs';
import { applySyntheticMigrations } from '../local/migrate-synthetic.mjs';
import { readLegacyMigrationSource } from '../infrastructure/legacy-source.mjs';
import { applyLegacyImport } from '../application/import-legacy.mjs';
import { randomUUID } from 'node:crypto';

test('system notification defers through quiet hours once, does not reissue after due; DST instants validated', () => {
	const t = new Date('2026-12-24T23:00:00Z');
	const stale = t.getTime() - 4 * 86400000;
	const initial = {
		version: 2,
		rules: [{ id: 'sys', type: 'systemHealth', enabled: true, delivery: 'quiet' }],
		quiet: { from: '22:00', to: '07:00' },
	};
	const a = systemPlan(initial, stale, false, t);
	assert.equal(a.message.at, '2026-12-25T06:00:00.000Z');
	const saved = { ...initial, system: a.system, inbox: { items: [a.message] } };
	const b = systemPlan(saved, stale, false, new Date('2026-12-25T03:00:00Z'));
	assert.equal(b.message.id, a.message.id);
	assert.equal(b.message.at, a.message.at);
	assert.equal(systemPlan(saved, stale, false, new Date('2026-12-25T06:01:00Z')).message, null);
	assert.equal(systemPlan({ ...saved, inbox: { items: [] } }, stale, false, new Date('2026-12-25T03:00:00Z')).message, null);
	assert.equal(romeInstant('2026-03-29', '02:30'), null);
	assert.equal(romeInstant('2026-10-25', '02:30').toISOString(), '2026-10-25T00:30:00.000Z');
});

test('production scheduled handler validates real release identity and writes inbox only in normal web mode', async () => {
	const dataset = randomUUID(),
		principal = 'nas:' + dataset;
	const s = await startStageWorker({
		seed: async (db) => {
			await initializeLegacySyntheticDB(db);
			await applySyntheticMigrations(db);
			assert.equal((await applyLegacyImport(db, principal, await readLegacyMigrationSource(db))).status, 'applied');
			await db.batch([
				db.prepare('DROP TABLE lifeos_stage_identity'),
				db.prepare('CREATE TABLE lifeos_release_identity(id,kind,principal)'),
				db.prepare('INSERT INTO lifeos_release_identity VALUES(?,?,?)').bind(dataset, 'production', principal),
			]);
		},
	});
	try {
		await s.DB.prepare("INSERT INTO web_settings VALUES('alerts',?,1)")
			.bind(JSON.stringify({ version: 2, rules: [], weekly: { enabled: false } }))
			.run();
		const env = {
			DB: s.DB,
			LIFEOS_RELEASE_MODE: 'production',
			LIFEOS_RELEASE_ACCESS: 'normal',
			LIFEOS_AUTH_MODE: 'cloudflare-access',
			LIFEOS_DATASET_ID: dataset,
			DATASET_PRINCIPAL: principal,
			LIFEOS_ALLOWED_ORIGINS: '["https://web.invalid"]',
			ACCESS_EMAIL: 'owner@example.invalid',
			ACCESS_ISSUER: 'https://test-team.cloudflareaccess.com',
			ACCESS_AUDIENCE: 'a'.repeat(64),
			AUTH_LIMITER: { limit: async () => ({ success: true }) },
		};
		const before = await raw(s.DB);
		await production.scheduled({}, { ...env, LIFEOS_RELEASE_ACCESS: 'read-only' });
		assert.deepEqual(await raw(s.DB), before);
		await production.scheduled({}, env);
		assert.equal((await read(s.DB)).system.checks[0].ok, true);
		const after = await raw(s.DB);
		await s.DB.prepare("UPDATE lifeos_release_identity SET kind='synthetic'").run();
		await assert.rejects(() => production.scheduled({}, env), /Unverified release dataset/);
		assert.deepEqual(await raw(s.DB), after);
	} finally {
		await s.close();
	}
});
