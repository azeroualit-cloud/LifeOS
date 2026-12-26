import { navLink } from './helpers/navigation.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startLocal } from '../../backend/finance-catalog/local/server.mjs';
test('mobile nutrition goals editor updates shared native DTO and goals on diary without reload', async () => {
	const app = await startLocal();
	let browser;
	try {
		browser = await chromium.launch({ channel: 'chrome', headless: true });
		const page = await browser.newPage({ viewport: { width: 320, height: 820 } });
		page.setDefaultTimeout(5000);
		await page.goto(app.url);
		await navLink(page, 'Nutrizione');
		await page.getByRole('button', { name: 'Obiettivi', exact: true }).click();
		await page.getByLabel('Metodo calorie').selectOption('fixed');
		await page.getByRole('spinbutton', { name: 'Calorie fisse', exact: true }).fill('3000');
		await page.getByLabel('Unità proteine').selectOption('grams');
		await page.getByLabel('Proteine obiettivo').fill('160');
		await page.getByLabel('Unità grassi').selectOption('grams');
		await page.getByLabel('Grassi obiettivo').fill('80');
		await page.getByText('Obiettivi micronutrienti', { exact: true }).click();
		await page.getByLabel('Magnesio obiettivo').fill('400');
		assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
		await page.getByRole('button', { name: 'Salva obiettivi', exact: true }).click();
		await page.getByText('Obiettivi salvati.', { exact: true }).waitFor();
		await page.getByText('su 3000', { exact: true }).waitFor();
		const native = JSON.parse((await app.DB.prepare("SELECT doc FROM web_settings WHERE key='nutrition-goals'").first()).doc);
		assert.equal(native.calorieMode, 'fixed');
		assert.equal(native.fixedCalories, 3000);
		assert.equal(native.micro.magnesium, 400);
		const d = await (await fetch(app.url + '/api/v2/nutrition/day?day=2026-12-21')).json();
		assert.equal(d.macros.carbohydrate.goal, 410);
		assert.equal(d.nutrients.find((n) => n.key === 'magnesium').goal, 400);
	} finally {
		await browser?.close();
		await app.close();
	}
});
