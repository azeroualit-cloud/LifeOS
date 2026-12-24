import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startLocal } from '../../backend/finance-catalog/local/server.mjs';

test('calendar hides personal details, simple add and update preserve shared document and private text stays out of browser journal', async () => {
	const app = await startLocal();
	let browser;
	try {
		await app.DB.prepare("INSERT INTO web_settings(key,doc,modified) VALUES('private-log',?,1)")
			.bind(
				JSON.stringify({
					entries: [{ id: 'p1', day: '2026-10-12', type: 'incontro', people: ['Persona sintetica'], note: 'Nota privata' }],
				}),
			)
			.run();
		browser = await chromium.launch({ channel: 'chrome', headless: true });
		const page = await browser.newPage({ viewport: { width: 375, height: 812 } });
		page.setDefaultTimeout(5000);
		await page.goto(app.url);
		await page.getByRole('link', { name: 'Calendario', exact: true }).click();
		await page.getByRole('heading', { name: 'Calendario', exact: true }).waitFor();
		await page.getByLabel('Mese', { exact: true }).fill('2026-10');
		await page.getByText('1 personale', { exact: true }).waitFor();
		assert.equal(await page.getByText('Persona sintetica', { exact: true }).count(), 0);
		await page.getByRole('button', { name: 'Nuovo incontro personale', exact: true }).click();
		await page.getByLabel('Data personale', { exact: true }).fill('2026-10-12');
		await page.getByLabel('Persone (facoltative)', { exact: true }).fill('Nuova persona');
		await page.getByLabel('Nota personale', { exact: true }).fill('Test privato');
		await page.getByRole('button', { name: 'Salva incontro personale', exact: true }).click();
		await page.getByText('2 personali', { exact: true }).waitFor();
		assert.equal(await page.getByText('Nuova persona', { exact: true }).count(), 0);
		assert.equal(await page.evaluate(() => JSON.stringify(sessionStorage).includes('Test privato')), false);
		await page.getByRole('button', { name: 'Mostra incontri personali', exact: true }).click();
		await page.getByText('Nuova persona', { exact: true }).waitFor();
		await page.getByRole('button', { name: 'Nascondi dettagli personali', exact: true }).click();
		assert.equal(await page.getByText('Nuova persona', { exact: true }).count(), 0);
		const doc = JSON.parse((await app.DB.prepare("SELECT doc FROM web_settings WHERE key='private-log'").first()).doc);
		assert.equal(doc.entries.length, 2);
		assert.equal(doc.entries.find((e) => e.people[0] === 'Nuova persona').note, 'Test privato');
		assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
	} finally {
		await browser?.close();
		await app.close();
	}
});
test('web custom personal type and field propagate to simple encounter editor, archive preserves existing encounter', async () => {
	const app = await startLocal();
	let browser;
	try {
		browser = await chromium.launch({ channel: 'chrome', headless: true });
		const page = await browser.newPage({ viewport: { width: 375, height: 812 } });
		page.setDefaultTimeout(5000);
		await page.goto(app.url);
		await page.getByRole('link', { name: 'Calendario', exact: true }).click();
		await page.getByRole('heading', { name: 'Calendario', exact: true }).waitFor();
		await page.getByLabel('Mese', { exact: true }).fill('2026-10');
		await page.getByRole('button', { name: 'Mostra incontri personali', exact: true }).click();
		await page.getByRole('button', { name: 'Gestisci tipi personali', exact: true }).click();
		await page.getByRole('button', { name: 'Nuovo tipo personale', exact: true }).click();
		await page.getByLabel('Nome tipo personale', { exact: true }).fill('Cinema');
		await page.getByRole('button', { name: 'Aggiungi campo', exact: true }).click();
		await page.getByLabel('Nome campo 1', { exact: true }).fill('Film');
		await page.getByRole('button', { name: 'Salva tipo personale', exact: true }).click();
		await page.getByText('Cinema', { exact: true }).waitFor();
		await page.getByRole('button', { name: 'Chiudi tipi personali', exact: true }).click();
		await page.getByRole('button', { name: 'Nascondi dettagli personali', exact: true }).click();
		await page.getByRole('button', { name: 'Nuovo incontro personale', exact: true }).click();
		await page.getByLabel('Tipo incontro', { exact: true }).selectOption({ label: 'Cinema' });
		await page.getByLabel('Data personale', { exact: true }).fill('2026-10-12');
		await page.getByLabel('Film', { exact: true }).fill('Film sintetico');
		await page.getByRole('button', { name: 'Salva incontro personale', exact: true }).click();
		await page.getByText('1 personale', { exact: true }).waitFor();
		await page.getByRole('button', { name: 'Mostra incontri personali', exact: true }).click();
		await page.getByRole('button', { name: 'Gestisci tipi personali', exact: true }).click();
		await page.getByRole('button', { name: 'Archivia tipo Cinema', exact: true }).click();
		await page.getByRole('button', { name: 'Conferma archiviazione tipo', exact: true }).click();
		await page.getByRole('button', { name: 'Ripristina tipo Cinema', exact: true }).waitFor();
		const log = JSON.parse((await app.DB.prepare("SELECT doc FROM web_settings WHERE key='private-log'").first()).doc);
		const types = JSON.parse((await app.DB.prepare("SELECT doc FROM web_settings WHERE key='event-types'").first()).doc);
		assert.equal(log.entries.length, 1);
		const type = types.types.find((t) => t.name === 'Cinema');
		assert.equal(log.entries[0].type, type.id);
		assert.equal(log.entries[0].values[type.fields[0].id], 'Film sintetico');
		assert.equal(type.archived, true);
	} finally {
		await browser?.close();
		await app.close();
	}
});
