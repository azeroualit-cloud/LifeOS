import { navLink } from './helpers/navigation.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startLocal } from '../../backend/finance-catalog/local/server.mjs';
test('mobile direct macro entry derives energy once and edits same row, no catalog item required', async () => {
	const s = await startLocal();
	let browser;
	try {
		browser = await chromium.launch({ channel: 'chrome', headless: true });
		const page = await browser.newPage({ viewport: { width: 320, height: 820 } });
		page.setDefaultTimeout(5000);
		await page.goto(s.url);
		await navLink(page, 'Nutrizione');
		await page.getByLabel('Giorno', { exact: true }).fill('2026-10-15');
		await page.getByRole('button', { name: 'Macro a mano', exact: true }).click();
		await page.getByLabel('Nome voce', { exact: true }).fill('Custom meal');
		await page.getByLabel('Proteine (g)', { exact: true }).fill('20');
		await page.getByLabel('Carboidrati (g)', { exact: true }).fill('30');
		await page.getByLabel('Grassi (g)', { exact: true }).fill('10');
		await page.getByRole('button', { name: 'Registra macro', exact: true }).click();
		const e = page.locator('[data-diary-entry]').filter({ hasText: 'Custom meal' });
		await e.waitFor();
		assert.match(await e.innerText(), /290 kcal/);
		await e.getByRole('button', { name: 'Modifica macro', exact: true }).click();
		await page.getByLabel('Calorie (kcal)', { exact: true }).fill('330');
		await page.getByRole('button', { name: 'Salva macro', exact: true }).click();
		await e.getByText('330 kcal', { exact: true }).waitFor();
		assert.equal((await s.DB.prepare('SELECT COUNT(*) n FROM web_food_diary').first()).n, 1);
		assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
	} finally {
		await browser?.close();
		await s.close();
	}
});
