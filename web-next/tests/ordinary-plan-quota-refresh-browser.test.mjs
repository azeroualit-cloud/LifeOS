import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startAuthenticatedStage } from './helpers/authenticated-stage.mjs';
import { seedPlans } from '../../backend/finance-catalog/tests/plans-layout-fixture.mjs';
import { romeDay } from '../../backend/common/civil-date.mjs';

const path = '/api/v2/finance/plans',
	today = romeDay(),
	month = today.slice(0, 7);
const [y, m] = month.split('-').map(Number),
	from = new Date(Date.UTC(y, m + 1, 1)).toISOString().slice(0, 7);
const expected = ['143.50', from],
	exact = (name) => ({ name, exact: true });
const state = (app) => app.DB.prepare('SELECT revision,document FROM finance_plans_v2_state WHERE id=1').first();
const count = async (app, table) => (await app.DB.prepare('SELECT COUNT(*) n FROM ' + table).first()).n;
const response = (page, method) => page.waitForResponse((r) => new URL(r.url()).pathname === path && r.request().method() === method);
async function setup() {
	const app = await startAuthenticatedStage();
	await seedPlans(app.DB);
	const browser = await chromium.launch({ channel: 'chrome', headless: true });
	const open = async () => {
		const page = await browser.newPage({ viewport: { width: 375, height: 900 } });
		await app.authorize(page);
		page.setDefaultTimeout(7500);
		await page.clock.setFixedTime(new Date(today + 'T12:00:00Z'));
		const read = response(page, 'GET');
		await page.goto(app.url + '/#plans');
		const r = await read;
		assert.equal(r.status(), 200);
		return { page, opening: await r.json() };
	};
	const { page, opening } = await open();
	const row = page.locator('.panel').filter({ has: page.getByRole('heading', exact('Fondo attivo riparazioni')) });
	await row.getByRole('button', exact('Modifica quota')).click();
	const amount = page.getByLabel('Importo piano', { exact: true }),
		start = page.getByLabel('Da mese', { exact: true }),
		save = page.getByRole('button', exact('Salva quota'));
	await amount.fill(expected[0]);
	await start.fill(expected[1]);
	const posts = [];
	page.on('request', (r) => {
		if (r.method() === 'POST' && new URL(r.url()).pathname === path) posts.push(r.postDataJSON());
	});
	const values = () => Promise.all([amount.inputValue(), start.inputValue()]);
	assert.deepEqual(await values(), expected);
	return {
		app,
		browser,
		open,
		page,
		opening,
		row,
		amount,
		start,
		save,
		posts,
		values,
		close: async () => {
			await browser.close();
			await app.close();
		},
	};
}
async function outage(h, before) {
	const { app, page, amount, start, save } = h;
	// Malform only this disposable synthetic plan document; the real adapter returns 503.
	await app.DB.prepare('UPDATE finance_plans_v2_state SET document=? WHERE id=1').bind('{').run();
	const failed = response(page, 'GET');
	await page.getByRole('button', exact('Aggiorna')).click();
	assert.equal((await failed).status(), 503);
	await page.getByRole('alert').filter({ hasText: 'Dati non disponibili. Riprova.' }).waitFor();
	const mounted = { amount: await amount.count(), start: await start.count(), save: await save.count() };
	console.log('QUOTA_AFTER_503', JSON.stringify(mounted));
	assert.equal(mounted.amount, 1, 'ordinary existing quota editor remains mounted');
	assert.equal(mounted.start, 1);
	assert.equal(mounted.save, 1);
	assert.deepEqual(await h.values(), expected);
	assert.equal(await save.isDisabled(), true);
	await page
		.getByRole('status')
		.filter({ hasText: 'Bozza conservata. Riprova per verificare i piani e le categorie prima di salvare.' })
		.waitFor();
	await amount.locator('xpath=ancestor::form').evaluate((f) => f.requestSubmit());
	await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
	assert.equal(h.posts.length, 0);
	assert.equal(
		await page.evaluate(() =>
			[localStorage, sessionStorage].some((storage) =>
				Object.keys(storage).some((k) => k.startsWith('lifeos:v2:') && k.endsWith(':plans') && storage.getItem(k)),
			),
		),
		false,
	);
	await app.DB.prepare('UPDATE finance_plans_v2_state SET document=? WHERE id=1').bind(before.document).run();
	assert.deepEqual(await state(app), before);
}
test('Existing plan quota draft survives same-month 503 and one explicit revalidated save', { timeout: 45000 }, async () => {
	const h = await setup(),
		{ app, page, opening, save, posts } = h;
	try {
		const before = await state(app),
			beforeDoc = JSON.parse(before.document),
			beforeMovements = await count(app, 'movements');
		assert.equal(opening.revision, before.revision);
		await outage(h, before);
		const retry = response(page, 'GET');
		await page.getByRole('button', exact('Aggiorna')).click();
		const recovered = await retry;
		assert.equal(recovered.status(), 200);
		const fresh = await recovered.json();
		assert.equal(fresh.revision, opening.revision);
		assert.equal(fresh.catalogRevision, opening.catalogRevision);
		await save.and(page.locator('button:enabled')).waitFor();
		assert.deepEqual(await h.values(), expected);
		assert.equal(posts.length, 0);
		const sent = response(page, 'POST');
		await save.click();
		const r = await sent;
		assert.equal(r.status(), 200);
		assert.equal((await r.json()).status, 'applied');
		await save.waitFor({ state: 'detached' });
		assert.equal(posts.length, 1);
		assert.equal(posts[0].expectedRevision, opening.revision);
		assert.equal(posts[0].catalogRevision, opening.catalogRevision);
		assert.deepEqual(posts[0].command, { type: 'edit', planId: 'fixture-plan-0', amountCents: 14350, fromMonth: from });
		const after = await state(app),
			doc = JSON.parse(after.document);
		assert.equal(after.revision, before.revision + 1);
		assert.deepEqual(doc.plans['fixture-plan-0'].rateChanges, [{ fromMonth: from, amountCents: 14350 }]);
		assert.equal(doc.plans['fixture-plan-0'].amountCents, beforeDoc.plans['fixture-plan-0'].amountCents);
		assert.deepEqual(doc.payments, beforeDoc.payments);
		assert.equal(await count(app, 'movements'), beforeMovements);
		assert.equal(Object.keys(doc.commands).length, Object.keys(beforeDoc.commands).length + 1);
	} finally {
		await h.close();
	}
});
test('Existing quota draft stays disabled after 503 recovery with an intervening ordinary plan revision', { timeout: 45000 }, async () => {
	const h = await setup(),
		{ app, page, opening, save, posts } = h;
	try {
		const before = await state(app);
		await outage(h, before);
		const { page: other } = await h.open();
		const otherRow = other.locator('.panel').filter({ has: other.getByRole('heading', exact('Altro piano attivo')) });
		await otherRow.getByRole('button', exact('Rinomina piano')).click();
		await other.getByLabel('Nome piano', { exact: true }).fill('Synthetic remote confirmed name');
		const remoteWrite = response(other, 'POST');
		await other.getByRole('button', exact('Salva nome piano')).click();
		const remote = await remoteWrite;
		assert.equal(remote.status(), 200);
		assert.equal((await remote.json()).status, 'applied');
		const changed = await state(app);
		assert.equal(changed.revision, opening.revision + 1);
		const retry = response(page, 'GET');
		await page.getByRole('button', exact('Aggiorna')).click();
		const recovered = await retry;
		assert.equal(recovered.status(), 200);
		assert.equal((await recovered.json()).revision, changed.revision);
		await page.getByRole('alert').filter({ hasText: 'Dati modificati altrove. Annulla e riapri il piano prima di salvare.' }).waitFor();
		assert.deepEqual(await h.values(), expected);
		assert.equal(await save.isDisabled(), true);
		await h.amount.locator('xpath=ancestor::form').evaluate((f) => f.requestSubmit());
		await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
		assert.equal(posts.length, 0);
		assert.deepEqual(await state(app), changed);
		await page.getByRole('button', exact('Annulla')).click();
		await h.row.getByRole('button', exact('Modifica quota')).click();
		await save.and(page.locator('button:enabled')).waitFor();
		assert.equal(await h.amount.inputValue(), '100.00');
		assert.equal(posts.length, 0);
		assert.deepEqual(await state(app), changed);
	} finally {
		await h.close();
	}
});
