import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startLocal } from '../local/server.mjs';
import { recordLegacyTransaction } from '../../finance-ledger/application/legacy-record.mjs';
import { changeCatalog } from '../application/mutate.mjs';
const payload = {
	requestId: 'native-legacy-01',
	type: 'Spesa',
	account: 'Trade Republic',
	counterpart: 'Trade Republic',
	category: 'Benzina',
	name: 'Legacy fuel',
	date: '2026-10-15',
	amount: 20.01,
	months: 1,
	note: '',
	budgetTreatment: 'ordinary',
	includedInSnapshot: false,
	expenseRoutingVersion: 1,
	expenseDestination: 'ordinary',
	row: 0,
};
test('trusted legacy recordTransaction callback resolves old exact label after rename and preserves legacy retry fingerprint', async () => {
	const app = await startLocal();
	try {
		const db = app.DB;
		await changeCatalog(db, 'synthetic', {
			requestId: 'rename-before',
			expectedRevision: 1,
			command: { type: 'rename', id: 'fuel', name: 'Carburante', aliasPreviousName: true },
		});
		assert.equal(await recordLegacyTransaction(db, 'synthetic', payload, 'single-principal', '2026-12-24'), true);
		await changeCatalog(db, 'synthetic', {
			requestId: 'rename-after',
			expectedRevision: 2,
			command: { type: 'rename', id: 'fuel', name: 'Combustibile', aliasPreviousName: true },
		});
		assert.equal(await recordLegacyTransaction(db, 'synthetic', payload, 'single-principal', '2026-12-24'), true);
		await assert.rejects(
			recordLegacyTransaction(db, 'synthetic', { ...payload, amount: 21 }, 'single-principal', '2026-12-24'),
			/request/i,
		);
		const row = await db.prepare("SELECT amount,category FROM movements WHERE import_id='APP-native-legacy-01'").first();
		assert.deepEqual(row, { amount: -20.01, category: 'Carburante' });
		assert.equal((await db.prepare("SELECT count(*) n FROM movements WHERE import_id='APP-native-legacy-01'").first()).n, 1);
		const stored = JSON.parse(
			(await db.prepare("SELECT fingerprint FROM finance_write_requests WHERE id='native-legacy-01'").first()).fingerprint,
		);
		assert.equal(stored.category, 'Benzina');
		assert.equal(stored.counterpart, 'Trade Republic');
	} finally {
		await app.close();
	}
});

test('native stable category command rejects stale catalog and mismatched identity before recording', async () => {
	const app = await startLocal();
	try {
		const db = app.DB;
		for (const [id, revision, categoryId] of [
			['stale-native', 0, 'fuel'],
			['wrong-native', 1, 'missing'],
		]) {
			await assert.rejects(
				recordLegacyTransaction(
					db,
					'synthetic',
					{ ...payload, requestId: id, expectedRevision: revision, categoryId },
					'single-principal',
					'2026-12-24',
				),
				/revision|category/i,
			);
			assert.equal(
				(
					await db
						.prepare('SELECT count(*) n FROM movements WHERE import_id=?')
						.bind('APP-' + id)
						.first()
				).n,
				0,
			);
		}
		assert.equal(
			await recordLegacyTransaction(
				db,
				'synthetic',
				{ ...payload, requestId: 'stable-native', expectedRevision: 1, categoryId: 'fuel' },
				'single-principal',
				'2026-12-24',
			),
			true,
		);
	} finally {
		await app.close();
	}
});
