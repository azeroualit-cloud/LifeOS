import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startAuthenticatedStage } from './helpers/authenticated-stage.mjs';
import {
	seedCatalog,
	longGroup,
	longCategory,
	archivedGroup,
	archivedCategory,
	transferCategory,
} from '../../backend/finance-catalog/tests/catalog-layout-fixture.mjs';
const endpoint = '/api/v2/settings/web-layout?page=catalog',
	grid = (p) => p.locator('main > .catalog-grid');
const cols = (p) =>
	grid(p).evaluate(
		(e) =>
			getComputedStyle(e)
				.gridTemplateColumns.split(' ')
				.filter((x) => x !== '0px').length,
	);
const padding = (p) =>
	grid(p)
		.locator(':scope > .panel')
		.first()
		.evaluate((e) => parseFloat(getComputedStyle(e).padding));
const contents = (p) =>
	grid(p)
		.locator(':scope > .panel')
		.evaluateAll((els) =>
			els.map((e) => ({
				title: e.querySelector('h2')?.textContent,
				text: e.textContent,
				buttons: [...e.querySelectorAll('button')].map((b) => [b.textContent.trim(), b.disabled]),
			})),
		);
async function open(p) {
	const summary = p.getByText('Personalizza vista', { exact: true });
	await summary.focus();
	await p.keyboard.press('Enter');
	assert.equal(await summary.evaluate((e) => document.activeElement === e), true);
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
test('Categorie grid and density persist; every dynamic group/category, archived status and legacy usage stays accessible', async () => {
	const s = await startAuthenticatedStage();
	let b;
	try {
		await seedCatalog(s.DB);
		b = await chromium.launch({ channel: 'chrome', headless: true });
		const p = await b.newPage({ viewport: { width: 1792, height: 900 } });
		p.setDefaultTimeout(7500);
		await s.authorize(p);
		await p.clock.setFixedTime(new Date('2026-10-15T12:00:00Z'));
		await p.goto(s.url + '/#catalog');
		await p.getByText(longCategory, { exact: true }).waitFor();
		await p.getByRole('button', { name: 'Nuovo gruppo', exact: true }).and(p.locator('button:enabled')).waitFor();
		const before = await contents(p),
			defaultCols = await cols(p),
			defaultPadding = await padding(p),
			domain = await s.DB.prepare('SELECT * FROM finance_categories_v2 ORDER BY id').all();
		assert.ok(defaultCols >= 2);
		assert.ok(before.some((x) => x.title === longGroup && x.text.includes(transferCategory)));
		assert.ok(before.some((x) => x.title === archivedGroup && x.text.includes(archivedCategory) && x.text.includes('Gruppo archiviato')));
		await open(p);
		assert.equal(await p.locator('.web-layout-editor input[type=checkbox]').count(), 0);
		await p.getByLabel('Colonne Gruppi categorie').selectOption('1');
		await p.getByLabel('Densit\u00e0 vista').selectOption('compact');
		await save(p);
		await grid(p).and(p.locator('[data-web-columns="1"]')).waitFor();
		for (const width of [320, 375, 1440, 1792]) {
			await p.setViewportSize({ width, height: 900 });
			assert.equal(await cols(p), 1);
			assert.ok((await padding(p)) < defaultPadding);
			assert.equal(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
			assert.deepEqual(await contents(p), before);
		}
		await p.getByRole('button', { name: 'Utilizzo storico', exact: true }).click();
		await p.getByText('Etichetta storica fixture · Spesa', { exact: true }).waitFor();
		await p.getByText('Trasferimento storico fixture · Trasferimento', { exact: true }).waitFor();
		const usage = p.getByRole('heading', { name: 'Storico categorie', exact: true }).locator('..');
		assert.ok((await usage.getByText('1 voce', { exact: true }).count()) >= 2);
		await p.getByRole('button', { name: 'Utilizzo storico', exact: true }).click();
		const edit = grid(p).getByText(longCategory, { exact: true }).locator('..').getByRole('button', { name: 'Modifica', exact: true });
		await edit.focus();
		await p.keyboard.press('Enter');
		await p.getByRole('heading', { name: 'Modifica ' + longCategory, exact: true }).waitFor();
		await open(p);
		assert.equal(await p.getByLabel('Colonne Gruppi categorie').isDisabled(), true);
		await p.getByRole('button', { name: 'Annulla', exact: true }).click();
		await p.getByText('Personalizza vista', { exact: true }).click();
		await p.reload();
		await grid(p).and(p.locator('[data-web-columns="1"]')).waitFor();
		await p.getByRole('button', { name: 'Nuovo gruppo', exact: true }).and(p.locator('button:enabled')).waitFor();
		assert.deepEqual(await contents(p), before);
		await open(p);
		await p.getByLabel('Colonne Gruppi categorie').selectOption('4');
		await save(p);
		await grid(p).and(p.locator('[data-web-columns="4"]')).waitFor();
		assert.equal(await cols(p), 4);
		for (const width of [320, 375, 1440, 1792]) {
			await p.setViewportSize({ width, height: 900 });
			assert.ok((await cols(p)) <= 4);
			assert.equal(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
			assert.deepEqual(await contents(p), before);
		}
		await open(p);
		await p.getByRole('button', { name: 'Ripristina predefiniti', exact: true }).click();
		await save(p);
		await grid(p).and(p.locator('[data-web-columns="auto"]')).waitFor();
		assert.equal(await cols(p), defaultCols);
		assert.equal(await padding(p), defaultPadding);
		assert.deepEqual(await contents(p), before);
		assert.deepEqual((await s.DB.prepare('SELECT * FROM finance_categories_v2 ORDER BY id').all()).results, domain.results);
	} finally {
		await b?.close();
		await s.close();
	}
});

test('Categorie saved grid and draft follow actual production-shaped access denial, then explicit read recovery', async () => {
	const { startCatalogAccessFixture } = await import('./helpers/catalog-access-fixture.mjs');
	const s = await startCatalogAccessFixture();
	let b;
	try {
		const db = s.datasets.A.stage.DB;
		const stored = JSON.stringify({ version: 1, density: 'compact', groups: { groups: { columns: 2, order: [], hidden: [] } } });
		await db.prepare("INSERT INTO web_settings VALUES('web-layout-v1:catalog',?,1234)").bind(stored).run();
		b = await chromium.launch({ channel: 'chrome', headless: true });
		const p = await b.newPage({ viewport: { width: 375, height: 900 } });
		p.setDefaultTimeout(7500);
		const calls = [];
		p.on('request', (r) => {
			if (r.url().includes(endpoint)) calls.push(r.method());
		});
		await p.goto(s.url + '/#catalog');
		await grid(p).and(p.locator('[data-web-columns="2"]')).waitFor();
		await p.getByText('Benzina', { exact: true }).waitFor();
		await open(p);
		await p.getByLabel('Colonne Gruppi categorie').selectOption('1');
		assert.deepEqual(calls, ['GET']);
		s.control.getMode = 'session403';
		await p.getByRole('button', { name: 'Aggiorna', exact: true }).click();
		await p.getByRole('alert').filter({ hasText: 'Autenticazione richiesta' }).waitFor();
		assert.equal(await grid(p).count(), 0);
		assert.equal(await p.getByText('Personalizza vista', { exact: true }).count(), 0);
		assert.deepEqual(calls, ['GET']);
		assert.equal((await db.prepare("SELECT doc FROM web_settings WHERE key='web-layout-v1:catalog'").first()).doc, stored);
		s.control.getMode = 'normal';
		await p.getByRole('button', { name: 'Riprova accesso', exact: true }).click();
		await grid(p).and(p.locator('[data-web-columns="2"]')).waitFor();
		await open(p);
		assert.equal(await p.getByLabel('Colonne Gruppi categorie').inputValue(), '2');
		assert.equal(await p.getByRole('button', { name: 'Salva vista', exact: true }).isDisabled(), true);
		assert.deepEqual(calls, ['GET', 'GET']);
	} finally {
		await b?.close();
		await s.close();
	}
});

test('Catalog corrupted stored dynamic IDs fail safely without hiding groups, access to legacy count or rewriting', async () => {
	const s = await startAuthenticatedStage();
	let b;
	try {
		await seedCatalog(s.DB);
		const raw = JSON.stringify({
			version: 1,
			density: 'compact',
			groups: { groups: { columns: 1, order: ['long-g'], hidden: ['archived-g'] } },
		});
		await s.DB.prepare("INSERT INTO web_settings VALUES('web-layout-v1:catalog',?,1234)").bind(raw).run();
		b = await chromium.launch({ channel: 'chrome', headless: true });
		const p = await b.newPage({ viewport: { width: 320, height: 900 } });
		p.setDefaultTimeout(7500);
		await s.authorize(p);
		await p.goto(s.url + '/#catalog');
		await p.getByText(longCategory, { exact: true }).waitFor();
		await p.getByRole('heading', { name: archivedGroup, exact: true }).waitFor();
		await p.getByText('Personalizza vista', { exact: true }).click();
		await p.getByText('Preferenze non disponibili: viene mostrata la vista predefinita.', { exact: true }).waitFor();
		assert.equal(await grid(p).getAttribute('data-web-columns'), 'auto');
		assert.equal(await p.getByRole('button', { name: 'Salva vista', exact: true }).isDisabled(), true);
		assert.equal(await p.getByRole('button', { name: 'Ripristina predefiniti', exact: true }).isDisabled(), true);
		assert.equal(await p.getByRole('button', { name: 'Utilizzo storico', exact: true }).isEnabled(), true);
		assert.equal((await s.DB.prepare("SELECT doc FROM web_settings WHERE key='web-layout-v1:catalog'").first()).doc, raw);
	} finally {
		await b?.close();
		await s.close();
	}
});
