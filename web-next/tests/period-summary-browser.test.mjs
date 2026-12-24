import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startLocal } from '../../backend/finance-catalog/local/server.mjs';
test('analysis labels the same average over observed closed months rather than treating an absent month as zero', async () => {
	const app = await startLocal();
	let browser;
	try {
		await app.DB.prepare(
			"INSERT INTO movements(source_row,category,amount,actual_date,account,status,movement_type) VALUES(2,'Benzina',-65,'2026-09-10','Trade Republic','Eseguito','Spesa')",
		).run();
		await app.DB.prepare("INSERT INTO finance_movement_category_v2 VALUES('synthetic',2,'fuel','Benzina','manual',1)").run();
		browser = await chromium.launch({ channel: 'chrome', headless: true });
		const page = await browser.newPage({ viewport: { width: 375, height: 812 } });
		page.setDefaultTimeout(7500);
		await page.goto(app.url + '/#analysis');
		await page.locator('input[type="month"]').fill('2026-10');
		await page.getByLabel('Periodo', { exact: true }).selectOption('3');
		await page.getByText(/Media 50,00.*su 2 mesi chiusi osservati/).waitFor();
		await page.getByText('Non osservato', { exact: true }).waitFor();
		assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
	} finally {
		await browser?.close();
		await app.close();
	}
});
