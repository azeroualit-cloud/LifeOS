import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startAuthenticatedStage } from './helpers/authenticated-stage.mjs';

const day = '2026-10-15',
	diaryPath = '/api/v2/nutrition/day',
	foodPath = '/api/v2/nutrition/foods';
const exact = (name) => ({ name, exact: true });
test('Food catalog unsaved supplement draft survives primary same-day 503 and explicit recovery', { timeout: 45000 }, async () => {
	const app = await startAuthenticatedStage();
	let browser;
	try {
		const id = '00000000-0000-4000-8000-000000000810';
		const original = JSON.stringify({ nutrientValues: { magnesium: 10 } });
		await app.DB.prepare('INSERT INTO web_food_diary(id,day,at,name,kcal,revision,modified,app) VALUES(?,?,?,?,?,?,?,?)')
			.bind(id, day, day + 'T12:00:00Z', 'Synthetic diary food', 100, 1, 1, original)
			.run();
		const put = (raw) => app.DB.prepare('UPDATE web_food_diary SET app=? WHERE id=?').bind(raw, id).run();
		const count = async (table) => (await app.DB.prepare('SELECT COUNT(*) n FROM ' + table).first()).n;
		const before = await count('web_foods'),
			receipts = await count('web_food_catalog_receipts');
		browser = await chromium.launch({ channel: 'chrome', headless: true });
		const page = await browser.newPage({ viewport: { width: 375, height: 812 } });
		await app.authorize(page);
		page.setDefaultTimeout(7500);
		const post = [],
			reads = [];
		page.on('request', (r) => {
			const path = new URL(r.url()).pathname;
			if (r.method() === 'POST' && path.startsWith('/api/')) post.push(path);
			if (r.method() === 'GET' && path === diaryPath) reads.push(r.url());
		});
		const response = (path, method) => page.waitForResponse((r) => new URL(r.url()).pathname === path && r.request().method() === method);
		await page.goto(app.url + '/#nutrition?day=' + day);
		await page.getByRole('button', exact('Catalogo alimenti')).click();
		await page.getByRole('button', exact('Nuovo alimento')).click();
		const field = page.getByLabel('Nome alimento', { exact: true });
		await field.fill('Synthetic supplement draft');
		await page.getByLabel('Marca', { exact: true }).fill('Synthetic brand');
		await page.getByLabel('Famiglia', { exact: true }).selectOption('supplement');
		await page.getByLabel('Energia e macro non dichiarati', { exact: true }).check();
		await page.getByText('Valori micronutrienti', { exact: true }).click();
		await page.getByLabel('Magnesio valore', { exact: true }).fill('35');
		await page.getByLabel('Potassio valore', { exact: true }).fill('0');
		await page.getByText('Dettagli e alias', { exact: true }).click();
		await page.getByLabel('Alias separati da virgola').fill('synthetic');
		await page.getByLabel('Nota dati').fill('Synthetic draft note');
		const save = page.getByRole('button', exact('Salva alimento')),
			refresh = page.getByRole('button', exact('Aggiorna'));
		const assertDraft = async () => {
			assert.equal(await field.inputValue(), 'Synthetic supplement draft');
			assert.equal(await page.getByLabel('Marca', { exact: true }).inputValue(), 'Synthetic brand');
			assert.equal(await page.getByLabel('Famiglia', { exact: true }).inputValue(), 'supplement');
			assert.equal(await page.getByLabel('Energia e macro non dichiarati', { exact: true }).isChecked(), true);
			assert.equal(await page.getByLabel('Magnesio valore', { exact: true }).inputValue(), '35');
			assert.equal(await page.getByLabel('Potassio valore', { exact: true }).inputValue(), '0');
			assert.equal(await page.getByLabel('Alias separati da virgola').inputValue(), 'synthetic');
			assert.equal(await page.getByLabel('Nota dati').inputValue(), 'Synthetic draft note');
		};
		await assertDraft();
		const failed = response(diaryPath, 'GET');
		await put('[]');
		await refresh.click();
		const error = await failed;
		assert.equal(error.status(), 503, 'real adapter rejects malformed synthetic diary observation');
		await page.getByRole('alert').filter({ hasText: 'Dati non disponibili. Riprova.' }).waitFor();
		console.log(
			'FOOD_DRAFT_AFTER_503 ' +
				JSON.stringify({ status: error.status(), editor: await field.count(), save: await save.count(), posts: post.length }),
		);
		assert.equal(await field.count(), 1, 'unsaved editor must remain mounted');
		await assertDraft();
		assert.equal(await save.isDisabled(), true);
		await page.getByRole('status').filter({ hasText: 'Bozza conservata. Aggiorna il diario prima di salvare.' }).waitFor();
		await field.locator('xpath=ancestor::form').evaluate((form) => form.requestSubmit());
		await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
		await assertDraft();
		assert.equal(post.length, 0);
		assert.equal(
			await page.evaluate(() =>
				[localStorage, sessionStorage].some((storage) =>
					Object.keys(storage).some((key) => key.startsWith('lifeos:v2:') && key.endsWith(':food-catalog') && storage.getItem(key)),
				),
			),
			false,
		);
		assert.equal(await count('web_foods'), before);
		assert.equal(await count('web_food_catalog_receipts'), receipts);
		await put(original);
		const readCount = reads.length;
		const recovered = response(diaryPath, 'GET');
		await refresh.click();
		assert.equal((await recovered).status(), 200);
		await save.and(page.locator('button:enabled')).waitFor();
		assert.equal(reads.length, readCount + 1);
		await assertDraft();
		assert.equal(post.length, 0);
		const write = response(foodPath, 'POST');
		await save.click();
		assert.equal((await write).status(), 200);
		await page.getByRole('button', exact('Modifica Synthetic supplement draft')).waitFor();
		assert.deepEqual(post, [foodPath]);
		assert.equal(await count('web_foods'), before + 1);
		assert.equal(await count('web_food_catalog_receipts'), receipts + 1);
		const row = await app.DB.prepare(
			"SELECT f.micro,a.app FROM web_foods f JOIN web_foods_app a ON a.id=f.id WHERE f.name='Synthetic supplement draft'",
		).first();
		assert.equal(JSON.parse(row.micro).magnesium, 3500);
		assert.equal(JSON.parse(row.micro).potassium, 0);
		assert.equal(JSON.parse(row.app).supplementUnit, 'capsule');
		assert.equal((await app.DB.prepare('SELECT app FROM web_food_diary WHERE id=?').bind(id).first()).app, original);
	} finally {
		await browser?.close();
		await app.close();
	}
});
