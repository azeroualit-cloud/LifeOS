import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startStageWorker } from '../local/stage-worker.mjs';
import { romeDay } from '../../common/civil-date.mjs';

test('cancelled request cannot debit account; committed request cannot be cancelled', async () => {
	const stage = await startStageWorker();
	try {
		const base = 'http://localhost';
		const headers = {
			authorization: 'Basic ' + Buffer.from('nas:' + stage.password).toString('base64'),
			origin: base,
			'content-type': 'application/json',
		};
		const post = (method, payload) =>
			stage.mf.dispatchFetch(base + '/api/' + method, { method: 'POST', headers, body: JSON.stringify([payload]) });
		const expense = {
			requestId: 'cancel-before-write',
			type: 'Spesa',
			account: 'Trade Republic',
			category: 'Benzina',
			name: 'Test cancellation',
			amount: 20,
			date: romeDay(),
			months: 1,
			note: '',
			expenseRoutingVersion: 1,
			expenseDestination: 'ordinary',
			budgetTreatment: 'ordinary',
		};
		assert.equal((await post('cancelExpenseRequest', { requestId: expense.requestId })).status, 200);
		assert.deepEqual(await (await post('getExpenseRequestStatus', { requestId: expense.requestId })).json(), {
			started: false,
			complete: false,
			cancelled: true,
		});
		assert.equal((await post('saveTransaction', expense)).status, 409);
		assert.equal((await stage.DB.prepare("SELECT count(*) n FROM movements WHERE import_id='APP-cancel-before-write'").first()).n, 0);
		const committed = { ...expense, requestId: 'cancel-after-write' };
		assert.equal((await post('saveTransaction', committed)).status, 200);
		assert.equal((await post('cancelExpenseRequest', { requestId: committed.requestId })).status, 409);
		assert.deepEqual(await (await post('getExpenseRequestStatus', { requestId: committed.requestId })).json(), {
			started: true,
			complete: true,
		});
		const row = await stage.DB.prepare("SELECT source_row FROM movements WHERE import_id='APP-cancel-after-write'").first();
		assert.equal(
			(await stage.DB.prepare('SELECT count(*) n FROM account_balance_events WHERE movement_source_row=?').bind(row.source_row).first()).n,
			1,
		);
	} finally {
		await stage.close();
	}
});
