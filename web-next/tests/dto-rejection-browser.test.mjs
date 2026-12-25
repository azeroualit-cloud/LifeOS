import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startLocal } from '../../backend/finance-catalog/local/server.mjs';
test('web refuses malformed finance and nutrition DTO rather than showing fabricated amounts or losing an entry', async () => {
	const s = await startLocal();
	let browser;
	try {
		browser = await chromium.launch({ channel: 'chrome', headless: true });
		const page = await browser.newPage({ viewport: { width: 375, height: 812 } });
		page.setDefaultTimeout(5000);
		await page.route('**/api/v2/finance/overview?*', async (r) => {
			const upstream = await r.fetch(),
				data = await upstream.json();
			data.cashflow = { incomeCents: 10000 };
			await r.fulfill({ response: upstream, json: data });
		});
		await page.goto(s.url + '/#overview');
		await page.getByText('Dati non disponibili. Riprova.', { exact: true }).waitFor();
		assert.equal(await page.getByText('Flussi di cassa del mese', { exact: true }).count(), 0);
		await page.route('**/api/v2/nutrition/day?*', async (r) => {
			const upstream = await r.fetch(),
				data = await upstream.json();
			data.entries = [
				{
					id: '00000000-0000-4000-8000-000000000990',
					token: 'x',
					name: 'Synthetic invalid entry',
					day: data.day,
					at: data.day + 'T12:00:00Z',
					kind: 'unknown',
					quantity: 1,
					app: {},
				},
			];
			await r.fulfill({ response: upstream, json: data });
		});
		await page.goto(s.url + '/#nutrition');
		await page.getByText('Dati non disponibili. Riprova.', { exact: true }).waitFor();
		// The independently loaded layout preference can name the diary card, but malformed data must never mount it.
		assert.equal(await page.getByRole('heading', { name: 'Diario registrato', exact: true }).count(), 0);
		assert.equal(await page.locator('.nutrition-layout, .nutrition-metric').count(), 0);
		assert.equal(await page.getByText('Synthetic invalid entry', { exact: true }).count(), 0);
		await page.unroute('**/api/v2/nutrition/day?*');
		await page.route('**/api/v2/nutrition/day?*', async (r) => {
			const upstream = await r.fetch(),
				data = await upstream.json();
			data.nutrients.find((n) => n.key === 'magnesium').key = 'unknown-nutrient';
			await r.fulfill({ response: upstream, json: data });
		});
		await page.reload();
		await page.getByText('Dati non disponibili. Riprova.', { exact: true }).waitFor();
		// The independently loaded layout preference can name the diary card, but malformed data must never mount it.
		assert.equal(await page.getByRole('heading', { name: 'Diario registrato', exact: true }).count(), 0);
		assert.equal(await page.locator('.nutrition-layout, .nutrition-metric').count(), 0);
		assert.equal(await page.getByText('Synthetic invalid entry', { exact: true }).count(), 0);
	} finally {
		await browser?.close();
		await s.close();
	}
});
