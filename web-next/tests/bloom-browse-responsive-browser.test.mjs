import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright';
const launch = () =>
	process.env.BLOOM_ENGINE === 'webkit' ? webkit.launch({ headless: true }) : chromium.launch({ channel: 'chrome', headless: true });
import { startLocal } from '../../backend/finance-catalog/local/server.mjs';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

const widths = [320, 393, 768, 1024, 1440, 1920];
const titles = [
	'Schema progetto dimostrativo',
	'Esperimento di lettura',
	'Appunto sintetico con un titolo molto lungo: ' + 'sequenza di parole per verificare il corretto ritorno a capo '.repeat(2),
	'Revisione di una tecnica',
	'Dettagli della fase alfa',
	'Riferimenti di esempio',
	'Tabella di prova',
	'Idee per un archivio',
	'Promemoria di studio',
	'Bozza di esempio',
	'Esperimento di scrittura',
	'Note sul prototipo',
];
const body = 'Testo di esempio verificabile. Nessun dato personale reale. '.repeat(50);
async function seed(app) {
	await app.DB.batch(
		titles.map((title, i) =>
			app.DB.prepare('INSERT INTO web_bloom_items(id,title,body,modified_at) VALUES(?,?,?,?)').bind('browse-' + i, title, body, 1000 + i),
		),
	);
}
async function measure(page) {
	return page.locator('.bloom-layout').evaluate((root) => {
		const rect = (e) =>
			e
				? {
						x: e.getBoundingClientRect().x,
						y: e.getBoundingClientRect().y,
						w: e.getBoundingClientRect().width,
						h: e.getBoundingClientRect().height,
					}
				: null;
		const aside = root.querySelector('.bloom-list'),
			panel = aside?.querySelector('.panel'),
			detail = root.querySelector('.bloom-detail'),
			grid = root.querySelector('.bloom-note-grid');
		const cards = [...root.querySelectorAll('.bloom-list-entry')].map((e) => ({
			...rect(e),
			text: e.querySelector('button').getAttribute('aria-label'),
			target: rect(e.querySelector('button')),
			scroll: e.scrollWidth,
			client: e.clientWidth,
		}));
		const controls = [...panel.querySelectorAll('button,input,select')]
			.filter((e) => e.getBoundingClientRect().width > 0)
			.map((e) => ({
				...rect(e),
				name: e.getAttribute('aria-label') || e.textContent?.trim().slice(0, 100),
				scroll: e.scrollWidth,
				client: e.clientWidth,
			}));
		return {
			viewport: innerWidth,
			layout: rect(root),
			aside: rect(aside),
			panel: rect(panel),
			detail: rect(detail),
			grid: rect(grid),
			cards,
			controls,
			overflow: document.documentElement.scrollWidth - innerWidth,
			columns: new Set(cards.map((c) => Math.round(c.x))).size,
		};
	});
}

test('Bloom empty selection uses all available browsing width, preserves card order and opens only chosen note', async () => {
	const app = await startLocal();
	let browser;
	try {
		await seed(app);
		browser = await launch();
		const page = await browser.newPage({
			viewport: { width: 1920, height: 1080 },
			locale: 'it-IT',
			colorScheme: 'dark',
			reducedMotion: 'reduce',
		});
		page.setDefaultTimeout(5000);
		const individualReads = [];
		page.on('request', (req) => {
			const u = new URL(req.url());
			if (u.pathname === '/api/v2/bloom/item') individualReads.push(u.searchParams.get('id'));
		});
		await page.goto(app.url + '/#bloom');
		await page.getByRole('button', { name: titles[0], exact: true }).waitFor();
		const expected = await page.locator('.bloom-list-item').evaluateAll((els) => els.map((e) => e.getAttribute('aria-label')));
		const records = [];
		for (const width of widths) {
			await page.setViewportSize({ width, height: 950 });
			await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
			records.push({ width, ...(await measure(page)) });
		}
		if (process.env.BLOOM_SCREENSHOT) {
			const dir = join(tmpdir(), 'lifeos-bloom-browse-1225');
			await mkdir(dir, { recursive: true });
			await page.screenshot({ path: join(dir, process.env.BLOOM_SCREENSHOT + '-1920.png') });
			await page.setViewportSize({ width: 393, height: 852 });
			await page.screenshot({ path: join(dir, process.env.BLOOM_SCREENSHOT + '-393.png') });
		}
		console.log(
			'BLOOM_BROWSE',
			JSON.stringify(
				records.map(({ cards, controls, ...r }) => ({
					...r,
					cardCount: cards.length,
					firstCard: cards[0],
					lastCard: cards.at(-1),
					controlCount: controls.length,
				})),
			),
		);
		assert.deepEqual(individualReads, [], 'no automatic detail fetch on browse');
		assert.deepEqual(
			records
				.filter((r) => !r.aside || r.aside.w < r.layout.w - 0.5 || r.detail?.w > 0 || r.overflow > 0.5)
				.map((r) => ({ width: r.width, aside: r.aside?.w, layout: r.layout.w, detail: r.detail?.w, overflow: r.overflow })),
			[],
			'no empty pane may consume browsing width',
		);
		for (const r of records) {
			assert.deepEqual(
				r.cards.map((c) => c.text),
				expected,
			);
			assert.ok(r.cards.every((c) => c.target.h >= 43.5 && c.scroll <= c.client + 1));
			assert.ok(r.controls.every((c) => c.w >= 43.5 && c.h >= 43.5 && c.scroll <= c.client + 1));
			const available = r.grid.w;
			assert.equal(r.columns, Math.min(expected.length, Math.max(1, Math.floor((available + 16) / 316))));
		}
		await page.setViewportSize({ width: 1920, height: 950 });
		const grid = page.locator('.bloom-note-grid');
		const sizing = await grid.evaluate((e) => {
			const cs = getComputedStyle(e);
			return { min: parseFloat(cs.getPropertyValue('--layout-min')), gap: parseFloat(cs.columnGap) };
		});
		for (const n of [2, 3, 4, 5])
			for (const offset of [-1, 0, 1]) {
				const target = n * sizing.min + (n - 1) * sizing.gap + offset;
				await grid.evaluate((e, w) => (e.style.inlineSize = w + 'px'), target);
				const r = await measure(page);
				assert.equal(r.columns, offset < 0 ? n - 1 : n);
				assert.equal(r.overflow, 0);
				assert.deepEqual(
					r.cards.map((c) => c.text),
					expected,
				);
				assert.ok(r.cards.every((c) => c.w + 0.5 >= Math.min(sizing.min, r.grid.w) && c.scroll <= c.client + 1));
				console.log('BLOOM_THRESHOLD', JSON.stringify({ target, n, columns: r.columns, cardWidth: r.cards[0].w }));
			}
		await grid.evaluate((e) => e.style.removeProperty('inline-size'));
		const card = page.getByRole('button', { name: titles[2], exact: true });
		await card.focus();
		await page.keyboard.press('Enter');
		await page.getByLabel('Testo', { exact: true }).waitFor();
		assert.equal(await page.getByLabel('Testo', { exact: true }).inputValue(), body);
		assert.deepEqual(individualReads, ['browse-2']);
		const split = await measure(page);
		assert.equal(split.aside.w, 285);
		assert.equal(split.columns, 1);
		assert.ok(split.detail.w > split.aside.w);
		await page.getByLabel('Testo', { exact: true }).fill('Bozza sintetica non salvata');
		page.once('dialog', (d) => d.dismiss());
		await page.getByRole('button', { name: 'Torna alla lista', exact: true }).click();
		assert.equal(await page.getByLabel('Testo', { exact: true }).inputValue(), 'Bozza sintetica non salvata');
		page.once('dialog', (d) => d.accept());
		await page.getByRole('button', { name: 'Torna alla lista', exact: true }).click();
		await page.locator('.bloom-note-grid').waitFor();
		assert.deepEqual(await page.locator('.bloom-list-item').evaluateAll((els) => els.map((e) => e.getAttribute('aria-label'))), expected);
		assert.deepEqual(individualReads, ['browse-2']);
		assert.equal((await app.DB.prepare("SELECT body FROM web_bloom_items WHERE id='browse-2'").first()).body, body);
	} finally {
		await browser?.close();
		await app.close();
	}
});

test('Bloom saved preview and density survive adaptive browsing, reload and explicit mobile detail/new-note modes', async () => {
	const app = await startLocal();
	let browser;
	try {
		await seed(app);
		browser = await launch();
		const page = await browser.newPage({ viewport: { width: 1440, height: 950 }, locale: 'it-IT', colorScheme: 'dark' });
		page.setDefaultTimeout(5000);
		const reads = [];
		let notePosts = 0;
		page.on('request', (req) => {
			const u = new URL(req.url());
			if (u.pathname === '/api/v2/bloom/item' && req.method() === 'GET') reads.push(u.searchParams.get('id'));
			if (u.pathname === '/api/v2/bloom/item' && req.method() === 'POST') notePosts++;
		});
		await page.goto(app.url + '/#bloom');
		await page.getByRole('button', { name: titles[0], exact: true }).waitFor();
		const expected = await page.locator('.bloom-list-item').evaluateAll((els) => els.map((e) => e.getAttribute('aria-label')));
		const view = page.getByText('Personalizza vista', { exact: true });
		await view.click();
		await page.getByLabel(/Densit.*vista/).selectOption('compact');
		await page.getByLabel('Mostra Anteprima nota', { exact: true }).uncheck();
		const receipt = page.waitForResponse(
			(r) => r.url().includes('/api/v2/settings/web-layout?page=bloom') && r.request().method() === 'POST',
		);
		await page.getByRole('button', { name: 'Salva vista', exact: true }).click();
		assert.equal((await receipt).status(), 200);
		await page.getByText('Configurazione salvata.', { exact: true }).waitFor();
		await page.reload();
		const compact = page.locator('.bloom-note-grid[data-web-density=compact]');
		await compact.waitFor();
		await page.getByRole('button', { name: titles[0], exact: true }).waitFor();
		assert.equal(await page.locator('.bloom-list-preview').count(), 0);
		assert.equal(await compact.evaluate((e) => parseFloat(getComputedStyle(e).columnGap)), 6);
		assert.equal(await compact.getAttribute('data-web-columns'), 'auto');
		assert.deepEqual(await page.locator('.bloom-list-item').evaluateAll((els) => els.map((e) => e.getAttribute('aria-label'))), expected);
		assert.deepEqual(reads, []);
		await page.setViewportSize({ width: 393, height: 852 });
		await page.getByRole('button', { name: titles[2], exact: true }).click();
		await page.getByLabel('Testo', { exact: true }).waitFor();
		assert.equal(await page.locator('.bloom-list').isVisible(), false);
		assert.equal(await page.getByLabel('Testo', { exact: true }).inputValue(), body);
		assert.deepEqual(reads, ['browse-2']);
		await page.getByRole('button', { name: 'Torna alla lista', exact: true }).click();
		await compact.waitFor();
		assert.equal(await page.locator('.bloom-detail').count(), 0);
		await page.getByRole('button', { name: 'Nuova nota', exact: true }).click();
		await page.getByRole('heading', { name: 'Nuova nota', exact: true }).waitFor();
		assert.equal(await page.locator('.bloom-list').isVisible(), false);
		await page.getByRole('button', { name: 'Torna alla lista', exact: true }).click();
		await compact.waitFor();
		assert.equal(await page.locator('.bloom-list-preview').count(), 0);
		assert.deepEqual(reads, ['browse-2']);
		assert.equal(notePosts, 0);
		assert.deepEqual(await page.locator('.bloom-list-item').evaluateAll((els) => els.map((e) => e.getAttribute('aria-label'))), expected);
	} finally {
		await browser?.close();
		await app.close();
	}
});
