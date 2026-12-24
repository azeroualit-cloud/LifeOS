import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startStageWorker } from '../local/stage-worker.mjs';
async function fixture(s) {
	await s.DB.batch([
		s.DB.prepare("INSERT INTO finance_category_groups_v2(account_id,id,name,sort_order) VALUES('synthetic','historical','Storico',15)"),
		s.DB.prepare(
			"INSERT INTO finance_categories_v2(account_id,id,group_id,name,normalized_name,kind,sort_order) VALUES('synthetic','transfer','historical','Trasferimento','trasferimento','transfer',1),('synthetic','investment','historical','Investimento','investimento','other',2)",
		),
	]);
	const rows = [
		[11, 'Trasferimento', -50, 'Trade Republic', 'Revolut', 'App 4.0', 'PAIR', 'transfer'],
		[12, 'Trasferimento', 50, 'Revolut', 'Trade Republic', 'App 4.0', 'PAIR', 'transfer'],
		[13, 'Trasferimento', -70, 'Trade Republic', '', 'Ledger legacy', null, 'transfer'],
		[14, 'Investimento', 90, 'Trade Republic', '', 'Ledger legacy', null, 'investment'],
	];
	for (const [id, type, amount, account, counterpart, source, transfer, category] of rows) {
		await s.DB.prepare(
			"INSERT INTO movements(source_row,category,amount,actual_date,account,status,movement_type,description,counterparty_account,source_name,transfer_id,notes) VALUES(?,'Altro',?,'2026-10-15T00:00:00',?,'Eseguito',?, 'Originale',?,?,?,'Nota originale')",
		)
			.bind(id, amount, account, type, counterpart, source, transfer)
			.run();
		await s.DB.prepare("INSERT INTO finance_movement_category_v2 VALUES('synthetic',?,?,'Altro','manual',1)").bind(id, category).run();
	}
	const base = 'https://localhost',
		headers = {
			authorization: 'Basic ' + Buffer.from('nas:' + s.password).toString('base64'),
			origin: base,
			'content-type': 'application/json',
		};
	const post = (path, input) => s.mf.dispatchFetch(base + path, { method: 'POST', headers, body: JSON.stringify(input) });
	const get = async (id) => {
		const r = await post('/api/getMovement', [id]);
		assert.equal(r.status, 200);
		return await r.json();
	};
	const cmd = (row, requestId, over = {}) => ({
		row: row.source_row,
		requestId,
		type: row.movement_type,
		account: row.account,
		counterpart: row.counterparty_account,
		categoryId: row.categoryId,
		amount: Math.abs(row.amount),
		date: row.actual_date,
		name: row.description,
		months: 1,
		note: row.notes,
		budgetTreatment: 'auto',
		expectedRevision: row.catalogRevision,
		expectedToken: row.ledgerToken,
		...over,
	});
	return { post, get, cmd };
}
test('legacy transfer pair is edited and deleted atomically, stale mirror invalidates primary token, retry is exact', async () => {
	const s = await startStageWorker();
	try {
		const { post, get, cmd } = await fixture(s);
		const stale = await get(11);
		await s.DB.prepare("UPDATE movements SET notes='Other client note' WHERE source_row=12").run();
		assert.equal((await post('/api/editMovement', [cmd(stale, 'pair-stale-1', { amount: 60 })])).status, 409);
		assert.equal((await s.DB.prepare('SELECT amount FROM movements WHERE source_row=11').first()).amount, -50);
		const fresh = await get(11),
			edit = cmd(fresh, 'pair-edit-01', { amount: 60, date: '2026-10-16' });
		assert.equal((await post('/api/editMovement', [edit])).status, 200);
		assert.equal((await post('/api/editMovement', [edit])).status, 200);
		const rows = (
			await s.DB.prepare('SELECT amount,actual_date,notes FROM movements WHERE source_row IN (11,12) ORDER BY source_row').all()
		).results;
		assert.deepEqual(rows, [
			{ amount: -60, actual_date: '2026-10-16', notes: 'Nota originale' },
			{ amount: 60, actual_date: '2026-10-16', notes: 'Other client note' },
		]);
		assert.equal((await s.DB.prepare('SELECT count(*) n FROM account_balance_events WHERE movement_source_row IN (11,12)').first()).n, 4);
		const after = await get(12),
			proof = { requestId: 'pair-delete-1', expectedRevision: after.catalogRevision, expectedToken: after.ledgerToken };
		assert.equal((await post('/api/deleteMovement', [12, proof])).status, 200);
		assert.equal((await post('/api/deleteMovement', [12, proof])).status, 200);
		assert.equal((await s.DB.prepare('SELECT count(*) n FROM movements WHERE source_row IN (11,12)').first()).n, 0);
		assert.equal((await s.DB.prepare('SELECT count(*) n FROM account_balance_events WHERE movement_source_row IN (11,12)').first()).n, 6);
	} finally {
		await s.close();
	}
});
test('legacy singleton transfer and investment preserve sign, raw date, and do not invent mirror on edit', async () => {
	const s = await startStageWorker();
	try {
		const { post, get, cmd } = await fixture(s);
		for (const id of [13, 14]) {
			const r = await get(id);
			assert.equal(
				(await post('/api/editMovement', [cmd(r, 'legacy-single-' + id, { name: 'Corretto', note: 'Nota aggiornata' })])).status,
				200,
			);
			const row = await s.DB.prepare('SELECT amount, actual_date, description,notes FROM movements WHERE source_row=?').bind(id).first();
			assert.deepEqual(row, { amount: r.amount, actual_date: '2026-10-15T00:00:00', description: 'Corretto', notes: 'Nota aggiornata' });
		}
		assert.equal((await s.DB.prepare('SELECT count(*) n FROM movements').first()).n, 5);
		assert.equal((await s.DB.prepare('SELECT count(*) n FROM account_balance_events').first()).n, 0);
		const r = await get(14);
		assert.equal(
			(await post('/api/editMovement', [cmd(r, 'legacy-investment-reclassify', { type: 'Entrata', categoryId: 'salary', amount: 90 })]))
				.status,
			200,
		);
		assert.equal((await s.DB.prepare('SELECT movement_type,amount FROM movements WHERE source_row=14').first()).movement_type, 'Entrata');
	} finally {
		await s.close();
	}
});

test('web and native share transfer proof; a duplicate mirror inserted at commit leaves both balances untouched', async () => {
	const s = await startStageWorker();
	try {
		const { get } = await fixture(s);
		const { listMovements } = await import('../infrastructure/movements-read.mjs');
		const { editOrDeleteMovement } = await import('../../finance-ledger/application/edit-delete.mjs');
		const initial = await get(11),
			report = await listMovements(s.DB, 'synthetic', { from: '2026-10-01', to: '2026-11-01' }, 'single-principal');
		const web = report.rows.find((r) => r.row === 11);
		assert.equal(web.versionToken, initial.ledgerToken);
		assert.equal(web.pairedTransfer, true);
		assert.equal(web.editable, true);
		assert.equal(report.rows.find((r) => r.row === 13).pairedTransfer, false);
		assert.equal(report.rows.find((r) => r.row === 14).editable, true);
		let armed = false,
			raced = false;
		const proxy = {
			prepare(sql) {
				if (sql.includes('INSERT INTO finance_ledger_edit_receipts_v2')) armed = true;
				return s.DB.prepare(sql);
			},
			async batch(steps) {
				if (armed && !raced) {
					raced = true;
					await s.DB.prepare(
						"INSERT INTO movements(source_row,category,amount,actual_date,account,status,movement_type,counterparty_account,source_name,transfer_id) VALUES(15,'Altro',50,'2026-10-15T00:00:00','Revolut','Eseguito','Trasferimento','Trade Republic','App 4.0','PAIR')",
					).run();
				}
				return s.DB.batch(steps);
			},
		};
		const request = {
			row: 11,
			requestId: 'pair-race-01',
			action: 'edit',
			expectedToken: web.versionToken,
			expectedRevision: report.revision,
			categoryId: web.categoryId,
			name: 'New',
			date: '2026-10-15',
			amountCents: 8000,
		};
		assert.equal((await editOrDeleteMovement(proxy, 'synthetic', request, 'single-principal', '2026-12-24')).status, 'stale');
		assert.equal(raced, true);
		assert.equal((await s.DB.prepare('SELECT amount FROM movements WHERE source_row=11').first()).amount, -50);
		assert.equal((await s.DB.prepare('SELECT count(*) n FROM account_balance_events').first()).n, 0);
		assert.equal((await s.DB.prepare('SELECT count(*) n FROM finance_ledger_edit_receipts_v2').first()).n, 0);
		assert.equal((await get(11)).editable, false);
	} finally {
		await s.close();
	}
});
