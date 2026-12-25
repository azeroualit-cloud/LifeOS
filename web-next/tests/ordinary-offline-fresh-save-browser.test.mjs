import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startAuthenticatedStage } from './helpers/authenticated-stage.mjs';

const exact = (name) => ({ name, exact: true });
const definitions = [
	{
		name: 'Nutrition manual',
		route: '/#nutrition?day=2026-10-15',
		path: '/api/v2/nutrition/day',
		journal: 'nutrition',
		table: 'web_food_diary',
		receipt: 'web_diary_v2_receipts',
		save: 'Registra macro',
		prepare: async (page) => {
			await page.getByRole('button', exact('Macro a mano')).click();
			const field = page.getByLabel('Nome voce', { exact: true });
			await field.fill('Synthetic offline fresh macro');
			await page.getByLabel('Proteine (g)', { exact: true }).fill('20');
			return { field, value: 'Synthetic offline fresh macro' };
		},
	},
	{
		name: 'Nutrition portion',
		route: '/#nutrition?day=2026-10-15',
		path: '/api/v2/nutrition/day',
		journal: 'nutrition',
		table: 'web_food_diary',
		receipt: 'web_diary_v2_receipts',
		save: 'Registra voce',
		seed: async (db) => {
			await db
				.prepare(
					"INSERT INTO web_foods(id,name,family,basis,not_declared,micro,updated_at) VALUES('offline-mg','Synthetic fresh capsule','supplement','g',1,'{}','2026-12-01T12:00:00Z')",
				)
				.run();
			await db
				.prepare("INSERT INTO web_foods_app VALUES('offline-mg',?)")
				.bind(JSON.stringify({ supplementUnit: 'capsule' }))
				.run();
		},
		prepare: async (page) => {
			await page.getByRole('button', exact('Aggiungi voce')).click();
			await page.getByLabel('Cerca alimento', { exact: true }).fill('Synthetic fresh capsule');
			await page.getByRole('button', exact('Synthetic fresh capsule')).click();
			const field = page.getByLabel('Quantit\u00e0', { exact: true });
			await field.fill('1,5');
			return { field, value: '1,5' };
		},
	},
	{
		name: 'Movement create',
		route: '/#movements',
		path: '/api/v2/finance/movements/create',
		journal: 'create',
		table: 'movements',
		receipt: 'finance_ledger_create_receipts_v2',
		save: 'Registra movimento',
		prepare: async (page) => {
			await page.getByRole('button', exact('Nuovo movimento')).click();
			const field = page.getByLabel('Descrizione', { exact: true });
			await field.fill('Synthetic offline fresh movement');
			await page.getByLabel('Importo', { exact: true }).fill('12,34');
			await page.getByLabel('Categoria movimento', { exact: true }).selectOption({ label: 'Benzina' });
			return { field, value: 'Synthetic offline fresh movement' };
		},
	},
];
const count = async (db, table) => (await db.prepare('SELECT COUNT(*) n FROM ' + table).first()).n;
const journal = async (page, kind) =>
	page.evaluate(
		(kind) =>
			[sessionStorage, localStorage].some((storage) =>
				Object.keys(storage).some((key) => key.startsWith('lifeos:v2:') && key.endsWith(':' + kind)),
			),
		kind,
	);
const frame = (page) => page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
for (const f of definitions) {
	test(f.name + ' known offline before send must keep fresh draft without ambiguous command', { timeout: 30000 }, async () => {
		const app = await startAuthenticatedStage(),
			browser = await chromium.launch({ channel: 'chrome', headless: true }),
			context = await browser.newContext({ viewport: { width: 375, height: 812 } });
		const page = await context.newPage();
		await app.authorize(page);
		page.setDefaultTimeout(7500);
		const writes = [];
		page.on('request', (req) => {
			if (req.method() === 'POST' && new URL(req.url()).pathname === f.path) writes.push(req.postDataJSON());
		});
		try {
			await f.seed?.(app.DB);
			const before = await count(app.DB, f.table),
				receipts = await count(app.DB, f.receipt);
			await page.goto(app.url + f.route);
			const { field, value } = await f.prepare(page);
			const save = page.getByRole('button', exact(f.save));
			await save.and(page.locator('button:enabled')).waitFor();
			await context.setOffline(true);
			await page.waitForFunction(() => navigator.onLine === false);
			await frame(page);
			assert.equal(await field.inputValue(), value);
			const observed = {
				disabled: await save.isDisabled(),
				offlineStatus: await page
					.getByRole('status')
					.filter({ hasText: /offline|senza connessione/i })
					.count(),
				journal: await journal(page, f.journal),
				writes: writes.length,
			};
			console.log('FRESH_OFFLINE_RED ' + JSON.stringify({ flow: f.name, ...observed }));
			assert.equal(observed.disabled, true, 'fresh Save should not manufacture unresolved receipt when browser already reports offline');
			assert.ok(observed.offlineStatus > 0, 'explain why Save is blocked');
			assert.equal(await field.isEnabled(), true, 'keep unsaved draft editable when otherwise permitted');
			await field.press('Enter');
			await field.locator('xpath=ancestor::form').evaluate((form) => form.requestSubmit());
			await frame(page);
			assert.equal(writes.length, 0);
			assert.equal(await journal(page, f.journal), false);
			assert.equal(await count(app.DB, f.table), before);
			assert.equal(await count(app.DB, f.receipt), receipts);
			await context.setOffline(false);
			await page.waitForFunction(() => navigator.onLine === true);
			await frame(page);
			assert.equal(writes.length, 0, 'reconnect cannot replay automatically');
			assert.equal(await field.inputValue(), value);
			await save.and(page.locator('button:enabled')).waitFor();
			const persisted = page.waitForResponse((r) => r.request().method() === 'POST' && new URL(r.url()).pathname === f.path);
			await save.click();
			assert.equal((await persisted).status(), 200);
			assert.equal(writes.length, 1);
			assert.equal(await count(app.DB, f.table), before + 1);
			assert.equal(await count(app.DB, f.receipt), receipts + 1);
		} finally {
			await context.setOffline(false);
			await browser.close();
			await app.close();
		}
	});
}
