import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startLocal } from '../../backend/finance-catalog/local/server.mjs';

test('admin configures fifth iPhone tab from site without changing other preferences', async () => {
	const app = await startLocal();
	let browser;
	try {
		await app.DB.prepare("INSERT INTO web_settings VALUES('app-layout',?,1000)")
			.bind(JSON.stringify({ tabSlot: 'finance', future: 'preserved' }))
			.run();
		browser = await chromium.launch({ channel: 'chrome', headless: true });
		const page = await browser.newPage({ viewport: { width: 320, height: 820 } });
		page.setDefaultTimeout(5000);
		await page.goto(app.url + '/#admin');
		await page.getByText("Barra dell'iPhone", { exact: true }).click();
		await page.getByLabel('Quinta scheda iPhone', { exact: true }).selectOption('bloom');
		await page.getByRole('button', { name: 'Salva barra iPhone', exact: true }).click();
		await page.getByText('Configurazione salvata.', { exact: true }).waitFor();
		assert.deepEqual(JSON.parse((await app.DB.prepare("SELECT doc FROM web_settings WHERE key='app-layout'").first()).doc), {
			tabSlot: 'bloom',
			future: 'preserved',
		});
		await page.reload();
		await page.getByText("Barra dell'iPhone", { exact: true }).click();
		assert.equal(await page.getByLabel('Quinta scheda iPhone', { exact: true }).inputValue(), 'bloom');
		assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
	} finally {
		await browser?.close();
		await app.close();
	}
});
