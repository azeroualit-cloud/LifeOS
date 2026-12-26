import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startLocal } from '../../backend/finance-catalog/local/server.mjs';

const optional = /\/assets\/(FoodCatalog|NutritionStatistics|GoalsPanel)-[^/]+\.js$/;
async function scenario(run) {
	const app = await startLocal();
	let browser;
	try {
		browser = await chromium.launch({ channel: 'chrome', headless: true });
		const page = await browser.newPage({ viewport: { width: 375, height: 812 }, reducedMotion: 'reduce' });
		page.setDefaultTimeout(5000);
		await run(page, app);
	} finally {
		await browser?.close();
		await app.close();
	}
}

test('Nutrition cold diary and primary entry controls need no optional mode chunks; explicit modes load once', async () =>
	scenario(async (page, app) => {
		const fetched = [];
		page.on('request', (req) => {
			const m = new URL(req.url()).pathname.match(optional);
			if (m) fetched.push(m[1]);
		});
		await page.goto(app.url + '/#nutrition');
		await page.locator('.nutrition-macros').waitFor();
		await page.getByRole('button', { name: 'Macro a mano', exact: true }).click();
		await page.getByRole('heading', { name: 'Macro a mano', exact: true }).waitFor();
		assert.deepEqual(fetched, []);
		await page.getByRole('button', { name: 'Annulla', exact: true }).click();
		await page.getByRole('button', { name: 'Aggiungi voce', exact: true }).click();
		await page.getByRole('button', { name: 'Annulla', exact: true }).waitFor();
		assert.deepEqual(fetched, []);
		await page.getByRole('button', { name: 'Annulla', exact: true }).click();
		await page.getByRole('button', { name: 'Catalogo alimenti', exact: true }).click();
		await page.getByRole('heading', { name: 'Catalogo alimenti', exact: true }).waitFor();
		assert.deepEqual(fetched, ['FoodCatalog']);
		await page.getByRole('button', { name: 'Diario', exact: true }).click();
		await page.locator('.nutrition-macros').waitFor();
		await page.getByRole('button', { name: 'Statistiche', exact: true }).click();
		await page.getByRole('heading', { name: 'Statistiche del diario', exact: true }).waitFor();
		assert.deepEqual(fetched, ['FoodCatalog', 'NutritionStatistics']);
		await page.getByRole('button', { name: 'Diario', exact: true }).click();
		await page.getByRole('button', { name: 'Obiettivi', exact: true }).click();
		await page.getByRole('heading', { name: 'Obiettivi nutrizionali', exact: true }).waitFor();
		await page.getByRole('button', { name: 'Annulla', exact: true }).waitFor();
		assert.deepEqual(fetched, ['FoodCatalog', 'NutritionStatistics', 'GoalsPanel']);
		await page.getByRole('button', { name: 'Annulla', exact: true }).click();
		await page.locator('.nutrition-macros').waitFor();
		await page.getByRole('button', { name: 'Catalogo alimenti', exact: true }).click();
		await page.getByRole('heading', { name: 'Catalogo alimenti', exact: true }).waitFor();
		assert.deepEqual(fetched, ['FoodCatalog', 'NutritionStatistics', 'GoalsPanel']);
	}));

test('Nutrition optional chunk pending and failure leave primary navigation and diary usable', async () =>
	scenario(async (page, app) => {
		let release;
		const held = new Promise((resolve) => {
			release = resolve;
		});
		let reached;
		const requested = new Promise((resolve) => {
			reached = resolve;
		});
		await page.route('**/assets/NutritionStatistics-*.js', async (route) => {
			reached();
			await held;
			await route.continue();
		});
		try {
			await page.goto(app.url + '/#nutrition');
			await page.locator('.nutrition-macros').waitFor();
			await page.getByRole('button', { name: 'Statistiche', exact: true }).click();
			await page.getByText('Caricamento sezione nutrizione...', { exact: true }).waitFor();
			await requested;
			await page.getByRole('heading', { name: 'Nutrizione', exact: true }).waitFor();
			await page.getByRole('button', { name: 'Diario', exact: true }).click();
			await page.locator('.nutrition-macros').waitFor();
			release();
			await page.route('**/assets/GoalsPanel-*.js', (route) => route.abort());
			await page.getByRole('button', { name: 'Obiettivi', exact: true }).click();
			await page.getByText('Sezione nutrizione non disponibile.', { exact: true }).waitFor();
			await page.getByRole('button', { name: 'Torna al diario', exact: true }).click();
			await page.locator('.nutrition-macros').waitFor();
			await page.getByRole('button', { name: 'Macro a mano', exact: true }).click();
			await page.getByRole('heading', { name: 'Macro a mano', exact: true }).waitFor();
			await page.getByRole('button', { name: 'Annulla', exact: true }).click();
			await page.unroute('**/assets/GoalsPanel-*.js');
			await page.getByRole('button', { name: 'Obiettivi', exact: true }).click();
			await page.getByRole('button', { name: 'Ricarica pagina', exact: true }).click();
			await page.locator('.nutrition-macros').waitFor();
			await page.getByRole('button', { name: 'Obiettivi', exact: true }).click();
			await page.getByRole('heading', { name: 'Obiettivi nutrizionali', exact: true }).waitFor();
		} finally {
			release();
		}
	}));

test('Nutrition cold route keeps both entry editors out of the diary bundle', async () =>
	scenario(async (page, app) => {
		const fetched = [];
		page.on('request', (req) => {
			const hit = new URL(req.url()).pathname.match(/\/assets\/(DiaryEditor|ManualDiaryEditor)-[^/]+\.js$/);
			if (hit) fetched.push(hit[1]);
		});
		await page.goto(app.url + '/#nutrition');
		await page.locator('.nutrition-macros').waitFor();
		assert.deepEqual(fetched, []);
		await page.getByRole('button', { name: 'Macro a mano', exact: true }).click();
		await page.getByRole('heading', { name: 'Macro a mano', exact: true }).waitFor();
		assert.deepEqual(fetched, ['ManualDiaryEditor']);
		await page.getByRole('button', { name: 'Annulla', exact: true }).click();
		await page.getByRole('button', { name: 'Aggiungi voce', exact: true }).click();
		await page.getByRole('button', { name: 'Annulla', exact: true }).waitFor();
		assert.deepEqual(fetched, ['ManualDiaryEditor', 'DiaryEditor']);
		await page.getByRole('button', { name: 'Annulla', exact: true }).click();
		await page.locator('.nutrition-macros').waitFor();
	}));
