import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startAuthenticatedStage } from './helpers/authenticated-stage.mjs';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const day = '2026-12-20';
const foodId = '00000000-0000-4000-8000-000000000701';
async function seed(app) {
	await app.DB.prepare(
		'INSERT INTO web_food_diary(id,day,at,name,grams,kcal,protein,carbs,fat,fibre,revision,modified,app) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)',
	)
		.bind(
			foodId,
			day,
			day + 'T12:00:00Z',
			'Piatto sintetico',
			150,
			300,
			25,
			30,
			10,
			5,
			1,
			1,
			JSON.stringify({ nutrientValues: { magnesium: 60, potassium: 150 } }),
		)
		.run();
	await app.DB.prepare('INSERT INTO web_settings VALUES(?,?,?)')
		.bind('nutrition-targets', JSON.stringify({ calories: 3300, protein: 135, carbohydrate: 444, fat: 110 }), 1)
		.run();
}
async function run(fn) {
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
	page.setDefaultTimeout(10000);
	await app.authorize(page);
	await page.goto(app.url + '/?mobileNav=legacy#nutrition');
	await page.getByLabel('Giorno', { exact: true }).fill(day);
	await page.getByText('Piatto sintetico', { exact: true }).waitFor();
	await page.waitForFunction(() =>
		[...document.querySelectorAll('main button')].some((e) => e.textContent === 'Aggiungi voce' && !e.disabled),
	);
}
const geometry = (page) =>
	page.evaluate(() => {
		const box = (e) => {
			const r = e.getBoundingClientRect();
			return { x: r.x, y: r.y, w: r.width, h: r.height, bottom: r.bottom };
		};
		return {
			order: [...document.querySelectorAll('.nutrition-layout h2')].map((e) => e.textContent),
			row: box(document.querySelector('[data-diary-entry]')),
			primaryRail: box(document.querySelector('.nutrition-layout > :first-child')),
			add: box([...document.querySelectorAll('button')].find((e) => e.textContent === 'Aggiungi voce')),
			nav: box(document.querySelector('.navigation')),
			panels: [...document.querySelectorAll('.nutrition-layout .panel')].map((e) => ({
				label: e.querySelector('h2')?.textContent,
				...box(e),
			})),
			overflow: document.documentElement.scrollWidth > innerWidth,
		};
	});
function primaryOrder(g) {
	assert.ok(
		g.order.indexOf('Alimenti') > g.order.indexOf('Diario registrato') && g.order.indexOf('Alimenti') < g.order.indexOf('Micronutrienti'),
		g.order.join('|'),
	);
}

test('Approved separate-card Nutrition: macro and food cards remain distinct with add action visible and all micros accessible', async () => {
	await run(async (app, browser) => {
		const page = await browser.newPage({ viewport: { width: 375, height: 812 }, colorScheme: 'dark', reducedMotion: 'reduce' });
		await load(app, page);
		const g = await geometry(page);
		console.log(JSON.stringify({ width: 375, g }, null, 2));
		primaryOrder(g);
		assert.ok(g.panels.some((p) => p.label === 'Diario registrato'));
		assert.ok(g.panels.some((p) => p.label === 'Alimenti'));
		assert.ok(g.panels.some((p) => p.label === 'Integratori'));
		assert.equal(await page.locator('[data-diary-entry]').evaluate((e) => e.closest('.panel').querySelector('h2').textContent), 'Alimenti');
		assert.equal(
			await page.locator('.nutrition-macros').evaluate((e) => e.closest('.panel').querySelector('h2').textContent),
			'Diario registrato',
		);
		// A's contextual y<=650 hypothesis remains red on B; B deliberately retains card boundaries per user.
		assert.ok(g.row.y < g.nav.y, `first food name begins beyond the first view at ${g.row.y}`);
		assert.ok(g.add.y >= 0 && g.add.bottom < g.nav.y);
		assert.equal(g.overflow, false);
		assert.equal(await page.locator('[data-layout-value]').count(), 5);
		await page.getByText('Tutti i 30 micronutrienti', { exact: true }).click();
		assert.equal(await page.locator('[data-nutrient-row]').count(), 30);
		assert.equal((await app.DB.prepare('SELECT kcal FROM web_food_diary WHERE id=?').bind(foodId).first()).kcal, 300);
	});
});

test('Nutrition primary logging and secondary details all reflow across four widths and two themes', async () => {
	await run(async (app, browser) => {
		for (const width of [320, 375, 1440, 1792])
			for (const colorScheme of ['dark', 'light']) {
				const page = await browser.newPage({ viewport: { width, height: 812 }, colorScheme, reducedMotion: 'reduce' });
				await load(app, page);
				const g = await geometry(page);
				console.log(JSON.stringify({ width, colorScheme, g }, null, 2));
				primaryOrder(g);
				assert.equal(g.overflow, false);
				assert.ok(g.add.y >= 0 && g.add.bottom <= 812);
				if (width < 768) assert.ok(g.add.bottom < g.nav.y);
				assert.equal(await page.locator('[data-layout-value]').count(), 5);
				await page.getByText('Tutti i 30 micronutrienti', { exact: true }).click();
				assert.equal(await page.locator('[data-nutrient-row]').count(), 30);
				assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
				await page.getByText('Confronto con i campioni sincronizzati', { exact: true }).click();
				await page.getByText(/Campioni osservati separatamente/).waitFor();
				await page.close();
			}
	});
});

test('Nutrition actual Chrome 200% zoom preserves all 30 micros and successful real edit', async () => {
	const app = await startAuthenticatedStage();
	let context;
	try {
		await seed(app);
		const profile = await mkdtemp(join(tmpdir(), 'lifeos-nutrition-zoom-'));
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
		primaryOrder(await geometry(page));
		assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
		assert.equal(await page.locator('[data-layout-value]').count(), 5);
		await page.getByText('Tutti i 30 micronutrienti', { exact: true }).click();
		assert.equal(await page.locator('[data-nutrient-row]').count(), 30);
		await page.getByRole('button', { name: 'Modifica quantità', exact: true }).click();
		await page.getByLabel('Quantità', { exact: true }).fill('180');
		await page.getByRole('button', { name: 'Salva quantità', exact: true }).click();
		await page.getByText(/180 g/).waitFor();
		assert.equal((await app.DB.prepare('SELECT grams FROM web_food_diary WHERE id=?').bind(foodId).first()).grams, 180);
		assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
	} finally {
		await context?.close();
		await app.close();
	}
});

async function extraLongEntries(app) {
	for (let i = 1; i <= 4; i++)
		await app.DB.prepare(
			'INSERT INTO web_food_diary(id,day,at,name,grams,kcal,protein,carbs,fat,fibre,revision,modified,app) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)',
		)
			.bind(
				'00000000-0000-4000-8000-00000000071' + i,
				day,
				day + 'T12:00:00Z',
				'Alimento lungo ' + 'senza interruzioni '.repeat(5),
				150,
				300,
				25,
				30,
				10,
				5,
				1,
				1,
				JSON.stringify({ nutrientValues: { magnesium: 60, potassium: 150 } }),
			)
			.run();
}
async function keyboardWalk(page) {
	await page.locator('main h1').focus();
	const visited = [],
		obscured = [],
		rowActions = [];
	for (let i = 0; i < 80; i++) {
		await page.keyboard.press('Tab');
		const item = await page.evaluate(async () => {
			await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
			const e = document.activeElement,
				nav = document.querySelector('.navigation');
			const b = e.getBoundingClientRect(),
				n = nav.getBoundingClientRect();
			const overlap = getComputedStyle(nav).position === 'fixed' && b.y < n.bottom && b.bottom > n.y && b.x < n.right && b.right > n.x;
			const row = e.closest('[data-diary-entry]');
			const rowIndex = row ? [...document.querySelectorAll('[data-diary-entry]')].indexOf(row) : -1;
			const text = e.getAttribute('aria-label') || e.labels?.[0]?.textContent?.trim() || e.textContent?.trim().slice(0, 40) || e.tagName;
			const rowAction = rowIndex >= 0 && e.matches('button');
			const probes = [
				// Midpoints avoid the intentionally rounded corner exclusion.
				[b.left + 2, b.top + b.height / 2],
				[b.right - 2, b.top + b.height / 2],
				[b.left + b.width / 2, b.top + 2],
				[b.left + b.width / 2, b.bottom - 2],
				[b.left + b.width / 2, b.top + b.height / 2],
			];
			const hit = probes.every(([x, y]) => {
				const target = document.elementFromPoint(x, y);
				return target === e || e.contains(target);
			});
			return {
				main: !!e.closest('main'),
				text,
				overlap,
				rowAction,
				rowIndex,
				visible: b.left >= 0 && b.top >= 0 && b.right <= innerWidth && b.bottom <= innerHeight,
				size: [b.width, b.height],
				rect: [b.x, b.y, b.right, b.bottom],
				navTop: n.top,
				hit,
			};
		});
		if (!item.main) break;
		visited.push(item.text);
		if (item.rowAction) rowActions.push(item);
		if (item.overlap) obscured.push(item);
	}
	assert.equal(visited.filter((t) => t === 'Modifica quantità').length, 5);
	assert.equal(visited.filter((t) => t === 'Elimina voce').length, 5);
	assert.ok(visited.includes('Tutti i 30 micronutrienti'));
	assert.ok(visited.includes('Personalizza vista'));
	// Every entry must be independently reachable by sequential Tab traversal;
	// a single repeated label or programmatic focus would not prove this.
	assert.deepEqual(
		rowActions.map((r) => [r.rowIndex, r.text]),
		Array.from({ length: 5 }, (_, i) => [
			[i, 'Modifica quantità'],
			[i, 'Elimina voce'],
		]).flat(),
	);
	for (const text of ['Giorno', 'Aggiungi voce', 'Macro a mano', 'Catalogo alimenti', 'Obiettivi', 'Diario', 'Statistiche'])
		assert.ok(visited.includes(text), `missing keyboard stop: ${text}`);
	console.log('NUTRITION_KEYBOARD_ROW_ACTIONS', JSON.stringify(rowActions));
	assert.deepEqual(
		rowActions.filter((r) => !r.visible || !r.hit || r.size.some((v) => v < 43.9)),
		[],
	);
	assert.deepEqual(obscured, []);
}
for (const mode of ['375', '200%'])
	test(`Nutrition long diary keyboard actions and details remain accessible with global nav at ${mode}`, async () => {
		const app = await startAuthenticatedStage();
		let browser, ctx;
		try {
			await seed(app);
			await extraLongEntries(app);
			let page;
			if (mode === '375') {
				browser = await chromium.launch({ channel: 'chrome', headless: true });
				page = await browser.newPage({ viewport: { width: 375, height: 812 }, reducedMotion: 'reduce' });
			} else {
				const profile = await mkdtemp(join(tmpdir(), 'lifeos-nutrition-long-zoom-'));
				ctx = await chromium.launchPersistentContext(profile, {
					channel: 'chrome',
					headless: true,
					viewport: { width: 1280, height: 940 },
					reducedMotion: 'reduce',
				});
				page = ctx.pages()[0] || (await ctx.newPage());
				await page.goto('chrome://settings/appearance');
				await page.locator('#zoomLevel').selectOption('2');
			}
			await load(app, page);
			if (mode === '200%')
				assert.deepEqual(await page.evaluate(() => ({ w: innerWidth, h: innerHeight, dpr: devicePixelRatio })), { w: 640, h: 470, dpr: 2 });
			assert.equal(await page.locator('[data-diary-entry]').count(), 5);
			assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
			await keyboardWalk(page);
			await page.getByText('Tutti i 30 micronutrienti', { exact: true }).focus();
			await page.keyboard.press('Enter');
			assert.equal(await page.locator('[data-nutrient-row]').count(), 30);
			assert.equal(await page.locator('[data-nutrient-row]').last().isVisible(), true);
			await page.keyboard.press('Space');
			assert.equal(await page.locator('[data-nutrient-row]').last().isVisible(), false);
			const bounds = await page
				.locator('[data-diary-entry]')
				.last()
				.getByRole('button', { name: 'Elimina voce', exact: true })
				.evaluate((e) => {
					e.scrollIntoView({ block: 'end', behavior: 'instant' });
					return { bottom: e.getBoundingClientRect().bottom, nav: document.querySelector('.navigation').getBoundingClientRect().top };
				});
			assert.ok(bounds.bottom <= bounds.nav, JSON.stringify(bounds));
		} finally {
			await ctx?.close();
			await browser?.close();
			await app.close();
		}
	});

test('priority default respects saved hidden items, macro columns and density without changing diary data', async () => {
	await run(async (app, browser) => {
		const page = await browser.newPage({ viewport: { width: 375, height: 812 }, colorScheme: 'dark' });
		await load(app, page);
		const open = async () => {
			await page.getByText('Personalizza vista', { exact: true }).click();
			await page.getByLabel('Densità vista').waitFor();
		};
		await open();
		await page.getByLabel('Mostra Proteine', { exact: true }).uncheck();
		await page.getByLabel('Mostra Apple Salute', { exact: true }).uncheck();
		await page.getByLabel('Colonne Valori del diario').selectOption('2');
		await page.getByLabel('Densità vista').selectOption('compact');
		await Promise.all([
			page.waitForResponse((r) => r.url().includes('/api/v2/settings/web-layout') && r.request().method() === 'POST'),
			page.getByRole('button', { name: 'Salva vista', exact: true }).click(),
		]);
		await page.getByText('Configurazione salvata.', { exact: true }).waitFor();
		await page.getByText('Personalizza vista', { exact: true }).click();
		await page.locator('.nutrition-macros[data-web-columns="2"]').waitFor();
		assert.equal(await page.locator('[data-layout-value="protein"]').count(), 0);
		assert.equal(await page.getByRole('heading', { name: 'Apple Salute', exact: true }).count(), 0);
		assert.equal(await page.locator('.nutrition-layout').getAttribute('data-web-density'), 'compact');
		assert.equal(await page.locator('[data-layout-value]').count(), 4);
		await page.reload();
		await page.getByLabel('Giorno', { exact: true }).fill(day);
		await page.getByText('Piatto sintetico', { exact: true }).waitFor();
		await page.locator('.nutrition-macros[data-web-columns="2"]').waitFor();
		assert.equal(await page.locator('[data-layout-value="protein"]').count(), 0);
		assert.equal(await page.getByRole('heading', { name: 'Apple Salute', exact: true }).count(), 0);
		assert.equal(await page.locator('.nutrition-layout').getAttribute('data-web-density'), 'compact');
		assert.equal((await app.DB.prepare('SELECT kcal FROM web_food_diary WHERE id=?').bind(foodId).first()).kcal, 300);
		assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
	});
});

test('desktop secondary nutrient rail starts alongside daily diary even with a long list', async () => {
	await run(async (app, browser) => {
		await extraLongEntries(app);
		for (const width of [1440, 1792]) {
			const page = await browser.newPage({ viewport: { width, height: 900 }, colorScheme: 'dark' });
			await load(app, page);
			const g = await geometry(page);
			const primary = g.panels.find((p) => p.label === 'Diario registrato'),
				micro = g.panels.find((p) => p.label === 'Micronutrienti');
			assert.equal(await page.locator('[data-diary-entry]').count(), 5);
			assert.equal(micro.y, primary.y);
			assert.ok(micro.x >= primary.x + primary.w);
			assert.ok(g.primaryRail.h > micro.h);
			assert.equal(g.overflow, false);
			console.log(JSON.stringify({ width, longPrimary: g.primaryRail, macroCard: primary, secondary: micro }));
			await page.getByText('Tutti i 30 micronutrienti', { exact: true }).click();
			assert.equal(await page.locator('[data-nutrient-row]').count(), 30);
			assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
			await page.close();
		}
	});
});

test('Default Nutrition prioritizes calories and fits the mode row only when labels have room', async () => {
 await run(async (app, browser) => {
  for (const width of [320, 375, 1440]) {
   const page = await browser.newPage({ viewport: { width, height: 900 }, reducedMotion: 'reduce' });
   await load(app, page);
   const g = await page.evaluate(() => {
    const rect = e => {const r=e.getBoundingClientRect();return {w:r.width,h:r.height,y:r.y,x:r.x,scroll:e.scrollWidth>e.clientWidth};};
    const tabs=[...document.querySelectorAll('.segmented-actions button')].map(rect);
    const group=rect(document.querySelector('.nutrition-macros--balanced'));
    const metrics=[...document.querySelectorAll('.nutrition-macros--balanced .nutrition-metric')].map(rect);
    return {tabs,group,metrics,firstFood:rect(document.querySelector('[data-diary-entry]')),overflow:document.documentElement.scrollWidth>innerWidth};
   });
   assert.equal(g.overflow,false);
   assert.equal(g.tabs.length,4);
   assert.ok(g.tabs.every(t=>t.h>=44&&t.w>=44&&!t.scroll));
   assert.equal(g.metrics.length,5);
   assert.ok(g.metrics.every(m=>!m.scroll));
   if(width===375) assert.equal(new Set(g.tabs.map(t=>t.y)).size,1,'labels fit on one mode row');
   if(width===320) assert.equal(new Set(g.tabs.map(t=>t.y)).size,2,'tight screen retains two clear rows');
   if(width<768){assert.ok(Math.abs(g.group.w-g.metrics[0].w)<1,'calories use full priority row');assert.ok(g.firstFood.y<650,'first food is visible without excessive controls');}
   else assert.ok(g.metrics[0].w>g.metrics[1].w*1.25,'calories have a wider track');
   await page.close();
  }
 });
});
