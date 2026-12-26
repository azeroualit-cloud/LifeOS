import { navLink } from './helpers/navigation.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startLocal } from '../../backend/finance-catalog/local/server.mjs';
test('mobile diary records bone-in gross weight and serving count without confusing grams', async () => {
	const s = await startLocal();
	let browser;
	try {
		await s.DB.prepare(
			"INSERT INTO web_foods(id,name,family,basis,kcal,protein,carbs,fat,fibre,micro,updated_at) VALUES('bone-fixture','Bone fixture','poultry','g',200,20,0,10,0,'{}','2026-10-01'),('serving-fixture','Serving fixture','drink','g',150,0,10,0,0,'{}','2026-10-01')",
		).run();
		await s.DB.prepare('INSERT INTO web_foods_app VALUES(?,?),(?,?)')
			.bind(
				'bone-fixture',
				JSON.stringify({ boneInEdiblePercent: 70 }),
				'serving-fixture',
				JSON.stringify({ cocktail: { volumeML: 150, alcoholGrams: 12, source: 'synthetic fixture' } }),
			)
			.run();
		browser = await chromium.launch({ channel: 'chrome', headless: true });
		const page = await browser.newPage({ viewport: { width: 320, height: 820 } });
		page.setDefaultTimeout(5000);
		await page.goto(s.url);
		await navLink(page, 'Nutrizione');
		await page.getByLabel('Giorno', { exact: true }).fill('2026-10-15');
		await page.getByRole('button', { name: 'Aggiungi voce', exact: true }).click();
		await page.getByLabel('Cerca alimento', { exact: true }).fill('Bone fixture');
		await page.getByRole('button', { name: 'Bone fixture', exact: true }).click();
		await page.getByLabel('Peso con osso', { exact: true }).check();
		await page.getByLabel('Quantità', { exact: true }).fill('200');
		await page.getByRole('button', { name: 'Registra voce', exact: true }).click();
		const b = page.locator('[data-diary-entry]').filter({ hasText: 'Bone fixture' });
		await b.waitFor();
		assert.match(await b.innerText(), /200 g con osso/);
		await page.getByRole('button', { name: 'Aggiungi voce', exact: true }).click();
		await page.getByLabel('Cerca alimento', { exact: true }).fill('Serving fixture');
		await page.getByRole('button', { name: 'Serving fixture', exact: true }).click();
		await page.getByLabel('Quantità', { exact: true }).fill('2');
		await page.getByRole('button', { name: 'Registra voce', exact: true }).click();
		const a = page.locator('[data-diary-entry]').filter({ hasText: 'Serving fixture' });
		await a.waitFor();
		assert.match(await a.innerText(), /2 bicchieri/);
		const row = await s.DB.prepare("SELECT kcal,app FROM web_food_diary WHERE name='Serving fixture'").first();
		assert.equal(row.kcal, 300);
		assert.equal(JSON.parse(row.app).alcoholGrams, 24);
		assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
	} finally {
		await browser?.close();
		await s.close();
	}
});
