import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium, webkit, devices } from 'playwright';
import { startLocal } from '../../backend/finance-catalog/local/server.mjs';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const widths = [320, 360, 375, 390, 393, 414, 430, 767, 768, 769, 1024, 1440, 1920];
const routes = ['dashboard', 'nutrition', 'stats'];
const day = '2026-09-30';
async function measure(page) {
	return page.locator('.page-header').evaluate((header) => {
		const date = header.querySelector('input[type=date]'),
			actions = header.querySelector('.actions'),
			label = date.closest('label'),
			dateGroup = date.closest('.date-header-actions') ?? actions;
		const rect = (e) => {
			const r = e.getBoundingClientRect();
			return { x: r.x, y: r.y, w: r.width, h: r.height, right: r.right, bottom: r.bottom };
		};
		const overlap = (a, b) =>
			Math.max(0, Math.min(a.right, b.right) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.y, b.y));
		const boxes = [date, ...actions.querySelectorAll('button')].map((e) => ({
			label: e.tagName === 'INPUT' ? 'Giorno' : e.textContent.trim(),
			...rect(e),
			scroll: e.scrollWidth,
			client: e.clientWidth,
		}));
		const pairOverlap = boxes
			.flatMap((a, i) => boxes.slice(i + 1).map((b) => ({ a: a.label, b: b.label, area: overlap(a, b) })))
			.filter((x) => x.area > 0.5);
		const cs = getComputedStyle(date),
			r = rect(header),
			ar = rect(actions),
			lr = rect(label),
			dr = rect(date),
			gr = rect(dateGroup),
			gap = parseFloat(getComputedStyle(dateGroup).columnGap);
		const clone = date.cloneNode(true);
		clone.style.cssText = 'position:absolute;visibility:hidden;inline-size:max-content;max-inline-size:none;min-inline-size:auto;';
		document.body.append(clone);
		const intrinsic = rect(clone).w;
		clone.remove();
		return {
			viewport: innerWidth,
			lang: navigator.language,
			heading: header.querySelector('h1').textContent,
			date: date.value,
			display: cs.appearance,
			minInline: cs.minInlineSize,
			intrinsic,
			header: r,
			actions: ar,
			dateGroup: gr,
			gap,
			label: lr,
			dateRect: dr,
			buttons: boxes.slice(1),
			pairOverlap,
			dateGroupOverflow: [boxes[0], boxes[1]].some((b) => b.right > gr.right + 0.5 || b.x < gr.x - 0.5),
			headerOverflow: boxes.some((b) => b.right > r.right + 0.5 || b.x < r.x - 0.5),
			dateOutOfLabel: dr.right > lr.right + 0.5 || dr.x < lr.x - 0.5,
			documentOverflow: document.documentElement.scrollWidth - innerWidth,
			allTap: boxes.every((b) => b.h >= 43.5 && b.w >= 43.5),
		};
	});
}
for (const [name, engine] of [
	['WebKit', webkit],
	['Chromium', chromium],
])
	test(name + ' native date controls do not overlap sibling actions across responsive widths', async () => {
		const app = await startLocal();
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
			page.setDefaultTimeout(5000);
			const records = [];
			for (const route of routes) {
				await page.goto(app.url + '/#' + route);
				const heading = route === 'dashboard' ? 'Dashboard' : route === 'nutrition' ? 'Nutrizione' : 'Salute e statistiche';
				await page.getByRole('heading', { name: heading, exact: true }).waitFor();
				const input = page.locator('.page-header input[type=date]');
				const endpoint = route === 'stats' ? '/api/v2/health' : route === 'nutrition' ? '/api/v2/nutrition/day' : '/api/v2/dashboard';
				const selectedRead = page.waitForResponse((r) => {
					const url = new URL(r.url());
					return (
						url.pathname === endpoint && url.searchParams.get(route === 'stats' ? 'to' : 'day') === day && r.request().method() === 'GET'
					);
				});
				await input.fill(day);
				assert.equal((await selectedRead).status(), 200);
				await page.waitForFunction((value) => document.querySelector('.page-header input[type=date]')?.value === value, day);
				await page.waitForFunction(
					() => !Array.from(document.querySelectorAll('[role=status]')).some((e) => e.textContent?.startsWith('Aggiornamento')),
				);
				for (const width of widths) {
					await page.setViewportSize({ width, height: 900 });
					await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
					records.push({ route, width, ...(await measure(page)) });
				}
				await page.setViewportSize({ width: 393, height: 852 });
				if (route !== 'stats') assert.match(await page.locator('.page-header .muted').innerText(), /settembre/);
				const nominal = await measure(page);
				const threshold = Math.ceil(nominal.intrinsic + nominal.buttons[0].w + nominal.gap);
				const group = page.locator('.page-header .date-header-actions');
				for (const offset of [-1, 0, 1]) {
					const target = threshold + offset;
					await group.evaluate((el, w) => (el.style.inlineSize = w + 'px'), target);
					const record = await measure(page);
					const wrapped = record.buttons[0].y >= record.dateRect.bottom - 0.5;
					assert.equal(wrapped, offset === -1, 'native intrinsic date+refresh flex transition');
					assert.equal(record.dateGroupOverflow, false);
					assert.equal(record.pairOverlap.length, 0);
					assert.ok(record.dateRect.w + 0.5 >= Math.min(record.intrinsic, record.dateGroup.w));
					if (!wrapped) assert.ok(Math.abs(record.dateRect.bottom - record.buttons[0].bottom) < 0.5);
					console.log(
						'HEADER_THRESHOLD',
						name,
						route,
						JSON.stringify({
							target,
							threshold,
							wrapped,
							dateWidth: record.dateRect.w,
							dateIntrinsic: record.intrinsic,
							refreshWidth: record.buttons[0].w,
						}),
					);
				}
				await group.evaluate((el) => el.style.removeProperty('inline-size'));
				await input.focus();
				assert.equal(await input.inputValue(), day);
				assert.equal(await input.evaluate((e) => document.activeElement === e), true);
				await page.getByRole('button', { name: 'Aggiorna', exact: true }).focus();
				assert.equal(await page.getByRole('button', { name: 'Aggiorna', exact: true }).evaluate((e) => document.activeElement === e), true);
				const read = page.waitForResponse((r) => new URL(r.url()).pathname === endpoint && r.request().method() === 'GET');
				await page.keyboard.press('Enter');
				assert.equal((await read).status(), 200);
			}
			console.log('HEADER_MATRIX', name, JSON.stringify(records));
			assert.deepEqual(
				records
					.filter(
						(x) =>
							x.pairOverlap.length ||
							x.dateGroupOverflow ||
							x.headerOverflow ||
							x.documentOverflow > 0.5 ||
							x.buttons.some((b) => b.scroll > b.client + 0.5) ||
							(x.buttons[0].y < x.dateRect.bottom - 0.5 && Math.abs(x.buttons[0].bottom - x.dateRect.bottom) > 0.5) ||
							(x.route === 'nutrition' && x.width <= 767 && Math.abs(x.buttons[1].y - x.buttons[2].y) > 0.5) ||
							x.dateOutOfLabel ||
							x.dateRect.w + 0.5 < Math.min(x.intrinsic, x.dateGroup.w) ||
							!x.allTap,
					)
					.map((x) => ({
						route: x.route,
						width: x.width,
						pairOverlap: x.pairOverlap,
						dateOutOfLabel: x.dateOutOfLabel,
						headerOverflow: x.headerOverflow,
						allTap: x.allTap,
						intrinsic: x.intrinsic,
						dateWidth: x.dateRect.w,
					})),
				[],
			);
		} finally {
			await browser?.close();
			await app.close();
		}
	});

test('Chrome real 200% page zoom retains native date and refresh targets across the three headers', async () => {
	const app = await startLocal();
	let context;
	try {
		const profile = await mkdtemp(join(tmpdir(), 'lifeos-header-zoom-'));
		context = await chromium.launchPersistentContext(profile, {
			channel: 'chrome',
			headless: true,
			viewport: { width: 1280, height: 900 },
			locale: 'it-IT',
			timezoneId: 'Europe/Rome',
			reducedMotion: 'reduce',
		});
		const page = context.pages()[0] || (await context.newPage());
		await page.goto('chrome://settings/appearance');
		await page.locator('#zoomLevel').selectOption('2');
		for (const route of routes) {
			await page.goto(app.url + '/#' + route);
			const heading = route === 'dashboard' ? 'Dashboard' : route === 'nutrition' ? 'Nutrizione' : 'Salute e statistiche';
			await page.getByRole('heading', { name: heading, exact: true }).waitFor();
			await page.locator('.page-header input[type=date]').fill(day);
			await page.waitForFunction((value) => document.querySelector('.page-header input[type=date]')?.value === value, day);
			assert.deepEqual(await page.evaluate(() => ({ w: innerWidth, dpr: devicePixelRatio })), { w: 640, dpr: 2 });
			const record = await measure(page);
			console.log(
				'HEADER_ZOOM',
				route,
				JSON.stringify({
					viewport: record.viewport,
					intrinsic: record.intrinsic,
					dateWidth: record.dateRect.w,
					refreshWidth: record.buttons[0].w,
				}),
			);
			assert.equal(record.pairOverlap.length, 0);
			assert.equal(record.dateGroupOverflow, false);
			assert.equal(record.dateOutOfLabel, false);
			assert.equal(record.headerOverflow, false);
			assert.equal(record.allTap, true);
			assert.ok(record.dateRect.w + 0.5 >= Math.min(record.intrinsic, record.dateGroup.w));
		}
	} finally {
		await context?.close();
		await app.close();
	}
});
