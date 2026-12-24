import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { randomUUID } from 'node:crypto';
import { readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { initializeLegacySyntheticDB } from '../local/schema.mjs';
import { applySyntheticMigrations, migrationManifest } from '../local/migrate-synthetic.mjs';
import { readLegacyMigrationSource } from '../infrastructure/legacy-source.mjs';
import { applyLegacyImport } from '../application/import-legacy.mjs';
import { readCatalog } from '../infrastructure/read.mjs';
import { readLegacyBudgetSource, applyBudgetMigration } from '../../finance-budget/application/migrate.mjs';
import { legacyPicker } from '../application/legacy-picker.mjs';
import { referenceRevisionStatements } from '../../stage/reference-revisions.mjs';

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

test('known legacy tombstones and reference revisions are adopted without resetting history; revive trigger removed, unknown schema rejected', async () => {
	const { mf, db } = await fixture();
	try {
		const ddl = [
			'CREATE TABLE web_food_tombstones (id TEXT PRIMARY KEY, at TEXT NOT NULL)',
			'CREATE INDEX web_foods_updated ON web_foods(updated_at)',
			'CREATE INDEX web_food_tombstones_at ON web_food_tombstones(at)',
			'CREATE TABLE web_link_previews(url TEXT PRIMARY KEY,data TEXT NOT NULL,ok INTEGER NOT NULL DEFAULT 0,fetched_at INTEGER NOT NULL)',
			"CREATE TRIGGER web_foods_tombstone AFTER DELETE ON web_foods BEGIN INSERT OR REPLACE INTO web_food_tombstones(id, at) VALUES (old.id, strftime('%Y-%m-%dT%H:%M:%fZ','now')); END",
			'CREATE TRIGGER web_foods_revive AFTER INSERT ON web_foods BEGIN DELETE FROM web_food_tombstones WHERE id = new.id; END',
			...referenceRevisionStatements(),
		];
		await db.batch(ddl.map((s) => db.prepare(s)));
		await db.batch([
			db.prepare("INSERT INTO web_food_tombstones VALUES('gone-before-migration','2026-10-12T10:00:00Z')"),
			db.prepare("UPDATE lo_revision110 SET rev=42 WHERE area='food'"),
			db.prepare("INSERT INTO web_link_previews VALUES('https://synthetic.invalid','{}',1,42)"),
		]);
		await applySyntheticMigrations(db);
		assert.equal((await db.prepare("SELECT rev FROM lo_revision110 WHERE area='food'").first()).rev, 42);
		assert.equal(
			(await db.prepare("SELECT at FROM web_food_tombstones WHERE id='gone-before-migration'").first()).at,
			'2026-10-12T10:00:00Z',
		);
		assert.equal(await db.prepare("SELECT name FROM sqlite_schema WHERE name='web_foods_revive'").first(), null);
		assert.equal(
			(await db.prepare("SELECT fetched_at FROM web_link_previews WHERE url='https://synthetic.invalid'").first()).fetched_at,
			42,
		);
		await assert.rejects(
			db.prepare("INSERT INTO web_foods(id,name,updated_at) VALUES('gone-before-migration','Oops','2026-12-24')").run(),
			/permanently deleted/i,
		);
		await db
			.prepare('CREATE TRIGGER web_foods_revive AFTER INSERT ON web_foods BEGIN DELETE FROM web_food_tombstones WHERE id = new.id; END')
			.run();
		await assert.rejects(applySyntheticMigrations(db), /schema object/i);
	} finally {
		await mf.dispose();
	}
	const bad = await fixture();
	try {
		await bad.db.prepare('CREATE TABLE web_food_tombstones(id TEXT PRIMARY KEY, at INTEGER)').run();
		await assert.rejects(applySyntheticMigrations(bad.db), /schema object/i);
		assert.equal(await bad.db.prepare("SELECT name FROM sqlite_schema WHERE name='finance_catalog_revision'").first(), null);
	} finally {
		await bad.mf.dispose();
	}
});

test('every numbered SQL migration is present once in the ordered manifest', () => {
	const backend = fileURLToPath(new URL('../../', import.meta.url));
	function walk(dir) {
		return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
			e.isDirectory()
				? ['node_modules', 'tests', 'local'].includes(e.name)
					? []
					: walk(resolve(dir, e.name))
				: /^\d+-.+\.sql$/.test(e.name)
					? [resolve(dir, e.name)]
					: [],
		);
	}
	const sources = walk(backend).sort();
	const listed = migrationManifest
		.filter((x) => x.path)
		.map((x) => fileURLToPath(new URL('../local/' + x.path, import.meta.url)))
		.sort();
	assert.deepEqual(listed, sources);
	assert.equal(new Set(migrationManifest.map((x) => x.id)).size, migrationManifest.length);
});
