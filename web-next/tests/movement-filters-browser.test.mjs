import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startAuthenticatedStage } from './helpers/authenticated-stage.mjs';

test('Movimenti restores full-month search and semantic filter; changing filters resets cursor', async () => {
	const s = await startAuthenticatedStage();
	let browser;
	try {
		await s.DB.batch([
			s.DB.prepare(
				"WITH RECURSIVE seq(n) AS (SELECT 2 UNION ALL SELECT n+1 FROM seq WHERE n<62) INSERT INTO movements(source_row,category,amount,actual_date,account,status,movement_type,description) SELECT n,'Benzina',-3,'2026-10-30','Trade Republic','Eseguito','Spesa','Other expense' FROM seq",
			),
			s.DB.prepare(
				"INSERT INTO movements(source_row,category,amount,actual_date,account,status,movement_type,description) VALUES(100,'Benzina',-12,'2026-10-01','Trade Republic','Eseguito','Spesa','CAFFÈ 100%'),(101,'Benzina',5,'2026-10-02','Trade Republic','Eseguito','Spesa','Caffè rimborso')",
			),
			s.DB.prepare(
				"INSERT INTO finance_movement_category_v2 VALUES('synthetic',100,'fuel','Benzina','manual',1),('synthetic',101,'fuel','Benzina','manual',1)",
			),
		]);
		browser = await chromium.launch({ channel: 'chrome', headless: true });
		const page = await browser.newPage({ viewport: { width: 375, height: 812 } });
		page.setDefaultTimeout(7500);
		await s.authorize(page);await page.goto(s.url + '/#movements');
		await page.getByLabel('Mese', { exact: true }).fill('2026-10');
		await page.getByText('Other expense', { exact: true }).first().waitFor();
		await page.getByRole('button', { name: 'Successivo', exact: true }).click();
		await page.getByText('CAFFÈ 100%', { exact: true }).waitFor();
		await Promise.all([
			page.waitForResponse(
				(r) =>
					new URL(r.url()).pathname === '/api/v2/finance/movements' &&
					new URL(r.url()).searchParams.get('q') === 'caffè' &&
					!new URL(r.url()).searchParams.has('cursor'),
			),
			page.getByLabel('Cerca movimento', { exact: true }).fill('caffè'),
		]);
		await page.getByText('Caffè rimborso', { exact: true }).waitFor();
		assert.equal(await page.getByText('Other expense', { exact: true }).count(), 0);
		assert.equal(await page.getByRole('button', { name: 'Precedente', exact: true }).isEnabled(), false);
		await page.getByLabel('Tipo movimento', { exact: true }).selectOption('Rimborso');
		await page.getByText('CAFFÈ 100%', { exact: true }).waitFor({ state: 'detached' });
		await page.getByText('Caffè rimborso', { exact: true }).waitFor();
		assert.equal(await page.getByText('Caffè rimborso', { exact: true }).count(), 1);
		assert.equal(await page.getByRole('button', { name: 'Precedente', exact: true }).isEnabled(), false);
		await page.getByLabel('Tipo movimento', { exact: true }).selectOption('Spesa');
		await page.getByText('CAFFÈ 100%', { exact: true }).waitFor();
		await page.getByLabel('Cerca movimento', { exact: true }).fill('nessuna corrispondenza');
		await page.getByText('Nessun movimento corrispondente ai filtri.', { exact: true }).waitFor();
	} finally {
		await browser?.close();
		await s.close();
	}
});

test('Guide synchronisation help does not claim production contains demo data', async () => {
	const s = await startAuthenticatedStage();
	let browser;
	try {
		browser = await chromium.launch({ channel: 'chrome', headless: true });
		const page = await browser.newPage();
		await s.authorize(page);await page.goto(s.url + '/#guide');
		await page.getByRole('heading', { name: 'Sincronizzazione', exact: true }).waitFor();
		assert.equal(await page.getByText(/soltanto dati di prova/).count(), 0);
		await page.getByText(/I campioni Apple Salute possono arrivare/).waitFor();
	} finally {
		await browser?.close();
		await s.close();
	}
});
