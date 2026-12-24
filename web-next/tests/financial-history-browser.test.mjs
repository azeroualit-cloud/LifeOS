import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startLocal } from '../../backend/finance-catalog/local/server.mjs';
test('financial history metric selector distinguishes missing months and measured values on mobile', async () => {
	const s = await startLocal();
	let browser;
	try {
		await s.DB.prepare(
			"INSERT INTO movements(source_row,category,amount,actual_date,account,status,movement_type,description) VALUES(2,'Stipendio',1200,'2026-10-10','Trade Republic','Eseguito','Entrata','October pay')",
		).run();
		await s.DB.prepare("INSERT INTO finance_movement_category_v2 VALUES('synthetic',2,'salary','Stipendio','manual',1)").run();
		await s.DB.prepare("INSERT INTO account_balance_snapshots VALUES(1,'Trade Republic','2026-10-31',100000,0)").run();
		browser = await chromium.launch({ channel: 'chrome', headless: true });
		const page = await browser.newPage({ viewport: { width: 320, height: 820 } });
		page.setDefaultTimeout(5000);
		await page.goto(s.url);
		await page.getByRole('link', { name: 'Finanza', exact: true }).click();
		await page.getByRole('link', { name: 'Analisi', exact: true }).first().click();
		await page.getByRole('button', { name: 'Esplora storico finanziario', exact: true }).click();
		await page.getByLabel('Metrica storico', { exact: true }).selectOption('incomeCents');
		await page.getByRole('img', { name: 'Entrate registrate, 1 mesi osservati', exact: true }).waitFor();
		await page.getByText('Valori mensili', { exact: true }).click();
		assert.ok((await page.getByText('Non osservato', { exact: true }).count()) > 0);
		await page.getByLabel('Metrica storico', { exact: true }).selectOption('measuredCents');
		await page.getByRole('img', { name: 'Saldo misurato Trade Republic, 1 mesi osservati', exact: true }).waitFor();
		assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
	} finally {
		await browser?.close();
		await s.close();
	}
});
