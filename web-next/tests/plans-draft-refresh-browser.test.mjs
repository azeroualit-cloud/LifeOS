import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startAuthenticatedStage } from './helpers/authenticated-stage.mjs';
import { seedCatalog, longCategory } from '../../backend/finance-catalog/tests/catalog-layout-fixture.mjs';
import { romeDay } from '../../backend/common/civil-date.mjs';
const month = romeDay().slice(0, 7),
	path = '/api/v2/finance/plans';
async function setup() {
	const s = await startAuthenticatedStage(),
		b = await chromium.launch({ channel: 'chrome', headless: true });
	await seedCatalog(s.DB);
	const p = await page(s, b, 'plans');
	return { s, b, p };
}
async function page(s, b, route) {
	const p = await b.newPage({ viewport: { width: 375, height: 900 } });
	p.setDefaultTimeout(7500);
	await s.authorize(p);
	await p.goto(s.url + '/#' + route);
	return p;
}
const state = async (s) => await s.DB.prepare('SELECT revision,document FROM finance_plans_v2_state WHERE id=1').first();
function seenPosts(p) {
	const posts = [];
	p.on('request', (r) => {
		if (r.method() === 'POST' && new URL(r.url()).pathname === path) posts.push(r.postDataJSON());
	});
	return posts;
}
async function openDraft(p, name = 'Piano sintetico') {
	await p.getByRole('button', { name: 'Nuovo piano', exact: true }).click();
	const f = {
		name: p.getByLabel('Nome piano', { exact: true }),
		kind: p.getByLabel('Tipo piano', { exact: true }),
		category: p.getByLabel('Categoria piano', { exact: true }),
		amount: p.getByLabel('Importo piano', { exact: true }),
		start: p.getByLabel('Da mese', { exact: true }),
		interval: p.locator('form input[type=number]'),
		save: p.getByRole('button', { name: 'Crea piano', exact: true }),
	};
	await f.name.fill(name);
	await f.kind.selectOption('fixed');
	await f.category.selectOption('long-c');
	await f.amount.fill('143.50');
	await f.start.fill(month);
	await f.interval.fill('3');
	return f;
}
const values = (f) => Promise.all([f.name, f.kind, f.category, f.amount, f.start, f.interval].map((x) => x.inputValue()));
const expected = ['Piano sintetico', 'fixed', 'long-c', '143.50', month, '3'];
async function save(p, f) {
	const response = p.waitForResponse((r) => r.request().method() === 'POST' && new URL(r.url()).pathname === path);
	await f.save.click();
	const r = await response;
	assert.equal(r.status(), 200);
	assert.equal((await r.json()).status, 'applied');
}
test('Ordinary plan create draft survives transient same-month failure and held explicit retry', async () => {
	const { s, b, p } = await setup();
	let release;
	try {
		const f = await openDraft(p),
			posts = seenPosts(p),
			before = await state(s);
		assert.deepEqual(await values(f), expected);
		let reads = 0,
			entered;
		const hold = new Promise((r) => (release = r)),
			held = new Promise((r) => (entered = r));
		await p.route('**' + path + '?month=' + month, async (r) => {
			if (++reads === 1) await r.fulfill({ status: 503, body: 'Unavailable' });
			else if (reads === 2) {
				const res = await r.fetch();
				entered();
				await hold;
				await r.fulfill({ response: res });
			} else await r.continue();
		});
		const refresh = p.getByRole('button', { name: 'Aggiorna', exact: true });
		await refresh.click();
		await p.getByText('Dati non disponibili. Riprova.', { exact: true }).waitFor();
		assert.equal(await f.name.count(), 1, 'active plan draft must remain mounted');
		assert.deepEqual(await values(f), expected);
		assert.equal(await f.save.isDisabled(), true);
		await p.getByText('Bozza conservata. Riprova per verificare i piani e le categorie prima di salvare.', { exact: true }).waitFor();
		assert.equal(posts.length, 0);
		assert.deepEqual(await state(s), before);
		await refresh.click();
		await held;
		assert.deepEqual(await values(f), expected);
		assert.equal(await f.save.isDisabled(), true);
		release();
		await f.save.and(p.locator('button:enabled')).waitFor();
		assert.deepEqual(await values(f), expected);
		assert.equal(reads, 2);
		assert.equal(posts.length, 0);
		await save(p, f);
		await p.getByRole('heading', { name: expected[0], exact: true }).waitFor();
		const plan = Object.values(JSON.parse((await state(s)).document).plans).find((x) => x.name === expected[0]);
		assert.equal(posts.length, 1);
		assert.equal(plan.categoryId, 'long-c');
		assert.equal(plan.amountCents, 14350);
		assert.equal(plan.intervalMonths, 3);
		assert.equal(plan.startMonth, month);
	} finally {
		release?.();
		await b.close();
		await s.close();
	}
});

test('Ordinary plan creation never silently falls back when a selected category is archived elsewhere', async () => {
	const { s, b, p } = await setup();
	try {
		const f = await openDraft(p),
			posts = seenPosts(p),
			before = await state(s);
		const fallback = await f.category.locator('option:not([value="long-c"])').first().getAttribute('value');
		assert.ok(fallback);
		const other = await page(s, b, 'catalog');
		const row = other.locator('.category-row').filter({ hasText: longCategory });
		await row.getByRole('button', { name: 'Modifica', exact: true }).click();
		await other.getByRole('button', { name: 'Archivia', exact: true }).click();
		await row.getByText('Archiviata', { exact: true }).waitFor();
		const read = p.waitForResponse((r) => r.request().method() === 'GET' && new URL(r.url()).pathname === path);
		await p.getByRole('button', { name: 'Aggiorna', exact: true }).click();
		await read;
		await p.getByRole('button', { name: 'Aggiorna', exact: true }).and(p.locator('button:enabled')).waitFor();
		assert.equal(await f.category.inputValue(), 'long-c', 'selected category cannot be silently reassigned');
		assert.deepEqual(await values(f), expected);
		assert.equal(await f.save.isDisabled(), true);
		assert.equal(posts.length, 0);
		assert.deepEqual(await state(s), before);
		await f.category.selectOption(fallback);
		assert.equal(await f.save.isDisabled(), true, 'explicit catalog review is required');
		await p.getByRole('button', { name: 'Conferma categorie aggiornate', exact: true }).click();
		await f.save.and(p.locator('button:enabled')).waitFor();
		await save(p, f);
		await p.getByRole('heading', { name: expected[0], exact: true }).waitFor();
		const plan = Object.values(JSON.parse((await state(s)).document).plans).find((x) => x.name === expected[0]);
		assert.equal(posts.length, 1);
		assert.equal(posts[0].command.categoryId, fallback);
		assert.equal(posts[0].expectedRevision, before?.revision ?? 0);
		assert.equal(posts[0].catalogRevision, (await s.DB.prepare('SELECT revision FROM finance_catalog_revision').first()).revision);
		assert.equal(plan.categoryId, fallback);
		assert.equal(plan.amountCents, 14350);
		assert.equal(plan.intervalMonths, 3);
	} finally {
		await b.close();
		await s.close();
	}
});

test('Ordinary stale plan edit cannot reuse a newer revision automatically', async () => {
	const { s, b, p } = await setup();
	try {
		const f = await openDraft(p, 'Existing plan');
		await save(p, f);
		await p.getByRole('heading', { name: 'Existing plan', exact: true }).waitFor();
		const posts = seenPosts(p);
		await p.getByRole('button', { name: 'Rinomina piano', exact: true }).click();
		await p.getByLabel('Nome piano', { exact: true }).fill('My stale draft');
		const other = await page(s, b, 'plans');
		await other.getByRole('button', { name: 'Rinomina piano', exact: true }).click();
		await other.getByLabel('Nome piano', { exact: true }).fill('Remote confirmed name');
		await save(other, { save: other.getByRole('button', { name: 'Salva nome piano', exact: true }) });
		await other.getByRole('heading', { name: 'Remote confirmed name', exact: true }).waitFor();
		const remote = await state(s);
		const read = p.waitForResponse((r) => r.request().method() === 'GET' && new URL(r.url()).pathname === path);
		await p.getByRole('button', { name: 'Aggiorna', exact: true }).click();
		await read;
		await p.getByRole('button', { name: 'Aggiorna', exact: true }).and(p.locator('button:enabled')).waitFor();
		assert.equal(await p.getByLabel('Nome piano', { exact: true }).inputValue(), 'My stale draft');
		assert.equal(
			await p.getByRole('button', { name: 'Salva nome piano', exact: true }).isDisabled(),
			true,
			'opening revision must not silently change',
		);
		assert.equal(posts.length, 0);
		assert.deepEqual(await state(s), remote);
		await p.getByRole('button', { name: 'Annulla', exact: true }).click();
		await p.getByRole('button', { name: 'Rinomina piano', exact: true }).click();
		assert.equal(await p.getByLabel('Nome piano', { exact: true }).inputValue(), 'Remote confirmed name');
	} finally {
		await b.close();
		await s.close();
	}
});
