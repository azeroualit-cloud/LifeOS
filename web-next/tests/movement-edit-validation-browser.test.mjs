import { togglePrivacy } from './helpers/navigation.mjs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chromium } from 'playwright';
import { startAuthenticatedStage } from './helpers/authenticated-stage.mjs';
import { romeDay, nextCivilDay } from '../../backend/common/civil-date.mjs';
import { createTransaction } from '../../backend/finance-ledger/application/create.mjs';

const exact = (name) => ({ name, exact: true });
const futureError = 'La data non può essere successiva a oggi.';
const amountError = 'Inserisci un importo da 0,01 a 1.000.000 € con al massimo due decimali.';
const edited = 'Synthetic corrected movement';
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
test('future date and invalid amount explain prevented edit; correction saves one receipt, preserves privacy and row identity', async () => {
	const stage = await startAuthenticatedStage();
	let browser;
	const day = romeDay(),
		future = nextCivilDay(day),
		name = 'Synthetic future date audit';
	try {
		const initial = await createTransaction(
			stage.DB,
			'synthetic',
			{
				requestId: 'future-date-recovery-create',
				expectedRevision: 1,
				type: 'Spesa',
				account: 'Trade Republic',
				name,
				date: day,
				amountCents: 4237,
				categoryId: 'fuel',
			},
			'single-principal',
			day,
		);
		assert.equal(initial.status, 'applied');
		const sourceRow = initial.rowIds[0];
		const before = await stage.DB.prepare('SELECT * FROM movements WHERE source_row=?').bind(sourceRow).first();
		const beforeEvents = (
			await stage.DB.prepare('SELECT * FROM account_balance_events WHERE movement_source_row=? ORDER BY id').bind(sourceRow).all()
		).results;
		browser = await chromium.launch({ channel: 'chrome', headless: true });
		const page = await browser.newPage({ viewport: { width: 375, height: 812 }, timezoneId: 'America/Los_Angeles' });
		page.setDefaultTimeout(10000);
		await stage.authorize(page);
		const writes = [];
		page.on('request', (r) => {
			if (r.method() === 'POST' && new URL(r.url()).pathname === '/api/v2/finance/movements/edit') writes.push(r.postDataJSON());
		});
		await page.goto(stage.url + '/#movements');
		const movement = page.locator('.movement-list li').filter({ hasText: name });
		await movement.getByRole('button', exact('Modifica movimento')).click();
		const date = page.getByLabel('Data modifica', { exact: true }),
			amount = page.getByLabel('Importo modifica', { exact: true }),
			description = page.getByLabel('Descrizione modifica', { exact: true }),
			save = page.getByRole('button', exact('Salva movimento'));
		await description.fill(edited);
		await date.fill(future);
		assert.equal(await save.isDisabled(), true);
		assert.equal(await date.getAttribute('max'), day);
		assert.equal(await date.evaluate((e) => e.validity.rangeOverflow), true);
		await linked(page, date, futureError);
		await date.press('Enter');
		assert.equal(writes.length, 0);
		assert.equal((await stage.DB.prepare('SELECT COUNT(*) n FROM finance_ledger_edit_receipts_v2').first()).n, 0);
		for (const value of ['1999-12-31', '']) {
			await date.fill(value);
			assert.equal(await save.isDisabled(), true);
			await linked(page, date, 'Seleziona una data valida.');
		}
		await date.fill(day);
		assert.equal(await save.isDisabled(), false);
		assert.equal(await page.getByText(futureError, { exact: true }).count(), 0);
		for (const value of ['0', 'abc', '12,345', '1000000,01', '']) {
			await amount.fill(value);
			assert.equal(await save.isDisabled(), true);
			await linked(page, amount, amountError);
		}
		await amount.fill('0');
		const toggle = page.locator('.finance-privacy-toggle');
		await togglePrivacy(page);
		assert.equal(await amount.isDisabled(), true);
		assert.equal(await amount.inputValue(), '•••• €');
		assert.equal(await amount.getAttribute('value'), '•••• €');
		await togglePrivacy(page);
		assert.equal(await amount.inputValue(), '0');
		assert.equal(await save.isDisabled(), true);
		await amount.press('Enter');
		assert.equal(writes.length, 0);
		assert.deepEqual(await stage.DB.prepare('SELECT * FROM movements WHERE source_row=?').bind(sourceRow).first(), before);
		assert.deepEqual(
			(await stage.DB.prepare('SELECT * FROM account_balance_events WHERE movement_source_row=? ORDER BY id').bind(sourceRow).all())
				.results,
			beforeEvents,
		);
		assert.equal((await stage.DB.prepare('SELECT COUNT(*) n FROM finance_ledger_edit_receipts_v2').first()).n, 0);
		await amount.fill('43,21');
		assert.equal(await page.getByText(amountError, { exact: true }).count(), 0);
		assert.equal(await save.isDisabled(), false);
		assert.equal(await description.inputValue(), edited);
		assert.equal(await date.inputValue(), day);
		assert.equal(await page.getByLabel('Categoria modifica', { exact: true }).inputValue(), 'fuel');
		const response = page.waitForResponse(
			(r) => r.request().method() === 'POST' && new URL(r.url()).pathname === '/api/v2/finance/movements/edit',
		);
		await save.focus();
		await page.keyboard.press('Enter');
		assert.equal((await response).status(), 200);
		await page.getByRole('heading', exact('Modifica movimento')).waitFor({ state: 'detached' });
		await page.locator('.movement-list li').filter({ hasText: edited }).waitFor();
		assert.equal(writes.length, 1);
		assert.deepEqual(
			[writes[0].row, writes[0].action, writes[0].date, writes[0].amountCents, writes[0].categoryId],
			[sourceRow, 'edit', day, 4321, 'fuel'],
		);
		assert.deepEqual(
			await stage.DB.prepare('SELECT source_row,description,amount,actual_date FROM movements WHERE source_row=?').bind(sourceRow).first(),
			{ source_row: sourceRow, description: edited, amount: -43.21, actual_date: day },
		);
		assert.equal((await stage.DB.prepare('SELECT COUNT(*) n FROM finance_ledger_edit_receipts_v2').first()).n, 1);
		assert.equal(
			(
				await stage.DB.prepare('SELECT sum(delta_cents) cents FROM account_balance_events WHERE movement_source_row=?')
					.bind(sourceRow)
					.first()
			).cents,
			-4321,
		);
		assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
	} finally {
		await browser?.close();
		await stage.close();
	}
});
