import { chromium } from 'playwright';
import { startLocal } from '../../backend/finance-catalog/local/server.mjs';
import { romeDay } from '../../backend/common/civil-date.mjs';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const app = await startLocal(),
	today = romeDay(),
	month = today.slice(0, 7);
let browser, zoomContext;
const summary = [];
try {
	const fixtures = [];
	for (let i = 0; i < 8; i++) {
		const row = 500 + i,
			day = month + '-' + String(1 + i).padStart(2, '0');
		fixtures.push(
			app.DB.prepare(
				"INSERT INTO movements(source_row,category,amount,actual_date,account,status,movement_type,description) VALUES(?,'Benzina',?,?,'Trade Republic','Eseguito','Spesa',?)",
			).bind(row, -(i + 5), day, `Fixture movement ${i + 1}`),
		);
		fixtures.push(app.DB.prepare("INSERT INTO finance_movement_category_v2 VALUES('synthetic',?,'fuel','Benzina','manual',1)").bind(row));
		fixtures.push(
			app.DB.prepare("INSERT INTO os_tasks(title,list_kind,notes) VALUES(?,'action','Synthetic task details')").bind(
				`Fixture task ${i + 1}`,
			),
		);
		fixtures.push(
			app.DB.prepare(
				"INSERT INTO os_events(title,day,start_time,end_time,location,notes) VALUES(?,?,'10:00','11:00','Synthetic room','')",
			).bind(`Fixture event ${i + 1}`, day),
		);
		fixtures.push(
			app.DB.prepare('INSERT INTO web_bloom_items(id,title,body,tags,modified_at) VALUES(?,?,?,\'["personal"]\',?)').bind(
				`fixture-note-${i + 1}`,
				`Fixture note ${i + 1}`,
				'Synthetic note for focus coverage',
				1797900000 + i,
			),
		);
	}
	fixtures.push(
		app.DB.prepare(
			"INSERT INTO movements(source_row,category,amount,actual_date,account,status,movement_type,description) VALUES(901,'Stipendio',1500,?,'Trade Republic','Eseguito','Entrata','Fixture salary')",
		).bind(month + '-10'),
	);
	fixtures.push(app.DB.prepare("INSERT INTO finance_movement_category_v2 VALUES('synthetic',901,'salary','Stipendio','manual',1)"));
	fixtures.push(
		app.DB.prepare("INSERT INTO account_balance_snapshots VALUES(801,'Trade Republic',?,125001,0),(802,'Revolut',?,25001,0)").bind(
			month + '-01',
			month + '-01',
		),
	);
	const plans = {};
	for (let i = 0; i < 4; i++) {
		const id = 'fixture-plan-' + i;
		plans[id] = {
			id,
			name: `Fixture fund ${i + 1}`,
			category: 'Manutenzione',
			categoryId: 'service',
			kind: 'fund',
			status: 'active',
			startMonth: month,
			amountCents: 10000,
			intervalMonths: 1,
			rateChanges: [],
		};
	}
	fixtures.push(
		app.DB.prepare('INSERT INTO finance_plans_v2_state VALUES(1,1,?)').bind(JSON.stringify({ plans, payments: {}, commands: {} })),
	);
	await app.DB.batch(fixtures);
	const routes = [
		'dashboard',
		'calendar',
		'activities',
		'overview',
		'bloom',
		'stats',
		'movements',
		'budget',
		'plans',
		'analysis',
		'catalog',
		'alerts',
		'guide',
	];
	const scenarios = [
		...routes.map((route) => ({ route })),
		{ route: 'bloom', name: 'note detail', open: 'Nota esempio' },
		{ route: 'budget', name: 'recurring estimates', open: 'Stime ricorrenti' },
		{ route: 'overview', name: 'planning settings', open: 'Obiettivi risparmio' },
		{ route: 'analysis', name: 'forecast settings', open: 'Impostazioni previsione' },
		{ route: 'calendar', name: 'personal encounter form', open: 'Nuovo incontro personale' },
	];
	const measure = async (page, scenario, mode) => {
		await page.goto(app.url + '/#' + scenario.route);
		await page.locator('.view h1').waitFor({ timeout: 8000 });
		await page.waitForLoadState('networkidle', { timeout: 8000 });
		if (scenario.open) {
			await page.getByRole('button', { name: scenario.open, exact: true }).click({ timeout: 4000 });
			await page.waitForLoadState('networkidle', { timeout: 8000 });
		}
		// Start at the route heading the real router focuses. Sequential focus is genuine keyboard Tab, not element.focus() per target.
		await page.locator('.view h1').focus();
		const dimensions = await page.evaluate(() => {
			const n = document.querySelector('.navigation'),
				r = n.getBoundingClientRect(),
				s = getComputedStyle(n),
				root = document.scrollingElement;
			return {
				innerWidth,
				innerHeight,
				dpr: devicePixelRatio,
				visualScale: visualViewport.scale,
				visualWidth: visualViewport.width,
				nav: { x: r.x, y: r.y, w: r.width, h: r.height, position: s.position, z: s.zIndex },
				scrollRoot: root.tagName,
				scrollPaddingBottom: getComputedStyle(root).scrollPaddingBottom,
				bodyPaddingBottom: getComputedStyle(document.querySelector('.app-shell')).paddingBottom,
			};
		});
		const overlaps = [],
			seen = [];
		let entered = false;
		for (let i = 0; i < 180; i++) {
			await page.keyboard.press('Tab');
			const focus = await page.evaluate(async () => {
				await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
				const e = document.activeElement,
					n = document.querySelector('.navigation');
				if (!e || !e.closest('.view')) return null;
				const r = e.getBoundingClientRect(),
					b = n.getBoundingClientRect();
				const round = (v) => Math.round(v * 10) / 10;
				const x = Math.max(r.left, b.left),
					y = Math.max(r.top, b.top),
					w = Math.max(0, Math.min(r.right, b.right) - x),
					h = Math.max(0, Math.min(r.bottom, b.bottom) - y);
				const vx = Math.max(0, r.left),
					vy = Math.max(0, r.top),
					vw = Math.max(0, Math.min(innerWidth, r.right) - vx),
					vh = Math.max(0, Math.min(innerHeight, r.bottom) - vy);
				const intersection = w * h,
					area = r.width * r.height,
					visible = vw * vh;
				const hit = intersection > 0 ? document.elementFromPoint(x + w / 2, y + h / 2) : null;
				const overlayHit = !!hit?.closest('.navigation');
				const label = (
					e.getAttribute('aria-label') ||
					e.labels?.[0]?.innerText ||
					e.innerText ||
					e.getAttribute('placeholder') ||
					e.getAttribute('name') ||
					e.getAttribute('type') ||
					e.tagName
				)
					.trim()
					.replace(/\s+/g, ' ')
					.slice(0, 90);
				return {
					tag: e.tagName,
					label,
					focusVisible: e.matches(':focus-visible'),
					rect: [round(r.x), round(r.y), round(r.width), round(r.height)],
					nav: [round(b.x), round(b.y), round(b.width), round(b.height)],
					scrollY: round(scrollY),
					overlap: area ? round((intersection / area) * 100) : 0,
					visiblePercent: area ? round((visible / area) * 100) : 0,
					overlayHit,
					full: overlayHit && area > 0 && intersection >= area - 0.1,
				};
			});
			if (!focus) {
				if (entered || i > 0) break;
				continue;
			}
			entered = true;
			seen.push(focus);
			if (focus.overlap > 0 && focus.overlayHit) overlaps.push(focus);
		}
		const result = {
			mode,
			route: scenario.route,
			scenario: scenario.name || 'default',
			dimensions,
			controls: seen.length,
			full: overlaps.filter((r) => r.full).length,
			partial: overlaps.filter((r) => !r.full).length,
			overlaps,
		};
		summary.push(result);
		console.log(JSON.stringify(result));
	};
	browser = await chromium.launch({ channel: 'chrome', headless: true });
	const mobile = await browser.newPage({ viewport: { width: 375, height: 812 }, colorScheme: 'dark' });
	mobile.setDefaultTimeout(5000);
	for (const c of scenarios) {
		try {
			await measure(mobile, c, '375 CSS px, 100%');
		} catch (e) {
			summary.push({ mode: '375', route: c.route, scenario: c.name, error: String(e) });
			console.log('SKIP', c.route, c.name, String(e).slice(0, 180));
		}
	}
	await browser.close();
	browser = null;
	const profile = await mkdtemp(join(tmpdir(), 'lifeos-focus-zoom-'));
	zoomContext = await chromium.launchPersistentContext(profile, {
		channel: 'chrome',
		headless: true,
		viewport: { width: 1280, height: 900 },
		colorScheme: 'dark',
	});
	const zoom = zoomContext.pages()[0] || (await zoomContext.newPage());
	zoom.setDefaultTimeout(5000);
	await zoom.goto('chrome://settings/appearance');
	await zoom.locator('#zoomLevel').selectOption('2');
	for (const c of scenarios) {
		try {
			await measure(zoom, c, 'actual 200% Chrome zoom');
		} catch (e) {
			summary.push({ mode: '200%', route: c.route, scenario: c.name, error: String(e) });
			console.log('SKIP', c.route, c.name, String(e).slice(0, 180));
		}
	}
	if (process.argv[2]) await writeFile(process.argv[2], JSON.stringify(summary, null, 2));
} finally {
	await browser?.close();
	await zoomContext?.close();
	await app.close();
}
