import { navLink } from './helpers/navigation.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startLocal } from '../../backend/finance-catalog/local/server.mjs';
test('Bloom displays saved link cache as inert text and never requests external pages', async () => {
	const s = await startLocal();
	let browser;
	try {
		await s.DB.prepare(
			'CREATE TABLE IF NOT EXISTS web_link_previews(url TEXT PRIMARY KEY,data TEXT NOT NULL,ok INTEGER NOT NULL DEFAULT 0,fetched_at INTEGER NOT NULL)',
		).run();
		await s.DB.prepare("UPDATE web_bloom_items SET url='https://example.com/note' WHERE id='note-existing'").run();
		await s.DB.prepare('INSERT INTO web_link_previews VALUES(?,?,1,?)')
			.bind(
				'https://example.com/note',
				JSON.stringify({ title: 'Cached title', description: '<img onerror=alert(1)>', image: 'https://example.com/image.jpg' }),
				Math.floor(Date.now() / 1000),
			)
			.run();
		browser = await chromium.launch({ channel: 'chrome', headless: true });
		const page = await browser.newPage({ viewport: { width: 320, height: 820 } });
		page.setDefaultTimeout(5000);
		const external = [];
		await page.route('https://example.com/**', (r) => {
			external.push(r.request().url());
			return r.abort();
		});
		await page.goto(s.url);
		await navLink(page, 'Bloom');
		await page.getByText('Nota esempio', { exact: true }).click();
		await page.getByText('Dettagli della nota', { exact: true }).click();
		await page.getByRole('button', { name: 'Anteprima link salvato', exact: true }).click();
		await page.getByText('Cached title', { exact: true }).waitFor();
		await page.getByText('<img onerror=alert(1)>', { exact: true }).waitFor();
		assert.deepEqual(external, []);
		assert.equal(await page.locator('img[src*="example.com"]').count(), 0);
	} finally {
		await browser?.close();
		await s.close();
	}
});
