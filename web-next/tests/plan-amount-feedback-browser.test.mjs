import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium, webkit, devices } from 'playwright';
import { startAuthenticatedStage } from './helpers/authenticated-stage.mjs';
import { seedPlans } from '../../backend/finance-catalog/tests/plans-layout-fixture.mjs';
const exact = (name) => ({ name, exact: true });
const state = (app) => app.DB.prepare('SELECT revision,document FROM finance_plans_v2_state WHERE id=1').first();
const path = '/api/v2/finance/plans';
async function feedback(field) {
	return field.evaluate((e) => {
		const message = document.getElementById(e.getAttribute('aria-describedby'));
		return {
			invalid: e.getAttribute('aria-invalid'),
			message: message?.textContent || '',
			adjacent: !!message && message.parentElement === e.parentElement,
			visible: !!message && message.getBoundingClientRect().height > 0,
		};
	});
}
async function invalid(field) {
	const r = await feedback(field);
	assert.equal(r.invalid, 'true');
	assert.ok(r.message && r.adjacent && r.visible, JSON.stringify(r));
}
for (const [engineName, engine] of [
	['Chromium', chromium],
	['WebKit', webkit],
])
	test(`${engineName} plan invalid typed amount is identified beside the field and retains valid decimal/zero semantics`, async () => {
		const app = await startAuthenticatedStage();
		let browser;
		try {
			await seedPlans(app.DB);
			browser = await engine.launch(engineName === 'Chromium' ? { channel: 'chrome', headless: true } : { headless: true });
			const page = await browser.newPage({ ...devices['iPhone 15 Pro'], viewport: { width: 393, height: 852 }, locale: 'it-IT' });
			page.setDefaultTimeout(7500);
			await app.authorize(page);
			await page.goto(app.url + '/#plans');
			await page.getByRole('button', exact('Nuovo piano')).click();
			const amount = page.getByLabel('Importo piano', { exact: true }),
				name = page.getByLabel('Nome piano', { exact: true }),
				save = page.getByRole('button', exact('Crea piano'));
			const posts = [];
			page.on('request', (r) => {
				if (r.method() === 'POST' && new URL(r.url()).pathname === path) posts.push(r.postDataJSON());
			});
			const before = await state(app);
			await name.fill('Synthetic amount plan');
			await amount.fill('12,345');
			await amount.locator('xpath=ancestor::form').evaluate((f) => f.requestSubmit());
			await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
			assert.equal(posts.length, 0);
			assert.deepEqual(await state(app), before);
			await invalid(amount);
			assert.ok(await save.isDisabled());
			assert.equal(await amount.getAttribute('inputmode'), 'decimal');
			assert.ok(await amount.evaluate((e) => parseFloat(getComputedStyle(e).fontSize) >= 16 && e.getBoundingClientRect().height >= 44));
			await amount.fill('0');
			await invalid(amount);
			assert.ok(await save.isDisabled());
			await amount.fill('12,34');
			assert.equal((await feedback(amount)).invalid, null);
			assert.ok(await save.isEnabled());
			await name.fill('   ');
			await invalid(name);
			assert.ok(await save.isDisabled());
			await name.fill('Synthetic amount plan');
			assert.equal((await feedback(name)).invalid, null);
			const receipt = page.waitForResponse((r) => new URL(r.url()).pathname === path && r.request().method() === 'POST');
			await save.click();
			assert.equal((await receipt).status(), 200);
			await page.getByRole('heading', exact('Synthetic amount plan')).waitFor();
			assert.equal(posts.length, 1);
			const after = await state(app),
				plan = Object.values(JSON.parse(after.document).plans).find((x) => x.name === 'Synthetic amount plan');
			assert.equal(plan.amountCents, 1234);
			const panel = page.locator('.panel').filter({ has: page.getByRole('heading', exact('Synthetic amount plan')) });
			await panel.getByRole('button', exact('Modifica quota')).click();
			const edit = page.getByRole('button', exact('Salva quota'));
			await amount.fill('0');
			assert.equal((await feedback(amount)).invalid, null);
			assert.ok(await edit.isEnabled());
			await amount.fill('0,00');
			await invalid(amount);
			assert.ok(await edit.isDisabled());
			await amount.fill('0');
			const editReceipt = page.waitForResponse((r) => new URL(r.url()).pathname === path && r.request().method() === 'POST');
			await edit.click();
			assert.equal((await editReceipt).status(), 200);
			await edit.waitFor({ state: 'detached' });
			assert.equal(posts.length, 2);
			const updated = JSON.parse((await state(app)).document).plans[plan.id];
			assert.equal(updated.rateChanges.at(-1).amountCents, 0);
			await panel.getByRole('button', exact('Registra pagamento')).click();
			const payment = page.getByLabel('Importo pagamento', { exact: true });
			const pay = page.getByRole('button', exact('Conferma pagamento'));
			await payment.fill('1,234');
			await invalid(payment);
			assert.ok(await pay.isDisabled());
			await payment.locator('xpath=ancestor::form').evaluate((f) => f.requestSubmit());
			assert.equal(posts.length, 2);
			await payment.fill('1,23');
			assert.equal((await feedback(payment)).invalid, null);
			assert.ok(await pay.isEnabled());
			const payReceipt = page.waitForResponse((r) => new URL(r.url()).pathname === path && r.request().method() === 'POST');
			await pay.click();
			const paid = await payReceipt;
			assert.equal(paid.status(), 200);
			assert.equal((await paid.json()).status, 'applied');
			await pay.waitFor({ state: 'detached' });
			assert.equal(posts.length, 3);
			const posted = Object.values(JSON.parse((await state(app)).document).payments).find((p) => p.planId === plan.id);
			assert.equal(posted.amountCents, 123);
			assert.equal(posted.status, 'posted');
		} finally {
			await browser?.close();
			await app.close();
		}
	});
