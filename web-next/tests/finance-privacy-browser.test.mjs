import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startAuthenticatedStage } from './helpers/authenticated-stage.mjs';
const hidden = '\u2022\u2022\u2022\u2022 \u20ac';
const fmt = new Intl.NumberFormat('it-IT', { style: 'currency', currency: 'EUR' });
for (const width of [320, 1440])
	test(`finance privacy is persistent, masks DOM/ARIA, charts and input values at ${width}px`, async () => {
		const app = await startAuthenticatedStage();
		let browser;
		try {
			await app.DB.batch([
				app.DB.prepare(
					"INSERT INTO account_balance_snapshots VALUES(1,'Trade Republic','2026-10-01',12345678,0),(2,'Revolut','2026-10-01',87654321,0)",
				),
				app.DB.prepare(
					"INSERT INTO movements(source_row,category,amount,actual_date,account,status,movement_type,description) VALUES(100,'Benzina',-456.78,'2026-10-04','Trade Republic','Eseguito','Spesa','Privacy fixture')",
				),
				app.DB.prepare(
					"INSERT INTO movements(source_row,category,amount,actual_date,account,status,movement_type,description) VALUES(101,'Stipendio',1750,'2026-10-10','Trade Republic','Eseguito','Entrata','Privacy salary')",
				),
				app.DB.prepare(
					"INSERT INTO finance_movement_category_v2 VALUES('synthetic',100,'fuel','Benzina','manual',1),('synthetic',101,'salary','Stipendio','manual',1)",
				),
			]);
			browser = await chromium.launch({ channel: 'chrome', headless: true });
			const page = await browser.newPage({ viewport: { width, height: 900 } });
			page.setDefaultTimeout(7500);
			await app.authorize(page);await page.goto(app.url + '/#overview');
			await page.getByLabel('Giorno', { exact: true }).fill('2026-10-31');
			// The exact aggregate may depend on movement timing; use a readout that is observed, then verify its removal.
			const total = page.locator('[data-overview-total] .odometer');
			await total.waitFor();
			const actual = await total.getAttribute('aria-label');
			assert.match(actual, /\d/);
			const toggle = page.getByRole('button', { name: 'Nascondi importi', exact: true });
			await toggle.click();
			await total.getByText(hidden, { exact: true }).waitFor();
			assert.equal(await total.getAttribute('aria-label'), hidden);
			assert.ok(!(await page.locator('main').innerText()).includes(actual));
			assert.equal(await toggle.getAttribute('aria-pressed'), 'true');
			assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
			await page.getByRole('navigation', { name: 'Navigazione' }).getByRole('link', { name: 'Movimenti', exact: true }).click();
			await page.getByLabel('Mese', { exact: true }).fill('2026-10');
			await page.getByText('Privacy fixture', { exact: true }).waitFor();
			assert.ok(!(await page.locator('main').innerText()).includes(fmt.format(-456.78)));
			await page.reload();
			assert.equal(await toggle.getAttribute('aria-pressed'), 'true');
			await page.getByLabel('Mese', { exact: true }).fill('2026-10');
			await page.getByText('Privacy fixture', { exact: true }).waitFor();
			assert.ok(!(await page.locator('main').innerText()).includes('456,78'));
			await page.getByRole('navigation', { name: 'Navigazione' }).getByRole('link', { name: 'Budget', exact: true }).click();
			await page.getByRole('button', { name: 'Stime ricorrenti' }).click();
			await page.getByLabel('Categoria stima', { exact: true }).selectOption('rent');
			const estimate = page.getByLabel('Importo stima', { exact: true });
			assert.equal(await estimate.inputValue(), hidden);
			assert.equal(await estimate.isDisabled(), true);
			assert.equal(await estimate.getAttribute('value'), hidden);
			await toggle.click();
			assert.equal(await estimate.inputValue(), '500');
			await estimate.fill('612');
			await toggle.click();
			assert.equal(await estimate.inputValue(), hidden);
			await toggle.click();
			assert.equal(await estimate.inputValue(), '612');
			assert.equal(await app.DB.prepare('SELECT * FROM finance_budget_fixed_changes_v2').first(), null);
			await toggle.click();
			await page.getByRole('navigation', { name: 'Navigazione' }).getByRole('link', { name: 'Dashboard', exact: true }).click();
			await page.getByLabel('Giorno', { exact: true }).fill('2026-10-31');
			const metric = page.locator('[data-dashboard-metric="budget"]');
			await metric.waitFor();
			assert.equal(await metric.locator('.odometer').getAttribute('aria-label'), hidden);
			await page.getByRole('navigation', { name: 'Navigazione' }).getByRole('link', { name: 'Analisi', exact: true }).click();
			await page.getByLabel('Mese', { exact: true }).fill('2026-10');
			await page.getByRole('heading', { name: 'Riepilogo del periodo', exact: true }).waitFor();
			assert.equal(await page.locator('.trend-bar').count(), 0);
			await page.getByRole('button', { name: 'Esplora storico finanziario' }).click();
			await page.getByText('Grafico nascosto per privacy.', { exact: true }).waitFor();
			assert.ok(!(await page.locator('main').innerText()).includes('456,78'));
			await toggle.click();
			await page.locator('main svg[role="img"]').waitFor();
			assert.equal(await toggle.getAttribute('aria-pressed'), 'false');
			assert.equal(await app.DB.prepare('SELECT amount FROM movements WHERE source_row=100').first('amount'), -456.78);
		} finally {
			await browser?.close();
			await app.close();
		}
	});

test('private display masks monetary alert thresholds/log, leaves other metrics editable', async () => {
	const app = await startAuthenticatedStage();
	let browser;
	try {
		const doc = {
			version: 2,
			rules: [
				{
					id: 'fuel-alert',
					name: 'Fuel fixture',
					type: 'categoryOver',
					enabled: true,
					time: '19:00',
					delivery: 'quiet',
					params: { category: 'Benzina', amount: 565.43 },
				},
			],
			system: {},
			weekly: { enabled: false },
		};
		await app.DB.prepare("INSERT INTO web_settings VALUES('alerts',?,1000)").bind(JSON.stringify(doc)).run();
		await app.DB.prepare(
			"INSERT INTO web_alert_log VALUES('one','fuel-alert','2026-10-01','Private alert 789.12','Actual amount 789.12')",
		).run();
		browser = await chromium.launch({ channel: 'chrome', headless: true });
		const page = await browser.newPage({ viewport: { width: 375, height: 812 } });
		await app.authorize(page);await page.goto(app.url + '/#alerts');
		await page.getByText('Actual amount 789.12', { exact: true }).waitFor();
		const toggle = page.getByRole('button', { name: 'Nascondi importi', exact: true });
		await toggle.click();
		assert.ok(!(await page.locator('main').innerText()).includes('789.12'));
		assert.ok(!(await page.locator('main').innerText()).includes('565.43'));
		await page.getByRole('button', { name: 'Modifica Fuel fixture', exact: true }).click();
		const threshold = page.getByLabel('Soglia euro', { exact: true });
		assert.equal(await threshold.inputValue(), hidden);
		await page.getByLabel('Variabile', { exact: true }).selectOption('magnesium');
		await page.getByLabel('Soglia', { exact: true }).fill('20');
		assert.equal(await page.getByLabel('Soglia', { exact: true }).inputValue(), '20');
		await toggle.click();
		assert.equal(await threshold.inputValue(), '565.43');
		await page.getByText('Actual amount 789.12', { exact: true }).waitFor();
		assert.deepEqual(JSON.parse(await app.DB.prepare("SELECT doc FROM web_settings WHERE key='alerts'").first('doc')), doc);
	} finally {
		await browser?.close();
		await app.close();
	}
});
