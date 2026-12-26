import { togglePrivacy } from './helpers/navigation.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startLocal } from '../../backend/finance-catalog/local/server.mjs';

const emptyHealth = 'Nessuna osservazione per Peso nel periodo selezionato.';
const emptyCategory = 'Nessun importo osservato per questa categoria nei mesi completi del periodo.';
const noReference = 'Confronto non disponibile: mancano dati osservati e completi per il mese di riferimento.';
const noSignal = 'Nessun segnale disponibile: potrebbero mancare osservazioni consecutive o variazioni rilevanti.';

async function hideLayoutItem(page, name) {
	await page.getByText('Personalizza vista', { exact: true }).click();
	await page.getByLabel('Mostra ' + name, { exact: true }).uncheck();
	const response = page.waitForResponse((r) => r.url().includes('/api/v2/settings/web-layout') && r.request().method() === 'POST');
	await page.getByRole('button', { name: 'Salva vista', exact: true }).click();
	assert.equal((await response).status(), 200);
	await page.getByText('Configurazione salvata.', { exact: true }).waitFor();
	await page.getByText('Personalizza vista', { exact: true }).click();
}

test('Health distinguishes all-null, recorded zero, partial observations and read failure', async () => {
	const app = await startLocal();
	let browser;
	try {
		const day = '2024-06-07';
		await app.DB.prepare(
			"INSERT INTO web_health_samples(uuid,type,start,end,day,value,unit) VALUES('steps-zero','HKQuantityTypeIdentifierStepCount','2024-06-07T10:00:00Z','2024-06-07T10:00:00Z',?,0,'count')",
		)
			.bind(day)
			.run();
		const data = await (await fetch(app.url + '/api/v2/health?from=2024-06-01&to=' + day)).json();
		assert.equal(data.days.length, 7);
		assert.ok(data.days.every((d) => d.weight === null));
		assert.deepEqual(
			data.days.map((d) => d.steps),
			[null, null, null, null, null, null, 0],
		);
		browser = await chromium.launch({ channel: 'chrome', headless: true });
		const page = await browser.newPage({ viewport: { width: 375, height: 812 } });
		page.setDefaultTimeout(7500);
		await page.goto(app.url + '/#stats');
		await page.getByLabel('Giorno', { exact: true }).fill(day);
		await page.getByRole('button', { name: '7 g', exact: true }).click();
		await page.getByText('0 giorni con dati', { exact: true }).waitFor();
		await page.getByText(emptyHealth, { exact: true }).waitFor();
		assert.equal(await page.getByRole('img', { name: 'Andamento Peso', exact: true }).count(), 0);
		await page.locator('summary').filter({ hasText: 'Dati giornalieri' }).click();
		assert.equal(await page.getByText(day, { exact: true }).count(), 1);
		await page.getByLabel('Indicatore', { exact: true }).selectOption('steps');
		await page.getByText('1 giorni con dati', { exact: true }).waitFor();
		await page.getByRole('img', { name: 'Andamento Passi', exact: true }).waitFor();
		assert.equal(await page.locator('[data-chart-point="known"]').count(), 1);
		assert.equal(await page.locator('[data-chart-point="unknown"]').count(), 6);
		assert.match(await page.locator('[data-chart-point="known"]').getAttribute('title'), /: 0/);
		assert.equal(await page.getByText(emptyHealth, { exact: true }).count(), 0);
		await page.route('**/api/v2/health?*', (route) => route.fulfill({ status: 503, body: 'unavailable' }));
		await page.getByRole('button', { name: 'Aggiorna', exact: true }).click();
		await page.getByRole('alert').filter({ hasText: 'Dati non disponibili. Riprova.' }).waitFor();
		assert.equal(await page.getByText(/Nessuna osservazione per/).count(), 0);
		assert.equal(await page.getByRole('img', { name: /Andamento/ }).count(), 0);
		await page.unroute('**/api/v2/health?*');
		await page.getByRole('button', { name: 'Aggiorna', exact: true }).click();
		await page.getByRole('img', { name: 'Andamento Passi', exact: true }).waitFor();
		await page.getByLabel('Indicatore', { exact: true }).selectOption('weight');
		await page.getByText(emptyHealth, { exact: true }).waitFor();
		await hideLayoutItem(page, 'Grafico');
		await page.getByText(emptyHealth, { exact: true }).waitFor({ state: 'detached' });
		assert.equal(await page.getByLabel('Indicatore', { exact: true }).count(), 1);
		assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
	} finally {
		await browser?.close();
		await app.close();
	}
});

test('Analysis explains absence without claiming normal spending, preserves actual trends, selection and privacy', async () => {
	const app = await startLocal();
	let browser;
	try {
		for (const [i, month, amount] of [
			[101, '2024-07', -100],
			[102, '2024-08', -100],
			[103, '2024-09', -100],
			[104, '2024-10', -300],
		]) {
			await app.DB.prepare(
				"INSERT INTO movements(source_row,category,amount,actual_date,account,status,movement_type) VALUES(?,'Benzina',?,?,'Trade Republic','Eseguito','Spesa')",
			)
				.bind(i, amount, month + '-10')
				.run();
			await app.DB.prepare("INSERT INTO finance_movement_category_v2 VALUES('synthetic',?,'fuel','Benzina','manual',1)").bind(i).run();
		}
		await app.DB.prepare(
			"INSERT INTO movements(source_row,category,amount,actual_date,account,status,movement_type) VALUES(105,'Non classificato',-12,'2024-11-10','Trade Republic','Eseguito','Spesa')",
		).run();
		const period = async (last) => await (await fetch(app.url + '/api/v2/finance/period?count=3&last=' + last)).json();
		assert.deepEqual((await period('2024-06')).attention, { reference: null, focused: [] });
		assert.deepEqual((await period('2024-07')).attention, { reference: '2024-07', focused: [] });
		assert.deepEqual((await period('2024-09')).attention, { reference: '2024-09', focused: [] });
		assert.equal((await period('2024-10')).attention.focused[0].deltaCents, 20000);
		assert.equal((await period('2024-11')).complete, false);
		browser = await chromium.launch({ channel: 'chrome', headless: true });
		const page = await browser.newPage({ viewport: { width: 375, height: 812 } });
		page.setDefaultTimeout(7500);
		await page.goto(app.url + '/#analysis');
		await page.getByLabel('Periodo', { exact: true }).selectOption('3');
		const month = page.getByLabel('Mese', { exact: true });
		await month.fill('2024-06');
		await page.getByLabel('Categoria', { exact: true }).selectOption('fuel');
		await page.getByText(noReference, { exact: true }).waitFor();
		await page.getByText(emptyCategory, { exact: true }).waitFor();
		assert.equal(await page.getByText('Non osservato', { exact: true }).count(), 3);
		await month.fill('2024-07');
		await page.getByText(noSignal, { exact: true }).waitFor();
		await month.fill('2024-09');
		await page.getByText(/Media 100,00.*su 3 mesi chiusi osservati/).waitFor();
		await page.getByText(noSignal, { exact: true }).waitFor();
		assert.equal(await page.getByText(emptyCategory, { exact: true }).count(), 0);
		await page.getByLabel('Categoria', { exact: true }).selectOption('rent');
		await page.getByText(emptyCategory, { exact: true }).waitFor();
		await page.getByLabel('Categoria', { exact: true }).selectOption('fuel');
		await month.fill('2024-10');
		await page.getByRole('button', { name: /Benzina.*rispetto alla media/ }).waitFor();
		assert.equal(await page.getByText(noSignal, { exact: true }).count(), 0);
		assert.equal(await page.getByLabel('Categoria', { exact: true }).inputValue(), 'fuel');
		await togglePrivacy(page);
		assert.equal(await page.locator('.trend-bar').count(), 0);
		assert.ok(!(await page.locator('main').innerText()).includes('200,00'));
		await month.fill('2024-11');
		await page.getByRole('heading', { name: 'Registro da verificare' }).waitFor();
		await page.getByText(noReference, { exact: true }).waitFor();
		await page.route('**/api/v2/finance/period?*', (route) => route.fulfill({ status: 503, body: 'unavailable' }));
		await page.getByRole('button', { name: 'Aggiorna', exact: true }).first().click();
		await page.getByRole('alert').filter({ hasText: 'Dati non disponibili. Riprova.' }).first().waitFor();
		assert.equal(await page.getByText(noReference, { exact: true }).count(), 0);
		assert.equal(await page.getByText(emptyCategory, { exact: true }).count(), 0);
		await page.unroute('**/api/v2/finance/period?*');
		await page.getByRole('button', { name: 'Aggiorna', exact: true }).first().click();
		await page.getByText(noReference, { exact: true }).waitFor();
		assert.equal(await page.getByLabel('Categoria', { exact: true }).inputValue(), 'fuel');
		await hideLayoutItem(page, "Da tenere d'occhio");
		await page.getByText(noReference, { exact: true }).waitFor({ state: 'detached' });
		assert.equal(await page.getByLabel('Categoria', { exact: true }).count(), 1);
		assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
	} finally {
		await browser?.close();
		await app.close();
	}
});
