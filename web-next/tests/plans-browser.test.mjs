import { navLink } from './helpers/navigation.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startLocal } from '../../backend/finance-catalog/local/server.mjs';

test('web fund end editor uses same command and does not recreate a past month', async () => {
	const app = await startLocal();
	let browser;
	try {
		await app.DB.prepare('INSERT INTO finance_plans_v2_state VALUES(1,1,?)')
			.bind(
				JSON.stringify({
					plans: {
						old: {
							id: 'old',
							name: 'Fondo con fine',
							category: 'Manutenzione',
							categoryId: 'service',
							kind: 'fund',
							status: 'active',
							startMonth: '2026-09',
							endMonth: '2026-10',
							amountCents: 10000,
							intervalMonths: 1,
							rateChanges: [],
						},
					},
					payments: {},
					commands: {},
				}),
			)
			.run();
		browser = await chromium.launch({ channel: 'chrome', headless: true });
		const page = await browser.newPage({ viewport: { width: 375, height: 780 } });
		page.setDefaultTimeout(5000);
		await page.goto(app.url);
		await navLink(page, 'Piani');
		await page.getByRole('button', { name: 'Fine del fondo', exact: true }).click();
		await page.getByLabel('Con una fine', { exact: true }).uncheck();
		await page.getByRole('button', { name: 'Salva fine fondo', exact: true }).click();
		await page.getByRole('button', { name: 'Salva fine fondo', exact: true }).waitFor({ state: 'detached' });
		const state = JSON.parse((await app.DB.prepare('SELECT document FROM finance_plans_v2_state WHERE id=1').first()).document);
		assert.equal(state.plans.old.endMonth, null);
		assert.equal(state.plans.old.pastSchedule['2026-11'], 0);
	} finally {
		await browser?.close();
		await app.close();
	}
});
