import { activityIntegrityStatements } from '../../activities/infrastructure/identity-integrity.mjs';
import { foodIntegrityStatements } from '../../nutrition/infrastructure/catalog-integrity.mjs';
import { bloomIntegrityStatements } from '../../bloom/infrastructure/integrity.mjs';
import { referenceRevisionStatements } from '../../stage/reference-revisions.mjs';
import { readFile } from 'node:fs/promises';
const scripts = [
	'./ledger.sql',
	'../../common/026-import-gates.sql',
	'../infrastructure/001-catalog.sql',
	'../infrastructure/003-classification.sql',
	'../infrastructure/023-classification-batches.sql',
	'../../finance-ledger/infrastructure/004-create-receipts.sql',
	'../../finance-ledger/infrastructure/005-edit-receipts.sql',
	'../../finance-ledger/infrastructure/010-legacy-route.sql',
	'../../finance-ledger/infrastructure/011-row-identity.sql',
	'../../finance-budget/infrastructure/006-budget-profile.sql',
	'../../finance-budget/infrastructure/021-budget-settings.sql',
	'../../finance-overview/022-planning-settings.sql',
	'../../finance-overview/025-legacy-extra-status.sql',
	'./fixture.sql',
	'../../activities/infrastructure/local.sql',
	'../../activities/infrastructure/016-category-tombstones.sql',
	'../../activities/infrastructure/017-activity-tombstones.sql',
	'../../activities/infrastructure/020-legacy-task-commands.sql',
	'../../nutrition/infrastructure/local.sql',
	'../../nutrition/infrastructure/007-diary-receipts.sql',
	'../../nutrition/infrastructure/015-food-catalog.sql',
	'../../nutrition/infrastructure/029-health-tombstones.sql',
	'../../bloom/infrastructure/local.sql',
	'../../bloom/infrastructure/024-link-preview-cache.sql',
	'../../bloom/infrastructure/008-bloom-receipts.sql',
	'../../bloom/infrastructure/014-tombstones.sql',
	'../../bloom/infrastructure/019-collection-tombstones.sql',
	'../../habits/infrastructure/local.sql',
	'../../habits/infrastructure/009-habit-receipts.sql',
	'../../habits/infrastructure/018-routine-versions.sql',
	'../../alerts/local.sql',
	'../../personal-events/012-receipts.sql',
	'../../personal-events/013-identity.sql',
];
export async function initializeSyntheticDB(DB) {
	for (const name of scripts) {
		const source = (await readFile(new URL(name, import.meta.url), 'utf8')).replace(/^\s*--.*$/gm, '');
		await DB.batch(
			source
				.split(';')
				.map((s) => s.trim())
				.filter(Boolean)
				.map((s) => DB.prepare(s)),
		);
	}
	await DB.batch(
		[...referenceRevisionStatements(), ...bloomIntegrityStatements(), ...foodIntegrityStatements(), ...activityIntegrityStatements()].map(
			(sql) => DB.prepare(sql),
		),
	);
}

export async function initializeLegacySyntheticDB(DB) {
	const base = [
		'./ledger.sql',
		'../../activities/infrastructure/local.sql',
		'../../nutrition/infrastructure/local.sql',
		'../../bloom/infrastructure/local.sql',
		'../../habits/infrastructure/local.sql',
		'../../alerts/local.sql',
		'./legacy-import-fixture.sql',
	];
	for (const name of base) {
		const source = (await readFile(new URL(name, import.meta.url), 'utf8')).replace(/^\s*--.*$/gm, '');
		await DB.batch(
			source
				.split(';')
				.map((s) => s.trim())
				.filter(Boolean)
				.map((s) => DB.prepare(s)),
		);
	}
}
