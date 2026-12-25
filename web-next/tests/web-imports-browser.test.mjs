import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startAuthenticatedStage } from './helpers/authenticated-stage.mjs';
test('mobile file import previews Bloom attachment metadata, food paste accepts fenced JSON, no duplicate', async () => {
	const s = await startAuthenticatedStage();
	let browser;
	try {
		browser = await chromium.launch({ channel: 'chrome', headless: true });
		const page = await browser.newPage({ viewport: { width: 320, height: 820 } });
		page.setDefaultTimeout(5000);
		await s.authorize(page);await page.goto(s.url);
		await page.getByRole('link', { name: 'Bloom', exact: true }).click();
		await page.getByRole('button', { name: "Importa dall'app", exact: true }).click();
		const payload = {
			collections: [],
			items: [
				{
					id: 'mobile-import-fixture',
					kind: 'note',
					title: 'Imported mobile',
					text: 'Note',
					modifiedAt: 1797900000,
					tagIDs: ['personal'],
					noteFiles: [{ name: 'Report.pdf', type: 'pdf', data: 'SECRET' }],
				},
			],
		};
		await page
			.getByLabel('File JSON', { exact: true })
			.setInputFiles({ name: 'fixture.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(payload)) });
		await page.getByText('1 elementi · 1 allegati esclusi. 0 confermati.', { exact: true }).waitFor();
		await page.getByRole('button', { name: 'Conferma importazione', exact: true }).click();
		await page.getByText('Importazione verificata: 1 elementi.', { exact: true }).waitFor();
		assert.doesNotMatch((await s.DB.prepare("SELECT app FROM web_bloom_app WHERE id='mobile-import-fixture'").first()).app, /SECRET/);
		await page.getByRole('link', { name: 'Nutrizione', exact: true }).click();
		await page.getByRole('button', { name: 'Catalogo alimenti', exact: true }).click();
		await page.getByRole('button', { name: 'Importa JSON alimenti', exact: true }).click();
		const food = {
			name: 'Imported food',
			family: 'dairy',
			basis: 'g',
			kcal: 60,
			protein: 10,
			carbs: 4,
			fat: 0,
			fibre: 0,
			micro: { calcium: 110 },
			aliases: [],
		};
		await page.getByLabel('Incolla JSON alimenti', { exact: true }).fill('```json\n' + JSON.stringify(food) + '\n```');
		await page.getByRole('button', { name: 'Verifica JSON', exact: true }).click();
		await page.getByRole('button', { name: 'Conferma importazione', exact: true }).click();
		await page.getByText('Importazione verificata: 1 elementi.', { exact: true }).waitFor();
		assert.equal((await s.DB.prepare("SELECT COUNT(*) n FROM web_foods WHERE name='Imported food'").first()).n, 1);
		assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
	} finally {
		await browser?.close();
		await s.close();
	}
});
