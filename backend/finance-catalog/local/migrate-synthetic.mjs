import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { activityIntegrityStatements } from '../../activities/infrastructure/identity-integrity.mjs';
import { foodIntegrityStatements } from '../../nutrition/infrastructure/catalog-integrity.mjs';
import { bloomIntegrityStatements } from '../../bloom/infrastructure/integrity.mjs';
import { referenceRevisionStatements } from '../../stage/reference-revisions.mjs';

// Explicit ordered local rehearsal manifest. The two import receipt migrations
// are included; fixture seeding is deliberately NOT a migration.
const paths = [
	'../infrastructure/001-catalog.sql',
	'../infrastructure/002-import-receipt.sql',
	'../infrastructure/003-classification.sql',
	'../../finance-ledger/infrastructure/004-create-receipts.sql',
	'../../finance-ledger/infrastructure/005-edit-receipts.sql',
	'../../finance-budget/infrastructure/006-budget-profile.sql',
	'../../finance-budget/infrastructure/007-budget-import.sql',
	'../../nutrition/infrastructure/007-diary-receipts.sql',
	'../../bloom/infrastructure/008-bloom-receipts.sql',
	'../../habits/infrastructure/009-habit-receipts.sql',
	'../../finance-ledger/infrastructure/010-legacy-route.sql',
	'../../finance-ledger/infrastructure/011-row-identity.sql',
	'../../personal-events/012-receipts.sql',
	'../../personal-events/013-identity.sql',
	'../../bloom/infrastructure/014-tombstones.sql',
	'../../nutrition/infrastructure/015-food-catalog.sql',
	'../../activities/infrastructure/016-category-tombstones.sql',
	'../../activities/infrastructure/017-activity-tombstones.sql',
	'../../habits/infrastructure/018-routine-versions.sql',
	'../../bloom/infrastructure/019-collection-tombstones.sql',
	'../../activities/infrastructure/020-legacy-task-commands.sql',
	'../../finance-budget/infrastructure/021-budget-settings.sql',
	'../../finance-overview/022-planning-settings.sql',
	'../infrastructure/023-classification-batches.sql',
	'../../bloom/infrastructure/024-link-preview-cache.sql',
	'../../finance-overview/025-legacy-extra-status.sql',
	'../../common/026-import-gates.sql',
];
export const migrationManifest = Object.freeze([
	...paths.map((path) => ({ id: path.split('/').slice(-2).join('/') + '@' + path.split('/').filter((p) => p !== '..')[0], path })),
	{
		id: '027-integrity-and-reference-triggers',
		statements: () => [
			...referenceRevisionStatements(),
			...bloomIntegrityStatements(),
			...foodIntegrityStatements(),
			...activityIntegrityStatements(),
		],
	},
	{ id: '028-remove-known-legacy-food-revive', statements: () => ['DROP TRIGGER IF EXISTS web_foods_revive'] },
	{ id: '029-health-tombstones', path: '../../nutrition/infrastructure/029-health-tombstones.sql' },
]);
const hash = (s) => createHash('sha256').update(s).digest('hex');
async function load(m) {
	if (m.statements) {
		const statements = m.statements();
		return { ...m, statements, hash: hash(JSON.stringify(statements)) };
	}
	// Normalize line endings for equivalent checkout on Windows/Linux.
	const source = (await readFile(new URL(m.path, import.meta.url), 'utf8')).replace(/\r\n/g, '\n').replace(/^\uFEFF/, '');
	return {
		...m,
		hash: hash(source),
		statements: source
			.replace(/^\s*--.*$/gm, '')
			.split(';')
			.map((s) => s.trim())
			.filter(Boolean),
	};
}
export async function applySyntheticMigrations(db) {
	const marker = await db
		.prepare('SELECT id,kind FROM lifeos_stage_identity')
		.all()
		.catch(() => ({ results: [] }));
	if (marker.results.length !== 1 || marker.results[0].id !== 'lifeos-rework-1224-synthetic' || marker.results[0].kind !== 'synthetic')
		throw Error('Unverified synthetic database');
	return applyMigrations(db);
}
// This path accepts only the local file adapter created for a verified private
// backup copy. It is not exported by the HTTP service or any remote migration.
export async function applyBackupCloneMigrations(db, expectedHash) {
	if (db.localBackupClone !== true || !/^([a-f0-9]{64})$/i.test(expectedHash)) throw Error('Verified local backup clone required');
	const marker = await db.prepare('SELECT kind,backup_hash FROM lifeos_clone_identity').all();
	if (marker.results.length !== 1 || marker.results[0].kind !== 'backup-clone' || marker.results[0].backup_hash !== expectedHash)
		throw Error('Unverified backup clone identity');
	return applyMigrations(db);
}
async function applyMigrations(db) {
	const manifest = await Promise.all(migrationManifest.map(load));
	const priorTable = await db.prepare("SELECT name FROM sqlite_schema WHERE type='table' AND name='lifeos_migration_log'").first();
	const prior = priorTable ? (await db.prepare('SELECT id,hash,position FROM lifeos_migration_log ORDER BY position').all()).results : [];
	if (prior.length > manifest.length) throw Error('Unknown migration history');
	for (const [i, p] of prior.entries()) {
		if (p.position !== i + 1 || p.id !== manifest[i].id || p.hash !== manifest[i].hash) throw Error('Migration checksum or order mismatch');
	}
	const pending = manifest.slice(prior.length);
	const objects = new Map(
		(await db.prepare("SELECT name,sql FROM sqlite_schema WHERE name NOT GLOB 'sqlite_*'").all()).results.map((x) => [x.name, x.sql]),
	);
	const names = new Set(objects.keys());
	const revive = objects.get('web_foods_revive');
	// Existing historical objects may be adopted only by name AND exact tokenized
	// DDL (whitespace and IF NOT EXISTS are immaterial; quoted literals are not).
	const normalize = (sql) =>
		(sql ?? '')
			.replace(/^(CREATE\s+(?:UNIQUE\s+)?(?:TABLE|INDEX|TRIGGER))\s+IF\s+NOT\s+EXISTS\s+/i, '$1 ')
			.replace(/;\s*$/, '')
			.match(/'(?:''|[^'])*'|[A-Za-z0-9_]+|[^\s]/g)
			?.map((t) => (t.startsWith("'") ? t : t.toUpperCase()))
			.join(' ');
	if (revive) {
		const old = 'CREATE TRIGGER web_foods_revive AFTER INSERT ON web_foods BEGIN DELETE FROM web_food_tombstones WHERE id = new.id; END';
		if (normalize(revive) !== normalize(old) || prior.some((m) => m.id === '028-remove-known-legacy-food-revive'))
			throw Error('Unreceipted schema object: web_foods_revive');
	}
	if (!pending.length) return { applied: 0, verified: prior.length };
	const approved = new Set([
		'web_food_tombstones',
		'web_foods_updated',
		'web_food_tombstones_at',
		'web_foods_tombstone',
		'web_link_previews',
		'lo_revision110',
		...referenceRevisionStatements()
			.map((sql) => /^CREATE TRIGGER IF NOT EXISTS (\w+)/i.exec(sql)?.[1])
			.filter(Boolean),
	]);
	const statementsById = new Map();
	for (const m of pending) {
		const next = [];
		for (const sql of m.statements) {
			const created = /^CREATE\s+(?:UNIQUE\s+)?(?:TABLE|INDEX|TRIGGER)\s+(?:IF NOT EXISTS\s+)?([A-Za-z0-9_]+)/i.exec(sql)?.[1];
			if (created && names.has(created) && created !== 'os_meta') {
				if (!approved.has(created) || normalize(objects.get(created)) !== normalize(sql))
					throw Error('Unreceipted schema object: ' + created);
				continue;
			}
			next.push(sql);
		}
		statementsById.set(m.id, next);
	}
	if (names.has('os_meta')) {
		const cols = (await db.prepare('PRAGMA table_info(os_meta)').all()).results;
		if (!cols.some((c) => c.name === 'key' && c.pk === 1) || !cols.some((c) => c.name === 'value' && c.notnull === 1))
			throw Error('Incompatible legacy os_meta');
	}
	const batch = priorTable
		? []
		: [db.prepare('CREATE TABLE lifeos_migration_log(id TEXT PRIMARY KEY,hash TEXT NOT NULL,position INTEGER NOT NULL UNIQUE)')];
	for (const [i, m] of pending.entries()) {
		batch.push(...statementsById.get(m.id).map((s) => db.prepare(s)));
		batch.push(db.prepare('INSERT INTO lifeos_migration_log VALUES(?,?,?)').bind(m.id, m.hash, prior.length + i + 1));
	}
	await db.batch(batch);
	return { applied: pending.length, verified: prior.length };
}
