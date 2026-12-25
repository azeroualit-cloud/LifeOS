import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium, webkit, devices } from 'playwright';
import { startAuthenticatedStage } from './helpers/authenticated-stage.mjs';

const routes = [
	['dashboard', 'Dashboard'],
	['calendar', 'Calendario'],
	['activities', 'Attività'],
	['nutrition', 'Nutrizione'],
	['overview', 'Patrimonio e flussi'],
	['bloom', 'Bloom'],
	['stats', 'Salute e statistiche'],
	['movements', 'Movimenti'],
	['budget', 'Budget'],
	['plans', 'Piani'],
	['analysis', 'Analisi'],
	['catalog', 'Categorie'],
	['alerts', 'Avvisi'],
	['guide', 'Guida'],
];
const widths = [320, 393, 767, 768, 769, 1024, 1440, 1920];
async function measure(page, selector = '.page-header') {
	return page.locator(selector).evaluate((root) => {
		const rect = (e) => {
			const r = e.getBoundingClientRect();
			return { x: r.x, y: r.y, w: r.width, h: r.height, right: r.right, bottom: r.bottom };
		};
		const overlap = (a, b) =>
			Math.max(0, Math.min(a.right, b.right) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.y, b.y));
		const intrinsic = (e) => {
			if (!['month', 'date'].includes(e.getAttribute('type'))) return null;
			const c = e.cloneNode(true);
			c.style.cssText = 'position:absolute;visibility:hidden;inline-size:max-content;max-inline-size:none;min-inline-size:auto;';
			document.body.append(c);
			const w = rect(c).w;
			c.remove();
			return w;
		};
		const actual = [...root.querySelectorAll('input:not([type=checkbox]),select,button')].filter(
			(e) => e.getBoundingClientRect().width > 0 && e.getBoundingClientRect().height > 0,
		);
		const control = actual.map((e) => ({
			label:
				e.getAttribute('aria-label') ||
				(e.getAttribute('type') === 'date'
					? 'date'
					: e.getAttribute('type') === 'month'
						? 'month'
						: e.tagName === 'SELECT'
							? 'select'
							: e.textContent.trim()),
			kind: e.tagName === 'BUTTON' ? 'button' : 'field',
			...rect(e),
			intrinsic: intrinsic(e),
			scroll: e.scrollWidth,
			client: e.clientWidth,
			padding: getComputedStyle(e).padding,
		}));
		const bounds = rect(root),
			title = root.querySelector('h1'),
			titleBox = title ? rect(title.parentElement) : null;
		const pairs = control.flatMap((a, i) =>
			control.slice(i + 1).map((b) => ({
				a: a.label,
				b: b.label,
				overlap: overlap(a, b),
				sameRow: Math.min(a.bottom, b.bottom) - Math.max(a.y, b.y) > Math.min(a.h, b.h) / 2,
				delta: Math.abs(a.bottom - b.bottom),
			})),
		);
		return {
			viewport: innerWidth,
			bounds,
			controls: control,
			overlap: pairs.filter((p) => p.overlap > 0.5),
			misaligned: pairs.filter((p) => p.sameRow && p.delta > 0.5),
			overflow: control.filter(
				(b) => b.right > bounds.right + 0.5 || b.x < bounds.x - 0.5 || b.scroll > b.client + 1 || b.w < 43.5 || b.h < 43.5,
			),
			titleOverlap: titleBox ? control.some((b) => overlap(titleBox, b) > 0.5) : false,
			intrinsicDeficits: control.filter((b) => b.intrinsic && b.w + 0.5 < Math.min(b.intrinsic, bounds.w)),
			rootOverflow: document.documentElement.scrollWidth - innerWidth,
		};
	});
}
for (const [name, engine] of [
	['WebKit', webkit],
	['Chromium', chromium],
])
	test(name + ' actual page header and primary filter geometry', async (t) => {
		const app = await startAuthenticatedStage();
		let browser;
		try {
			browser = await engine.launch(name === 'Chromium' ? { channel: 'chrome', headless: true } : { headless: true });
			const page = await browser.newPage({
				...devices['iPhone 15 Pro'],
				viewport: { width: 393, height: 852 },
				locale: 'it-IT',
				timezoneId: 'Europe/Rome',
				reducedMotion: 'reduce',
			});
			page.setDefaultTimeout(7500);
			await app.authorize(page);
			const records = [];
			for (const [route, title] of routes) {
				await page.goto(app.url + '/#' + route);
				await page.getByRole('heading', { name: title, exact: true, level: 1 }).waitFor();
				if (route === 'analysis' || route === 'movements') await page.locator('#finance-category-filter').waitFor();
				// Use a long Italian month/date while retaining actual native controls.
				const month = page.locator('.page-header input[type=month]');
				if (await month.count()) {
					await month.fill('2026-09');
					await page.waitForFunction(() => document.querySelector('.page-header input[type=month]')?.value === '2026-09');
				}
				const date = page.locator('.page-header input[type=date]');
				if (await date.count()) {
					await date.fill('2026-09-30');
					await page.waitForFunction(() => document.querySelector('.page-header input[type=date]')?.value === '2026-09-30');
				}
				for (const width of widths) {
					await page.setViewportSize({ width, height: 900 });
					await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
					records.push({ route, width, kind: 'header', ...(await measure(page)) });
					if (route === 'analysis' || route === 'movements') {
						const grid = route === 'analysis' ? '.filter-grid' : 'section[aria-label=Filtri]';
						if (await page.locator(grid).count()) records.push({ route, width, kind: 'filter', ...(await measure(page, grid)) });
					}
					if (route === 'stats') records.push({ route, width, kind: 'period', ...(await measure(page, '.period-filter')) });
				}
				if (['calendar', 'overview', 'budget', 'plans', 'alerts'].includes(route)) {
					await page.setViewportSize({ width: 393, height: 852 });
					const row = page.locator('.page-header > .actions');
					const nominal = await measure(page, '.page-header > .actions');
					const first = nominal.controls.find((c) => c.kind === 'field'),
						refresh = nominal.controls.find((c) => c.label === 'Aggiorna');
					const gap = await row.evaluate((el) => parseFloat(getComputedStyle(el).columnGap));
					const threshold = Math.ceil(first.intrinsic + refresh.w + gap);
					for (const offset of [-1, 0, 1]) {
						const target = threshold + offset;
						await row.evaluate((el, w) => (el.style.inlineSize = w + 'px'), target);
						const r = await measure(page, '.page-header > .actions');
						const field = r.controls.find((c) => c.kind === 'field'),
							button = r.controls.find((c) => c.label === 'Aggiorna');
						const wrapped = button.y >= field.bottom - 0.5;
						assert.equal(wrapped, offset === -1, 'native field/first action threshold');
						assert.equal(r.overlap.length, 0);
						assert.equal(r.misaligned.length, 0);
						assert.equal(r.overflow.length, 0);
						assert.equal(r.intrinsicDeficits.length, 0);
						console.log(
							'HEADER_SHARED_THRESHOLD',
							name,
							route,
							JSON.stringify({ target, threshold, wrapped, fieldW: field.w, refreshW: button.w }),
						);
					}
					await row.evaluate((el) => el.style.removeProperty('inline-size'));
				}
				if (route === 'nutrition') {
					await page.getByRole('button', { name: 'Statistiche', exact: true }).click();
					await page.getByRole('heading', { name: 'Statistiche del diario', exact: true }).waitFor();
					for (const width of widths) {
						await page.setViewportSize({ width, height: 900 });
						records.push({ route, width, kind: 'period', ...(await measure(page, '.period-filter')) });
					}
				}
			}
			assert.equal(records.filter((r) => r.kind === 'header').length, routes.length * widths.length);
			assert.equal(records.filter((r) => r.kind !== 'header').length, 4 * widths.length);
			console.log('HEADER_ALL_COUNT', name, records.length);
			await t.test('all header rows and body filter controls align and stay contained', () => {
				const failed = records.filter(
					(r) =>
						r.overlap.length ||
						r.misaligned.length ||
						r.overflow.length ||
						r.titleOverlap ||
						r.rootOverflow > 0.5 ||
						(r.kind === 'header' && r.intrinsicDeficits.length),
				);
				assert.deepEqual(
					failed.map(({ route, width, kind, misaligned, overlap, overflow, titleOverlap, rootOverflow, intrinsicDeficits }) => ({
						route,
						width,
						kind,
						misaligned,
						overlap,
						overflow,
						titleOverlap,
						rootOverflow,
						intrinsicDeficits,
					})),
					[],
				);
			});
			await t.test('body filters preserve actual native date and month intrinsic capacity', () => {
				// Separate strict diagnostic: a contained outer rectangle is not enough
				// if a native date/month widget is narrower than its intrinsic width.
				const deficits = records
					.filter((r) => r.kind !== 'header' && r.intrinsicDeficits.length)
					.map(({ route, width, kind, intrinsicDeficits }) => ({ route, width, kind, intrinsicDeficits }));
				assert.deepEqual(deficits, []);
			});
		} finally {
			await browser?.close();
			await app.close();
		}
	});
