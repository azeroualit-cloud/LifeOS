import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startLocal } from '../../backend/finance-catalog/local/server.mjs';

test('activities and calendar reuse the backend; event creation keeps date and rejects overnight input', async () => {
	const app = await startLocal();
	let browser;
	try {
		browser = await chromium.launch({ channel: 'chrome', headless: true });
		const page = await browser.newPage({ viewport: { width: 320, height: 780 } });
		page.setDefaultTimeout(5000);
		await page.goto(app.url);
		await page.getByRole('link', { name: 'Attivit\u00e0', exact: true }).click();
		await page.getByRole('heading', { name: 'Attivit\u00e0', exact: true }).waitFor();
		await page.getByText('Attivita prova', { exact: true }).waitFor();
		await page.getByRole('button', { name: 'Nuova attivit\u00e0', exact: true }).click();
		await page.getByLabel('Titolo', { exact: true }).fill('Compito browser');
		await page.getByRole('button', { name: 'Salva attivit\u00e0', exact: true }).click();
		await page.getByText('Compito browser', { exact: true }).waitFor();
		const task = page.locator('.category-row').filter({ hasText: 'Compito browser' });
		await task.getByRole('button', { name: 'Modifica', exact: true }).click();
		await page.getByLabel('Data incontro', { exact: true }).fill('2026-10-13');
		await page.getByRole('button', { name: 'Salva attivit\u00e0', exact: true }).click();
		await task.waitFor({ state: 'detached' });
		await page.getByRole('link', { name: 'Calendario', exact: true }).click();
		await page.getByLabel('Mese', { exact: true }).fill('2026-10');
		// Mobile default is day view; this scenario exercises the existing full month agenda.
		await page.getByRole('button', { name: 'Agenda del mese', exact: true }).click();
		await page.getByText('Serie prova', { exact: true }).first().waitFor();
		assert.equal(await page.getByText('Serie prova', { exact: true }).count(), 3);
		await page.getByText('Compito browser', { exact: true }).waitFor();
		await page.getByRole('button', { name: 'Nuovo incontro', exact: true }).click();
		await page.getByLabel('Titolo', { exact: true }).fill('Incontro browser');
		await page.getByLabel('Data incontro', { exact: true }).fill('2026-10-12');
		await page.getByLabel('Ora inizio', { exact: true }).fill('15:00');
		await page.getByLabel('Ora fine', { exact: true }).fill('14:00');
		await page.getByRole('button', { name: 'Salva attivit\u00e0', exact: true }).click();
		await page.getByRole('alert').filter({ hasText: 'Controlla' }).waitFor();
		assert.equal(await app.DB.prepare("SELECT id FROM os_events WHERE title='Incontro browser'").first(), null);
		await page.getByLabel('Ora fine', { exact: true }).fill('16:00');
		await page.getByRole('button', { name: 'Salva attivit\u00e0', exact: true }).click();
		await page.getByText('Incontro browser', { exact: true }).waitFor();
		assert.equal(
			(await app.DB.prepare("SELECT day,start_time,end_time FROM os_events WHERE title='Incontro browser'").first()).day,
			'2026-10-12',
		);
		assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
		await page.setViewportSize({ width: 1440, height: 900 });
		assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
	} finally {
		await browser?.close();
		await app.close();
	}
});
test('task completion and reopening use real persisted status, touch target and reduced motion', async () => {
	const app = await startLocal();
	let browser;
	try {
		browser = await chromium.launch({ channel: 'chrome', headless: true });
		const page = await browser.newPage({ viewport: { width: 320, height: 780 }, reducedMotion: 'reduce' });
		page.setDefaultTimeout(5000);
		await page.goto(app.url);
		await page.getByRole('link', { name: 'Attivit\u00e0', exact: true }).click();
		const row = page.locator('.category-row').filter({ hasText: 'Attivita prova' });
		await row.waitFor();
		const complete = row.getByRole('button', { name: 'Completa Attivita prova' });
		assert.ok((await complete.boundingBox()).height >= 44);
		await complete.click();
		await row.getByText('Completata', { exact: true }).waitFor();
		assert.equal((await app.DB.prepare("SELECT status FROM os_tasks WHERE title='Attivita prova'").first()).status, 'done');
		await page.reload();
		await row.getByRole('button', { name: 'Riapri Attivita prova' }).click();
		await row.getByText('Da fare', { exact: true }).waitFor();
		assert.equal((await app.DB.prepare("SELECT status FROM os_tasks WHERE title='Attivita prova'").first()).status, 'todo');
		assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
	} finally {
		await browser?.close();
		await app.close();
	}
});
test('mobile calendar shift and encounter check use shared persisted commands', async () => {
	const app = await startLocal();
	let browser;
	try {
		const { romeDay } = await import('../../backend/common/civil-date.mjs'),
			day = romeDay();
		await app.DB.prepare("INSERT INTO os_events(title,day,location) VALUES('Incontro di prova',?,'Casa')").bind(day).run();
		browser = await chromium.launch({ channel: 'chrome', headless: true });
		const page = await browser.newPage({ viewport: { width: 320, height: 780 } });
		page.setDefaultTimeout(5000);
		await page.goto(app.url);
		await page.getByRole('link', { name: 'Calendario', exact: true }).click();
		await page.getByRole('button', { name: 'Modifica turno', exact: true }).click();
		await page.getByRole('button', { name: 'Pomeriggio', exact: true }).click();
		await page.locator('.calendar-day').filter({ hasText: 'Incontro di prova' }).getByText('Pomeriggio', { exact: true }).waitFor();
		assert.equal((await app.DB.prepare('SELECT kind FROM os_shifts WHERE day=?').bind(day).first()).kind, 'afternoon');
		await page.getByRole('button', { name: 'Completa incontro Incontro di prova' }).click();
		await page.getByRole('button', { name: 'Riapri incontro Incontro di prova' }).waitFor();
		assert.equal(
			(
				await app.DB.prepare(
					"SELECT status FROM os_event_occurrences o JOIN os_events e ON e.id=o.event_id WHERE e.title='Incontro di prova'",
				).first()
			).status,
			'done',
		);
		assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
	} finally {
		await browser?.close();
		await app.close();
	}
});
