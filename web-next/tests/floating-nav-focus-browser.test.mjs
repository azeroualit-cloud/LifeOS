import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startLocal } from '../../backend/finance-catalog/local/server.mjs';
import { romeDay } from '../../backend/common/civil-date.mjs';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

async function seed(app) {
	const month = romeDay().slice(0, 7),
		fixtures = [];
	for (let i = 0; i < 8; i++) {
		fixtures.push(
			app.DB.prepare("INSERT INTO os_tasks(title,list_kind,notes) VALUES(?,'action','Synthetic task details')").bind(
				`Fixture task ${i + 1}`,
			),
		);
		fixtures.push(
			app.DB.prepare(
				"INSERT INTO os_events(title,day,start_time,end_time,location,notes) VALUES(?,?,'10:00','11:00','Synthetic room','')",
			).bind(`Fixture event ${i + 1}`, month + '-' + String(1 + i).padStart(2, '0')),
		);
	}
	await app.DB.batch(fixtures);
}
async function tabSurvey(page) {
	const records = [];
	let exited = false;
	// Navigation focuses the route heading; do not programmatically focus individual inputs.
	await page.locator('.view h1').focus();
	for (let i = 0; i < 150; i++) {
		await page.keyboard.press('Tab');
		const item = await page.evaluate(async () => {
			await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
			const e = document.activeElement,
				n = document.querySelector('.navigation');
			if (!e?.closest('.view') || !n) return null;
			const r = e.getBoundingClientRect(),
				b = n.getBoundingClientRect(),
				x = Math.max(r.left, b.left),
				y = Math.max(r.top, b.top),
				w = Math.max(0, Math.min(r.right, b.right) - x),
				h = Math.max(0, Math.min(r.bottom, b.bottom) - y);
			const hit = w * h > 0 ? document.elementFromPoint(x + w / 2, y + h / 2) : null,
				covered = !!hit?.closest('.navigation');
			const area = r.width * r.height,
				round = (v) => Math.round(v * 10) / 10;
			return {
				name: (e.getAttribute('aria-label') || e.labels?.[0]?.innerText || e.innerText || e.tagName).trim().replace(/\s+/g, ' '),
				rect: [round(r.x), round(r.y), round(r.width), round(r.height)],
				nav: [round(b.x), round(b.y), round(b.width), round(b.height)],
				focusVisible: e.matches(':focus-visible'),
				covered,
				full: covered && area > 0 && w * h >= area - 0.1,
				obscuredFit: covered && r.height < b.top,
				position: getComputedStyle(n).position,
			};
		});
		if (!item) {
			exited = true;
			break;
		}
		records.push(item);
	}
	return { records, exited };
}
async function routeSurvey(page, url, route) {
	await page.goto(url + '/?mobileNav=legacy#' + route);
	const labels = { calendar: 'Calendario', activities: 'Attivit\u00e0', stats: 'Salute e statistiche', alerts: 'Avvisi' };
	await page.getByRole('heading', { name: labels[route], exact: true }).waitFor();
	await page.waitForLoadState('networkidle');
	if (route === 'calendar') {
		const monthView = page.getByRole('button', { name: 'Agenda del mese', exact: true });
		if (await monthView.isVisible()) await monthView.click();
		await page.getByRole('button', { name: 'Apri incontro Fixture event 1', exact: true }).waitFor();
	}
	if (route === 'activities') await page.getByRole('button', { name: 'Completa Fixture task 1', exact: true }).waitFor();
	if (route === 'alerts') await page.getByRole('button', { name: 'Aggiungi condizione', exact: true }).waitFor();
	if (route === 'stats')
		await page
			.locator('summary')
			.filter({ hasText: /^Dati giornalieri$/ })
			.waitFor();
	const r = await tabSurvey(page);
	assert.ok(r.records.length >= 9, `${route} representative interactive controls must be exercised`);
	assert.equal(r.exited, true, `${route} keyboard traversal can exit content`);
	assert.ok(
		r.records.some((x) => x.focusVisible),
		`${route} genuine keyboard-visible focus`,
	);
	return r.records.map((x) => ({ ...x, route }));
}
const routes = ['calendar', 'activities', 'stats', 'alerts'];
for (const mode of ['375', '200%'])
	test(`shared floating navigation never obscures normal-size keyboard focus across routes at ${mode}`, async () => {
		const app = await startLocal();
		let browser, context;
		try {
			await seed(app);
			let page;
			if (mode === '375') {
				browser = await chromium.launch({ channel: 'chrome', headless: true });
				page = await browser.newPage({ viewport: { width: 375, height: 812 }, colorScheme: 'dark' });
			} else {
				const profile = await mkdtemp(join(tmpdir(), 'lifeos-tab-zoom-'));
				context = await chromium.launchPersistentContext(profile, {
					channel: 'chrome',
					headless: true,
					viewport: { width: 1280, height: 900 },
					colorScheme: 'dark',
				});
				page = context.pages()[0] || (await context.newPage());
				await page.goto('chrome://settings/appearance');
				await page.locator('#zoomLevel').selectOption('2');
			}
			page.setDefaultTimeout(7500);
			const all = [];
			for (const route of routes) all.push(...(await routeSurvey(page, app.url, route)));
			if (mode === '200%')
				assert.deepEqual(
					await page.evaluate(() => ({ w: innerWidth, h: innerHeight, dpr: devicePixelRatio })),
					{ w: 640, h: 450, dpr: 2 },
					'true Chrome browser zoom, not merely screenshot scaling',
				);
			// Minimum: no control completely hidden. Strong practical gate: no partial overlap for a control that fits in available viewport.
			const full = all.filter((x) => x.full),
				overlapping = all.filter((x) => x.obscuredFit);
			assert.deepEqual(full, [], `fully obscured controls: ${JSON.stringify(full)}`);
			assert.deepEqual(overlapping, [], `normal-size focus intersects fixed nav: ${JSON.stringify(overlapping)}`);
			const geometry = await page.evaluate(() => {
				const n = document.querySelector('.navigation').getBoundingClientRect();
				return {
					position: getComputedStyle(document.querySelector('.navigation')).position,
					pad: parseFloat(getComputedStyle(document.documentElement).scrollPaddingBottom),
					occlusion: innerHeight - n.top,
				};
			});
			assert.equal(geometry.position, 'fixed');
			assert.ok(geometry.pad >= geometry.occlusion);
			// Resize in the same document. No fixed toolbar reservation after the nav becomes desktop sticky.
			if (mode === '375') {
				await page.setViewportSize({ width: 1280, height: 900 });
				await page.waitForFunction(
					() =>
						getComputedStyle(document.querySelector('.navigation')).position === 'sticky' &&
						getComputedStyle(document.documentElement).scrollPaddingBottom === 'auto',
				);
				const desktop = await routeSurvey(page, app.url, 'activities');
				assert.equal(
					desktop.some((x) => x.covered),
					false,
				);
				await page.setViewportSize({ width: 375, height: 812 });
				await page.waitForFunction(
					() =>
						getComputedStyle(document.querySelector('.navigation')).position === 'fixed' &&
						parseFloat(getComputedStyle(document.documentElement).scrollPaddingBottom) >=
							innerHeight - document.querySelector('.navigation').getBoundingClientRect().top,
				);
			}
		} finally {
			await browser?.close();
			await context?.close();
			await app.close();
		}
	});

test('partial textareas remain editable and their save actions reachable by keyboard at actual 200% zoom', async () => {
	const app = await startLocal();
	let context;
	try {
		const profile = await mkdtemp(join(tmpdir(), 'lifeos-caret-zoom-'));
		context = await chromium.launchPersistentContext(profile, {
			channel: 'chrome',
			headless: true,
			viewport: { width: 1280, height: 900 },
			colorScheme: 'dark',
		});
		const page = context.pages()[0] || (await context.newPage());
		page.setDefaultTimeout(7500);
		let writes = 0;
		page.on('request', (r) => {
			if (new URL(r.url()).pathname.startsWith('/api/') && r.method() !== 'GET') writes++;
		});
		await page.goto('chrome://settings/appearance');
		await page.locator('#zoomLevel').selectOption('2');
		async function tabTo(locator) {
			for (let i = 0; i < 80; i++) {
				if (await locator.evaluate((e) => document.activeElement === e)) return;
				await page.keyboard.press('Tab');
			}
			assert.fail('keyboard did not reach requested control');
		}
		for (const f of [
			{ route: 'bloom', open: 'Nota esempio', input: 'Testo', save: 'Salva nota' },
			{ route: 'calendar', open: 'Nuovo incontro personale', input: 'Nota personale', save: 'Salva incontro personale' },
		]) {
			await page.goto(app.url + '/?mobileNav=legacy#' + f.route);
			await page.getByRole('button', { name: f.open, exact: true }).click();
			const field = page.getByLabel(f.input, { exact: true });
			await field.waitFor();
			// If the synthetic encounter type requires a person, fill only a local draft, never submit.
			if (f.route === 'calendar') {
				const person = page.getByLabel('Persone (obbligatorie)', { exact: true });
				if (await person.count()) await person.fill('Synthetic fixture');
			}
			await page.locator('.view h1').focus();
			await tabTo(field);
			const text = await field.inputValue();
			await page.keyboard.press('End');
			assert.equal(await field.evaluate((e) => e.selectionStart), text.length);
			const requiredScroll = await field.evaluate((e) =>
				Math.max(0, e.getBoundingClientRect().bottom - document.querySelector('.navigation').getBoundingClientRect().top + 8),
			);
			if (requiredScroll > 8) {
				await page.mouse.move(8, 20);
				await page.mouse.wheel(0, requiredScroll);
				await page.waitForFunction(
					() => document.activeElement.getBoundingClientRect().bottom <= document.querySelector('.navigation').getBoundingClientRect().top,
				);
			}
			assert.ok(await field.evaluate((e) => document.activeElement === e));
			const save = page.getByRole('button', { name: f.save, exact: true });
			assert.equal(await save.isEnabled(), true);
			await tabTo(save);
			assert.ok(
				await save.evaluate(
					(e) =>
						e.matches(':focus-visible') &&
						e.getBoundingClientRect().bottom <= document.querySelector('.navigation').getBoundingClientRect().top,
				),
				'save is keyboard visible above floating nav',
			);
		}
		assert.equal(writes, 0);
	} finally {
		await context?.close();
		await app.close();
	}
});
