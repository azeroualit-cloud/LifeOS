import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startAuthenticatedStage } from './helpers/authenticated-stage.mjs';
import { seedAlerts, ruleName, futureName, logTitle, logBody } from '../../backend/finance-catalog/tests/alerts-layout-fixture.mjs';
const endpoint = '/api/v2/settings/web-layout?page=alerts',
	grid = (p) => p.locator('main > .catalog-grid');
const cols = (p) =>
	grid(p).evaluate(
		(e) =>
			getComputedStyle(e)
				.gridTemplateColumns.split(' ')
				.filter((x) => x !== '0px').length,
	);
const pad = (p) =>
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
test('Avvisi grid cap/density preserves anomalies, unknown rules, registry, editor, drafts, notification state and keyboard access', async () => {
	const s = await startAuthenticatedStage();
	let b;
	try {
		await seedAlerts(s.DB);
		b = await chromium.launch({ channel: 'chrome', headless: true });
		const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
		p.setDefaultTimeout(7500);
		await s.authorize(p);
		await p.goto(s.url + '/#alerts');
		await p.getByText(logTitle, { exact: true }).waitFor();
		await p.getByText(ruleName, { exact: true }).waitFor();
		await p.getByRole('button', { name: 'Nuova regola', exact: true }).and(p.locator('button:enabled')).waitFor();
		const before = await contents(p),
			defaultCols = await cols(p),
			defaultPad = await pad(p),
			bodyHeight = await p.getByText(logBody, { exact: true }).evaluate((e) => e.getBoundingClientRect().height);
		assert.equal(defaultCols, 2);
		assert.ok(before[0].text.includes(futureName) && before[1].text.includes(logBody));
		const anomaly = p.getByRole('heading', { name: "Spese da tenere d'occhio", exact: true }).locator('..'),
			recurring = p.getByRole('heading', { name: 'Spese ricorrenti fuori norma', exact: true }).locator('..');
		const anomalyBefore = await anomaly.innerText(),
			recurringBefore = await recurring.innerText();
		assert.match(anomalyBefore, /Benzina/);
		assert.match(recurringBefore, /Benzina/);
		const original = await s.DB.prepare("SELECT * FROM web_settings WHERE key IN ('alerts','alerts-rule-drafts-v1') ORDER BY key").all(),
			logOriginal = await s.DB.prepare('SELECT * FROM web_alert_log').all();
		await open(p);
		assert.equal(await p.locator('.web-layout-editor input[type=checkbox]').count(), 0);
		await p.getByLabel('Colonne Regole e registro').selectOption('1');
		await p.getByLabel('Densit\u00e0 vista').selectOption('compact');
		await save(p);
		await grid(p).and(p.locator('[data-web-columns="1"]')).waitFor();
		assert.equal(await cols(p), 1);
		const newHeight = await p.getByText(logBody, { exact: true }).evaluate((e) => e.getBoundingClientRect().height);
		assert.ok(newHeight < bodyHeight);
		console.log({ bodyHeight, newHeight });
		for (const width of [320, 375, 1440, 1792]) {
			await p.setViewportSize({ width, height: 900 });
			assert.equal(await cols(p), 1);
			assert.ok((await pad(p)) < defaultPad);
			assert.equal(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
			assert.deepEqual(await contents(p), before);
			assert.equal(await anomaly.innerText(), anomalyBefore);
			assert.equal(await recurring.innerText(), recurringBefore);
			assert.ok(await p.getByRole('heading', { name: 'Regole personalizzate · simulazione', exact: true }).isVisible());
		}
		await p.getByRole('button', { name: 'Modifica ' + ruleName, exact: true }).focus();
		await p.keyboard.press('Enter');
		await p.getByLabel('Nome regola', { exact: true }).fill('Bozza non inviata');
		await open(p);
		await p.getByLabel('Colonne Regole e registro').selectOption('2');
		await save(p);
		await grid(p).and(p.locator('[data-web-columns="2"]')).waitFor();
		assert.equal(await p.getByLabel('Nome regola', { exact: true }).inputValue(), 'Bozza non inviata');
		await p.getByRole('button', { name: 'Annulla', exact: true }).click();
		await p.reload();
		await grid(p).and(p.locator('[data-web-columns="2"]')).waitFor();
		await p.getByRole('button', { name: 'Nuova regola', exact: true }).and(p.locator('button:enabled')).waitFor();
		await open(p);
		await p.getByRole('button', { name: 'Ripristina predefiniti', exact: true }).click();
		await save(p);
		await grid(p).and(p.locator('[data-web-columns="auto"]')).waitFor();
		assert.equal(await cols(p), defaultCols);
		assert.equal(await pad(p), defaultPad);
		assert.deepEqual(await contents(p), before);
		assert.deepEqual(
			(await s.DB.prepare("SELECT * FROM web_settings WHERE key IN ('alerts','alerts-rule-drafts-v1') ORDER BY key").all()).results,
			original.results,
		);
		assert.deepEqual((await s.DB.prepare('SELECT * FROM web_alert_log').all()).results, logOriginal.results);
	} finally {
		await b?.close();
		await s.close();
	}
});

test('Saved Avvisi layout retains rule and simulation recovery, auth denial discards preference draft then restores saved configuration', async () => {
	const s = await startAuthenticatedStage();
	let b;
	const stored = JSON.stringify({ version: 1, density: 'compact', groups: { panels: { columns: 1, order: [], hidden: [] } } });
	try {
		await seedAlerts(s.DB);
		await s.DB.prepare("INSERT INTO web_settings VALUES('web-layout-v1:alerts',?,1234)").bind(stored).run();
		b = await chromium.launch({ channel: 'chrome', headless: true });
		const p = await b.newPage({ viewport: { width: 375, height: 900 } });
		p.setDefaultTimeout(7500);
		await s.authorize(p);
		let settingsReads = 0,
			draftReads = 0,
			deny = false;
		await p.route('**/api/v2/alerts/settings', async (r) => {
			if (settingsReads++ === 0) await r.fulfill({ status: 503, body: 'Unavailable' });
			else await r.continue();
		});
		await p.route('**/api/v2/alerts/drafts', async (r) => {
			if (draftReads++ === 0) await r.fulfill({ status: 503, body: 'Unavailable' });
			else await r.continue();
		});
		await p.route('**/api/v2/alerts?*', async (r) => {
			if (deny) await r.continue({ headers: { ...r.request().headers(), authorization: 'Basic invalid' } });
			else await r.continue();
		});
		await p.goto(s.url + '/#alerts');
		await grid(p).and(p.locator('[data-web-columns="1"]')).waitFor();
		await p.getByRole('button', { name: 'Riprova regole', exact: true }).waitFor();
		await p.getByText(logTitle, { exact: true }).waitFor();
		await p.getByRole('button', { name: 'Riprova regole', exact: true }).click();
		await p.getByRole('button', { name: 'Riprova bozze', exact: true }).click();
		await p.getByRole('button', { name: 'Riprova bozze', exact: true }).waitFor({ state: 'detached' });
		await p.getByText(ruleName, { exact: true }).waitFor();
		await open(p);
		await p.getByLabel('Colonne Regole e registro').selectOption('2');
		deny = true;
		const response = p.waitForResponse((r) => new URL(r.url()).pathname === '/api/v2/alerts' && r.status() === 401);
		await p.getByRole('button', { name: 'Aggiorna', exact: true }).click();
		await response;
		await p.getByRole('alert').filter({ hasText: 'Autenticazione richiesta' }).waitFor();
		assert.equal(await grid(p).count(), 0);
		assert.equal(await p.getByText('Personalizza vista', { exact: true }).count(), 0);
		assert.equal((await s.DB.prepare("SELECT doc FROM web_settings WHERE key='web-layout-v1:alerts'").first()).doc, stored);
		deny = false;
		await p.getByRole('button', { name: 'Aggiorna', exact: true }).click();
		await grid(p).and(p.locator('[data-web-columns="1"]')).waitFor();
		await open(p);
		assert.equal(await p.getByLabel('Colonne Regole e registro').inputValue(), '1');
		assert.equal(await p.getByRole('button', { name: 'Salva vista', exact: true }).isDisabled(), true);
	} finally {
		await b?.close();
		await s.close();
	}
});

test('Actual local production-shaped read-only refuses layout write, preserves rule/log and allows explicit identical retry after normal access', async () => {
	const { startCatalogAccessFixture } = await import('./helpers/catalog-access-fixture.mjs');
	const s = await startCatalogAccessFixture();
	let b;
	try {
		const db = s.datasets.A.stage.DB;
		// Open while normal, then simulate emergency freeze on an already-open client.
		b = await chromium.launch({ channel: 'chrome', headless: true });
		const p = await b.newPage({ viewport: { width: 375, height: 900 } });
		p.setDefaultTimeout(7500);
		await p.goto(s.url + '/#alerts');
		await p.getByRole('heading', { name: 'Registro avvisi', exact: true }).waitFor();
		const rules = (await db.prepare("SELECT * FROM web_settings WHERE key IN ('alerts','alerts-rule-drafts-v1') ORDER BY key").all())
				.results,
			log = (await db.prepare('SELECT * FROM web_alert_log').all()).results;
		await open(p);
		await p.getByLabel('Colonne Regole e registro').selectOption('1');
		s.datasets.A.bindings.LIFEOS_RELEASE_ACCESS = 'read-only';
		const readonlyRead = await p.evaluate(async (path) => {
			const r = await fetch(path, { signal: AbortSignal.timeout(7500) });
			return { status: r.status, body: await r.text() };
		}, endpoint);
		assert.equal(readonlyRead.status, 200);
		const freshPage = await p.evaluate(async () => {
			const r = await fetch('/', { signal: AbortSignal.timeout(7500) });
			return { status: r.status, body: await r.text() };
		});
		assert.equal(freshPage.status, 503);
		assert.match(freshPage.body, /LifeOS in sola lettura/);
		const response = p.waitForResponse((r) => r.url().includes(endpoint) && r.request().method() === 'POST');
		await p.getByRole('button', { name: 'Salva vista', exact: true }).click();
		const rejected = await response;
		assert.equal(rejected.status(), 503);
		// postJSON deliberately throws on 503 without consuming the error body. The
		// actual maintenance header, fresh shell, unchanged DB and exact retry prove freeze.
		assert.equal(rejected.headers()['retry-after'], '120');
		await p.getByRole('button', { name: 'Riprova salvataggio vista', exact: true }).waitFor();
		assert.equal(await grid(p).getAttribute('data-web-columns'), 'auto');
		assert.equal(await db.prepare("SELECT * FROM web_settings WHERE key='web-layout-v1:alerts'").first(), null);
		s.datasets.A.bindings.LIFEOS_RELEASE_ACCESS = 'normal';
		const retry = p.waitForResponse((r) => r.url().includes(endpoint) && r.request().method() === 'POST');
		await p.getByRole('button', { name: 'Riprova salvataggio vista', exact: true }).click();
		const receipt = await retry;
		assert.equal(receipt.status(), 200);
		assert.deepEqual(receipt.request().postDataJSON(), rejected.request().postDataJSON());
		await grid(p).and(p.locator('[data-web-columns="1"]')).waitFor();
		assert.deepEqual(
			(await db.prepare("SELECT * FROM web_settings WHERE key IN ('alerts','alerts-rule-drafts-v1') ORDER BY key").all()).results,
			rules,
		);
		assert.deepEqual((await db.prepare('SELECT * FROM web_alert_log').all()).results, log);
	} finally {
		await b?.close();
		await s.close();
	}
});
