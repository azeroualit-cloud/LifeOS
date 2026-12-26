import { navLink } from './helpers/navigation.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startAuthenticatedStage } from './helpers/authenticated-stage.mjs';
test('mobile food catalog creates a capsule from per-unit nutrition, edits name and logs both capsules in same diary', async () => {
	const app = await startAuthenticatedStage();
	let browser;
	try {
		browser = await chromium.launch({ channel: 'chrome', headless: true });
		const page = await browser.newPage({ viewport: { width: 320, height: 820 } });
		page.setDefaultTimeout(5000);
		await app.authorize(page);await page.goto(app.url);
		await navLink(page, 'Nutrizione');
		await page.getByRole('button', { name: 'Catalogo alimenti', exact: true }).click();
		await page.getByRole('button', { name: 'Nuovo alimento', exact: true }).click();
		await page.getByLabel('Nome alimento', { exact: true }).fill('Integratore prova');
		await page.getByLabel('Famiglia', { exact: true }).selectOption('supplement');
		await page.getByLabel('Unità integratore', { exact: true }).selectOption('capsule');
		await page.getByLabel('Energia e macro non dichiarati', { exact: true }).check();
		await page.getByText('Valori micronutrienti', { exact: true }).click();
		await page.getByLabel('Magnesio valore', { exact: true }).fill('35');
		assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
		await page.getByRole('button', { name: 'Salva alimento', exact: true }).click();
		await page.getByText('Integratore prova', { exact: true }).waitFor();
		await page.getByRole('button', { name: 'Modifica Integratore prova', exact: true }).click();
		await page.getByLabel('Nome alimento', { exact: true }).fill('Integratore modificato');
		await page.getByRole('button', { name: 'Salva alimento', exact: true }).click();
		await page.getByText('Integratore modificato', { exact: true }).waitFor();
		const stored = await app.DB.prepare(
			"SELECT f.micro,a.app FROM web_foods f JOIN web_foods_app a ON a.id=f.id WHERE f.name='Integratore modificato'",
		).first();
		assert.equal(JSON.parse(stored.micro).magnesium, 3500);
		assert.equal(JSON.parse(stored.app).supplementUnit, 'capsule');
		await page.getByRole('button', { name: 'Diario', exact: true }).click();
		await page.getByRole('button', { name: 'Aggiungi voce', exact: true }).click();
		await page.getByRole('button', { name: 'Integratore modificato', exact: true }).click();
		await page.getByLabel('Quantità', { exact: true }).fill('2');
		await page.getByRole('button', { name: 'Registra voce', exact: true }).click();
		await page.getByText('Integratore modificato', { exact: true }).waitFor();
		const diary = await app.DB.prepare("SELECT app FROM web_food_diary WHERE name='Integratore modificato'").first();
		assert.equal(JSON.parse(diary.app).nutrientValues.magnesium.amount, 70);
		assert.equal(JSON.parse(diary.app).supplementQuantity, 2);
	} finally {
		await browser?.close();
		await app.close();
	}
});
