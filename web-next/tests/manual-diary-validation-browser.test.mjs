import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startAuthenticatedStage } from './helpers/authenticated-stage.mjs';

const exact = (name) => ({ name, exact: true });
const days = '2026-10-15';
const range = 'Inserisci un valore tra 0 e 10.000 g.';
const optionalFibre = 'Inserisci un valore tra 0 e 10.000 g o lascia vuoto.';
const optionalCalories = 'Inserisci un valore tra 0 e 100.000 kcal o lascia vuoto.';
const total = 'Il calcolo 4/4/9 supera 100.000 kcal. Riduci i macro o inserisci le calorie dichiarate.';
async function description(field, message) {
	assert.equal(
		await field.evaluate(
			(e, text) => (e.getAttribute('aria-describedby') ?? '').split(' ').some((id) => document.getElementById(id)?.textContent === text),
			message,
		),
		true,
	);
}
for (const width of [375, 1440])
	test('manual invalid field explains prevented save, recovers exact draft once at ' + width, async () => {
		const stage = await startAuthenticatedStage();
		let browser;
		try {
			browser = await chromium.launch({ channel: 'chrome', headless: true });
			const page = await browser.newPage({ viewport: { width, height: 900 } });
			page.setDefaultTimeout(10000);
			await stage.authorize(page);
			const writes = [];
			page.on('request', (r) => {
				if (r.method() === 'POST' && new URL(r.url()).pathname === '/api/v2/nutrition/day') writes.push(r.postDataJSON());
			});
			await page.goto(stage.url + '/#nutrition');
			await page.getByLabel('Giorno', { exact: true }).fill(days);
			await page.getByRole('button', exact('Macro a mano')).click();
			const save = page.getByRole('button', exact('Registra macro'));
			const input = (name) => page.getByLabel(name, { exact: true });
			await input('Nome voce').fill('Synthetic preserved meal');
			const protein = input('Proteine (g)'),
				carbs = input('Carboidrati (g)'),
				fat = input('Grassi (g)'),
				fibre = input('Fibre (g)'),
				calories = input('Calorie (kcal)');
			await input('Ora').fill('09:30');
			await protein.fill('-1');
			assert.equal(await save.isDisabled(), true);
			assert.equal(await protein.getAttribute('aria-invalid'), 'true');
			await page.getByText(range, { exact: true }).waitFor();
			await description(protein, range);
			assert.equal(await protein.evaluate((e) => document.activeElement === e), true);
			for (const value of ['abc', '']) {
				await protein.fill(value);
				assert.equal(await save.isDisabled(), true);
				await description(protein, range);
			}
			await protein.fill('0');
			assert.notEqual(await protein.getAttribute('aria-invalid'), 'true');
			assert.equal(await save.isDisabled(), false);
			await fibre.fill('-1');
			await page.getByText(optionalFibre, { exact: true }).waitFor();
			await description(fibre, optionalFibre);
			assert.equal(await save.isDisabled(), true);
			await fibre.fill('');
			assert.notEqual(await fibre.getAttribute('aria-invalid'), 'true');
			await calories.fill('100001');
			await page.getByText(optionalCalories, { exact: true }).waitFor();
			await description(calories, optionalCalories);
			assert.equal(await save.isDisabled(), true);
			await calories.fill('');
			await protein.fill('10000');
			await carbs.fill('10000');
			await fat.fill('10000');
			await page.getByText(total, { exact: true }).waitFor();
			await description(protein, total);
			await description(calories, total);
			assert.equal(await save.isDisabled(), true);
			await protein.press('Enter');
			assert.equal(writes.length, 0);
			assert.equal((await stage.DB.prepare('SELECT COUNT(*) n FROM web_food_diary').first()).n, 0);
			await calories.fill('90000'); // existing explicit label overrides derived kcal, do not invent tighter validation
			assert.equal(await save.isDisabled(), false);
			await calories.fill('');
			await protein.fill('20');
			await carbs.fill('30');
			await fat.fill('10');
			assert.equal(await save.isDisabled(), false);
			assert.equal(await input('Nome voce').inputValue(), 'Synthetic preserved meal');
			assert.equal(await input('Ora').inputValue(), '09:30');
			const result = page.waitForResponse((r) => r.request().method() === 'POST' && new URL(r.url()).pathname === '/api/v2/nutrition/day');
			await save.focus();
			await page.keyboard.press('Enter');
			assert.equal((await result).status(), 200);
			const entry = page.locator('[data-diary-entry]').filter({ hasText: 'Synthetic preserved meal' });
			await entry.getByText('290 kcal', { exact: true }).waitFor();
			assert.equal(writes.length, 1);
			assert.deepEqual(Object.fromEntries(Object.entries(writes[0]).filter(([k]) => k !== 'requestId')), {
				type: 'create_manual',
				day: days,
				time: '09:30',
				name: 'Synthetic preserved meal',
				protein: 20,
				carbohydrate: 30,
				fat: 10,
				fibre: null,
				calories: null,
			});
			const row = await stage.DB.prepare('SELECT name,kcal,protein,carbs,fat,fibre FROM web_food_diary WHERE deleted=0').first();
			assert.equal(row.name, 'Synthetic preserved meal');
			assert.equal(row.kcal, 290);
			assert.equal(row.protein, 20);
			assert.equal(row.carbs, 30);
			assert.equal(row.fat, 10);
			assert.equal(row.fibre, null);
			assert.equal((await stage.DB.prepare('SELECT COUNT(*) n FROM web_diary_v2_receipts').first()).n, 1);
			assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
		} finally {
			await browser?.close();
			await stage.close();
		}
	});
