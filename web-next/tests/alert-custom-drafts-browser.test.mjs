import { navLink } from './helpers/navigation.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startLocal } from '../../backend/finance-catalog/local/server.mjs';

test('custom rule draft persists without sample and evaluates actual selected-day observations on mobile', async () => {
	const app = await startLocal();
	let browser;
	try {
		const day = '2026-10-15';
		await app.DB.prepare(
			'INSERT INTO web_food_diary(id,day,at,name,kcal,protein,carbs,fat,revision,modified,app) VALUES(?,?,?,?,0,0,0,0,1,1,?)',
		)
			.bind(
				'00000000-0000-4000-8000-000000000381',
				day,
				day + 'T09:00:00Z',
				'Synthetic supplement',
				JSON.stringify({ supplementUnit: 'capsule', supplementQuantity: 2, nutrientValues: { magnesium: { amount: 70 } } }),
			)
			.run();
		browser = await chromium.launch({ channel: 'chrome', headless: true });
		const page = await browser.newPage({ viewport: { width: 320, height: 820 } });
		page.setDefaultTimeout(5000);
		await page.goto(app.url);
		await navLink(page, 'Avvisi');
		await page.getByLabel('Nome bozza', { exact: true }).fill('Controllo magnesio');
		await page.getByLabel('Variabile', { exact: true }).selectOption('magnesium');
		await page.getByLabel('Confronto', { exact: true }).selectOption('gte');
		await page.getByLabel('Soglia', { exact: true }).fill('20');
		await page.getByLabel('Valore di prova', { exact: true }).fill('99');
		await page.getByRole('button', { name: 'Salva bozza', exact: true }).click();
		await page.getByText('Controllo magnesio', { exact: true }).waitFor();
		const saved = JSON.parse((await app.DB.prepare("SELECT doc FROM web_settings WHERE key='alerts-rule-drafts-v1'").first()).doc);
		assert.equal(saved.rules[0].conditions[0].sample, undefined);
		await page.getByLabel('Giorno verifica', { exact: true }).fill(day);
		await page.getByRole('button', { name: 'Valuta Controllo magnesio', exact: true }).click();
		await page.getByText('La condizione scatta sui dati registrati.', { exact: true }).waitFor();
		await page.getByText('Magnesio (%) · 20', { exact: true }).waitFor();
		await page.getByLabel('Giorno verifica', { exact: true }).fill('2026-10-16');
		await page.getByRole('button', { name: 'Valuta Controllo magnesio', exact: true }).click();
		await page.getByText('Dati insufficienti.', { exact: true }).waitFor();
		assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
		assert.equal(await app.DB.prepare("SELECT key FROM web_settings WHERE key='alerts'").first(), null);
		assert.equal((await app.DB.prepare('SELECT count(*) n FROM web_alert_log').first()).n, 0);
	} finally {
		await browser?.close();
		await app.close();
	}
});
