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
test('wealth scenario displays verified future balances and refuses unknown enabled bonus', async () => {
	const app = await startLocal();
	let browser;
	try {
		const { romeDay } = await import('../../backend/common/civil-date.mjs');
		const today = romeDay();
		await app.DB.prepare("INSERT INTO account_balance_snapshots VALUES(1,'Trade Republic',?,100000,0)").bind(today).run();
		await app.DB.prepare("INSERT INTO os_meta VALUES('web_forecast_settings_v1',?)")
			.bind(JSON.stringify({ saving: 200, horizon: 6, b13: false, b14: false, a13: null, a14: null, from: null }))
			.run();
		browser = await chromium.launch({ channel: 'chrome', headless: true });
		const page = await browser.newPage({ viewport: { width: 320, height: 820 } });
		page.setDefaultTimeout(5000);
		await page.goto(app.url);
		await page.getByRole('link', { name: 'Finanza', exact: true }).click();
		await page.getByRole('link', { name: 'Analisi', exact: true }).first().click();
		await page.getByRole('button', { name: 'Impostazioni previsione', exact: true }).click();
		await page.getByText('Scenario a 6 mesi', { exact: true }).waitFor();
		assert.match(await page.getByTestId('forecast-total').innerText(), /2[.\s]?200,00/);
		await page.getByLabel('Risparmio scenario', { exact: true }).fill('300');
		await page.getByRole('button', { name: 'Salva previsione', exact: true }).click();
		await page.waitForFunction(() => /2[.\s]?800,00/.test(document.querySelector('[data-testid="forecast-total"]')?.textContent ?? ''));
		await page.getByLabel('Orizzonte previsione', { exact: true }).selectOption('12');
		await page.getByLabel('Tredicesima (dicembre)', { exact: true }).check();
		await page.getByRole('button', { name: 'Salva previsione', exact: true }).click();
		await page.getByText('Inserisci un importo per la tredicesima o disattivala.', { exact: true }).waitFor();
		assert.equal(await page.getByTestId('forecast-total').count(), 0);

		assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
	} finally {
		await browser?.close();
		await app.close();
	}
});
