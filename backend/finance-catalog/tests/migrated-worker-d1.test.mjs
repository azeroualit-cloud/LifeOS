import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startStageWorker } from '../local/stage-worker.mjs';
import { initializeLegacySyntheticDB } from '../local/schema.mjs';
import { applySyntheticMigrations } from '../local/migrate-synthetic.mjs';
import { readLegacyMigrationSource } from '../infrastructure/legacy-source.mjs';
import { applyLegacyImport } from '../application/import-legacy.mjs';
import { readCatalog } from '../infrastructure/read.mjs';
import { readLegacyBudgetSource, applyBudgetMigration } from '../../finance-budget/application/migrate.mjs';

export async function migrateLegacyFixture(db) {
	await initializeLegacySyntheticDB(db);
	await applySyntheticMigrations(db);
	assert.equal((await applyLegacyImport(db, 'synthetic', await readLegacyMigrationSource(db))).status, 'applied');
	const cat = await readCatalog(db, 'synthetic');
	const roles = [
		{ categoryId: cat.categories.find((c) => c.name === 'Stipendio').id, role: 'salary' },
		{ categoryId: cat.categories.find((c) => c.name === 'Affitto').id, role: 'rent' },
	];
	assert.equal(
		(await applyBudgetMigration(db, 'synthetic', await readLegacyBudgetSource(db), cat, { roles, confirmed: true })).status,
		'applied',
	);
}
test('actual authenticated candidate Worker reads migrated synthetic data and native legacy projection, preserves history through rename', async () => {
	const stage = await startStageWorker({ seed: migrateLegacyFixture });
	try {
		const base = 'http://localhost',
			headers = {
				authorization: 'Basic ' + Buffer.from('nas:' + stage.password).toString('base64'),
				origin: base,
				'content-type': 'application/json',
			};
		const call = async (path, payload, scope) => {
			const response = await stage.mf.dispatchFetch(
				base + path,
				payload === undefined
					? { headers }
					: { method: 'POST', headers: { ...headers, ...(scope ? { 'x-lifeos-scope': scope } : {}) }, body: JSON.stringify(payload) },
			);
			return {
				status: response.status,
				body: response.headers.get('content-type')?.includes('application/json') ? await response.json() : await response.text(),
			};
		};
		const get = async (path) => {
			const r = await call(path);
			assert.equal(r.status, 200, path + ': ' + JSON.stringify(r.body));
			return r.body;
		};
		const cat = await get('/api/v2/finance/catalog'),
			fuel = cat.categories.find((c) => c.name === 'Benzina');
		assert.ok(fuel);
		const rename = await call(
			'/api/v2/finance/catalog',
			{
				requestId: 'synthetic-migration-rename',
				expectedRevision: cat.revision,
				command: { type: 'rename', id: fuel.id, name: 'Carburante', aliasPreviousName: true },
			},
			cat.clientScope,
		);
		assert.equal(rename.status, 200, JSON.stringify(rename.body));
		const legacy = await call('/api/getSettings', ['finance-categories']);
		assert.equal(legacy.status, 200);
		assert.ok(legacy.body.doc.groups.flatMap((g) => g.items).includes('Carburante'));
		assert.equal((await stage.DB.prepare('SELECT category,amount FROM movements WHERE source_row=1').first()).category, 'Benzina');
		assert.equal((await stage.DB.prepare('SELECT amount FROM movements WHERE source_row=1').first()).amount, -35);
		assert.equal(
			(await stage.DB.prepare('SELECT category_id FROM finance_movement_category_v2 WHERE movement_source_row=1').first()).category_id,
			fuel.id,
		);
		const paths = [
			'/api/v2/finance/movements?from=2026-10-01&to=2026-11-01&limit=50',
			'/api/v2/finance/period?last=2026-10&count=3',
			'/api/v2/finance/budget?month=2026-10',
			'/api/v2/finance/plans?month=2026-10',
			'/api/v2/finance/overview?day=2026-10-15',
			'/api/v2/finance/history?year=2026',
			'/api/v2/nutrition/day?day=2026-10-15',
			'/api/v2/nutrition/foods?id=legacy-magnesium',
			'/api/v2/activities?month=2026-10',
			'/api/v2/bloom',
			'/api/v2/habits?day=2026-10-15',
			'/api/v2/dashboard?day=2026-10-15',
			'/api/v2/health?from=2026-10-01&to=2026-10-15',
			'/api/v2/alerts',
			'/api/v2/admin/status',
		];
		const results = [];
		for (const p of paths) {
			const r = await call(p);
			results.push([p, r.status, r.status === 200 ? null : r.body]);
		}
		assert.deepEqual(
			results.filter((x) => x[1] !== 200),
			[],
		);
		assert.deepEqual((await stage.DB.prepare('PRAGMA foreign_key_check').all()).results, []);
	} finally {
		await stage.close();
	}
});
