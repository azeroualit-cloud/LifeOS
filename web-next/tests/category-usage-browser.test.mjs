import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startLocal } from '../../backend/finance-catalog/local/server.mjs';

test('category admin shows unresolved historical labels and filters without changing ledger', async () => {
	const app = await startLocal();
	let browser;
	try {
		await app.DB.prepare(
			"INSERT INTO movements(source_row,category,amount,actual_date,account,status,movement_type) VALUES(2,'Legacy unknown',-12,'2026-10-16','Trade Republic','Eseguito','Spesa')",
		).run();
		browser = await chromium.launch({ channel: 'chrome', headless: true });
		const page = await browser.newPage({ viewport: { width: 320, height: 820 } });
		page.setDefaultTimeout(5000);
		await page.goto(app.url + '/#admin');
		await page.getByRole('button', { name: 'Utilizzo storico', exact: true }).click();
		await page.getByText('Legacy unknown · Spesa', { exact: true }).waitFor();
		await page.getByRole('button', { name: 'Solo non riconciliate', exact: true }).click();
		await page.getByText('Non riconciliata', { exact: true }).waitFor();
		assert.equal(await page.getByText('Legacy unknown · Spesa', { exact: true }).count(), 1);
		assert.equal(await app.DB.prepare('SELECT category_id FROM finance_movement_category_v2 WHERE movement_source_row=2').first(), null);
		assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
	} finally {
		await browser?.close();
		await app.close();
	}
});
