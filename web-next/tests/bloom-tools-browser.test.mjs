import { navLink } from './helpers/navigation.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startLocal } from '../../backend/finance-catalog/local/server.mjs';
import { readFile } from 'node:fs/promises';
test('Bloom tools export private KML and confirm only trash, archived notes survive', async () => {
	const s = await startLocal();
	let browser;
	try {
		await s.DB.prepare("UPDATE web_bloom_items SET place=? WHERE id='note-existing'")
			.bind(JSON.stringify({ name: '<Place>', latitude: 43.1, longitude: 10.1 }))
			.run();
		await s.DB.prepare(
			"INSERT INTO web_bloom_items(id,title,archived,trashed_at,modified_at) VALUES('archive','Archive fixture',1,NULL,1),('trash','Trash fixture',0,2,2)",
		).run();
		browser = await chromium.launch({ channel: 'chrome', headless: true });
		const page = await browser.newPage({ viewport: { width: 320, height: 820 }, acceptDownloads: true });
		page.setDefaultTimeout(5000);
		await page.goto(s.url);
		await navLink(page, 'Bloom');
		await page.getByRole('button', { name: 'Strumenti', exact: true }).click();
		const dl = page.waitForEvent('download');
		await page.getByRole('button', { name: 'Esporta luoghi KML', exact: true }).click();
		const kml = await dl;
		assert.equal(kml.suggestedFilename(), 'bloom-luoghi.kml');
		assert.match(await readFile(await kml.path(), 'utf8'), /&lt;Place&gt;/);
		await page.getByRole('button', { name: 'Verifica eliminazione di 1 note', exact: true }).click();
		await page.getByRole('group', { name: 'Conferma eliminazione definitiva' }).getByText('Trash fixture', { exact: true }).waitFor();
		assert.equal((await s.DB.prepare("SELECT COUNT(*) n FROM web_bloom_items WHERE id='trash'").first()).n, 1);
		await page.getByRole('button', { name: 'Conferma eliminazione definitiva', exact: true }).click();
		await page.getByText('Modifica salvata.', { exact: true }).waitFor();
		assert.equal((await s.DB.prepare("SELECT COUNT(*) n FROM web_bloom_items WHERE id='trash'").first()).n, 0);
		assert.equal((await s.DB.prepare("SELECT COUNT(*) n FROM web_bloom_items WHERE id='archive'").first()).n, 1);
		assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
	} finally {
		await browser?.close();
		await s.close();
	}
});
