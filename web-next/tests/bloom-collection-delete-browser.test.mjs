import { navLink } from './helpers/navigation.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startLocal } from '../../backend/finance-catalog/local/server.mjs';
test('Bloom category deletion removes label only, preserves note and unknown tags on mobile', async () => {
	const s = await startLocal();
	let browser;
	try {
		browser = await chromium.launch({ channel: 'chrome', headless: true });
		const page = await browser.newPage({ viewport: { width: 320, height: 820 } });
		page.setDefaultTimeout(5000);
		await page.goto(s.url);
		await navLink(page, 'Bloom');
		await page.locator('#bloom-filter').selectOption('personal');
		await page.getByRole('button', { name: 'Elimina categoria', exact: true }).click();
		await page.getByRole('button', { name: 'Conferma eliminazione categoria', exact: true }).click();
		await page.getByRole('button', { name: 'Elimina categoria', exact: true }).waitFor({ state: 'detached' });
		assert.equal(await page.locator('#bloom-filter').inputValue(), '');
		assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
		const row = await s.DB.prepare("SELECT body,notes,tags FROM web_bloom_items WHERE id='note-existing'").first();
		assert.equal(row.body, 'Testo lungo originale');
		assert.equal(row.notes, 'Appunti separati');
		assert.deepEqual(JSON.parse(row.tags), ['unknown-tag']);
	} finally {
		await browser?.close();
		await s.close();
	}
});
