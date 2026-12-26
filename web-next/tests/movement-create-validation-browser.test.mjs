import { togglePrivacy } from './helpers/navigation.mjs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chromium } from 'playwright';
import { startAuthenticatedStage } from './helpers/authenticated-stage.mjs';
import { romeDay, nextCivilDay } from '../../backend/common/civil-date.mjs';

const exact = (name) => ({ name, exact: true });
const amountError = 'Inserisci un importo da 0,01 a 1.000.000 € con al massimo due decimali.';
async function linked(page, field, text) {
	await page.getByText(text, { exact: true }).waitFor();
	assert.equal(await field.getAttribute('aria-invalid'), 'true');
	assert.equal(
		await field.evaluate(
			(e, t) => (e.getAttribute('aria-describedby') ?? '').split(' ').some((id) => document.getElementById(id)?.textContent === t),
			text,
		),
		true,
	);
	assert.equal(await field.evaluate((e) => document.activeElement === e), true);
}
test('new movement explains invalid date and amount; one corrected command and receipt preserve draft', async () => {
	const stage = await startAuthenticatedStage();
	let browser;
	const day = romeDay(),
		name = 'Synthetic corrected income';
	try {
		const before = await stage.DB.prepare('SELECT COUNT(*) n FROM movements').first();
		browser = await chromium.launch({ channel: 'chrome', headless: true });
		const page = await browser.newPage({ viewport: { width: 375, height: 812 }, timezoneId: 'America/Los_Angeles' });
		page.setDefaultTimeout(7500);
		await stage.authorize(page);
		const writes = [];
		page.on('request', (r) => {
			if (r.method() === 'POST' && new URL(r.url()).pathname === '/api/v2/finance/movements/create') writes.push(r.postDataJSON());
		});
		await page.goto(stage.url + '/#movements');
		await page.getByRole('button', exact('Nuovo movimento')).click();
		const type = page.getByLabel('Tipo', { exact: true }),
			category = page.getByLabel('Categoria movimento', { exact: true }),
			description = page.getByLabel('Descrizione', { exact: true }),
			amount = page.getByLabel('Importo', { exact: true }),
			date = page.getByLabel('Data movimento', { exact: true }),
			note = page.getByLabel('Note', { exact: true }),
			save = page.getByRole('button', exact('Registra movimento'));
		await type.selectOption('Entrata');
		await category.selectOption('salary');
		await description.fill(name);
		await note.fill('Synthetic retained note');
		await amount.fill('43,21');
		assert.equal(await save.isEnabled(), true);
		await date.fill(nextCivilDay(day));
		assert.equal(await date.getAttribute('max'), day);
		assert.equal(await date.evaluate((e) => e.validity.rangeOverflow), true);
		assert.equal(await save.isDisabled(), true);
		await linked(page, date, 'La data non può essere successiva a oggi.');
		await date.press('Enter');
		for (const d of ['1999-12-31', '']) {
			await date.fill(d);
			assert.equal(await save.isDisabled(), true);
			await linked(page, date, 'Seleziona una data valida.');
			await date.press('Enter');
		}
		await date.fill(day);
		assert.equal(await save.isEnabled(), true);
		for (const a of ['0', 'abc', '12,345', '1000000,01', '']) {
			await amount.fill(a);
			assert.equal(await save.isDisabled(), true);
			await linked(page, amount, amountError);
			await amount.press('Enter');
		}
		await amount.fill('0');
		const toggle = page.locator('.finance-privacy-toggle');
		await togglePrivacy(page);
		assert.equal(await amount.isDisabled(), true);
		assert.notEqual(await amount.inputValue(), '0');
		await togglePrivacy(page);
		assert.equal(await amount.inputValue(), '0');
		assert.equal(await save.isDisabled(), true);
		assert.equal(writes.length, 0);
		assert.deepEqual(await stage.DB.prepare('SELECT COUNT(*) n FROM movements').first(), before);
		assert.equal((await stage.DB.prepare('SELECT COUNT(*) n FROM finance_ledger_create_receipts_v2').first()).n, 0);
		await amount.fill('43,21');
		assert.equal(await page.getByText(amountError, { exact: true }).count(), 0);
		assert.equal(await save.isEnabled(), true);
		assert.equal(await description.inputValue(), name);
		assert.equal(await category.inputValue(), 'salary');
		assert.equal(await note.inputValue(), 'Synthetic retained note');
		assert.equal(await date.inputValue(), day);
		const result = page.waitForResponse(
			(r) => r.request().method() === 'POST' && new URL(r.url()).pathname === '/api/v2/finance/movements/create',
		);
		await save.focus();
		await page.keyboard.press('Enter');
		assert.equal((await result).status(), 200);
		await page.getByRole('heading', exact('Nuovo movimento')).waitFor({ state: 'detached' });
		await page.locator('.movement-list li').filter({ hasText: name }).waitFor();
		assert.equal(writes.length, 1);
		assert.deepEqual(
			[writes[0].name, writes[0].type, writes[0].categoryId, writes[0].date, writes[0].amountCents, writes[0].note],
			[name, 'Entrata', 'salary', day, 4321, 'Synthetic retained note'],
		);
		assert.equal((await stage.DB.prepare('SELECT COUNT(*) n FROM movements').first()).n, before.n + 1);
		assert.equal((await stage.DB.prepare('SELECT COUNT(*) n FROM finance_ledger_create_receipts_v2').first()).n, 1);
		const row = await stage.DB.prepare('SELECT source_row,amount,actual_date FROM movements WHERE description=?').bind(name).first();
		assert.deepEqual([row.amount, row.actual_date], [43.21, day]);
		assert.equal(
			(
				await stage.DB.prepare('SELECT sum(delta_cents) cents FROM account_balance_events WHERE movement_source_row=?')
					.bind(row.source_row)
					.first()
			).cents,
			4321,
		);
	} finally {
		await browser?.close();
		await stage.close();
	}
});
