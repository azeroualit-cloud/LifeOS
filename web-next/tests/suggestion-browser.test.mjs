import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startAuthenticatedStage } from './helpers/authenticated-stage.mjs';
test('canonical suggestion never invents a category and respects an explicit manual choice', async () => {
	const app = await startAuthenticatedStage();
	let browser;
	try {
		await app.DB.prepare("INSERT INTO finance_category_rules_v2 VALUES('synthetic','browser-suggestion','fuel','ESSO',1,1)").run();
		browser = await chromium.launch({ channel: 'chrome', headless: true });
		const page = await browser.newPage({ viewport: { width: 375, height: 812 } });
		page.setDefaultTimeout(7500);
		await app.authorize(page);await page.goto(app.url + '/#movements');
		await page.getByRole('button', { name: 'Nuovo movimento', exact: true }).click();
		const name = page.getByLabel('Descrizione', { exact: true }),
			category = page.getByLabel('Categoria movimento', { exact: true });
		await name.fill('Unknown shop');
		assert.equal(await category.inputValue(), '');
		await name.fill('ESSO station');
		await page.waitForFunction(() => document.getElementById('create-category')?.value === 'fuel');
		await category.selectOption('service');
		await name.fill('ESSO other');
		await page.waitForTimeout(500);
		assert.equal(await category.inputValue(), 'service');
		assert.equal((await app.DB.prepare('SELECT count(*) n FROM movements').first()).n, 1);
	} finally {
		await browser?.close();
		await app.close();
	}
});
