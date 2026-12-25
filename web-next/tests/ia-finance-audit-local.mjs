import { chromium } from 'playwright';
import { startLocal } from '../../backend/finance-catalog/local/server.mjs';
import { romeDay } from '../../backend/common/civil-date.mjs';
import { previousMonth } from '../../backend/finance-catalog/domain/trends.mjs';
import { writeFile, mkdir, mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
const app = await startLocal(),
	month = romeDay().slice(0, 7);
let browser;
const reports = [];
try {
	const fixtures = [];
	for (let i = 0; i < 8; i++) {
		const row = 500 + i;
		fixtures.push(
			app.DB.prepare(
				"INSERT INTO movements(source_row,category,amount,actual_date,account,status,movement_type,description) VALUES(?,'Benzina',?,?,'Trade Republic','Eseguito','Spesa',?)",
			).bind(row, -(i + 12), month + '-' + String(1 + i).padStart(2, '0'), `Synthetic movement ${i + 1}`),
		);
		fixtures.push(app.DB.prepare("INSERT INTO finance_movement_category_v2 VALUES('synthetic',?,'fuel','Benzina','manual',1)").bind(row));
	}
	for (let i = 1; i <= 3; i++) {
		const row = 600 + i,
			mon = previousMonth(month, i);
		fixtures.push(
			app.DB.prepare(
				"INSERT INTO movements(source_row,category,amount,actual_date,account,status,movement_type,description) VALUES(?,'Benzina',?,?,'Trade Republic','Eseguito','Spesa',?)",
			).bind(row, i === 1 ? -240 : -100, mon + '-08', `Historical synthetic fuel ${i}`),
		);
		fixtures.push(app.DB.prepare("INSERT INTO finance_movement_category_v2 VALUES('synthetic',?,'fuel','Benzina','manual',1)").bind(row));
	}
	fixtures.push(
		app.DB.prepare(
			"INSERT INTO movements(source_row,category,amount,actual_date,account,status,movement_type,description) VALUES(901,'Stipendio',1800,?,'Trade Republic','Eseguito','Entrata','Synthetic salary')",
		).bind(month + '-10'),
		app.DB.prepare("INSERT INTO finance_movement_category_v2 VALUES('synthetic',901,'salary','Stipendio','manual',1)"),
	);
	const plans = {
		fund: {
			id: 'fund',
			name: 'Fondo manutenzione demo',
			category: 'Manutenzione',
			categoryId: 'service',
			kind: 'fund',
			status: 'active',
			startMonth: previousMonth(month, 2),
			endMonth: previousMonth(month, -3),
			amountCents: 10000,
			intervalMonths: 1,
			rateChanges: [],
		},
		fixed: {
			id: 'fixed',
			name: 'Ricorrente demo',
			category: 'Oggetti',
			categoryId: 'objects',
			kind: 'fixed',
			status: 'active',
			startMonth: previousMonth(month, 2),
			endMonth: null,
			amountCents: 18000,
			intervalMonths: 1,
			rateChanges: [],
		},
		old: {
			id: 'old',
			name: 'Obiettivo chiuso demo',
			category: 'Oggetti',
			categoryId: 'objects',
			kind: 'goal',
			status: 'closed',
			startMonth: previousMonth(month, 4),
			endMonth: previousMonth(month, 2),
			closedMonth: previousMonth(month, 2),
			amountCents: 60000,
			intervalMonths: 1,
			rateChanges: [],
		},
	};
	fixtures.push(
		app.DB.prepare('INSERT INTO finance_plans_v2_state VALUES(1,1,?)').bind(JSON.stringify({ plans, payments: {}, commands: {} })),
	);
	const alert = {
		version: 2,
		rules: [
			{
				id: 'fuel-demo',
				name: 'Soglia benzina demo',
				type: 'categoryOver',
				enabled: true,
				time: '19:00',
				delivery: 'quiet',
				params: { category: 'Benzina', amount: 150 },
			},
		],
		system: {},
		weekly: { enabled: false },
	};
	fixtures.push(
		app.DB.prepare("INSERT INTO web_settings VALUES('alerts',?,1000)").bind(JSON.stringify(alert)),
		app.DB.prepare("INSERT INTO web_alert_log VALUES('one','fuel-demo',?,'Avviso demo','Voce storica sintetica')").bind(month + '-10'),
	);
	await app.DB.batch(fixtures);
	for (const path of [
		'/api/v2/finance/plans?month=' + month,
		'/api/v2/finance/budget?month=' + month,
		'/api/v2/finance/period?last=' + month + '&count=6',
		'/api/v2/alerts?month=' + month,
	]) {
		const r = await fetch(app.url + path);
		const j = await r.json();
		console.log('API', path, r.status, j?.plans?.length ?? j?.planView?.plans?.length ?? j?.attention?.focused?.length ?? '');
	}
	browser = await chromium.launch({ channel: 'chrome', headless: true });
	const routes = [
		['movements', 'Movimenti', '.movement-list li'],
		['budget', 'Budget', '[data-budget-value="remaining"]'],
		['plans', 'Piani', '.catalog-grid > .panel'],
		['analysis', 'Analisi', '.trend-list li'],
		['catalog', 'Categorie', '.catalog-grid > .panel .category-row'],
		['alerts', 'Avvisi', '.category-row'],
		['guide', 'Guida', '.catalog-grid > .panel a'],
	];
	const output = process.argv[2] ? resolve(process.argv[2]) : await mkdtemp(join(tmpdir(), 'lifeos-finance-ia-'));
	await mkdir(output, { recursive: true });
	const dir = pathToFileURL(output + '/');
	console.log('Synthetic evidence output:', output);
	for (const width of [375, 1440]) {
		const page = await browser.newPage({ viewport: { width, height: width === 375 ? 812 : 900 }, colorScheme: 'dark' });
		page.setDefaultTimeout(7500);
		for (const [route, title, first] of routes) {
			await page.goto(app.url + '/#' + route);
			await page.getByRole('heading', { name: title, exact: true }).waitFor();
			const evidence = {
				movements: 'Registro',
				budget: 'Budget residuo',
				plans: 'Fondo manutenzione demo',
				analysis: "Da tenere d'occhio",
				catalog: 'Auto e trasporti',
				alerts: "Spese da tenere d'occhio",
				guide: 'Sincronizzazione',
			};
			await page.getByRole('heading', { name: evidence[route], exact: true }).waitFor({ timeout: 15000 });
			await page.waitForLoadState('networkidle');
			const result = await page.evaluate(
				({ route, first }) => {
					const main = document.querySelector('main'),
						nav = document.querySelector('.navigation'),
						round = (x) => Math.round(x),
						rect = (e) => {
							const r = e.getBoundingClientRect();
							return { x: round(r.x), y: round(r.y + scrollY), w: round(r.width), h: round(r.height) };
						};
					const visible = (e) =>
						e.getBoundingClientRect().width > 0 &&
						e.getBoundingClientRect().height > 0 &&
						(!e.closest('details:not([open])') || !!e.closest('summary')) &&
						getComputedStyle(e).visibility === 'visible';
					const hs = [...main.querySelectorAll('h1,h2')].filter(visible).map((e) => ({ label: e.textContent.trim(), ...rect(e) }));
					const f = main.querySelector(first),
						labels = [...main.querySelectorAll('button,a,input,select,summary')]
							.filter(visible)
							.map((e) => ({
								label: (e.getAttribute('aria-label') || e.labels?.[0]?.innerText || e.textContent || e.tagName)
									.trim()
									.replace(/\s+/g, ' ')
									.slice(0, 120),
								disabled: !!e.disabled,
								...rect(e),
							}));
					const yLimit = getComputedStyle(nav).position === 'fixed' ? nav.getBoundingClientRect().top : innerHeight;
					return {
						route,
						width: innerWidth,
						height: innerHeight,
						main: rect(main),
						first: f ? rect(f) : null,
						headings: hs,
						controlsAbove: labels.filter((e) => e.y + e.h <= yLimit).length,
						controlCount: labels.length,
						visibleControlLabels: labels.filter((e) => e.y + e.h <= yLimit).map((e) => e.label),
						alerts: [...main.querySelectorAll('[role="alert"]')].map((e) => e.textContent),
						overflow: document.documentElement.scrollWidth > innerWidth,
					};
				},
				{ route, first },
			);
			reports.push(result);
			console.log(JSON.stringify(result));
			await page.screenshot({ path: fileURLToPath(new URL(`${route}-${width}.png`, dir)) });
		}
		await page.close();
	}
	await writeFile(new URL('ia-evidence.json', dir), JSON.stringify(reports, null, 2));
} finally {
	await browser?.close();
	await app.close();
}
