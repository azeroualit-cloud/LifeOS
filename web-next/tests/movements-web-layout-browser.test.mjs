import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startAuthenticatedStage } from './helpers/authenticated-stage.mjs';
import { seedMovements, longDescription } from '../../backend/finance-catalog/tests/movements-layout-fixture.mjs';
const endpoint = '/api/v2/settings/web-layout?page=movements';
const filters = (p) => p.getByRole('region', { name: 'Filtri', exact: true });
const rows = (p) => p.locator('.movement-list li');
const columns = (p) =>
	filters(p).evaluate(
		(e) =>
			getComputedStyle(e)
				.gridTemplateColumns.split(' ')
				.filter((x) => x !== '0px').length,
	);
const gap = (p) => filters(p).evaluate((e) => parseFloat(getComputedStyle(e).rowGap));
const labels = ['Mese', 'Cerca movimento', 'Tipo movimento', 'Categoria'];
async function visible(p) {
	for (const name of labels) assert.ok(await p.getByLabel(name, { exact: true }).isVisible(), name);
}
async function open(p) {
	const button = p.getByText('Personalizza vista', { exact: true });
	await button.focus();
	await p.keyboard.press('Enter');
	assert.equal(await button.evaluate((e) => document.activeElement === e), true);
	await p.getByLabel('Densit\u00e0 vista').waitFor();
}
async function save(p) {
	const response = p.waitForResponse((r) => r.url().includes(endpoint) && r.request().method() === 'POST');
	await p.getByRole('button', { name: 'Salva vista', exact: true }).focus();
	await p.keyboard.press('Enter');
	assert.equal((await response).status(), 200);
	await p.getByText('Configurazione salvata.', { exact: true }).waitFor();
	await p.getByText('Personalizza vista', { exact: true }).click();
}
test('Movimenti filter grid and density persist without hiding, reordering or changing ledger, filters and editor', async () => {
	const s = await startAuthenticatedStage();
	let b;
	try {
		await seedMovements(s.DB);
		b = await chromium.launch({ channel: 'chrome', headless: true });
		const p = await b.newPage({ viewport: { width: 1792, height: 900 } });
		p.setDefaultTimeout(7500);
		await s.authorize(p);
		await p.clock.setFixedTime(new Date('2026-10-15T12:00:00Z'));
		await p.goto(s.url + '/#movements');
		await p.getByText(longDescription, { exact: true }).waitFor();
		await p.getByRole('button', { name: 'Nuovo movimento', exact: true }).and(p.locator('button:enabled')).waitFor();
		const before = await rows(p).allTextContents(),
			defaultGap = await gap(p),
			defaultColumns = await columns(p),
			original = await s.DB.prepare('SELECT * FROM movements ORDER BY source_row').all();
		assert.equal(before.length, 50);
		assert.equal(defaultColumns, 4);
		await visible(p);
		await open(p);
		assert.equal(await p.locator('.web-layout-editor input[type=checkbox]').count(), 0);
		await p.getByLabel('Colonne Filtri').selectOption('2');
		await p.getByLabel('Densit\u00e0 vista').selectOption('compact');
		await save(p);
		await filters(p).and(p.locator('[data-web-columns="2"]')).waitFor();
		assert.equal(await columns(p), 2);
		for (const width of [320, 375, 1440, 1792]) {
			await p.setViewportSize({ width, height: 900 });
			await visible(p);
			assert.equal(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
			assert.ok((await columns(p)) <= 2);
			assert.ok((await gap(p)) < defaultGap);
			assert.deepEqual(await rows(p).allTextContents(), before);
		}
		await p.getByRole('button', { name: 'Successivo', exact: true }).click();
		await p.getByText('Fixture 500', { exact: true }).waitFor();
		assert.ok(await p.getByRole('button', { name: 'Precedente', exact: true }).isEnabled());
		await p.getByRole('button', { name: 'Precedente', exact: true }).click();
		await p.getByText(longDescription, { exact: true }).waitFor();
		await p.getByLabel('Tipo movimento', { exact: true }).selectOption('Spesa');
		await p.getByLabel('Categoria', { exact: true }).selectOption('fuel');
		await p.getByLabel('Cerca movimento', { exact: true }).fill(longDescription);
		await p.waitForFunction(() => document.querySelectorAll('.movement-list li').length === 1);
		const edit = rows(p).getByRole('button', { name: 'Modifica movimento', exact: true });
		await edit.focus();
		await p.keyboard.press('Enter');
		await p.getByRole('heading', { name: 'Modifica movimento', exact: true }).waitFor();
		assert.equal(await p.evaluate(() => document.activeElement?.textContent), 'Modifica movimento');
		await p.getByRole('button', { name: 'Annulla', exact: true }).click();
		assert.equal(await edit.evaluate((e) => document.activeElement === e), true);
		assert.equal(await p.getByLabel('Categoria', { exact: true }).inputValue(), 'fuel');
		assert.equal(await p.getByLabel('Cerca movimento', { exact: true }).inputValue(), longDescription);
		await p.reload();
		await filters(p).and(p.locator('[data-web-columns="2"]')).waitFor();
		await p.getByRole('button', { name: 'Nuovo movimento', exact: true }).and(p.locator('button:enabled')).waitFor();
		await open(p);
		await p.getByRole('button', { name: 'Ripristina predefiniti', exact: true }).click();
		await save(p);
		await filters(p).and(p.locator('[data-web-columns="auto"]')).waitFor();
		assert.equal(await columns(p), defaultColumns);
		assert.equal(await gap(p), defaultGap);
		assert.deepEqual(await rows(p).allTextContents(), before);
		assert.deepEqual((await s.DB.prepare('SELECT * FROM movements ORDER BY source_row').all()).results, original.results);
	} finally {
		await b?.close();
		await s.close();
	}
});

test('Saved Movimenti layout respects production-shaped confirmed session denial and explicit recovery', async () => {
	const { startMovementsAccessFixture } = await import('./helpers/movements-access-fixture.mjs');
	const s = await startMovementsAccessFixture();
	let b;
	try {
		const db = s.datasets.A.stage.DB;
		const stored = JSON.stringify({ version: 1, density: 'compact', groups: { filters: { columns: 1, order: [], hidden: [] } } });
		await db.prepare("INSERT INTO web_settings VALUES('web-layout-v1:movements',?,1234)").bind(stored).run();
		b = await chromium.launch({ channel: 'chrome', headless: true });
		const p = await b.newPage({ viewport: { width: 375, height: 900 } });
		p.setDefaultTimeout(7500);
		await p.goto(s.url + '/#movements');
		await filters(p).and(p.locator('[data-web-columns="1"]')).waitFor();
		await visible(p);
		await open(p);
		await p.getByLabel('Colonne Filtri').selectOption('2');
		s.control.getMode = 'session401';
		await p.getByRole('button', { name: 'Aggiorna', exact: true }).click();
		await p.getByRole('alert').filter({ hasText: 'Autenticazione richiesta' }).waitFor();
		assert.equal(await p.getByText('Personalizza vista', { exact: true }).count(), 0);
		assert.equal(await p.getByLabel('Categoria', { exact: true }).count(), 0);
		assert.equal(await rows(p).count(), 0);
		assert.equal((await db.prepare("SELECT doc FROM web_settings WHERE key='web-layout-v1:movements'").first()).doc, stored);
		s.control.getMode = 'normal';
		await p.getByRole('button', { name: 'Riprova accesso', exact: true }).click();
		await filters(p).and(p.locator('[data-web-columns="1"]')).waitFor();
		await visible(p);
		await open(p);
		assert.equal(await p.getByLabel('Colonne Filtri').inputValue(), '1');
		assert.equal(await p.getByRole('button', { name: 'Salva vista', exact: true }).isDisabled(), true);
	} finally {
		await b?.close();
		await s.close();
	}
});

test('Corrupt stored filter IDs cannot hide controls, ledger or modify preference', async () => {
	const s = await startAuthenticatedStage();
	let b;
	try {
		await seedMovements(s.DB);
		const raw = JSON.stringify({ version: 1, density: 'compact', groups: { filters: { columns: 1, order: [], hidden: ['month'] } } });
		await s.DB.prepare("INSERT INTO web_settings VALUES('web-layout-v1:movements',?,1234)").bind(raw).run();
		b = await chromium.launch({ channel: 'chrome', headless: true });
		const p = await b.newPage({ viewport: { width: 320, height: 900 } });
		p.setDefaultTimeout(7500);
		await s.authorize(p);
		await p.clock.setFixedTime(new Date('2026-10-15T12:00:00Z'));
		await p.goto(s.url + '/#movements');
		await p.getByText(longDescription, { exact: true }).waitFor();
		await visible(p);
		assert.equal(await rows(p).count(), 50);
		assert.equal(await filters(p).getAttribute('data-web-columns'), 'auto');
		await p.getByText('Personalizza vista', { exact: true }).click();
		await p.getByText('Preferenze non disponibili: viene mostrata la vista predefinita.', { exact: true }).waitFor();
		assert.equal(await p.getByRole('button', { name: 'Salva vista', exact: true }).isDisabled(), true);
		assert.equal(await p.getByRole('button', { name: 'Ripristina predefiniti', exact: true }).isDisabled(), true);
		assert.equal((await s.DB.prepare("SELECT doc FROM web_settings WHERE key='web-layout-v1:movements'").first()).doc, raw);
	} finally {
		await b?.close();
		await s.close();
	}
});
