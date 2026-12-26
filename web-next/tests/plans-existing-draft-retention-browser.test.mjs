import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startAuthenticatedStage } from './helpers/authenticated-stage.mjs';
import { seedPlans, names } from '../../backend/finance-catalog/tests/plans-layout-fixture.mjs';
import { romeDay } from '../../backend/common/civil-date.mjs';
const month = romeDay().slice(0, 7),
	path = '/api/v2/finance/plans';
const exact = (name) => ({ name, exact: true });
const response = (p, method) => p.waitForResponse((r) => new URL(r.url()).pathname === path && r.request().method() === method);
const state = (s) => s.DB.prepare('SELECT revision,document FROM finance_plans_v2_state WHERE id=1').first();
const frame = (p) => p.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
const journal = (p) =>
	p.evaluate(() =>
		[sessionStorage, localStorage].some((s) => Object.keys(s).some((k) => k.startsWith('lifeos:v2:') && k.endsWith(':plans'))),
	);
const [y, m] = month.split('-').map(Number),
	end = new Date(Date.UTC(y, m + 1, 1)).toISOString().slice(0, 7);
async function setup() {
	const s = await startAuthenticatedStage();
	await seedPlans(s.DB);
	const b = await chromium.launch({ channel: 'chrome', headless: true });
	const open = async () => {
		const p = await b.newPage({ viewport: { width: 375, height: 900 } });
		p.setDefaultTimeout(7500);
		await s.authorize(p);
		const read = response(p, 'GET');
		await p.goto(s.url + '/#plans');
		const r = await read;
		assert.equal(r.status(), 200);
		return { p, view: await r.json() };
	};
	const { p, view } = await open(),
		row = p.locator('.panel').filter({ has: p.getByRole('heading', exact(names[0])) });
	const posts = [];
	p.on('request', (r) => {
		if (r.method() === 'POST' && new URL(r.url()).pathname === path) posts.push(r.postDataJSON());
	});
	return {
		s,
		b,
		p,
		view,
		row,
		posts,
		open,
		close: async () => {
			await b.close();
			await s.close();
		},
	};
}
const cases = [
	{
		mode: 'rename',
		open: 'Rinomina piano',
		label: 'Nome piano',
		save: 'Salva nome piano',
		value: 'Synthetic retained rename',
		command: 'rename',
	},
	{ mode: 'fund_end', open: 'Fine del fondo', label: 'Ultimo mese', save: 'Salva fine fondo', value: end, command: 'fund_end' },
	{ mode: 'pay', open: 'Registra pagamento', label: 'Importo pagamento', save: 'Conferma pagamento', value: '12,34', command: 'pay' },
];
async function draft(h, f) {
	await h.row.getByRole('button', exact(f.open)).click();
	if (f.mode === 'fund_end') await h.p.getByLabel('Con una fine', { exact: true }).check();
	const field = h.p.getByLabel(f.label, { exact: true });
	await field.fill(f.value);
	return { field, save: h.p.getByRole('button', exact(f.save)) };
}
async function failure(h) {
	const before = await state(h.s);
	await h.s.DB.prepare('UPDATE finance_plans_v2_state SET document=? WHERE id=1').bind('{').run();
	const r = response(h.p, 'GET');
	await h.p.getByRole('button', exact('Aggiorna')).click();
	assert.equal((await r).status(), 503);
	await h.p.getByRole('alert').filter({ hasText: 'Dati non disponibili. Riprova.' }).waitFor();
	await h.s.DB.prepare('UPDATE finance_plans_v2_state SET document=? WHERE id=1').bind(before.document).run();
	return before;
}
for (const f of cases)
	test(`Plan ${f.mode} same-month 503 retains draft, recovery requires explicit unchanged revision save`, { timeout: 45000 }, async () => {
		const h = await setup();
		let release;
		try {
			const { p, view, s, posts } = h,
				{ field, save } = await draft(h, f);
			const before = await failure(h);
			assert.equal(await field.count(), 1, `${f.mode} draft remains mounted`);
			assert.equal(await field.inputValue(), f.value);
			assert.equal(await save.isDisabled(), true);
			await p.getByText('Bozza conservata. Riprova per verificare i piani e le categorie prima di salvare.', { exact: true }).waitFor();
			if (f.mode === 'pay') {
				assert.equal(await p.getByText(/Disponibile nel fondo:/).count(), 0, 'unavailable is not stale amount or zero');
				await p.getByText(/Disponibilit. da verificare/).waitFor();
			}
			await field.locator('xpath=ancestor::form').evaluate((form) => form.requestSubmit());
			await frame(p);
			assert.equal(posts.length, 0);
			assert.equal(await journal(p), false);
			assert.deepEqual(await state(s), before);
			let entered;
			const held = new Promise((r) => (entered = r)),
				hold = new Promise((r) => (release = r));
			await p.route('**' + path + '?month=' + month, async (r) => {
				const fresh = await r.fetch();
				entered();
				await hold;
				await r.fulfill({ response: fresh });
			});
			await p.getByRole('button', exact('Aggiorna')).click();
			await held;
			assert.equal(await field.inputValue(), f.value);
			assert.equal(await save.isDisabled(), true);
			if (f.mode === 'pay') assert.equal(await p.getByText(/Disponibile nel fondo:/).count(), 0);
			release();
			await save.and(p.locator('button:enabled')).waitFor();
			assert.equal(await field.inputValue(), f.value);
			assert.equal(posts.length, 0);
			if (f.mode === 'pay') await p.getByText(/Disponibile nel fondo:/).waitFor();
			await p.unroute('**' + path + '?month=' + month);
			const receipt = response(p, 'POST');
			await save.click();
			const res = await receipt;
			assert.equal(res.status(), 200);
			assert.equal((await res.json()).status, 'applied');
			await save.waitFor({ state: 'detached' });
			assert.equal(posts.length, 1);
			assert.equal(posts[0].expectedRevision, view.revision);
			assert.equal(posts[0].catalogRevision, view.catalogRevision);
			assert.equal(posts[0].command.type, f.command);
			if (f.mode === 'pay') {
				const plan = view.plans.find((x) => x.id === 'fixture-plan-0');
				const amount =
					plan.fundCents -
					view.payments
						.filter((x) => x.planId === plan.id && x.status === 'pending' && x.date.slice(0, 7) <= month)
						.reduce((n, x) => n + x.amountCents, 0);
				assert.equal(posts[0].command.expectedAvailableCents, Math.max(0, amount));
				assert.equal(posts[0].command.amountCents, 1234);
			}
			assert.equal((await state(s)).revision, view.revision + 1);
		} finally {
			release?.();
			await h.close();
		}
	});

test('Plan payment retained through 503 stays blocked after another client advances plan revision', { timeout: 45000 }, async () => {
	const h = await setup();
	try {
		const { p, s, posts, view } = h,
			{ field, save } = await draft(h, cases[2]);
		await failure(h);
		assert.equal(await field.count(), 1, 'payment draft remains mounted');
		const { p: other } = await h.open();
		await other
			.locator('.panel')
			.filter({ has: other.getByRole('heading', exact(names[3])) })
			.getByRole('button', exact('Rinomina piano'))
			.click();
		await other.getByLabel('Nome piano', { exact: true }).fill('Remote changed plan');
		const write = response(other, 'POST');
		await other.getByRole('button', exact('Salva nome piano')).click();
		assert.equal((await (await write).json()).status, 'applied');
		const changed = await state(s);
		assert.equal(changed.revision, view.revision + 1);
		await p.getByRole('button', exact('Aggiorna')).click();
		await p.getByText('Dati modificati altrove. Annulla e riapri il piano prima di salvare.', { exact: true }).waitFor();
		assert.equal(await field.inputValue(), '12,34');
		assert.equal(await save.isDisabled(), true);
		assert.equal(await p.getByText(/Disponibile nel fondo:/).count(), 0);
		await field.locator('xpath=ancestor::form').evaluate((form) => form.requestSubmit());
		await frame(p);
		assert.equal(posts.length, 0);
		assert.deepEqual(await state(s), changed);
		await p.getByRole('button', exact('Annulla')).click();
		await h.row.getByRole('button', exact('Registra pagamento')).click();
		assert.equal(await field.inputValue(), '');
		assert.equal(await save.isEnabled(), true);
	} finally {
		await h.close();
	}
});
for (const status of [401, 403])
	test(`Plan payment draft is discarded after ${status}, even after recovery`, { timeout: 45000 }, async () => {
		const h = await setup();
		try {
			const { p } = h,
				{ field } = await draft(h, cases[2]);
			const trap = async (r) => r.fulfill({ status, body: 'Denied' });
			await p.route('**' + path + '?month=' + month, trap);
			await p.getByRole('button', exact('Aggiorna')).click();
			await p.getByRole('alert').waitFor();
			await field.waitFor({ state: 'detached' });
			await p.unroute('**' + path + '?month=' + month, trap);
			await p.getByRole('button', exact('Aggiorna')).click();
			await h.row.getByRole('button', exact('Registra pagamento')).click();
			assert.equal(await field.inputValue(), '');
		} finally {
			await h.close();
		}
	});

test('Plan payment draft is discarded on different authenticated client scope', { timeout: 45000 }, async () => {
	const h = await setup();
	try {
		const { p } = h,
			{ field } = await draft(h, cases[2]);
		await failure(h);
		const trap = async (r) => {
			const res = await r.fetch(),
				data = await res.json();
			await r.fulfill({ response: res, json: { ...data, clientScope: data.clientScope + '-different' } });
		};
		await p.route('**' + path + '?month=' + month, trap);
		const switched = response(p, 'GET');
		await p.getByRole('button', exact('Aggiorna')).click();
		assert.ok((await (await switched).json()).clientScope.endsWith('-different'));
		await p.getByRole('button', exact('Aggiorna')).and(p.locator('button:enabled')).waitFor();
		await field.waitFor({ state: 'detached' });
		await p.unroute('**' + path + '?month=' + month, trap);
		await p.getByRole('button', exact('Aggiorna')).click();
		await h.row.getByRole('button', exact('Registra pagamento')).click();
		assert.equal(await field.inputValue(), '');
	} finally {
		await h.close();
	}
});
