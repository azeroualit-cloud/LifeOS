import { navLink } from './helpers/navigation.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startLocal } from '../../backend/finance-catalog/local/server.mjs';
import { mutatePlan } from '../../backend/finance-plans/application/service.mjs';
import { romeDay } from '../../backend/common/civil-date.mjs';
test('web plan resumes a pending payment and shows its single posted cash movement', async () => {
	const s = await startLocal();
	let browser;
	try {
		const today = romeDay(),
			month = today.slice(0, 7);
		assert.equal(
			(
				await mutatePlan(
					s.DB,
					'synthetic',
					{
						requestId: 'resume-ui-fund',
						expectedRevision: 0,
						catalogRevision: 1,
						command: {
							type: 'create',
							kind: 'fund',
							categoryId: 'service',
							name: 'Fondo riparazioni',
							amountCents: 10000,
							startMonth: month,
							intervalMonths: 1,
						},
					},
					'single-principal',
					today,
				)
			).status,
			'applied',
		);
		const row = await s.DB.prepare('SELECT document FROM finance_plans_v2_state WHERE id=1').first(),
			doc = JSON.parse(row.document),
			id = 'resume-ui-payment';
		doc.payments[id] = {
			id,
			planId: 'resume-ui-fund',
			requestId: id,
			settlementKey: id,
			status: 'pending',
			amountCents: 1234,
			date: today,
			cycleMonth: month,
			competenceMonths: 1,
			existingMovementId: null,
			movementId: null,
		};
		await s.DB.prepare('UPDATE finance_plans_v2_state SET revision=revision+1,document=? WHERE id=1').bind(JSON.stringify(doc)).run();
		browser = await chromium.launch({ channel: 'chrome', headless: true });
		const page = await browser.newPage({ viewport: { width: 375, height: 812 } });
		page.setDefaultTimeout(5000);
		await page.goto(s.url);
		await navLink(page, 'Piani');
		await page.getByRole('button', { name: 'Completa registrazione', exact: true }).click();
		await page.getByText('Pagamento registrato', { exact: true }).waitFor();
		const cash = await s.DB.prepare("SELECT source_row,amount FROM movements WHERE import_id='APP-resume-ui-payment'").first();
		assert.equal(cash.amount, -12.34);
		assert.equal(
			(await s.DB.prepare('SELECT COUNT(*) AS n FROM account_balance_events WHERE movement_source_row=?').bind(cash.source_row).first()).n,
			1,
		);
		assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
	} finally {
		await browser?.close();
		await s.close();
	}
});
