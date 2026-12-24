import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startLocal } from '../../backend/finance-catalog/local/server.mjs';
import { readFile } from 'node:fs/promises';
test('admin selected data export downloads exact private JSON from synthetic D1', async () => {
	const s = await startLocal();
	let browser;
	try {
		browser = await chromium.launch({ channel: 'chrome', headless: true });
		const page = await browser.newPage({ viewport: { width: 320, height: 820 }, acceptDownloads: true });
		page.setDefaultTimeout(5000);
		await page.goto(s.url);
		await page.getByRole('link', { name: 'Finanza', exact: true }).click();
		await page.getByRole('link', { name: 'Categorie', exact: true }).first().click();
		await page.getByRole('button', { name: 'Stato ed esportazione dati', exact: true }).click();
		await page.getByLabel('Tabella da esportare', { exact: true }).selectOption('os_tasks');
		const download = page.waitForEvent('download');
		await page.getByRole('button', { name: 'Scarica JSON', exact: true }).click();
		const file = await download;
		assert.equal(file.suggestedFilename(), 'LifeOS-os_tasks.json');
		const data = JSON.parse(await readFile(await file.path(), 'utf8'));
		assert.equal(data.rows.length, 1);
		assert.equal(data.rows[0].title, 'Attivita prova');
		assert.equal(data.complete, true);
		assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
	} finally {
		await browser?.close();
		await s.close();
	}
});
