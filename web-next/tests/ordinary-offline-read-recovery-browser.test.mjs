import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startAuthenticatedStage } from './helpers/authenticated-stage.mjs';

const day = '2026-10-15',
	nutritionPath = '/api/v2/nutrition/day',
	movementPath = '/api/v2/finance/movements',
	createPath = movementPath + '/create';
const exact = (name) => ({ name, exact: true });
const enabled = async (page, button) => button.and(page.locator('button:enabled')).waitFor();
const frame = (page) => page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
async function setup(writePath) {
	const app = await startAuthenticatedStage(),
		browser = await chromium.launch({ channel: 'chrome', headless: true }),
		context = await browser.newContext({ viewport: { width: 375, height: 812 } });
	const page = await context.newPage();
	await app.authorize(page);
	page.setDefaultTimeout(7500);
	const writes = [],
		requests = [],
		failures = [];
	page.on('request', (req) => {
		const path = new URL(req.url()).pathname;
		if (path.startsWith('/api/')) requests.push({ path, method: req.method() });
		if (req.method() === 'POST' && path === writePath) writes.push(req.postDataJSON());
	});
	page.on('requestfailed', (req) =>
		failures.push({ path: new URL(req.url()).pathname, method: req.method(), error: req.failure()?.errorText }),
	);
	return {
		app,
		browser,
		context,
		page,
		writes,
		requests,
		failures,
		async offline(value) {
			await context.setOffline(value);
			await page.waitForFunction((expected) => navigator.onLine === expected, !value);
			await frame(page);
		},
		async close() {
			await context.setOffline(false);
			await browser.close();
			await app.close();
		},
	};
}
const waitFailed = (page, path, method) =>
	page.waitForEvent('requestfailed', { predicate: (r) => new URL(r.url()).pathname === path && r.method() === method });
const waitResponse = (page, path, method) =>
	page.waitForResponse((r) => new URL(r.url()).pathname === path && r.request().method() === method);
async function journal(page, kind) {
	return page.evaluate((kind) => {
		for (const storage of [sessionStorage, localStorage]) {
			for (const key of Object.keys(storage)) {
				if (key.startsWith('lifeos:v2:') && key.endsWith(':' + kind)) {
					const raw = storage.getItem(key);
					if (raw) return JSON.parse(raw).request;
				}
			}
		}
		return null;
	}, kind);
}
async function count(db, table) {
	return (await db.prepare('SELECT COUNT(*) n FROM ' + table).first()).n;
}
async function openNutrition(h, mode) {
	await h.page.goto(h.app.url + '/#nutrition?day=' + day);
	await h.page.getByRole('button', exact(mode === 'manual' ? 'Macro a mano' : 'Aggiungi voce')).click();
}
async function assertManual(page) {
	assert.equal(await page.getByLabel('Nome voce', { exact: true }).inputValue(), 'Synthetic offline macros');
	assert.equal(await page.getByLabel('Proteine (g)', { exact: true }).inputValue(), '20');
	assert.equal(await page.getByLabel('Carboidrati (g)', { exact: true }).inputValue(), '30');
	assert.equal(await page.getByLabel('Grassi (g)', { exact: true }).inputValue(), '10');
	assert.equal(await page.getByLabel('Fibre (g)', { exact: true }).inputValue(), '0');
	assert.equal(await page.getByLabel('Ora', { exact: true }).inputValue(), '09:45');
}
test('Nutrition manual unsaved draft survives actual offline read failure and explicit online recovery', { timeout: 45000 }, async () => {
	const h = await setup(nutritionPath),
		{ app, page } = h;
	try {
		await openNutrition(h, 'manual');
		await page.getByLabel('Nome voce', { exact: true }).fill('Synthetic offline macros');
		await page.getByLabel('Proteine (g)', { exact: true }).fill('20');
		await page.getByLabel('Carboidrati (g)', { exact: true }).fill('30');
		await page.getByLabel('Grassi (g)', { exact: true }).fill('10');
		await page.getByLabel('Fibre (g)', { exact: true }).fill('0');
		await page.getByLabel('Ora', { exact: true }).fill('09:45');
		const save = page.getByRole('button', exact('Registra macro')),
			refresh = page.getByRole('button', exact('Aggiorna'));
		await enabled(page, save);
		const before = await count(app.DB, 'web_food_diary');
		await h.offline(true);
		await assertManual(page);
		console.log(
			'OFFLINE_BEFORE_SEND ' +
				JSON.stringify({
					flow: 'manual',
					online: await page.evaluate(() => navigator.onLine),
					freshSaveEnabled: await save.isEnabled(),
					offlineNotice: await page.getByText(/offline|senza connessione/i).count(),
					journal: !!(await journal(page, 'nutrition')),
				}),
		);
		const failed = waitFailed(page, nutritionPath, 'GET');
		await refresh.click();
		assert.match((await failed).failure().errorText, /INTERNET_DISCONNECTED|OFFLINE/i);
		await page.getByRole('alert').filter({ hasText: 'Dati non disponibili. Riprova.' }).waitFor();
		await page.getByText('Bozza conservata. Riprova per verificare il diario prima di salvare.', { exact: true }).waitFor();
		await assertManual(page);
		assert.equal(await save.isDisabled(), true);
		assert.equal(h.writes.length, 0);
		assert.equal(await journal(page, 'nutrition'), null);
		assert.equal(await count(app.DB, 'web_food_diary'), before);
		const beforeReconnect = h.requests.length;
		await h.offline(false);
		assert.equal(await save.isDisabled(), true);
		await assertManual(page);
		assert.equal(h.requests.length, beforeReconnect);
		const recovered = waitResponse(page, nutritionPath, 'GET');
		await refresh.click();
		assert.equal((await recovered).status(), 200);
		await enabled(page, save);
		await assertManual(page);
		assert.equal(h.writes.length, 0);
		const persisted = waitResponse(page, nutritionPath, 'POST');
		await save.click();
		assert.equal((await persisted).status(), 200);
		const entry = page.locator('[data-diary-entry]').filter({ hasText: 'Synthetic offline macros' });
		await entry.waitFor();
		assert.match(await entry.innerText(), /290 kcal/);
		assert.equal(await count(app.DB, 'web_food_diary'), before + 1);
		assert.equal(await count(app.DB, 'web_diary_v2_receipts'), 1);
		assert.equal(h.writes.length, 1);
		assert.equal(await journal(page, 'nutrition'), null);
		console.log(
			'OFFLINE_RECOVERY ' +
				JSON.stringify({
					flow: 'manual',
					failedRead: h.failures.find((x) => x.path === nutritionPath && x.method === 'GET')?.error,
					retained: true,
					explicitWriteCount: h.writes.length,
					receiptCount: 1,
				}),
		);
	} finally {
		await h.close();
	}
});
test('Movements unsaved draft survives actual offline refresh and explicit online recovery', { timeout: 45000 }, async () => {
	const h = await setup(createPath),
		{ app, page } = h;
	try {
		await page.goto(app.url + '/#movements');
		await page.getByRole('button', exact('Nuovo movimento')).click();
		const description = page.getByLabel('Descrizione', { exact: true }),
			amount = page.getByLabel('Importo', { exact: true }),
			category = page.getByLabel('Categoria movimento', { exact: true }),
			date = page.getByLabel('Data movimento', { exact: true });
		await description.fill('Synthetic offline expense');
		await amount.fill('12,34');
		await category.selectOption({ label: 'Benzina' });
		const initialDate = await date.inputValue();
		const assertDraft = async () => {
			assert.equal(await description.inputValue(), 'Synthetic offline expense');
			assert.equal(await amount.inputValue(), '12,34');
			assert.equal(await category.inputValue(), 'fuel');
			assert.equal(await date.inputValue(), initialDate);
		};
		const save = page.getByRole('button', exact('Registra movimento')),
			refresh = page.getByRole('button', exact('Aggiorna'));
		await enabled(page, save);
		const before = await count(app.DB, 'movements');
		await h.offline(true);
		await assertDraft();
		console.log(
			'OFFLINE_BEFORE_SEND ' +
				JSON.stringify({
					flow: 'movements',
					online: await page.evaluate(() => navigator.onLine),
					freshSaveEnabled: await save.isEnabled(),
					offlineNotice: await page.getByText(/offline|senza connessione/i).count(),
					journal: !!(await journal(page, 'create')),
				}),
		);
		const failed = waitFailed(page, movementPath, 'GET');
		await refresh.click();
		assert.match((await failed).failure().errorText, /INTERNET_DISCONNECTED|OFFLINE/i);
		await page.getByRole('alert').filter({ hasText: 'Dati non disponibili. Riprova.' }).waitFor();
		await assertDraft();
		assert.equal(await save.isDisabled(), true);
		assert.equal(h.writes.length, 0);
		assert.equal(await journal(page, 'create'), null);
		assert.equal(await count(app.DB, 'movements'), before);
		const requestsBefore = h.requests.length;
		await h.offline(false);
		assert.equal(h.requests.length, requestsBefore);
		await assertDraft();
		assert.equal(await save.isDisabled(), true);
		const recovered = waitResponse(page, movementPath, 'GET');
		await refresh.click();
		assert.equal((await recovered).status(), 200);
		await enabled(page, save);
		await assertDraft();
		assert.equal(h.writes.length, 0);

		const saved = waitResponse(page, createPath, 'POST');
		await save.click();
		assert.equal((await saved).status(), 200);
		await save.waitFor({ state: 'detached' });
		assert.equal(h.writes.length, 1);
		assert.equal(await count(app.DB, 'movements'), before + 1);
		assert.equal(await count(app.DB, 'finance_ledger_create_receipts_v2'), 1);
		assert.equal(await journal(page, 'create'), null);
		const row = await app.DB.prepare("SELECT amount FROM movements WHERE description='Synthetic offline expense'").first();
		assert.equal(row.amount, -12.34);
		console.log(
			'OFFLINE_RECOVERY ' +
				JSON.stringify({ flow: 'movements', retained: true, explicitRefresh: true, explicitWriteCount: 1, receiptCount: 1 }),
		);
	} finally {
		await h.close();
	}
});
