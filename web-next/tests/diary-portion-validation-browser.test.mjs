import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startAuthenticatedStage } from './helpers/authenticated-stage.mjs';

const exact = (name) => ({ name, exact: true });
const message = 'Inserisci un numero maggiore di zero.';
const day = '2026-10-15';
async function linked(field, page) {
	await page.getByText(message, { exact: true }).waitFor();
	assert.equal(await field.getAttribute('aria-invalid'), 'true');
	assert.equal(
		await field.evaluate(
			(e, text) => (e.getAttribute('aria-describedby') ?? '').split(' ').some((id) => document.getElementById(id)?.textContent === text),
			message,
		),
		true,
	);
	assert.equal(await field.evaluate((e) => document.activeElement === e), true);
}

test('invalid capsule quantity explains the block; correcting create and rescale sends once per operation, preserves known zero nutrients', async () => {
	const stage = await startAuthenticatedStage();
	let browser;
	try {
		await stage.DB.prepare(
			"INSERT INTO web_foods(id,name,family,basis,not_declared,micro,updated_at) VALUES('mg-k','Magnesio Potassio fixture','supplement','g',1,?,'2026-12-01T12:00:00Z')",
		)
			.bind(JSON.stringify({ magnesium: 3500, potassium: 0 }))
			.run();
		await stage.DB.prepare("INSERT INTO web_foods_app VALUES('mg-k',?)")
			.bind(JSON.stringify({ supplementUnit: 'capsule' }))
			.run();
		browser = await chromium.launch({ channel: 'chrome', headless: true });
		const page = await browser.newPage({ viewport: { width: 375, height: 812 } });
		page.setDefaultTimeout(10000);
		await stage.authorize(page);
		const writes = [];
		page.on('request', (r) => {
			if (r.method() === 'POST' && new URL(r.url()).pathname === '/api/v2/nutrition/day') writes.push(r.postDataJSON());
		});
		await page.goto(stage.url + '/#nutrition');
		await page.getByLabel('Giorno', { exact: true }).fill(day);
		await page.getByRole('button', exact('Aggiungi voce')).click();
		const quantity = page.getByLabel('Quantità', { exact: true }),
			create = page.getByRole('button', exact('Registra voce'));
		assert.equal(await quantity.isDisabled(), true);
		assert.equal(await page.getByText(message, { exact: true }).count(), 0);
		await page.getByLabel('Cerca alimento', { exact: true }).fill('Magnesio Potassio fixture');
		await page.getByRole('button', exact('Magnesio Potassio fixture')).click();
		await page.getByLabel('Ora', { exact: true }).fill('09:30');
		assert.equal(await quantity.inputValue(), '1');
		assert.equal(await page.getByText(message, { exact: true }).count(), 0);
		for (const value of ['0', '-1', 'abc', '']) {
			await quantity.fill(value);
			assert.equal(await create.isDisabled(), true);
			await linked(quantity, page);
		}
		await quantity.press('Enter');
		assert.equal(writes.length, 0);
		assert.equal((await stage.DB.prepare('SELECT COUNT(*) n FROM web_food_diary').first()).n, 0);
		await quantity.fill('1,5'); // fractions are valid even with capsule units
		assert.equal(await create.isDisabled(), false);
		assert.notEqual(await quantity.getAttribute('aria-invalid'), 'true');
		assert.equal(await page.getByText(message, { exact: true }).count(), 0);
		assert.equal(await page.getByLabel('Ora', { exact: true }).inputValue(), '09:30');
		let response = page.waitForResponse((r) => r.request().method() === 'POST' && new URL(r.url()).pathname === '/api/v2/nutrition/day');
		await create.focus();
		await page.keyboard.press('Enter');
		assert.equal((await response).status(), 200);
		const entry = page.locator('[data-diary-entry]').filter({ hasText: 'Magnesio Potassio fixture' });
		await entry.waitFor();
		assert.match(await entry.innerText(), /1,5 capsule/);
		assert.equal(writes.length, 1);
		assert.equal(writes[0].foodId, 'mg-k');
		assert.equal(writes[0].quantity, 1.5);
		assert.equal(writes[0].day, day);
		assert.equal(writes[0].time, '09:30');
		let row = await stage.DB.prepare('SELECT id,app FROM web_food_diary WHERE deleted=0').first();
		const id = row.id;
		assert.equal(JSON.parse(row.app).supplementUnit, 'capsule');
		assert.equal(JSON.parse(row.app).nutrientValues.magnesium.amount, 52.5);
		assert.equal(JSON.parse(row.app).nutrientValues.potassium.amount, 0);
		assert.equal((await stage.DB.prepare('SELECT COUNT(*) n FROM web_diary_v2_receipts').first()).n, 1);
		await entry.getByRole('button', exact('Modifica quantità')).click();
		const rescale = page.getByRole('button', exact('Salva quantità'));
		await page.setViewportSize({ width: 1440, height: 900 });
		await quantity.fill('0');
		assert.equal(await rescale.isDisabled(), true);
		await linked(quantity, page);
		await quantity.press('Enter');
		assert.equal(writes.length, 1);
		assert.equal((await stage.DB.prepare('SELECT COUNT(*) n FROM web_diary_v2_receipts').first()).n, 1);
		await quantity.fill('2,5');
		assert.equal(await rescale.isDisabled(), false);
		assert.equal(await page.getByText(message, { exact: true }).count(), 0);
		response = page.waitForResponse((r) => r.request().method() === 'POST' && new URL(r.url()).pathname === '/api/v2/nutrition/day');
		await rescale.focus();
		await page.keyboard.press('Enter');
		assert.equal((await response).status(), 200);
		await entry.getByText(/2,5 capsule/).waitFor();
		assert.equal(writes.length, 2);
		assert.equal(writes[1].type, 'rescale');
		assert.equal(writes[1].quantity, 2.5);
		row = await stage.DB.prepare('SELECT id,app FROM web_food_diary WHERE deleted=0').first();
		assert.equal(row.id, id);
		assert.equal(JSON.parse(row.app).supplementQuantity, 2.5);
		assert.equal(JSON.parse(row.app).nutrientValues.magnesium.amount, 87.5);
		assert.equal(JSON.parse(row.app).nutrientValues.potassium.amount, 0);
		assert.equal((await stage.DB.prepare('SELECT COUNT(*) n FROM web_food_diary').first()).n, 1);
		assert.equal((await stage.DB.prepare('SELECT COUNT(*) n FROM web_diary_v2_receipts').first()).n, 2);
		assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
	} finally {
		await browser?.close();
		await stage.close();
	}
});
