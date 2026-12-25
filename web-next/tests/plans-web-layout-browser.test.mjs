import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startAuthenticatedStage } from './helpers/authenticated-stage.mjs';
import { seedPlans, names } from '../../backend/finance-catalog/tests/plans-layout-fixture.mjs';
const endpoint = '/api/v2/settings/web-layout?page=plans';
const grid = (p) => p.locator('main > .catalog-grid');
const cols = (p) =>
	grid(p).evaluate(
		(e) =>
			getComputedStyle(e)
				.gridTemplateColumns.split(' ')
				.filter((x) => x !== '0px').length,
	);
const content = (p) =>
	grid(p)
		.locator(':scope > .panel')
		.evaluateAll((els) =>
			els.map((e) => ({
				title: e.querySelector('h2')?.textContent,
				text: e.textContent,
				actions: Array.from(e.querySelectorAll('button'), (b) => [b.textContent.trim(), b.disabled]),
			})),
		);
async function open(p) {
	const summary = p.getByText('Personalizza vista', { exact: true });
	await summary.focus();
	await p.keyboard.press('Enter');
	assert.equal(await summary.evaluate((e) => e === document.activeElement), true);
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
test('Plans responsive layout keeps all obligations, amounts, status and recovery actions; preference is grid only, saved and reset by keyboard', async () => {
	const s = await startAuthenticatedStage();
	let b;
	try {
		await seedPlans(s.DB);
		b = await chromium.launch({ channel: 'chrome', headless: true });
		const p = await b.newPage({ viewport: { width: 1792, height: 900 } });
		p.setDefaultTimeout(5000);
		await p.clock.setFixedTime(new Date('2026-10-15T12:00:00Z'));
		await s.authorize(p);
		await p.goto(s.url + '/#plans');
		await p.getByRole('button', { name: 'Completa registrazione', exact: true }).waitFor();
		await p.getByRole('button', { name: 'Nuovo piano', exact: true }).and(p.locator('button:enabled')).waitFor();
		const before = await content(p),
			defaultCols = await cols(p),
			defaultPadding = await grid(p)
				.locator(':scope > .panel')
				.first()
				.evaluate((e) => parseFloat(getComputedStyle(e).padding));
		assert.deepEqual(new Set(before.map((x) => x.title)), new Set(names));
		assert.equal(before.length, 4);
		assert.match(before.find((x) => x.title === names[1]).text, /Chiuso/);
		assert.ok(before.some((x) => x.actions.some((a) => a[0] === 'Completa eliminazione' && !a[1])));
		assert.ok(defaultCols >= 2);
		const original = await s.DB.prepare('SELECT * FROM finance_plans_v2_state WHERE id=1').first();
		await open(p);
		assert.equal(await p.locator('.web-layout-editor input[type=checkbox]').count(), 0);
		await p.getByLabel('Colonne Piani').selectOption('1');
		await p.getByLabel('Densit\u00e0 vista').selectOption('compact');
		await save(p);
		await grid(p).and(p.locator('[data-web-columns="1"]')).waitFor();
		for (const width of [320, 375, 1440, 1792]) {
			await p.setViewportSize({ width, height: 900 });
			assert.equal(await cols(p), 1);
			assert.ok(
				(await grid(p)
					.locator(':scope > .panel')
					.first()
					.evaluate((e) => parseFloat(getComputedStyle(e).padding))) < defaultPadding,
			);
			assert.equal(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
			assert.deepEqual(await content(p), before);
		}
		await p.reload();
		await grid(p).and(p.locator('[data-web-columns="1"]')).waitFor();
		await p.getByRole('button', { name: 'Nuovo piano', exact: true }).and(p.locator('button:enabled')).waitFor();
		assert.deepEqual(await content(p), before);
		await open(p);
		await p.getByRole('button', { name: 'Ripristina predefiniti', exact: true }).click();
		await save(p);
		await grid(p).and(p.locator('[data-web-columns="auto"]')).waitFor();
		assert.equal(await cols(p), defaultCols);
		assert.equal(
			await grid(p)
				.locator(':scope > .panel')
				.first()
				.evaluate((e) => parseFloat(getComputedStyle(e).padding)),
			defaultPadding,
		);
		assert.deepEqual(await content(p), before);
		assert.deepEqual(await s.DB.prepare('SELECT * FROM finance_plans_v2_state WHERE id=1').first(), original);
	} finally {
		await b?.close();
		await s.close();
	}
});

test('Saved compact Plans does not conceal read failure or recovery; corrupt dynamic IDs fall back without rewriting', async () => {
	const s = await startAuthenticatedStage();
	let b;
	const layout = { version: 1, density: 'compact', groups: { cards: { columns: 4, order: [], hidden: [] } } };
	try {
		await seedPlans(s.DB);
		await s.DB.prepare("INSERT INTO web_settings VALUES('web-layout-v1:plans',?,1234)").bind(JSON.stringify(layout)).run();
		b = await chromium.launch({ channel: 'chrome', headless: true });
		const p = await b.newPage({ viewport: { width: 375, height: 900 } });
		p.setDefaultTimeout(5000);
		await p.clock.setFixedTime(new Date('2026-10-15T12:00:00Z'));
		await s.authorize(p);
		let reads = 0;
		await p.route('**/api/v2/finance/plans?*', async (r) => {
			if (reads++ === 0) await r.fulfill({ status: 503, body: 'Unavailable' });
			else await r.continue();
		});
		await p.goto(s.url + '/#plans');
		await p.getByText('Dati non disponibili. Riprova.', { exact: true }).waitFor();
		await open(p);
		assert.equal(await p.getByLabel('Colonne Piani').isDisabled(), true);
		assert.equal(await p.getByRole('button', { name: 'Salva vista', exact: true }).isDisabled(), true);
		await p.getByRole('button', { name: 'Aggiorna', exact: true }).click();
		await p.getByRole('button', { name: 'Completa registrazione', exact: true }).waitFor();
		await p.getByRole('button', { name: 'Nuovo piano', exact: true }).and(p.locator('button:enabled')).waitFor();
		await p.getByText('Personalizza vista', { exact: true }).click();
		for (const width of [320, 375, 1440, 1792]) {
			await p.setViewportSize({ width, height: 900 });
			assert.ok((await cols(p)) <= 4);
			assert.equal(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
			assert.equal(await p.getByRole('button', { name: 'Completa eliminazione', exact: true }).isEnabled(), true);
			assert.equal(await p.getByRole('button', { name: 'Completa registrazione', exact: true }).isEnabled(), true);
		}
		const invalid = structuredClone(layout);
		invalid.groups.cards.hidden = ['fixture-plan-0'];
		const raw = JSON.stringify(invalid);
		await s.DB.prepare("UPDATE web_settings SET doc=?,modified=modified+1 WHERE key='web-layout-v1:plans'").bind(raw).run();
		await p.reload();
		await p.getByRole('button', { name: 'Completa registrazione', exact: true }).waitFor();
		await p.getByText('Personalizza vista', { exact: true }).click();
		await p.getByText('Preferenze non disponibili: viene mostrata la vista predefinita.', { exact: true }).waitFor();
		assert.equal(await grid(p).getAttribute('data-web-columns'), 'auto');
		assert.equal((await content(p)).length, 4);
		assert.equal(await p.getByRole('button', { name: 'Salva vista', exact: true }).isDisabled(), true);
		assert.equal((await s.DB.prepare("SELECT doc FROM web_settings WHERE key='web-layout-v1:plans'").first()).doc, raw);
	} finally {
		await b?.close();
		await s.close();
	}
});
