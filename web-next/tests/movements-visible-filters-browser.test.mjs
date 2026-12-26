import { togglePrivacy } from './helpers/navigation.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startAuthenticatedStage } from './helpers/authenticated-stage.mjs';
import { romeDay } from '../../backend/common/civil-date.mjs';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const exact = (name) => ({ name, exact: true });
async function seed(app) {
	const month = romeDay().slice(0, 7);
	await app.DB.batch([
		app.DB.prepare(
			"INSERT INTO movements(source_row,category,amount,actual_date,account,status,movement_type,description) VALUES(500,'Benzina',-42.37,?,'Trade Republic','Eseguito','Spesa','Synthetic fuel fixture')",
		).bind(month + '-01'),
		app.DB.prepare("INSERT INTO finance_movement_category_v2 VALUES('synthetic',500,'fuel','Benzina','manual',1)"),
	]);
}
async function fixture(fn) {
	const app = await startAuthenticatedStage();
	let browser;
	try {
		await seed(app);
		browser = await chromium.launch({ channel: 'chrome', headless: true });
		await fn(app, browser);
	} finally {
		await browser?.close();
		await app.close();
	}
}
async function load(app, page) {
	page.setDefaultTimeout(7500);
	await app.authorize(page);
	await page.goto(app.url + '/?mobileNav=legacy#movements');
	await page.getByText('Synthetic fuel fixture', { exact: true }).waitFor();
	await page.waitForFunction(() =>
		[...document.querySelectorAll('main button')].some((e) => e.textContent === 'Nuovo movimento' && !e.disabled),
	);
}
const row = (page) => page.locator('.movement-list li').filter({ hasText: 'Synthetic fuel fixture' });
async function visibleFilters(page) {
	for (const name of ['Mese', 'Cerca movimento', 'Tipo movimento', 'Categoria'])
		assert.ok(await page.getByLabel(name, { exact: true }).isVisible(), name);
	assert.equal(await page.getByRole('button', { name: /Altri filtri/ }).count(), 0);
}
async function geometry(page) {
	return row(page).evaluate((e) => {
		const r = e.getBoundingClientRect(),
			nav = document.querySelector('.navigation').getBoundingClientRect();
		return { top: r.top, bottom: r.bottom, width: r.width, nav: nav.top, overflow: document.documentElement.scrollWidth > innerWidth };
	});
}

test('all four filters remain visible and layout gives complete row at 375 without hiding filters', async () => {
	await fixture(async (app, browser) => {
		const page = await browser.newPage({ viewport: { width: 375, height: 812 }, colorScheme: 'dark' });
		await load(app, page);
		await visibleFilters(page);
		const m = await geometry(page);
		console.log('375 default', m);
		assert.equal(m.overflow, false);
		assert.ok(m.bottom <= m.nav, `row bottom ${m.bottom} beyond navigation ${m.nav}`);
		assert.ok(m.top <= 420, `proposed y420: got ${m.top}`);
	});
});

test('visible filters preserve whole-month search and clear; all actions remain and keyboard editor/cancel returns to row', async () => {
	await fixture(async (app, browser) => {
		const page = await browser.newPage({ viewport: { width: 375, height: 812 } });
		await load(app, page);
		await visibleFilters(page);
		const type = page.getByLabel('Tipo movimento', { exact: true }),
			cat = page.getByLabel('Categoria', { exact: true }),
			search = page.getByLabel('Cerca movimento', { exact: true });
		await type.selectOption('Spesa');
		await cat.selectOption('fuel');
		await Promise.all([
			page.waitForResponse(
				(r) =>
					new URL(r.url()).pathname === '/api/v2/finance/movements' && new URL(r.url()).searchParams.get('q') === 'Synthetic fuel fixture',
			),
			search.fill('Synthetic fuel fixture'),
		]);
		await row(page).waitFor();
		await page.waitForFunction(() =>
			[...document.querySelectorAll('.movement-list li')]
				.find((e) => e.textContent.includes('Synthetic fuel fixture'))
				?.querySelector('button:not([disabled])'),
		);
		await visibleFilters(page);
		assert.equal(await type.inputValue(), 'Spesa');
		assert.equal(await cat.inputValue(), 'fuel');
		assert.equal(await search.inputValue(), 'Synthetic fuel fixture');
		for (const name of ['Cambia categoria', 'Modifica movimento', 'Cambia destinazione'])
			assert.ok(await row(page).getByRole('button', exact(name)).isEnabled(), name);
		const edit = row(page).getByRole('button', exact('Modifica movimento'));
		await edit.focus();
		await page.keyboard.press('Enter');
		await page.getByRole('heading', exact('Modifica movimento')).waitFor();
		assert.equal(await page.evaluate(() => document.activeElement?.textContent), 'Modifica movimento');
		await page.getByRole('button', exact('Annulla')).click();
		assert.equal(await edit.evaluate((e) => e === document.activeElement), true);
		assert.equal(await search.inputValue(), 'Synthetic fuel fixture');
		assert.equal(await cat.inputValue(), 'fuel');
		assert.equal(await type.inputValue(), 'Spesa');
		await type.selectOption('');
		await cat.selectOption('');
		await Promise.all([
			page.waitForResponse(
				(r) =>
					new URL(r.url()).pathname === '/api/v2/finance/movements' &&
					!new URL(r.url()).searchParams.has('q') &&
					!new URL(r.url()).searchParams.has('type') &&
					!new URL(r.url()).searchParams.has('categoryId'),
			),
			search.fill(''),
		]);
		await row(page).waitFor();
		await visibleFilters(page);
		assert.equal(await search.inputValue(), '');
		assert.equal(await type.inputValue(), '');
		assert.equal(await cat.inputValue(), '');
	});
});

test('visible filter structure reflows at all widths and themes including privacy and long labels', async () => {
	await fixture(async (app, browser) => {
		for (const width of [320, 375, 1440, 1792])
			for (const colorScheme of ['dark', 'light']) {
				const page = await browser.newPage({ viewport: { width, height: width < 768 ? 812 : 900 }, colorScheme });
				await load(app, page);
				await visibleFilters(page);
				const m = await geometry(page);
				console.log(width, colorScheme, m);
				assert.equal(m.overflow, false);
				for (const action of ['Cambia categoria', 'Modifica movimento', 'Cambia destinazione'])
					assert.ok(await row(page).getByRole('button', exact(action)).isVisible());
				await togglePrivacy(page);
				assert.ok(!(await row(page).innerText()).includes('42,37'));
				await page.getByRole('button', exact('Riclassifica spese')).click();
				await page
					.getByText('Seleziona le spese della pagina corrente. Nessun importo, data o conto viene modificato.', { exact: true })
					.waitFor();
				assert.ok(
					!(
						await page
							.locator('.nutrition-stack')
							.filter({ has: page.getByLabel('Categoria destinazione multipla', { exact: true }) })
							.innerText()
					).includes('42,37'),
				);
				await page.close();
			}
		const name = 'Categoria' + 'X'.repeat(46);
		await app.DB.prepare("UPDATE finance_categories_v2 SET name=?,normalized_name=? WHERE account_id='synthetic' AND id='fuel'")
			.bind(name, name.toLowerCase())
			.run();
		const page = await browser.newPage({ viewport: { width: 320, height: 812 } });
		await load(app, page);
		await page.getByLabel('Categoria', { exact: true }).selectOption('fuel');
		await row(page).waitFor();
		await visibleFilters(page);
		assert.match(await page.getByLabel('Categoria', { exact: true }).locator('option:checked').innerText(), new RegExp(name));
		assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
	});
});

test('visible structure at true Chrome 200% zoom has accessible filters and visible keyboard editor focus', async () => {
	const app = await startAuthenticatedStage();
	let context;
	try {
		await seed(app);
		const profile = await mkdtemp(join(tmpdir(), 'lifeos-movements-zoom-'));
		context = await chromium.launchPersistentContext(profile, {
			channel: 'chrome',
			headless: true,
			viewport: { width: 1280, height: 900 },
			colorScheme: 'dark',
		});
		const page = context.pages()[0] || (await context.newPage());
		await page.goto('chrome://settings/appearance');
		await page.locator('#zoomLevel').selectOption('2');
		await load(app, page);
		assert.deepEqual(await page.evaluate(() => ({ w: innerWidth, h: innerHeight, dpr: devicePixelRatio })), { w: 640, h: 450, dpr: 2 });
		await visibleFilters(page);
		assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
		const edit = row(page).getByRole('button', exact('Modifica movimento'));
		await edit.focus();
		await page.keyboard.press('Enter');
		await page.getByRole('heading', exact('Modifica movimento')).waitFor();
		assert.equal(await page.evaluate(() => document.activeElement?.textContent), 'Modifica movimento');
		await page.getByRole('button', exact('Annulla')).click();
		assert.equal(await edit.evaluate((e) => e === document.activeElement), true);
		assert.equal(
			await edit.evaluate((e) => {
				const r = e.getBoundingClientRect(),
					nav = document.querySelector('.navigation').getBoundingClientRect();
				return r.top >= 0 && r.bottom <= nav.top;
			}),
			true,
			'return focus not obscured by floating navigation',
		);
	} finally {
		await context?.close();
		await app.close();
	}
});

test('bulk stays one deliberate entry within register and selects only current 50-row page', async () => {
	await fixture(async (app, browser) => {
		await app.DB.prepare(
			"WITH RECURSIVE seq(n) AS (SELECT 2 UNION ALL SELECT n+1 FROM seq WHERE n<62) INSERT INTO movements(source_row,category,amount,actual_date,account,status,movement_type,description) SELECT n,'Benzina',-3,?,'Trade Republic','Eseguito','Spesa','Bulk fixture '||n FROM seq",
		)
			.bind(romeDay().slice(0, 7) + '-10')
			.run();
		const page = await browser.newPage({ viewport: { width: 375, height: 812 } });
		page.setDefaultTimeout(7500);
		await app.authorize(page);
		await page.goto(app.url + '/?mobileNav=legacy#movements');
		const button = page.getByRole('button', exact('Riclassifica spese'));
		await button.click();
		const bulk = page.getByRole('region', exact('Riclassificazione multipla'));
		assert.equal(await bulk.getByRole('checkbox').count(), 50);
		assert.equal(await bulk.getByLabel('Seleziona movimento Synthetic fuel fixture', { exact: true }).count(), 0);
		await button.click();
		await page.getByRole('button', exact('Successivo')).click();
		await row(page).waitFor();
		await button.click();
		await bulk.getByLabel('Seleziona movimento Synthetic fuel fixture', { exact: true }).check();
		assert.equal(await bulk.getByRole('checkbox').count(), 12);
		await bulk.getByLabel('Categoria destinazione multipla', { exact: true }).selectOption('service');
		await bulk.getByRole('button', exact('Verifica 1 spese')).click();
		assert.equal((await app.DB.prepare('SELECT category FROM movements WHERE source_row=500').first()).category, 'Benzina');
		await bulk.getByRole('button', exact('Conferma riclassificazione')).click();
		await page.getByText('Modifica salvata.', { exact: true }).waitFor();
		assert.deepEqual(await app.DB.prepare('SELECT category,amount FROM movements WHERE source_row=500').first(), {
			category: 'Manutenzione',
			amount: -42.37,
		});
		assert.equal(
			(await app.DB.prepare("SELECT count(*) n FROM movements WHERE description LIKE 'Bulk fixture %' AND category!='Benzina'").first()).n,
			0,
		);
	});
});
