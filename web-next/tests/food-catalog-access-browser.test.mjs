import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright';
import { startMovementsAccessFixture } from './helpers/movements-access-fixture.mjs';
const endpoint = '/api/v2/nutrition/foods';

async function runFixture(body) {
	const fixture = await startMovementsAccessFixture({ targetPath: endpoint });
	let browser;
	try {
		browser =
			process.env.LIFEOS_FOOD_BROWSER === 'webkit'
				? await webkit.launch({ headless: true })
				: await chromium.launch({ channel: 'chrome', headless: true });
		const page = await browser.newPage({ viewport: { width: 375, height: 812 } });
		page.setDefaultTimeout(7500);
		await page.goto(fixture.url + '/#nutrition');
		await page.getByRole('button', { name: 'Catalogo alimenti', exact: true }).click();
		// Authorized synthetic fixture only; no real records.
		await page.getByRole('button', { name: 'Nuovo alimento', exact: true }).click();
		await page.getByLabel('Nome alimento', { exact: true }).fill('Integratore prova scope');
		await page.getByLabel('Famiglia', { exact: true }).selectOption('supplement');
		await page.getByLabel('Unità integratore', { exact: true }).selectOption('capsule');
		await page.getByLabel('Energia e macro non dichiarati', { exact: true }).check();
		await page.getByText('Valori micronutrienti', { exact: true }).click();
		await page.getByLabel('Magnesio valore', { exact: true }).fill('35');
		await page.getByRole('button', { name: 'Salva alimento', exact: true }).click();
		await page.getByRole('button', { name: 'Modifica Integratore prova scope', exact: true }).waitFor();
		await body(fixture, page);
	} finally {
		await browser?.close();
		await fixture.close();
	}
}
async function draftAndDeferredRead(f, page, mode, code) {
	// Queue a search before opening its existing result, leaving the debounce pending.
	await page.clock.install();
	await page.clock.pauseAt(new Date(Date.now() + 1000));
	await page.getByLabel('Cerca nel catalogo', { exact: true }).fill('Integratore prova');
	await page.getByRole('button', { name: 'Modifica Integratore prova scope', exact: true }).evaluate((el) => el.click());
	const field = page.getByLabel('Nome alimento', { exact: true });
	await field.fill('Integratore prova bozza');
	f.control.getMode = mode;
	const response = page.waitForResponse((r) => new URL(r.url()).pathname === endpoint && r.status() === code);
	await page.clock.runFor(250);
	await response;
	await page.clock.resume();
	return field;
}

test('Food catalog hides old editor and search on actual authenticated adapter read refusal', async () => {
	await runFixture(async (f, page) => {
		const field = await draftAndDeferredRead(f, page, 'session401', 401);
		await page.getByRole('alert').filter({ hasText: 'Autenticazione richiesta' }).waitFor();
		console.log(JSON.stringify({ kind: '401', editor: await field.count(), posts: f.calls.filter((c) => c.method === 'POST').length }));
		assert.equal(await field.count(), 0, 'old private editor no longer visible after confirmed refusal');
		assert.equal(await page.getByRole('button', { name: 'Salva alimento', exact: true }).count(), 0);
		assert.equal(f.calls.filter((c) => c.method === 'POST').length, 1);
	});
});
test('Food catalog same authorized scope transient 503 retains draft, save disabled, and revalidation restores normal use', async () => {
	await runFixture(async (f, page) => {
		const field = await draftAndDeferredRead(f, page, 'transient', 503);
		await page.getByRole('alert').filter({ hasText: 'Dati non disponibili' }).waitFor();
		assert.equal(await field.inputValue(), 'Integratore prova bozza');
		const save = page.getByRole('button', { name: 'Salva alimento', exact: true });
		assert.equal(await save.isEnabled(), false);
		assert.equal(f.calls.filter((c) => c.method === 'POST').length, 1);
		f.control.getMode = 'normal';
		await page.getByRole('button', { name: 'Riprova ricerca', exact: true }).click();
		await save.click({ trial: true });
		assert.equal(await field.inputValue(), 'Integratore prova bozza');
		await save.click();
		await page.getByRole('button', { name: 'Modifica Integratore prova bozza', exact: true }).waitFor();
		assert.equal(f.calls.filter((c) => c.method === 'POST').length, 2);
	});
});

test('Food catalog Access 403 read refusal hides draft and leaves only authorized seed POST', async () => {
	await runFixture(async (f, page) => {
		const field = await draftAndDeferredRead(f, page, 'session403', 403);
		await page.getByRole('alert').filter({ hasText: 'Autenticazione richiesta' }).waitFor();
		assert.equal(await field.count(), 0);
		assert.equal(await page.getByRole('button', { name: 'Salva alimento', exact: true }).count(), 0);
		assert.equal(f.calls.filter((c) => c.method === 'POST').length, 1);
	});
});
