import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium, webkit, devices } from 'playwright';
import { startAuthenticatedStage } from './helpers/authenticated-stage.mjs';
const widths = [320, 393, 430, 767, 768, 769, 1024, 1440, 1920];
const routes = [
	['movements', 'Movimenti', 'section[aria-label=Filtri]'],
	['analysis', 'Analisi', '.filter-grid'],
];
async function measure(month) {
	return month.evaluate((e) => {
		const grid = e.closest('.filter-grid');
		const cs = getComputedStyle(e);
		const c = e.cloneNode(true);
		c.style.cssText = 'position:absolute;visibility:hidden;inline-size:max-content;max-inline-size:none;min-inline-size:auto;';
		document.body.append(c);
		const intrinsic = c.getBoundingClientRect().width;
		c.remove();
		const box = (x) => {
			const r = x.getBoundingClientRect();
			return { x: r.x, y: r.y, w: r.width, h: r.height, right: r.right, bottom: r.bottom };
		};
		const bounds = box(grid);
		const controls = [...grid.querySelectorAll('input,select,button')].map(box);
		const overlaps = controls.some((a, i) =>
			controls
				.slice(i + 1)
				.some((b) => Math.min(a.right, b.right) - Math.max(a.x, b.x) > 0.5 && Math.min(a.bottom, b.bottom) - Math.max(a.y, b.y) > 0.5),
		);
		return {
			pointer: matchMedia('(pointer:coarse)').matches ? 'coarse' : 'fine',
			font: cs.fontSize,
			actual: e.getBoundingClientRect().width,
			intrinsic,
			gridW: bounds.w,
			tracks: getComputedStyle(grid)
				.gridTemplateColumns.split(' ')
				.filter((x) => x !== '0px').length,
			gap: parseFloat(getComputedStyle(grid).columnGap),
			controls: controls.length,
			contained: controls.every((a) => a.x >= bounds.x - 0.5 && a.right <= bounds.right + 0.5 && a.h >= 43.5 && a.w >= 43.5),
			overlaps,
			rootOverflow: document.documentElement.scrollWidth - innerWidth,
		};
	});
}
for (const [name, engine] of [
	['WebKit', webkit],
	['Chromium', chromium],
])
	test(name + ' native period filters preserve intrinsic capacity at 14/16px', async () => {
		const stage = await startAuthenticatedStage();
		let browser;
		try {
			browser = await engine.launch(name === 'Chromium' ? { channel: 'chrome', headless: true } : { headless: true });
			const records = [];
			for (const pointer of ['fine', 'coarse']) {
				const p = await browser.newPage({
					...(pointer === 'coarse' ? devices['iPhone 15 Pro'] : {}),
					viewport: { width: 393, height: 852 },
					locale: 'it-IT',
					timezoneId: 'Europe/Rome',
					reducedMotion: 'reduce',
				});
				await stage.authorize(p);
				p.setDefaultTimeout(7500);
				for (const [route, title, sel] of routes) {
					await p.goto(stage.url + '/#' + route);
					await p.getByRole('heading', { name: title, exact: true, level: 1 }).waitFor();
					await p.locator('#finance-category-filter').waitFor();
					const month = p.locator(sel + ' input[type=month]');
					await month.fill('2026-09');
					for (const w of widths) {
						await p.setViewportSize({ width: w, height: 900 });
						await p.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
						const r = await measure(month);
						records.push({ route, w, ...r });
					}
					const grid = p.locator(sel);
					const min = await grid.evaluate((e) => {
						const probe = document.createElement('div');
						probe.style.cssText = 'position:absolute;visibility:hidden;inline-size:var(--layout-min)';
						e.append(probe);
						const value = probe.getBoundingClientRect().width;
						probe.remove();
						return value;
					});
					const nominal = await measure(month);
					assert.ok(min >= nominal.intrinsic);
					for (let n = 2; n <= nominal.controls; n++)
						for (const offset of [-1, 0, 1]) {
							const target = n * min + (n - 1) * nominal.gap + offset;
							await grid.evaluate((e, w) => (e.style.inlineSize = w + 'px'), target);
							const r = await measure(month);
							assert.equal(r.tracks, offset < 0 ? n - 1 : n);
							assert.ok(r.actual + 0.5 >= Math.min(r.intrinsic, r.gridW));
							assert.ok(r.contained && !r.overlaps && r.rootOverflow === 0);
							console.log(
								'NATIVE_FILTER_THRESHOLD',
								name,
								route,
								pointer,
								JSON.stringify({ target, min, n, tracks: r.tracks, actual: r.actual, intrinsic: r.intrinsic }),
							);
						}
					await grid.evaluate((e) => e.style.removeProperty('inline-size'));
				}
				await p.close();
			}
			console.log('NATIVE_FILTER_EVIDENCE', name, JSON.stringify(records));
			assert.equal(records.length, 36);
			assert.deepEqual(
				records.filter((r) => r.actual + 0.5 < Math.min(r.intrinsic, r.gridW) || !r.contained || r.overlaps || r.rootOverflow > 0.5),
				[],
			);
		} finally {
			await browser?.close();
			await stage.close();
		}
	});

test('Movements saved maximum columns 1–4 reflow by actual native capacity, retain all filters and reload', async () => {
	const stage = await startAuthenticatedStage();
	let browser;
	try {
		browser = await chromium.launch({ channel: 'chrome', headless: true });
		const p = await browser.newPage({
			...devices['iPhone 15 Pro'],
			viewport: { width: 1440, height: 950 },
			locale: 'it-IT',
			timezoneId: 'Europe/Rome',
		});
		await stage.authorize(p);
		p.setDefaultTimeout(7500);
		await p.goto(stage.url + '/#movements');
		await p.locator('#finance-category-filter').waitFor();
		const grid = p.getByRole('region', { name: 'Filtri', exact: true });
		const month = grid.locator('input[type=month]');
		for (const cap of [1, 2, 3, 4]) {
			await p.setViewportSize({ width: 1440, height: 950 });
			await p.getByText('Personalizza vista', { exact: true }).click();
			await p.getByLabel('Colonne Filtri', { exact: true }).selectOption(String(cap));
			const response = p.waitForResponse(
				(r) => r.url().includes('/api/v2/settings/web-layout?page=movements') && r.request().method() === 'POST',
			);
			await p.getByRole('button', { name: 'Salva vista', exact: true }).click();
			assert.equal((await response).status(), 200);
			await p.getByText('Configurazione salvata.', { exact: true }).waitFor();
			await p.reload();
			await p.locator('section[aria-label=Filtri][data-web-columns="' + cap + '"]').waitFor();
			await p.locator('#finance-category-filter').waitFor();
			for (const width of [320, 393, 768, 1024, 1440, 1920]) {
				await p.setViewportSize({ width, height: 950 });
				for (const label of ['Mese', 'Cerca movimento', 'Tipo movimento', 'Categoria'])
					assert.ok(await p.getByLabel(label, { exact: true }).isVisible());
				const r = await measure(month);
				assert.equal(r.controls, 4);
				assert.ok(r.tracks <= cap);
				if (width === 1920) assert.equal(r.tracks, cap);
				assert.ok(r.actual + 0.5 >= Math.min(r.intrinsic, r.gridW));
				assert.ok(r.contained && !r.overlaps && r.rootOverflow === 0);
			}
		}
	} finally {
		await browser?.close();
		await stage.close();
	}
});

for (const [name, engine] of [['WebKit', webkit], ['Chromium', chromium]]) {
	test(name + ' Movements compact filter pair preserves actual native month and saved caps on narrow screens', async () => {
		const stage = await startAuthenticatedStage();
		let browser;
		try {
			browser = await engine.launch(name === 'Chromium' ? { channel: 'chrome', headless: true } : { headless: true });
			const p = await browser.newPage({ ...devices['iPhone 15 Pro'], viewport: { width: 375, height: 812 }, locale: 'it-IT', timezoneId: 'Europe/Rome' });
			await stage.authorize(p);
			p.setDefaultTimeout(7500);
			await p.goto(stage.url + '/#movements');
			await p.locator('#finance-category-filter').waitFor();
			const grid = p.getByRole('region', { name: 'Filtri', exact: true });
			const month = grid.locator('input[type=month]');
			for (const cap of ['auto', 1, 2, 3, 4]) {
				if (cap !== 'auto') {
					await p.getByText('Personalizza vista', { exact: true }).click();
					await p.getByLabel('Colonne Filtri', { exact: true }).selectOption(String(cap));
					const response = p.waitForResponse(r => r.url().includes('/api/v2/settings/web-layout?page=movements') && r.request().method() === 'POST');
					await p.getByRole('button', { name: 'Salva vista', exact: true }).click();
					assert.equal((await response).status(), 200);
					await p.getByText('Configurazione salvata.', { exact: true }).waitFor();
					await p.reload();
					await p.locator('section[aria-label=Filtri][data-web-columns="' + cap + '"]').waitFor();
					await p.locator('#finance-category-filter').waitFor();
				}
				await month.fill('2026-09');
				assert.equal(await month.inputValue(), '2026-09');
				for (const width of [320, 359, 360, 361, 375, 393, 430, 493, 494, 495]) {
					await p.setViewportSize({ width, height: 812 });
					await p.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
					for (const label of ['Mese', 'Cerca movimento', 'Tipo movimento', 'Categoria']) assert.ok(await p.getByLabel(label, { exact: true }).isVisible());
					const m = await measure(month);
					assert.equal(m.controls, 4);
					assert.equal(m.font, '16px');
					assert.equal(m.tracks, cap === 1 || width < 360 ? 1 : 2);
					assert.ok(m.actual + .5 >= Math.min(m.intrinsic, m.gridW));
					assert.ok(m.contained && !m.overlaps && m.rootOverflow === 0);
					console.log('MOVEMENTS_COMPACT_FILTER', name, JSON.stringify({ width, cap, ...m }));
				}
			}
		} finally {
			await browser?.close();
			await stage.close();
		}
	});
}
