import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startAuthenticatedStage } from './helpers/authenticated-stage.mjs';

async function setup() {
	const app = await startAuthenticatedStage();
	const put = (id, day, kcal, nutrientValues) =>
		app.DB.prepare('INSERT INTO web_food_diary(id,day,at,name,kcal,revision,modified,app) VALUES(?,?,?,?,?,?,?,?)')
			.bind(id, day, day + 'T12:00:00Z', 'Synthetic food', kcal, 1, 1, JSON.stringify({ nutrientValues }))
			.run();
	await put('00000000-0000-4000-8000-000000000710', '2026-10-01', 100, { magnesium: 100, potassium: 0 });
	await put('00000000-0000-4000-8000-000000000711', '2026-10-03', 200, { magnesium: 200 });
	const browser = await chromium.launch({ channel: 'chrome', headless: true });
	const page = await browser.newPage({ viewport: { width: 375, height: 812 } });
	await app.authorize(page);
	page.setDefaultTimeout(5000);
	return { app, browser, page };
}
async function period(page, action, from, to) {
	const wait = page.waitForResponse(
		(r) =>
			r.url().includes('/api/v2/nutrition/period?') &&
			new URL(r.url()).searchParams.get('from') === from &&
			new URL(r.url()).searchParams.get('to') === to,
	);
	await action();
	const response = await wait;
	assert.equal(response.status(), 200);
	const data = await response.json();
	await page.getByText('valori registrati del diario', { exact: false }).waitFor();
	return data;
}
async function open(page, app, day) {
	await page.goto(app.url + '/#nutrition');
	await page.getByLabel('Giorno', { exact: true }).fill(day);
	return period(page, () => page.getByRole('button', { name: 'Statistiche', exact: true }).click(), '2026-10-14', day);
}
test('Nutrition statistics cold empty period shows explicit absence, no chart and no fabricated zero', async () => {
	const { app, browser, page } = await setup();
	try {
		const data = await open(page, app, '2026-10-20');
		assert.equal(data.daysWithEntries, 0);
		assert.deepEqual(
			data.days.map((d) => d.macros.calories.amount),
			Array(7).fill(null),
		);
		await page.getByText('0 giorni con dati', { exact: true }).waitFor();
		const panel = page.getByRole('heading', { name: 'Statistiche del diario' }).locator('..');
		const chart = page.getByRole('img', { name: /Andamento di/ });
		console.log('cold', await chart.count(), await page.locator('[data-chart-point="unknown"]').count(), await panel.innerText());
		assert.equal(await chart.count(), 0);
		await page
			.getByRole('status')
			.filter({ hasText: /Nessuna osservazione.*periodo selezionato/ })
			.waitFor();
	} finally {
		await browser.close();
		await app.close();
	}
});
test('Nutrition selected 30-day period distinguishes absent nutrient, observed zero and partial observations', async () => {
	const { app, browser, page } = await setup();
	try {
		await open(page, app, '2026-10-20');
		const data = await period(page, () => page.getByRole('button', { name: '30 g', exact: true }).click(), '2026-09-21', '2026-10-20');
		assert.equal(data.daysWithEntries, 2);
		assert.equal(data.nutrients.find((n) => n.key === 'zinc').daysWithValues, 0);
		assert.equal(data.nutrients.find((n) => n.key === 'potassium').daysWithValues, 1);
		assert.equal(data.nutrients.find((n) => n.key === 'potassium').amount, 0);
		assert.equal(data.nutrients.find((n) => n.key === 'magnesium').daysWithValues, 2);
		assert.equal(data.nutrients.find((n) => n.key === 'magnesium').amount, 150);
		const indicator = page.getByLabel('Indicatore', { exact: true });
		assert.equal(await indicator.locator('option').count(), 35);
		const chart = page.getByRole('img', { name: /Andamento di/ });
		await indicator.selectOption('potassium');
		await page.getByText('1 giorni con dati', { exact: true }).waitFor();
		assert.equal(await chart.count(), 1);
		assert.equal(await page.locator('[data-chart-point="known"]').count(), 1);
		assert.equal(await page.locator('[data-chart-point="unknown"]').count(), 29);
		await page
			.locator('.metric-value')
			.filter({ hasText: /^0 mg$/ })
			.waitFor();
		await indicator.selectOption('magnesium');
		await page.getByText('150 mg', { exact: true }).waitFor();
		assert.equal(await chart.count(), 1);
		assert.equal(await page.locator('[data-chart-point="known"]').count(), 2);
		assert.equal(await page.locator('[data-chart-point="unknown"]').count(), 28);
		await indicator.selectOption('zinc');
		await page.getByText('0 giorni con dati', { exact: true }).waitFor();
		console.log('selected zero-known zinc', await chart.count(), await page.locator('[data-chart-point="unknown"]').count());
		assert.equal(await chart.count(), 0);
		await page
			.getByRole('status')
			.filter({ hasText: /Nessuna osservazione.*Zinco.*periodo selezionato/ })
			.waitFor();
	} finally {
		await browser.close();
		await app.close();
	}
});

test('Nutrition statistics desktop retains daily breakdown, selection and read-only state across empty and known periods', async () => {
	const { app, browser, page } = await setup();
	try {
		await page.setViewportSize({ width: 1792, height: 900 });
		const rowsBefore = (await app.DB.prepare('SELECT * FROM web_food_diary ORDER BY id').all()).results;
		await open(page, app, '2026-10-20');
		const chart = page.getByRole('img', { name: /Andamento di/ });
		const indicator = page.getByLabel('Indicatore', { exact: true });
		const absence = page.getByRole('status').filter({ hasText: /Nessuna osservazione/ });
		const panel = page.getByRole('heading', { name: 'Statistiche del diario' }).locator('..');
		await absence.filter({ hasText: /Calorie/ }).waitFor();
		assert.equal(await chart.count(), 0);
		await indicator.selectOption('magnesium');
		await absence.filter({ hasText: /Magnesio/ }).waitFor();
		assert.equal(await indicator.locator('option').count(), 35);
		await panel.getByText('Dati giornalieri', { exact: true }).click();
		assert.equal(await panel.locator('details .nutrient-row').count(), 7);
		assert.deepEqual(
			(await panel.locator('details .nutrient-row strong').allTextContents()).map((s) => s.trim()),
			Array(7).fill('\u2014'),
		);
		await period(page, () => page.getByRole('button', { name: '30 g', exact: true }).click(), '2026-09-21', '2026-10-20');
		await chart.waitFor();
		assert.equal(await indicator.inputValue(), 'magnesium');
		assert.equal(await panel.locator('details .nutrient-row').count(), 30);
		assert.equal(await panel.locator('[data-chart-point="known"]').count(), 2);
		assert.equal(await absence.count(), 0);
		await period(page, () => page.getByRole('button', { name: '7 g', exact: true }).click(), '2026-10-14', '2026-10-20');
		await absence.filter({ hasText: /Magnesio/ }).waitFor();
		assert.equal(await chart.count(), 0);
		assert.equal(await indicator.inputValue(), 'magnesium');
		assert.equal(await panel.locator('details .nutrient-row').count(), 7);
		assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
		assert.deepEqual((await app.DB.prepare('SELECT * FROM web_food_diary ORDER BY id').all()).results, rowsBefore);
	} finally {
		await browser.close();
		await app.close();
	}
});
