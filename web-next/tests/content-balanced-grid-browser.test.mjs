import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright';
import { startAuthenticatedStage } from './helpers/authenticated-stage.mjs';

const day = '2026-10-15',
	widths = [320, 360, 370, 371, 372, 375, 393, 414, 430, 475, 476, 477, 767, 768, 769, 949, 950, 951, 1024, 1440, 1920];
const exact = (name) => ({ name, exact: true });
async function setup() {
	const app = await startAuthenticatedStage();
	await app.DB.batch([
		app.DB.prepare(
			'INSERT INTO web_food_diary(id,day,at,name,grams,kcal,protein,carbs,fat,fibre,revision,modified,app) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)',
		).bind(
			'00000000-0000-4000-8000-000000000701',
			day,
			day + 'T12:00:00Z',
			'Piatto sintetico con ingredienti e preparazioni lunghe',
			450,
			2345.67,
			137.8,
			444.9,
			84.6,
			26.8,
			1,
			1,
			JSON.stringify({ nutrientValues: { magnesium: 60, potassium: 150 } }),
		),
		app.DB.prepare('INSERT INTO web_settings VALUES(?,?,?)').bind(
			'nutrition-targets',
			JSON.stringify({ calories: 3300, protein: 135, carbohydrate: 444, fat: 110 }),
			1,
		),
		app.DB.prepare(
			"INSERT INTO web_health_samples(uuid,type,start,end,day,value,unit) VALUES('00000000-0000-4000-8000-000000000022','HKQuantityTypeIdentifierBodyMass',?,?,?,?, 'kg')",
		).bind(day + 'T10:00:00Z', day + 'T10:00:00Z', day, 80.25),
	]);
	const browser =
		process.env.LIFEOS_GRID_BROWSER === 'webkit'
			? await webkit.launch({ headless: true })
			: await chromium.launch({ channel: 'chrome', headless: true });
	const page = await browser.newPage({ viewport: { width: 375, height: 900 }, reducedMotion: 'reduce' });
	await app.authorize(page);
	page.setDefaultTimeout(7500);
	await page.clock.setFixedTime(new Date(day + 'T12:00:00Z'));
	return {
		app,
		browser,
		page,
		close: async () => {
			await browser.close();
			await app.close();
		},
	};
}
async function resize(page, width) {
	await page.setViewportSize({ width, height: 900 });
	await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
}
const macroGeometry = (page) =>
	page.locator('.nutrition-macros').evaluate((e) => {
		const rect = e.getBoundingClientRect(),
			panel = e.closest('.panel').getBoundingClientRect(),
			shell = document.querySelector('main').getBoundingClientRect(),
			css = getComputedStyle(e);
		const rows = [];
		const children = [...e.children].map((c) => {
			const b = c.getBoundingClientRect(),
				r = c.querySelector('strong').getBoundingClientRect(),
				num = c.querySelector('.odometer').getBoundingClientRect();
			const m = {
				key: c.dataset.layoutValue,
				x: b.x,
				y: b.y,
				w: b.width,
				right: b.right,
				h: b.height,
				scroll: c.scrollWidth - c.clientWidth,
				valueOverflow: Math.max(num.right - r.right, r.right - b.right),
				valueSize: parseFloat(getComputedStyle(c.querySelector('strong')).fontSize),
			};
			let row = rows.find((row) => Math.abs(row.y - m.y) < 1);
			if (!row) {
				row = { y: m.y, items: [] };
				rows.push(row);
			}
			row.items.push(m);
			return m;
		});
		return {
			width: rect.width,
			x: rect.x,
			right: rect.right,
			panelWidth: panel.width,
			mainWidth: shell.width,
			gap: parseFloat(css.columnGap),
			rows,
			children,
			overflow: document.documentElement.scrollWidth - innerWidth,
			display: css.display,
			columns: e.dataset.webColumns,
		};
	});
test(
	'Default Nutrition macro allocation balances rows within the actual panel and preserves custom reload',
	{ timeout: 60000 },
	async () => {
		const h = await setup(),
			{ app, page } = h;
		try {
			await page.goto(app.url + '/#nutrition?day=' + day);
			await page.getByText('Piatto sintetico con ingredienti e preparazioni lunghe', { exact: true }).waitFor();
			const defaultOrder = ['calories', 'protein', 'carbohydrate', 'fat', 'fibre'],
				failures = [],
				records = [];
			for (const width of widths) {
				await resize(page, width);
				const m = await macroGeometry(page),
					min = width <= 950 ? 95 : 108,
					fit = Math.min(5, Math.max(1, Math.floor((m.width + m.gap + 0.001) / (min + m.gap))));
				// The primary calorie value has its own hierarchy. At a narrow
				// actual panel it leads a full-width row; a wide panel gives it a
				// 1.45-share track. Medium panels still use balanced flex rows.
				const narrow = m.width <= 460,
					wide = m.width >= 580;
				const expected = narrow ? [1, 2, 2] : wide || fit === 5 ? [5] : fit === 2 ? [1, 2, 2] : [3, 2];
				const actual = m.rows.map((r) => r.items.length);
				const coverage = m.rows.map((r) => Math.max(...r.items.map((i) => i.right)) - Math.min(...r.items.map((i) => i.x)));
				if (
					JSON.stringify(actual) !== JSON.stringify(expected) ||
					coverage.some((w) => Math.abs(w - m.width) > 1) ||
					m.children.some((x) => x.scroll > 1 || x.valueOverflow > 1) ||
					m.overflow > 1
				)
					failures.push({ width, main: m.mainWidth, macro: m.width, fit, expected, actual, coverage, overflow: m.overflow });
				assert.deepEqual(
					m.children.map((x) => x.key),
					defaultOrder,
				);
				const [calories, ...secondary] = m.children;
				assert.ok(
					secondary.every((x) => calories.valueSize > x.valueSize),
					'calorie amount remains visually primary',
				);
				for (const row of m.rows) {
					const peers = row.items.filter((x) => !wide || x.key !== 'calories');
					assert.ok(
						peers.every((x) => Math.abs(x.w - peers[0].w) <= 1),
						'peer tracks remain balanced',
					);
				}
				if (narrow) assert.ok(Math.abs(calories.w - m.width) <= 1, 'calories gets the full first row');
				if (wide) assert.ok(Math.abs(calories.w - secondary[0].w * 1.45) <= 1, 'wide calorie track has 1.45 share');
				records.push({ width, main: m.mainWidth, macro: m.width, fit, actual, coverage });
			}
			console.log('MACRO_DEFAULT', JSON.stringify(records));
			// Full micronutrients disclosure must not alter rail widths or primary macro order.
			for (const width of [320, 375, 768, 949, 950, 951, 1024, 1440, 1920]) {
				await resize(page, width);
				const before = await macroGeometry(page);
				await page.getByText('Tutti i 30 micronutrienti', { exact: true }).click();
				assert.equal(await page.locator('[data-nutrient-row]').count(), 30);
				assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
				const opened = await macroGeometry(page);
				assert.equal(opened.width, before.width);
				assert.deepEqual(
					opened.children.map((x) => x.key),
					defaultOrder,
				);
				await page.getByText('Tutti i 30 micronutrienti', { exact: true }).click();
				assert.equal((await macroGeometry(page)).width, before.width);
			}
			// Existing explicit custom group gets its exact stored order, column limit, and hiding after reload on both sides.
			await resize(page, 320);
			await page.getByText('Personalizza vista', { exact: true }).click();
			await page.getByLabel('Colonne Valori del diario').selectOption('2');
			await page.getByRole('button', exact('Sposta su Proteine')).click();
			await page.getByLabel('Mostra Fibre', { exact: true }).uncheck();
			await page.getByLabel('Colonne Zone della pagina').selectOption('1');
			const save = page.waitForResponse((r) => r.url().includes('/api/v2/settings/web-layout') && r.request().method() === 'POST');
			await page.getByRole('button', exact('Salva vista')).click();
			assert.equal((await save).status(), 200);
			await page.getByText('Configurazione salvata.', { exact: true }).waitFor();
			await page.getByText('Personalizza vista', { exact: true }).click();
			const customOrder = ['protein', 'calories', 'carbohydrate', 'fat'];
			const custom = [];
			for (const width of [320, 371, 375, 767, 768, 769, 949, 950, 951, 1440, 1920, 320]) {
				await resize(page, width);
				await page.reload();
				await page.locator('.nutrition-macros[data-web-columns="2"]').waitFor();
				const m = await macroGeometry(page);
				assert.deepEqual(
					m.children.map((x) => x.key),
					customOrder,
				);
				assert.equal(m.columns, '2');
				assert.ok(m.rows.every((r) => r.items.length <= 2));
				assert.equal(m.overflow, 0);
				custom.push({ width, main: m.mainWidth, macro: m.width, rows: m.rows.map((r) => r.items.map((i) => ({ key: i.key, w: i.w }))) });
			}
			console.log('MACRO_CUSTOM', JSON.stringify(custom));
			// Auto columns alone do not turn a deliberately hidden/reordered group into a default group.
			await page.getByText('Personalizza vista', { exact: true }).click();
			await page.getByLabel('Colonne Valori del diario').selectOption('auto');
			const saveAuto = page.waitForResponse((r) => r.url().includes('/api/v2/settings/web-layout') && r.request().method() === 'POST');
			await page.getByRole('button', exact('Salva vista')).click();
			assert.equal((await saveAuto).status(), 200);
			await page.getByText('Configurazione salvata.', { exact: true }).waitFor();
			await page.getByText('Personalizza vista', { exact: true }).click();
			for (const width of [320, 1920]) {
				await resize(page, width);
				await page.reload();
				await page.locator('.nutrition-macros[data-web-columns="auto"] [data-layout-value="protein"]').first().waitFor();
				await page.locator('.nutrition-macros [data-layout-value="fibre"]').waitFor({ state: 'detached' });
				const m = await macroGeometry(page);
				assert.deepEqual(
					m.children.map((x) => x.key),
					customOrder,
				);
				assert.equal(m.display, 'grid');
				assert.equal(m.overflow, 0);
			}
			assert.deepEqual(failures, []);
		} finally {
			await h.close();
		}
	},
);
test(
	'Health and Nutrition period controls remain left anchored, usable and contained at real content widths',
	{ timeout: 45000 },
	async () => {
		const h = await setup(),
			{ app, page } = h;
		try {
			const failures = [],
				records = [];
			for (const kind of ['stats', 'nutrition']) {
				await page.goto(app.url + '/#' + kind);
				await page.getByLabel('Giorno', { exact: true }).fill(day);
				if (kind === 'nutrition') await page.getByRole('button', exact('Statistiche')).click();
				const group = page.getByRole('group', { name: kind === 'stats' ? 'Periodo salute' : 'Periodo', exact: true });
				await group.waitFor();
				const indicator = page.getByLabel('Indicatore', { exact: true });
				const expected = kind === 'stats' ? 7 : 35;
				await page.waitForFunction((expected) => document.querySelector('select[id$="-indicator"]')?.options.length === expected, expected);
				for (const width of [...widths, 421, 422, 423, 427, 428, 429, 485, 486, 487, 499, 500, 501, 502, 503, 504, 508, 509, 510].sort(
					(a, b) => a - b,
				)) {
					await resize(page, width);
					const m = await group.evaluate((e) => {
						const b = (x) => {
							const r = x.getBoundingClientRect();
							return { x: r.x, y: r.y, w: r.width, h: r.height, right: r.right, bottom: r.bottom };
						};
						const p = e.parentElement,
							s = p.querySelector('select'),
							sc = s.parentElement,
							buttons = [...e.querySelectorAll('button')].map((x) => ({ ...b(x), scroll: x.scrollWidth - x.clientWidth }));
						return {
							parent: b(p),
							available:
								p.parentElement.clientWidth -
								parseFloat(getComputedStyle(p.parentElement).paddingLeft) -
								parseFloat(getComputedStyle(p.parentElement).paddingRight),
							group: b(e),
							indicator: b(s),
							indicatorContainer: b(sc),
							buttons,
							overflow: document.documentElement.scrollWidth - innerWidth,
						};
					});
					const wrapped = m.indicatorContainer.y >= m.group.bottom - 1;
					const gaps = m.buttons.slice(1).map((b, i) => b.x - m.buttons[i].right);
					if (
						Math.abs(m.parent.x - m.group.x) > 1 ||
						m.buttons.length !== 4 ||
						m.buttons.some((b) => b.w < 43.9 || b.h < 43.9 || b.scroll > 1 || b.right > m.group.right + 1) ||
						gaps.some((g) => g < 5.9) ||
						m.indicator.right > m.parent.right + 1 ||
						m.indicator.h < 43.9 ||
						m.overflow > 1 ||
						(wrapped && (Math.abs(m.indicator.w - m.parent.w) > 1 || Math.abs(m.available - m.parent.w) > 1)) ||
						(!wrapped && Math.abs(m.group.bottom - m.indicator.bottom) > 1)
					)
						failures.push({ kind, width, wrapped, ...m });
					records.push({
						kind,
						width,
						parent: m.parent.w,
						left: m.group.x - m.parent.x,
						group: m.group.w,
						indicator: m.indicator.w,
						wrapped,
						gaps,
					});
				}
				await indicator.selectOption(kind === 'stats' ? 'steps' : 'magnesium');
				assert.equal(await indicator.inputValue(), kind === 'stats' ? 'steps' : 'magnesium');
			}
			console.log('PERIOD_GEOMETRY', JSON.stringify(records));
			assert.deepEqual(failures, []);
		} finally {
			await h.close();
		}
	},
);
