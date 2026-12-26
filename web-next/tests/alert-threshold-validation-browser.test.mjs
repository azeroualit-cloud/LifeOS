import { togglePrivacy } from './helpers/navigation.mjs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chromium } from 'playwright';
import { startAuthenticatedStage } from './helpers/authenticated-stage.mjs';

const exact = (name) => ({ name, exact: true });
const message = 'Inserisci una soglia in euro maggiore o uguale a zero.';
async function linked(page, field) {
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
test('legacy threshold editor explains blank/negative; preserves selection, disabled rule, privacy and one valid CAS receipt', async () => {
	const stage = await startAuthenticatedStage();
	let browser, release;
	try {
		const doc = {
			version: 2,
			rules: [
				{
					id: 'fuel-fixture',
					name: 'Synthetic threshold fixture',
					type: 'categoryOver',
					enabled: false,
					time: '19:00',
					days: [1, 3],
					delivery: 'quiet',
					params: { category: 'Benzina', categoryId: 'fuel', amount: 150, future: true },
				},
				{ id: 'untouched', name: 'Other fixture', type: 'future-type', enabled: false, params: { x: 1 } },
			],
			system: { checked: 'synthetic' },
			weekly: { enabled: true },
		};
		await stage.DB.prepare("INSERT INTO web_settings VALUES('alerts',?,1000)").bind(JSON.stringify(doc)).run();
		const before = await stage.DB.prepare("SELECT doc,modified FROM web_settings WHERE key='alerts'").first();
		browser = await chromium.launch({ channel: 'chrome', headless: true });
		const page = await browser.newPage({ viewport: { width: 375, height: 812 } });
		page.setDefaultTimeout(10000);
		await stage.authorize(page);
		const writes = [];
		page.on('request', (r) => {
			if (r.method() === 'POST' && new URL(r.url()).pathname === '/api/v2/alerts/settings') writes.push(r.postDataJSON());
		});
		await page.goto(stage.url + '/#alerts');
		await page.getByRole('button', exact('Modifica Synthetic threshold fixture')).click();
		const amount = page.getByLabel('Soglia euro', { exact: true }),
			save = page.getByRole('button', exact('Salva regola'));
		await page.getByLabel('Categoria regola', { exact: true }).selectOption('objects');
		await page.getByLabel('Ora avviso', { exact: true }).fill('20:30');
		await page.getByLabel('Consegna', { exact: true }).selectOption('silent');
		await amount.fill('');
		assert.equal(await save.isDisabled(), true);
		await linked(page, amount);
		await amount.fill('-1');
		assert.equal(await save.isDisabled(), true);
		await linked(page, amount);
		const toggle = page.locator('.finance-privacy-toggle');
		await togglePrivacy(page);
		assert.equal(await amount.isDisabled(), true);
		assert.equal(await amount.inputValue(), '•••• €');
		assert.equal(await amount.getAttribute('value'), '•••• €');
		await togglePrivacy(page);
		assert.equal(await amount.inputValue(), '-1');
		assert.equal(await save.isDisabled(), true);
		await amount.press('Enter');
		assert.equal(writes.length, 0);
		assert.deepEqual(await stage.DB.prepare("SELECT doc,modified FROM web_settings WHERE key='alerts'").first(), before);
		assert.equal((await stage.DB.prepare('SELECT COUNT(*) n FROM web_alert_log').first()).n, 0);
		await amount.fill('0');
		assert.equal(await save.isDisabled(), false); // unlike movement amount, zero threshold is valid
		assert.equal(await page.getByText(message, { exact: true }).count(), 0);
		await amount.fill('42.5');
		assert.equal(await save.isDisabled(), false);
		assert.equal(await page.getByLabel('Categoria regola', { exact: true }).inputValue(), 'objects');
		assert.equal(await page.getByLabel('Tipo regola', { exact: true }).inputValue(), 'categoryOver');
		assert.equal(await page.getByLabel('Ora avviso', { exact: true }).inputValue(), '20:30');
		assert.equal(await page.getByLabel('Consegna', { exact: true }).inputValue(), 'silent');
		assert.equal(await page.getByLabel('Regola attiva', { exact: true }).isChecked(), false);
		// Pause transport, not data/receipt; allow the actual authenticated request after checking pending UI.
		let seen;
		const pending = new Promise((r) => {
				seen = r;
			}),
			gate = new Promise((r) => {
				release = r;
			});
		await page.route('**/api/v2/alerts/settings', async (route) => {
			if (route.request().method() === 'POST') {
				seen();
				await gate;
			}
			await route.continue();
		});
		const response = page.waitForResponse(
			(r) => r.request().method() === 'POST' && new URL(r.url()).pathname === '/api/v2/alerts/settings',
		);
		await save.focus();
		await page.keyboard.press('Enter');
		await pending;
		assert.equal(await save.isDisabled(), true);
		assert.equal(await amount.isDisabled(), true);
		assert.equal(writes.length, 1);
		release();
		release = undefined;
		const reply = await response;
		assert.equal(reply.status(), 200);
		const receipt = await reply.json();
		assert.equal(receipt.status, 'applied');
		assert.equal(receipt.notificationWrites, false);
		await page.getByText('Configurazione salvata.', { exact: true }).waitFor();
		const stored = await stage.DB.prepare("SELECT doc,modified FROM web_settings WHERE key='alerts'").first(),
			saved = JSON.parse(stored.doc);
		assert.equal(writes.length, 1);
		assert.equal(stored.modified, receipt.modified);
		assert.ok(stored.modified > before.modified);
		assert.equal(saved.rules.length, 2);
		assert.deepEqual(saved.rules[0], {
			...doc.rules[0],
			time: '20:30',
			delivery: 'silent',
			params: { ...doc.rules[0].params, category: 'Oggetti', categoryId: 'objects', amount: 42.5 },
		});
		assert.deepEqual(saved.rules[1], doc.rules[1]);
		assert.deepEqual(saved.system, doc.system);
		assert.deepEqual(saved.weekly, doc.weekly);
		assert.equal((await stage.DB.prepare('SELECT COUNT(*) n FROM web_alert_log').first()).n, 0);
		assert.equal(await stage.DB.prepare("SELECT key FROM web_settings WHERE key='alerts-rule-drafts-v1'").first(), null);
		assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
	} finally {
		release?.();
		await browser?.close();
		await stage.close();
	}
});
