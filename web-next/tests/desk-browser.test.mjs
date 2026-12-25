import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startAuthenticatedStage } from './helpers/authenticated-stage.mjs';
test('Desk reviews selected expenses on mobile, writes both classifications together and preserves cents', async () => {
	const s = await startAuthenticatedStage();
	let browser;
	try {
		await s.DB.prepare("UPDATE movements SET description='Fuel A' WHERE source_row=1").run();
		await s.DB.prepare(
			"INSERT INTO movements(source_row,category,amount,actual_date,account,status,movement_type,description) VALUES(2,'Benzina',-25,'2026-10-16','Trade Republic','Eseguito','Spesa','Fuel B')",
		).run();
		browser = await chromium.launch({ channel: 'chrome', headless: true });
		const page = await browser.newPage({ viewport: { width: 320, height: 820 } });
		page.setDefaultTimeout(5000);
		await s.authorize(page);await page.goto(s.url);
		await page.getByRole('link', { name: 'Finanza', exact: true }).click();
		await page.getByRole('link', { name: 'Movimenti', exact: true }).first().click();
		await page.getByLabel('Mese', { exact: true }).fill('2026-10');
		await page.getByRole('button', { name: 'Riclassifica spese', exact: true }).click();
		await page.getByLabel('Seleziona movimento Fuel A', { exact: true }).check();
		await page.getByLabel('Seleziona movimento Fuel B', { exact: true }).check();
		await page.getByLabel('Categoria destinazione multipla', { exact: true }).selectOption('service');
		await page.getByRole('button', { name: 'Verifica 2 spese', exact: true }).click();
		assert.deepEqual(
			(await s.DB.prepare('SELECT category,amount FROM movements ORDER BY source_row').all()).results.map((r) => [r.category, r.amount]),
			[
				['Benzina', -35],
				['Benzina', -25],
			],
		);
		await page.getByRole('button', { name: 'Conferma riclassificazione', exact: true }).click();
		await page.getByText('Modifica salvata.', { exact: true }).waitFor();
		assert.deepEqual(
			(await s.DB.prepare('SELECT category,amount FROM movements ORDER BY source_row').all()).results.map((r) => [r.category, r.amount]),
			[
				['Manutenzione', -35],
				['Manutenzione', -25],
			],
		);
		assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
	} finally {
		await browser?.close();
		await s.close();
	}
});
