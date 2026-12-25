import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startLocal } from '../../backend/finance-catalog/local/server.mjs';

test('calendar cannot report an empty month while personal encounters are pending or failed', async () => {
	const app = await startLocal();
	let browser, resolvePending;
	try {
		await app.DB.prepare("INSERT INTO web_settings(key,doc,modified) VALUES('private-log',?,1)")
			.bind(JSON.stringify({ entries: [{ id: 'p1', day: '2026-09-12', type: 'incontro', people: ['Synthetic private'] }] })).run();
		browser = await chromium.launch({ channel: 'chrome', headless: true });
		const page = await browser.newPage({ viewport: { width: 375, height: 812 } });
		page.setDefaultTimeout(5000);
		let mode = 'pending', requests = 0;
		const pending = new Promise((resolve) => { resolvePending = resolve; });
		await page.route('**/api/v2/personal-events?month=2026-09', async (route) => {
			requests++;
			if (mode === 'pending') {
				await pending;
				await route.fulfill({ status: 500, body: 'Synthetic upstream failure' });
			} else if (mode === 'timeout') await route.abort('timedout');
			else await route.continue();
		});
		await page.goto(app.url + '/#calendar');
		await page.getByLabel('Mese', { exact: true }).fill('2026-09');
		// The user approved day-first on mobile; this existing regression still exercises the monthly view.
		await page.getByRole('button', { name: 'Agenda del mese', exact: true }).click();
		await page.getByRole('heading', { name: 'Mese selezionato' }).waitFor();
		await page.getByRole('button', { name: 'Nuovo incontro', exact: true }).waitFor();
		// Wait for the ordinary calendar data, not the held personal request.
		await page.waitForFunction(() => !document.querySelector('button.button--primary:disabled'));
		assert.equal(await page.getByText('Nessun incontro o turno nel mese.', { exact: true }).count(), 0, 'pending personal data must not fabricate empty month');
		await page.getByRole('status').filter({ hasText: 'Caricamento incontri personali' }).waitFor();
		assert.equal(await page.getByRole('status').filter({ hasText: 'Caricamento incontri personali' }).evaluate((el) =>
			Boolean(el.compareDocumentPosition(document.querySelector('.calendar-grid')) & Node.DOCUMENT_POSITION_FOLLOWING)), true,
			'partial-data status precedes the calendar grid');
		assert.equal(await page.getByRole('button', { name: 'Nuovo incontro', exact: true }).isEnabled(), true);
		const ordinary = page.getByRole('button', { name: 'Nuovo incontro', exact: true });
		await ordinary.focus();
		resolvePending();
		await page.getByRole('alert').filter({ hasText: 'Incontri personali non disponibili' }).waitFor();
		assert.equal(await page.getByRole('alert').filter({ hasText: 'Incontri personali non disponibili' }).evaluate((el) =>
			Boolean(el.compareDocumentPosition(document.querySelector('.calendar-grid')) & Node.DOCUMENT_POSITION_FOLLOWING)), true,
			'personal failure is announced before partial content');
		assert.equal(await ordinary.evaluate((el) => document.activeElement === el), true, 'failure does not steal focus');
		assert.equal(await page.getByText('Nessun incontro o turno nel mese.', { exact: true }).count(), 0);
		assert.equal(await page.locator('.personal-badge').count(), 0);
		const retry = page.getByRole('button', { name: 'Riprova incontri personali' });
		mode = 'timeout';
		await retry.focus();
		await Promise.all([
			page.waitForEvent('requestfailed', { predicate: (request) => request.url().includes('/api/v2/personal-events?month=2026-09') }),
			retry.press('Enter'),
		]);
		await page.getByRole('alert').filter({ hasText: 'Incontri personali non disponibili' }).waitFor();
		assert.equal(await page.getByText('Nessun incontro o turno nel mese.', { exact: true }).count(), 0);
		mode = 'ok';
		await retry.focus();
		await retry.press('Enter');
		await page.getByText('1 personale', { exact: true }).waitFor();
		assert.equal(await page.getByText('Synthetic private', { exact: true }).count(), 0);
		assert.equal(await page.getByRole('alert').filter({ hasText: 'Incontri personali non disponibili' }).count(), 0);
		assert.equal(requests, 3);
		// Truly empty successful response restores the existing empty month message.
		await page.getByLabel('Mese', { exact: true }).fill('2026-08');
		await page.getByText('Nessun incontro o turno nel mese.', { exact: true }).waitFor();
		assert.equal(await page.locator('.personal-badge').count(), 0);
		// A personal-only failure must not block opening regular events.
		await page.route('**/api/v2/personal-events?month=2026-10', (route) => route.fulfill({ status: 500, body: 'Synthetic fail' }));
		await page.getByLabel('Mese', { exact: true }).fill('2026-10');
		await page.getByRole('alert').filter({ hasText: 'Incontri personali non disponibili' }).waitFor();
		const regular = page.getByRole('button', { name: 'Apri incontro Serie prova' });
		await regular.first().waitFor();
		assert.equal(await regular.count(), 3);
		await regular.first().click();
		await page.getByRole('button', { name: 'Da questa occorrenza' }).waitFor();
	} finally {
		resolvePending?.();
		await browser?.close();
		await app.close();
	}
});
