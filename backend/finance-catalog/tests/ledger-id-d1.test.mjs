import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startLocal } from '../local/server.mjs';
import { readEditState } from '../../finance-ledger/infrastructure/edit-write.mjs';
import { editOrDeleteMovement } from '../../finance-ledger/application/edit-delete.mjs';
import { createTransaction } from '../../finance-ledger/application/create.mjs';
import { sha256 } from '../../common/hash.mjs';

test('movement ID cannot be reused after deleting a high legacy row without balance events', async () => {
	const app = await startLocal();
	try {
		const db = app.DB;
		await db
			.prepare(
				"INSERT INTO movements(source_row,category,amount,actual_date,account,status,movement_type,description) VALUES(99,'Benzina',-10,'2026-10-10','Trade Republic','In attesa','Spesa','Legacy pending')",
			)
			.run();
		const old = await readEditState(db, 'synthetic', 99, 'single-principal');
		const removed = await editOrDeleteMovement(
			db,
			'synthetic',
			{
				requestId: 'deleted-high-row',
				action: 'delete',
				row: 99,
				expectedRevision: old.revision,
				expectedToken: await sha256(old.movement.fingerprint),
			},
			'single-principal',
			'2026-12-24',
		);
		assert.equal(removed.status, 'applied');
		assert.equal((await db.prepare('SELECT count(*) n FROM account_balance_events WHERE movement_source_row=99').first()).n, 0);
		const next = await createTransaction(
			db,
			'synthetic',
			{
				requestId: 'next-new-id-01',
				expectedRevision: old.revision,
				type: 'Spesa',
				account: 'Trade Republic',
				name: 'New expense',
				date: '2026-10-10',
				amountCents: 1000,
				categoryId: 'fuel',
				budgetTreatment: 'ordinary',
			},
			'single-principal',
			'2026-12-24',
		);
		assert.equal(next.status, 'applied');
		assert.ok((await db.prepare("SELECT source_row FROM movements WHERE import_id='APP-next-new-id-01'").first()).source_row > 99);
	} finally {
		await app.close();
	}
});
