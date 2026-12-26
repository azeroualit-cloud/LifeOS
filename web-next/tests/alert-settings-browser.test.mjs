import { navLink } from './helpers/navigation.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startLocal } from '../../backend/finance-catalog/local/server.mjs';

test('mobile alert editor uses canonical category, keeps unknown and system fields, no dispatch', async () => {
	const app = await startLocal();
	let browser;
	try {
		const doc = {
			version: 2,
			rules: [
				{
					id: 'fuel-alert',
					name: 'Benzina',
					type: 'categoryOver',
					enabled: true,
					time: '19:00',
					days: [1, 3],
					delivery: 'quiet',
					params: { category: 'Benzina', amount: 150, future: true },
				},
				{ id: 'untouched', name: 'Future rule', type: 'future-type', enabled: false, params: { x: 1 } },
			],
			system: { checked: 'synthetic' },
			weekly: { enabled: true },
		};
		await app.DB.prepare("INSERT INTO web_settings VALUES('alerts',?,1000)").bind(JSON.stringify(doc)).run();
		browser = await chromium.launch({ channel: 'chrome', headless: true });
		const page = await browser.newPage({ viewport: { width: 320, height: 820 } });
		page.setDefaultTimeout(5000);
		await page.goto(app.url);
		await navLink(page, 'Avvisi');
		await page.getByRole('button', { name: 'Modifica Benzina', exact: true }).click();
		await page.getByLabel('Categoria regola', { exact: true }).selectOption('objects');
		await page.getByLabel('Soglia euro', { exact: true }).fill('180');
		await page.getByLabel('Ora avviso', { exact: true }).fill('20:30');
		await page.getByLabel('Consegna', { exact: true }).selectOption('silent');
		assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
		await page.getByRole('button', { name: 'Salva regola', exact: true }).click();
		await page.getByText('Configurazione salvata.', { exact: true }).waitFor();
		let stored = JSON.parse((await app.DB.prepare("SELECT doc FROM web_settings WHERE key='alerts'").first()).doc);
		assert.equal(stored.rules[0].params.categoryId, 'objects');
		assert.equal(stored.rules[0].params.category, 'Oggetti');
		assert.equal(stored.rules[0].params.amount, 180);
		assert.equal(stored.rules[0].params.future, true);
		assert.equal(stored.rules[0].time, '20:30');
		assert.equal(stored.rules[0].delivery, 'silent');
		await page.getByRole('button', { name: 'Disattiva Benzina', exact: true }).click();
		await page.getByRole('button', { name: 'Attiva Benzina', exact: true }).waitFor();
		stored = JSON.parse((await app.DB.prepare("SELECT doc FROM web_settings WHERE key='alerts'").first()).doc);
		assert.equal(stored.rules[0].enabled, false);
		assert.deepEqual(stored.rules[1], doc.rules[1]);
		assert.deepEqual(stored.system, doc.system);
		await page.getByRole('button', { name: 'Nuova regola', exact: true }).click();
		await page.getByLabel('Tipo regola', { exact: true }).selectOption('budgetBelow');
		await page.getByLabel('Nome regola', { exact: true }).fill('Budget personale');
		await page.getByLabel('Soglia euro', { exact: true }).fill('50');
		await page.getByRole('button', { name: 'Salva regola', exact: true }).click();
		await page.getByText('Budget personale', { exact: true }).waitFor();
		assert.equal((await app.DB.prepare('SELECT count(*) n FROM web_alert_log').first()).n, 0);
	} finally {
		await browser?.close();
		await app.close();
	}
});
