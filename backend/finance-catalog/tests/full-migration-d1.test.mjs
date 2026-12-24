import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { randomUUID } from 'node:crypto';
import { initializeLegacySyntheticDB } from '../local/schema.mjs';
import { applySyntheticMigrations, migrationManifest } from '../local/migrate-synthetic.mjs';
import { readLegacyMigrationSource } from '../infrastructure/legacy-source.mjs';
import { applyLegacyImport } from '../application/import-legacy.mjs';
import { readCatalog } from '../infrastructure/read.mjs';
import { readLegacyBudgetSource, applyBudgetMigration } from '../../finance-budget/application/migrate.mjs';
import { legacyPicker } from '../application/legacy-picker.mjs';

async function fixture() {
	const mf = new Miniflare(
		convertV4MiniflareOptions({
			modules: true,
			script: 'export default {fetch(){return new Response("synthetic migration")}}',
			compatibilityDate: '2026-12-01',
			d1Databases: { DB: 'synthetic-migration-' + randomUUID() },
			d1Persist: false,
		}),
	);
	const db = await mf.getD1Database('DB');
	await initializeLegacySyntheticDB(db);
	return { mf, db };
}
async function snapshot(db, tables) {
	const result = await db.batch(tables.map((t) => db.prepare('SELECT * FROM "' + t + '" ORDER BY 1')));
	return Object.fromEntries(tables.map((t, i) => [t, result[i].results]));
}
test('legacy-only synthetic DB migrates every additive schema, imports category/budget and preserves all old rows', async () => {
	const { mf, db } = await fixture();
	try {
		const tables = (
			await db
				.prepare("SELECT name FROM sqlite_schema WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' ORDER BY name")
				.all()
		).results.map((r) => r.name);
		assert.ok(!tables.includes('finance_catalog_revision'));
		assert.ok(!tables.includes('web_diary_v2_receipts'));
		const before = await snapshot(db, tables);
		const applied = await applySyntheticMigrations(db);
		assert.equal(applied.applied, migrationManifest.length);
		assert.deepEqual(await applySyntheticMigrations(db), { applied: 0, verified: migrationManifest.length });
		const source = await readLegacyMigrationSource(db);
		assert.equal((await applyLegacyImport(db, 'synthetic', source)).status, 'applied');
		const cat = await readCatalog(db, 'synthetic');
		assert.deepEqual(legacyPicker(cat), {
			groups: [
				{ name: 'Auto', items: ['Benzina'] },
				{ name: 'Casa', items: ['Affitto'] },
			],
			income: ['Stipendio'],
		});
		const roles = [
			{ categoryId: cat.categories.find((c) => c.name === 'Stipendio').id, role: 'salary' },
			{ categoryId: cat.categories.find((c) => c.name === 'Affitto').id, role: 'rent' },
		];
		const budget = await readLegacyBudgetSource(db);
		assert.deepEqual(await applyBudgetMigration(db, 'synthetic', budget, cat, { roles, confirmed: true }), {
			status: 'applied',
			profileRevision: 1,
		});
		assert.deepEqual(await applyBudgetMigration(db, 'synthetic', budget, cat, { roles, confirmed: true }), {
			status: 'applied',
			profileRevision: 1,
		});
		assert.equal((await db.prepare('SELECT COUNT(*) n FROM finance_movement_category_v2').first()).n, 2);
		assert.equal((await db.prepare('SELECT estimate_cents FROM finance_budget_fixed_v2').first()).estimate_cents, 50000);
		assert.deepEqual(await snapshot(db, tables), before);
		assert.deepEqual((await db.prepare('PRAGMA foreign_key_check').all()).results, []);
	} finally {
		await mf.dispose();
	}
});
test('migration ledger refuses tampered checksum and unmarked DB; failure before receipt leaves no partial migration', async () => {
	const { mf, db } = await fixture();
	try {
		await db.prepare('DELETE FROM lifeos_stage_identity').run();
		await assert.rejects(applySyntheticMigrations(db), /synthetic/i);
		await db.prepare("INSERT INTO lifeos_stage_identity VALUES('lifeos-rework-1224-synthetic','synthetic')").run();
		const broken = {
			prepare: db.prepare.bind(db),
			batch: (statements) =>
				db.batch([...statements, db.prepare('INSERT INTO lifeos_migration_log VALUES(?,?,?)').bind('late-failure', 'wrong', 1)]),
		};
		await assert.rejects(applySyntheticMigrations(broken), /UNIQUE/i);
		assert.equal(await db.prepare("SELECT name FROM sqlite_schema WHERE name='lifeos_migration_log'").first(), null);
		assert.equal(await db.prepare("SELECT name FROM sqlite_schema WHERE name='finance_catalog_revision'").first(), null);
		await applySyntheticMigrations(db);
		const first = migrationManifest[0].id;
		await db.prepare('UPDATE lifeos_migration_log SET hash=? WHERE id=?').bind('bad', first).run();
		await assert.rejects(applySyntheticMigrations(db), /checksum/i);
	} finally {
		await mf.dispose();
	}
});
