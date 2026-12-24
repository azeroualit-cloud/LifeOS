import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startLocal } from '../../backend/finance-catalog/local/server.mjs';
test('cold Overview does not displace a visible planning panel when account data arrives', async () => {
	const s = await startLocal();
	let browser;
	try {
		browser = await chromium.launch({ channel: 'chrome', headless: true });
		const page = await browser.newPage({ viewport: { width: 375, height: 812 }, reducedMotion: 'reduce' });
		page.setDefaultTimeout(5000);
		await page.addInitScript(() => {
			window.__cls = 0;
			new PerformanceObserver((l) =>
				l.getEntries().forEach((e) => {
					if (!e.hadRecentInput) window.__cls += e.value;
				}),
			).observe({ type: 'layout-shift', buffered: true });
		});
		await page.route('**/api/v2/finance/overview?*', async (r) => {
			await new Promise((resolve) => setTimeout(resolve, 700));
			await r.continue();
		});
		await page.goto(s.url + '/#overview');
		await page.getByText('Aggiornamento.', { exact: true }).waitFor();
		await page.waitForTimeout(150);
		const early = await page.getByRole('heading', { name: 'Pianificazione', exact: true }).isVisible();
		await page.getByText('Flussi di cassa del mese', { exact: true }).waitFor();
		await page.getByRole('heading', { name: 'Pianificazione', exact: true }).waitFor();
		await page.waitForTimeout(150);
		const cls = await page.evaluate(() => window.__cls);
		assert.equal(early, false, 'planning below asynchronous content must not paint before initial data');
		assert.ok(cls <= 0.1, 'CLS ' + cls);
	} finally {
		await browser?.close();
		await s.close();
	}
});
