import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startStageWorker } from '../local/stage-worker.mjs';
test('native delete movement requires exact identity and revision, reversal once and no stale deletes', async () => {
	const s = await startStageWorker();
	try {
		const base = 'http://localhost',
			headers = {
				authorization: 'Basic ' + Buffer.from('nas:' + s.password).toString('base64'),
				origin: base,
				'content-type': 'application/json',
			};
		const post = (path, input) => s.mf.dispatchFetch(base + path, { method: 'POST', headers, body: JSON.stringify(input) });
		const d = await (await post('/api/getMovement', [1])).json();
		assert.equal(typeof d.ledgerToken, 'string');
		assert.equal((await post('/api/deleteMovement', [1])).status, 409);
		assert.ok(await s.DB.prepare('SELECT source_row FROM movements WHERE source_row=1').first());
		await s.DB.prepare("UPDATE movements SET description='New description' WHERE source_row=1").run();
		const old = { requestId: 'synthetic-delete-old', expectedRevision: d.catalogRevision, expectedToken: d.ledgerToken };
		assert.equal((await post('/api/deleteMovement', [1, old])).status, 409);
		const fresh = await (await post('/api/getMovement', [1])).json();
		const cmd = { requestId: 'synthetic-delete-new', expectedRevision: fresh.catalogRevision, expectedToken: fresh.ledgerToken };
		assert.equal((await post('/api/deleteMovement', [1, cmd])).status, 200);
		assert.equal((await post('/api/deleteMovement', [1, cmd])).status, 200);
		assert.equal(await s.DB.prepare('SELECT source_row FROM movements WHERE source_row=1').first(), null);
		assert.equal((await s.DB.prepare('SELECT COUNT(*) AS n FROM account_balance_events WHERE movement_source_row=1').first()).n, 1);
		assert.equal(
			(await s.DB.prepare('SELECT delta_cents FROM account_balance_events WHERE movement_source_row=1').first()).delta_cents,
			3500,
		);
	} finally {
		await s.close();
	}
});
test('native edit uses exact movement revision and receipt, preserves notes and rejects stale versions', async () => {
	const stage = await startStageWorker();
	try {
		const origin = 'https://localhost',
			headers = {
				authorization: 'Basic ' + Buffer.from('nas:' + stage.password).toString('base64'),
				origin,
				'content-type': 'application/json',
				'x-lifeos-plans-version': '2',
			};
		const post = (path, input) => stage.mf.dispatchFetch(origin + path, { method: 'POST', headers, body: JSON.stringify(input) });
		const first = await (await post('/api/getMovement', [1])).json();
		const cmd = {
			requestId: 'native-edit-fixture-1',
			row: 1,
			name: 'Fuel edited',
			amount: 40,
			date: '2026-10-15',
			type: 'Spesa',
			account: 'Trade Republic',
			category: 'Benzina',
			categoryId: first.categoryId,
			months: 1,
			note: 'Updated note',
			budgetTreatment: 'ordinary',
			expectedRevision: first.catalogRevision,
			expectedToken: first.ledgerToken,
		};
		const blind = { ...cmd, requestId: 'native-edit-blind' };
		delete blind.expectedToken;
		assert.equal((await post('/api/editMovement', [blind])).status, 409);
		const ok = await post('/api/editMovement', [cmd]);
		assert.equal(ok.status, 200);
		assert.equal(await ok.json(), true);
		assert.equal((await post('/api/editMovement', [cmd])).status, 200);
		const row = await stage.DB.prepare('SELECT amount,description,notes FROM movements WHERE source_row=1').first();
		assert.equal(row.amount, -40);
		assert.equal(row.description, 'Fuel edited');
		assert.ok(row.notes.includes('Updated note'));
		assert.equal((await stage.DB.prepare('SELECT count(*) n FROM account_balance_events WHERE movement_source_row=1').first()).n, 2);
		assert.equal((await post('/api/editMovement', [{ ...cmd, requestId: 'native-edit-stale', amount: 99 }])).status, 409);
		assert.equal((await stage.DB.prepare('SELECT amount FROM movements WHERE source_row=1').first()).amount, -40);
	} finally {
		await stage.close();
	}
});
test('native edit can change ordinary movement type atomically; note-only edit preserves raw historical date and avoids bank events', async () => {
	const stage = await startStageWorker();
	try {
		const origin = 'https://localhost',
			headers = {
				authorization: 'Basic ' + Buffer.from('nas:' + stage.password).toString('base64'),
				origin,
				'content-type': 'application/json',
				'x-lifeos-plans-version': '2',
			};
		const post = (path, input) => stage.mf.dispatchFetch(origin + path, { method: 'POST', headers, body: JSON.stringify(input) });
		await stage.DB.prepare("UPDATE movements SET actual_date='2026-10-15T00:00:00',description='Fixture fuel' WHERE source_row=1").run();
		const old = await (await post('/api/getMovement', [1])).json();
		assert.equal(old.actual_date, '2026-10-15');
		const base = {
			row: 1,
			name: old.description,
			amount: 35,
			date: '2026-10-15',
			type: 'Spesa',
			account: 'Trade Republic',
			categoryId: old.categoryId,
			months: 1,
			note: 'Only note',
			budgetTreatment: 'ordinary',
			expectedRevision: old.catalogRevision,
			expectedToken: old.ledgerToken,
		};
		assert.equal((await post('/api/editMovement', [{ ...base, requestId: 'native-note-edit-1' }])).status, 200);
		assert.equal(
			(await stage.DB.prepare('SELECT actual_date FROM movements WHERE source_row=1').first()).actual_date,
			'2026-10-15T00:00:00',
		);
		assert.equal((await stage.DB.prepare('SELECT count(*) n FROM account_balance_events WHERE movement_source_row=1').first()).n, 0);
		const current = await (await post('/api/getMovement', [1])).json();
		const change = {
			...base,
			requestId: 'native-type-edit-1',
			type: 'Entrata',
			categoryId: 'salary',
			amount: 50,
			budgetTreatment: 'auto',
			expectedToken: current.ledgerToken,
			expectedRevision: current.catalogRevision,
		};
		assert.equal((await post('/api/editMovement', [change])).status, 200);
		const result = await stage.DB.prepare('SELECT movement_type,amount FROM movements WHERE source_row=1').first();
		assert.equal(result.movement_type, 'Entrata');
		assert.equal(result.amount, 50);
		assert.equal(
			(await stage.DB.prepare('SELECT SUM(delta_cents) n FROM account_balance_events WHERE movement_source_row=1').first()).n,
			8500,
		);
	} finally {
		await stage.close();
	}
});
