import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startStageWorker } from '../local/stage-worker.mjs';
import { romeDay } from '../../common/civil-date.mjs';
test('pending plan payment recovery creates missing cash once, reuses confirmed cash and resumes deletion without duplicate reversal', async () => {
	const s = await startStageWorker();
	try {
		const base = 'http://localhost',
			headers = {
				authorization: 'Basic ' + Buffer.from('nas:' + s.password).toString('base64'),
				origin: base,
				'content-type': 'application/json',
			};
		const post = (method, input) => s.mf.dispatchFetch(base + '/api/' + method, { method: 'POST', headers, body: JSON.stringify([input]) });
		const today = romeDay(),
			month = today.slice(0, 7),
			planId = 'resume-plan-test';
		assert.equal(
			(
				await post('saveFinancePlan', {
					requestId: planId,
					kind: 'fund',
					category: 'Manutenzione',
					name: 'Fondo riparazioni',
					amountCents: 10000,
					startMonth: month,
				})
			).status,
			200,
		);
		const state = async () => JSON.parse((await s.DB.prepare('SELECT document FROM finance_plans_v2_state WHERE id=1').first()).document);
		const save = async (doc) =>
			s.DB.prepare('UPDATE finance_plans_v2_state SET revision=revision+1,document=? WHERE id=1').bind(JSON.stringify(doc)).run();
		const pending = (id) => ({
			id,
			planId,
			requestId: id,
			settlementKey: id,
			status: 'pending',
			amountCents: 1001,
			date: today,
			cycleMonth: month,
			competenceMonths: 1,
			utilityPeriod: null,
			recovery: null,
			existingMovementId: null,
			movementId: null,
			cashIncludedInSnapshot: false,
			cashNote: 'Synthetic pending',
			cashName: 'Repair pending',
		});
		let doc = await state();
		doc.payments['resume-cash-test'] = pending('resume-cash-test');
		await save(doc);
		assert.equal((await post('resumeFinancePlanPayment', { paymentId: 'resume-cash-test' })).status, 200);
		assert.equal((await post('resumeFinancePlanPayment', { paymentId: 'resume-cash-test' })).status, 200);
		doc = await state();
		const movement = doc.payments['resume-cash-test'].movementId;
		assert.equal(doc.payments['resume-cash-test'].status, 'posted');
		assert.equal((await s.DB.prepare('SELECT amount FROM movements WHERE source_row=?').bind(movement).first()).amount, -10.01);
		assert.equal(
			(await s.DB.prepare('SELECT COUNT(*) AS n FROM account_balance_events WHERE movement_source_row=?').bind(movement).first()).n,
			1,
		);
		doc.payments['resume-cash-test'].status = 'pending';
		doc.payments['resume-cash-test'].movementId = null;
		await save(doc);
		assert.equal((await post('resumeFinancePlanPayment', { paymentId: 'resume-cash-test' })).status, 200);
		doc = await state();
		assert.equal(doc.payments['resume-cash-test'].movementId, movement);
		assert.equal(
			(await s.DB.prepare('SELECT COUNT(*) AS n FROM account_balance_events WHERE movement_source_row=?').bind(movement).first()).n,
			1,
		);
		doc.payments['resume-cash-test'].status = 'deleting';
		await save(doc);
		assert.equal((await post('resumeFinancePlanPayment', { paymentId: 'resume-cash-test' })).status, 200);
		assert.equal((await post('resumeFinancePlanPayment', { paymentId: 'resume-cash-test' })).status, 200);
		assert.equal((await state()).payments['resume-cash-test'].status, 'deleted');
		assert.equal(
			(await s.DB.prepare('SELECT SUM(delta_cents) AS n FROM account_balance_events WHERE movement_source_row=?').bind(movement).first()).n,
			0,
		);
		assert.equal(
			(await s.DB.prepare('SELECT COUNT(*) AS n FROM account_balance_events WHERE movement_source_row=?').bind(movement).first()).n,
			2,
		);
		doc = await state();
		doc.payments['resume-ambiguous'] = pending('resume-ambiguous');
		await save(doc);
		await s.DB.prepare("INSERT INTO finance_write_requests(id,fingerprint) VALUES('resume-ambiguous','unknown old receipt')").run();
		assert.equal((await post('resumeFinancePlanPayment', { paymentId: 'resume-ambiguous' })).status, 409);
		assert.equal((await state()).payments['resume-ambiguous'].status, 'pending');
		assert.equal(await s.DB.prepare("SELECT source_row FROM movements WHERE import_id='APP-resume-ambiguous'").first(), null);
	} finally {
		await s.close();
	}
});
import { mutatePlan } from '../../finance-plans/application/service.mjs';
test('web resume command checks revision and replays its own receipt exactly', async () => {
	const s = await startStageWorker();
	try {
		const base = 'http://localhost',
			headers = {
				authorization: 'Basic ' + Buffer.from('nas:' + s.password).toString('base64'),
				origin: base,
				'content-type': 'application/json',
			};
		const today = romeDay(),
			month = today.slice(0, 7);
		assert.equal(
			(
				await s.mf.dispatchFetch(base + '/api/saveFinancePlan', {
					method: 'POST',
					headers,
					body: JSON.stringify([
						{ requestId: 'web-resume-fund', kind: 'fund', category: 'Manutenzione', name: 'Fondo', amountCents: 10000, startMonth: month },
					]),
				})
			).status,
			200,
		);
		const row = await s.DB.prepare('SELECT revision,document FROM finance_plans_v2_state WHERE id=1').first(),
			doc = JSON.parse(row.document);
		const id = 'web-resume-payment';
		doc.payments[id] = {
			id,
			planId: 'web-resume-fund',
			requestId: id,
			settlementKey: id,
			status: 'pending',
			amountCents: 1200,
			date: today,
			cycleMonth: month,
			competenceMonths: 1,
			existingMovementId: null,
			movementId: null,
		};
		await s.DB.prepare('UPDATE finance_plans_v2_state SET revision=revision+1,document=? WHERE id=1').bind(JSON.stringify(doc)).run();
		const request = {
			requestId: 'web-resume-command',
			expectedRevision: row.revision + 1,
			catalogRevision: 1,
			command: { type: 'resume_payment', planId: 'web-resume-fund', paymentId: id },
		};
		assert.equal(
			(await mutatePlan(s.DB, 'synthetic', { ...request, expectedRevision: row.revision }, 'single-principal', today)).status,
			'stale',
		);
		const result = await mutatePlan(s.DB, 'synthetic', request, 'single-principal', today);
		assert.equal(result.status, 'applied');
		assert.deepEqual(await mutatePlan(s.DB, 'synthetic', request, 'single-principal', today), result);
		assert.equal((await s.DB.prepare("SELECT COUNT(*) AS n FROM movements WHERE import_id='APP-web-resume-payment'").first()).n, 1);
	} finally {
		await s.close();
	}
});
