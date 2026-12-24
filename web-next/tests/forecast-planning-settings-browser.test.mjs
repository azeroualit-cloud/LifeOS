import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startLocal } from '../../backend/finance-catalog/local/server.mjs';

test('web forecast and planning configuration persists to legacy rows without rewriting unrelated cells', async () => {
	const app = await startLocal();
	let browser;
	try {
		await app.DB.prepare("INSERT INTO source_rows VALUES('Budget',13,?)")
			.bind(JSON.stringify(['keep', ...Array(13).fill(''), 10000]))
			.run();
		await app.DB.prepare("INSERT INTO source_rows VALUES('Budget',14,?)")
			.bind(JSON.stringify(['keep2', ...Array(13).fill(''), 300]))
			.run();
		browser = await chromium.launch({ channel: 'chrome', headless: true });
		const page = await browser.newPage({ viewport: { width: 320, height: 820 } });
		page.setDefaultTimeout(5000);
		await page.goto(app.url);
		await page.getByRole('link', { name: 'Finanza', exact: true }).click();
		await page.getByRole('button', { name: 'Obiettivi risparmio', exact: true }).click();
		await page.getByLabel('Obiettivo annuale', { exact: true }).fill('12000');
		await page.getByLabel('Risparmio mensile', { exact: true }).fill('450');
		await page.getByLabel('Obiettivo risparmio', { exact: true }).fill('7000');
		await page.getByRole('button', { name: 'Salva obiettivi risparmio', exact: true }).click();
		await page.getByText('Configurazione salvata.', { exact: true }).waitFor();
		const row = JSON.parse(
			(await app.DB.prepare("SELECT values_json FROM source_rows WHERE sheet='Budget' AND row_number=13").first()).values_json,
		);
		assert.equal(row[0], 'keep');
		assert.equal(row[14], 12000);
		await page.getByRole('link', { name: 'Analisi', exact: true }).first().click();
		await page.getByRole('button', { name: 'Impostazioni previsione', exact: true }).click();
		await page.getByLabel('Risparmio scenario', { exact: true }).fill('400');
		await page.getByLabel('Orizzonte previsione', { exact: true }).selectOption('24');
		await page.getByRole('button', { name: 'Salva previsione', exact: true }).click();
		await page.getByText('Configurazione salvata.', { exact: true }).waitFor();
		const f = JSON.parse((await app.DB.prepare("SELECT value FROM os_meta WHERE key='web_forecast_settings_v1'").first()).value);
		assert.equal(f.saving, 400);
		assert.equal(f.horizon, 24);
		assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
	} finally {
		await browser?.close();
		await app.close();
	}
});
