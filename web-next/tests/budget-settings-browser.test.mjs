import { navLink } from './helpers/navigation.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startLocal } from '../../backend/finance-catalog/local/server.mjs';

test('mobile Budget edits recurring estimate from current month and keeps earlier history', async () => {
	const app = await startLocal();
	let browser;
	try {
		browser = await chromium.launch({ channel: 'chrome', headless: true });
		const page = await browser.newPage({ viewport: { width: 320, height: 820 } });
		page.setDefaultTimeout(5000);
		await page.goto(app.url);
		await navLink(page, 'Budget');
		await page.getByRole('button', { name: 'Stime ricorrenti', exact: true }).click();
		await page.getByLabel('Categoria stima', { exact: true }).selectOption('rent');
		await page.getByLabel('Importo stima', { exact: true }).fill('600');
		assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
		await page.getByRole('button', { name: 'Salva stima', exact: true }).click();
		await page.getByText('Modifica salvata.', { exact: true }).waitFor();
		const row = await app.DB.prepare(
			"SELECT category_id,from_month,estimate_cents FROM finance_budget_fixed_changes_v2 WHERE category_id='rent'",
		).first();
		assert.equal(row.estimate_cents, 60000);
		const previous = new Date(row.from_month + '-01T12:00:00Z');
		previous.setUTCMonth(previous.getUTCMonth() - 1);
		const prior = await (await fetch(app.url + '/api/v2/finance/budget?month=' + previous.toISOString().slice(0, 7))).json();
		assert.equal(prior.breakdown.find((r) => r.kind === 'fixed' && r.categoryId === 'rent').cents, 50000);
		const now = await (await fetch(app.url + '/api/v2/finance/budget?month=' + row.from_month)).json();
		assert.equal(now.breakdown.find((r) => r.kind === 'fixed' && r.categoryId === 'rent').cents, 60000);
	} finally {
		await browser?.close();
		await app.close();
	}
});
