import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startLocal } from '../../backend/finance-catalog/local/server.mjs';
test('all 14 route links have touch targets, Health and Alerts use actual synthetic data and preview does not save rules', async () => {
	const app = await startLocal();
	let browser;
	try {
		const day = '2026-10-01';
		await app.DB.prepare(
			"INSERT INTO web_health_samples(uuid,type,start,end,day,value,unit) VALUES('00000000-0000-4000-8000-000000000022','HKQuantityTypeIdentifierBodyMass','2026-10-01T10:00:00Z','2026-10-01T10:00:00Z',?,80,'kg')",
		)
			.bind(day)
			.run();
		browser = await chromium.launch({ channel: 'chrome', headless: true });
		const page = await browser.newPage({ viewport: { width: 320, height: 780 } });
		page.setDefaultTimeout(5000);
		await page.goto(app.url);
		await page.getByRole('heading', { name: 'Dashboard', exact: true }).waitFor();
		assert.equal(await page.locator('.navigation a').count(), 14);
		assert.equal(
			await page
				.locator('.navigation a')
				.evaluateAll((nodes) => nodes.every((x) => x.getBoundingClientRect().width >= 44 && x.getBoundingClientRect().height >= 44)),
			true,
		);
		await page.getByRole('link', { name: 'Salute', exact: true }).click();
		await page.getByRole('heading', { name: 'Salute e statistiche', exact: true }).waitFor();
		await page.getByLabel('Giorno', { exact: true }).fill(day);
		await page.getByText('80 kg', { exact: true }).first().waitFor();
		assert.equal(await page.locator('[data-chart-point="known"]').count(), 1);
		await page.getByRole('link', { name: 'Avvisi', exact: true }).click();
		await page.getByRole('heading', { name: 'Regole personalizzate · simulazione' }).waitFor();
		await page.getByLabel('Variabile', { exact: true }).selectOption('magnesium');
		await page.getByLabel('Soglia', { exact: true }).fill('50');
		await page.getByLabel('Valore di prova', { exact: true }).fill('60');
		await page.getByRole('button', { name: 'Verifica regola', exact: true }).click();
		await page.getByText('La condizione scatta', { exact: true }).waitFor();
		assert.equal(await app.DB.prepare("SELECT key FROM web_settings WHERE key='alerts'").first(), null);
		await page.getByRole('link', { name: 'Guida', exact: true }).click();
		await page.getByRole('heading', { name: 'Guida', exact: true }).waitFor();
		assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
	} finally {
		await browser?.close();
		await app.close();
	}
});
