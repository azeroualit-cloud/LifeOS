import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium, webkit, devices } from 'playwright';
import { startAuthenticatedStage } from './helpers/authenticated-stage.mjs';
import { startLocal } from '../../backend/finance-catalog/local/server.mjs';
const exact = (name) => ({ name, exact: true });
async function fieldError(field) {
	return field.evaluate((e) => {
		const target = document.getElementById(e.getAttribute('aria-describedby'));
		return {
			invalid: e.getAttribute('aria-invalid'),
			message: target?.textContent || '',
			adjacent: !!target && target.parentElement === e.parentElement,
			visible: !!target && target.getBoundingClientRect().height > 0,
		};
	});
}
async function assertError(field) {
	const error = await fieldError(field);
	assert.equal(error.invalid, 'true');
	assert.ok(error.message && error.adjacent && error.visible, JSON.stringify(error));
}
async function assertKeyboard(field, mode) {
	assert.equal(await field.getAttribute('type'), 'number');
	assert.equal(await field.getAttribute('inputmode'), mode);
	assert.ok(await field.evaluate((e) => parseFloat(getComputedStyle(e).fontSize) >= 16 && e.getBoundingClientRect().height >= 44));
}
for (const [engineName, engine] of [
	['Chromium', chromium],
	['WebKit', webkit],
]) {
	test(`${engineName} food catalog native validation persists adjacent to invalid closed micronutrient and preserves values`, async () => {
		const app = await startAuthenticatedStage();
		let browser;
		try {
			browser = await engine.launch(engineName === 'Chromium' ? { channel: 'chrome', headless: true } : { headless: true });
			const p = await browser.newPage({ ...devices['iPhone 15 Pro'], viewport: { width: 393, height: 852 }, locale: 'it-IT' });
			p.setDefaultTimeout(7500);
			await app.authorize(p);
			await p.goto(app.url + '/#nutrition');
			await p.getByRole('button', exact('Catalogo alimenti')).click();
			await p.getByRole('button', exact('Nuovo alimento')).click();
			await p.getByLabel('Nome alimento', { exact: true }).fill('Synthetic form food');
			const quantity = p.getByLabel('Quantità predefinita', { exact: true }),
				bone = p.getByLabel('Parte edibile (%) se pesato con osso', { exact: true });
			await quantity.fill('12.5');
			await bone.fill('75');
			for (const n of ['Energia (kcal)', 'Proteine (g)', 'Carboidrati (g)', 'Grassi (g)', 'Fibre (g)'])
				await p.getByLabel(n, { exact: true }).fill('1.5');
			await p.getByText('Valori micronutrienti', { exact: true }).click();
			const micro = p.getByLabel('Magnesio valore', { exact: true });
			await micro.fill('-1');
			await p.getByText('Valori micronutrienti', { exact: true }).click();
			let writes = 0;
			p.on('request', (r) => {
				if (r.method() === 'POST' && r.url().includes('/api/v2/nutrition/foods')) writes++;
			});
			await p.getByRole('button', exact('Salva alimento')).click();
			await assertError(micro);
			assert.equal(writes, 0);
			await p.waitForFunction(() => document.activeElement?.getAttribute('aria-label') === 'Magnesio valore');
			assert.equal(await micro.evaluate((e) => document.activeElement === e), true);
			await assertKeyboard(quantity, 'decimal');
			await assertKeyboard(bone, 'numeric');
			await assertKeyboard(micro, 'decimal');
			for (const n of ['Energia (kcal)', 'Proteine (g)', 'Carboidrati (g)', 'Grassi (g)', 'Fibre (g)'])
				await assertKeyboard(p.getByLabel(n, { exact: true }), 'decimal');
			await micro.fill('0');
			assert.equal((await fieldError(micro)).invalid, null);
			assert.equal(await quantity.inputValue(), '12.5');
			await p.getByRole('button', exact('Salva alimento')).click();
			await p.getByText('Synthetic form food', { exact: true }).waitFor();
			const saved = await app.DB.prepare(
				"SELECT f.micro,a.app FROM web_foods f JOIN web_foods_app a ON f.id=a.id WHERE f.name='Synthetic form food'",
			).first();
			assert.equal(JSON.parse(saved.micro).magnesium, 0);
			assert.equal(writes, 1);
		} finally {
			await browser?.close();
			await app.close();
		}
	});
	test(`${engineName} goals signed TDEE and decimal fields retain native validation and persist correction`, async () => {
		const app = await startLocal();
		let browser;
		try {
			browser = await engine.launch(engineName === 'Chromium' ? { channel: 'chrome', headless: true } : { headless: true });
			const p = await browser.newPage({ ...devices['iPhone 15 Pro'], viewport: { width: 393, height: 852 }, locale: 'it-IT' });
			p.setDefaultTimeout(7500);
			await p.goto(app.url + '/#nutrition');
			await p.getByRole('button', exact('Obiettivi')).click();
			await p.getByLabel('Metodo calorie').selectOption('fixed');
			await p.getByLabel('Metodo calorie').selectOption('tdee');
			const adjust = p.getByLabel('Variazione TDEE (kcal)', { exact: true }),
				protein = p.getByLabel('Proteine obiettivo', { exact: true });
			await adjust.fill('-250');
			await protein.fill('-1');
			let writes = 0;
			p.on('request', (r) => {
				if (r.method() === 'POST' && r.url().includes('/api/v2/nutrition/goals')) writes++;
			});
			await p.getByRole('button', exact('Salva obiettivi')).click();
			await assertError(protein);
			assert.equal(writes, 0);
			await assertKeyboard(adjust, 'text');
			await assertKeyboard(protein, 'decimal');
			await assertKeyboard(p.getByLabel('Grassi obiettivo'), 'decimal');
			await assertKeyboard(p.getByLabel('Fibre obiettivo (g)'), 'decimal');
			await protein.fill('1.8');
			assert.equal((await fieldError(protein)).invalid, null);
			await p.getByLabel('Metodo calorie').selectOption('fixed');
			await assertKeyboard(p.getByLabel('Calorie fisse', { exact: true }), 'numeric');
			await p.getByLabel('Metodo calorie').selectOption('tdee');
			await p.getByText('Obiettivi micronutrienti', { exact: true }).click();
			const mg = p.getByLabel('Magnesio obiettivo', { exact: true });
			await assertKeyboard(mg, 'decimal');
			await mg.fill('400.5');
			await p.getByRole('button', exact('Salva obiettivi')).click();
			await p.getByText('Obiettivi salvati.', { exact: true }).waitFor();
			const doc = JSON.parse((await app.DB.prepare("SELECT doc FROM web_settings WHERE key='nutrition-goals'").first()).doc);
			assert.equal(doc.adjustment, -250);
			assert.equal(doc.protein, 1.8);
			assert.equal(doc.micro.magnesium, 400.5);
			assert.equal(writes, 1);
		} finally {
			await browser?.close();
			await app.close();
		}
	});
	test(`${engineName} stack invalid dose explains disabled save, clears and persists corrected decimal`, async () => {
		const app = await startLocal();
		let browser;
		try {
			await app.DB.prepare(
				"INSERT INTO web_foods(id,name,family,basis,not_declared,micro,updated_at) VALUES('form-stack','Synthetic supplement','supplement','g',1,'{}','2026-12-01T12:00:00Z')",
			).run();
			await app.DB.prepare('INSERT INTO web_foods_app VALUES(\'form-stack\',\'{"supplementUnit":"capsule"}\')').run();
			browser = await engine.launch(engineName === 'Chromium' ? { channel: 'chrome', headless: true } : { headless: true });
			const p = await browser.newPage({ ...devices['iPhone 15 Pro'], viewport: { width: 393, height: 852 }, locale: 'it-IT' });
			p.setDefaultTimeout(7500);
			await p.goto(app.url + '/#nutrition');
			await p.getByRole('button', exact('Stack integratori')).click();
			await p.getByRole('button', exact('Nuova stack')).click();
			const name = p.getByLabel('Nome stack', { exact: true });
			let writes = 0;
			p.on('request', (r) => {
				if (r.method() === 'POST' && r.url().includes('/api/v2/nutrition/stacks')) writes++;
			});
			assert.equal((await fieldError(name)).invalid, null);
			await name.fill('Synthetic stack');
			await name.fill('');
			await assertError(name);
			await name.fill('Synthetic stack');
			assert.equal((await fieldError(name)).invalid, null);
			await p.getByRole('button', exact('Aggiungi Synthetic supplement')).click();
			const dose = p.getByLabel('Dose Synthetic supplement', { exact: true });
			await dose.fill('0');
			const save = p.getByRole('button', exact('Salva stack'));
			assert.ok(await save.isDisabled());
			await assertError(dose);
			await assertKeyboard(dose, 'decimal');
			assert.equal(writes, 0);
			await dose.fill('1.5');
			assert.equal((await fieldError(dose)).invalid, null);
			assert.ok(await save.isEnabled());
			await p.getByRole('button', exact('Rimuovi Synthetic supplement')).click();
			assert.ok(await save.isDisabled());
			const search = p.getByLabel('Cerca integratore', { exact: true });
			assert.ok((await fieldError(search)).message);
			await p.getByRole('button', exact('Aggiungi Synthetic supplement')).click();
			await dose.fill('1.5');
			assert.equal((await fieldError(search)).message, '');
			assert.equal(writes, 0);
			await save.click();
			await p.getByText('Synthetic stack', { exact: true }).waitFor();
			const doc = JSON.parse((await app.DB.prepare("SELECT doc FROM web_settings WHERE key='supplement-stacks'").first()).doc);
			assert.equal(doc.stacks[0].items[0].quantity, 1.5);
			assert.equal(writes, 1);
		} finally {
			await browser?.close();
			await app.close();
		}
	});
}
