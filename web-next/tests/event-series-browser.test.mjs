import { navLink } from './helpers/navigation.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startLocal } from '../../backend/finance-catalog/local/server.mjs';
test('mobile calendar opens existing occurrence, splits future series and preserves preceding dates', async () => {
	const s = await startLocal();
	let browser;
	try {
		browser = await chromium.launch({ channel: 'chrome', headless: true });
		const page = await browser.newPage({ viewport: { width: 375, height: 812 } });
		page.setDefaultTimeout(5000);
		await page.goto(s.url);
		await navLink(page, 'Calendario');
		await page.getByLabel('Mese', { exact: true }).fill('2026-10');
		// Mobile default is day view; this scenario exercises the existing full month agenda.
		await page.getByRole('button', { name: 'Agenda del mese', exact: true }).click();
		const cell = page.getByRole('region', { name: '2026-10-18', exact: true });
		await cell.getByRole('button', { name: 'Apri incontro Serie prova', exact: true }).click();
		await page.getByRole('button', { name: 'Da questa occorrenza', exact: true }).click();
		await page.getByLabel('Titolo incontro', { exact: true }).fill('Serie nuova');
		assert.equal(await page.getByLabel('Data incontro', { exact: true }).inputValue(), '2026-10-18');
		assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
		await page.getByRole('button', { name: 'Salva nuova serie', exact: true }).click();
		await cell.getByRole('button', { name: 'Apri incontro Serie nuova', exact: true }).waitFor();
		assert.equal((await s.DB.prepare('SELECT until_day FROM os_event_repeat WHERE event_id=1').first()).until_day, '2026-10-17');
		assert.equal(
			await page
				.getByRole('region', { name: '2026-10-04', exact: true })
				.getByRole('button', { name: 'Apri incontro Serie prova', exact: true })
				.count(),
			1,
		);
		await cell.getByRole('button', { name: 'Apri incontro Serie nuova', exact: true }).click();
		await page.getByRole('button', { name: 'Elimina incontro', exact: true }).click();
		await page.getByRole('button', { name: 'Conferma eliminazione incontro', exact: true }).click();
		await cell.getByRole('button', { name: 'Apri incontro Serie nuova', exact: true }).waitFor({ state: 'detached' });
		assert.equal((await s.DB.prepare('SELECT COUNT(*) AS n FROM os_events').first()).n, 1);
	} finally {
		await browser?.close();
		await s.close();
	}
});
