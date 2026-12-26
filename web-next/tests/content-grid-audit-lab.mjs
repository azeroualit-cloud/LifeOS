import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { startAuthenticatedStage } from './helpers/authenticated-stage.mjs';
import { seedCatalog } from '../../backend/finance-catalog/tests/catalog-layout-fixture.mjs';
import { seedPlans } from '../../backend/finance-catalog/tests/plans-layout-fixture.mjs';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const routes = {
	nutrition: 'Nutrizione',
	stats: 'Salute e statistiche',
	dashboard: 'Dashboard',
	calendar: 'Calendario',
	activities: 'Attivit\u00e0',
	overview: 'Patrimonio e flussi',
	bloom: 'Bloom',
	movements: 'Movimenti',
	budget: 'Budget',
	plans: 'Piani',
	analysis: 'Analisi',
	catalog: 'Categorie',
	alerts: 'Avvisi',
	guide: 'Guida',
};
const review = process.env.LIFEOS_DESIGN_REVIEW;
const selectedRoutes = new Set((process.env.LIFEOS_DESIGN_ROUTES ?? '').split(',').map(id=>id.trim()).filter(Boolean));
for(const id of selectedRoutes) if(!(id in routes)) throw new Error('Unknown review route '+id);
const widths = review ? [320,375,768,1440,2560] : [320, 360, 375, 393, 414, 430, 768, 1024, 1440, 1920];
const transitions = [370, 371, 372, 475, 476, 477, 767, 769, 949, 950, 951, 485, 486, 487, 499, 500, 501];
const focused = new Set(['dashboard', 'nutrition', 'calendar', 'stats', 'overview', 'movements', 'budget', 'plans', 'analysis', 'catalog']);
const day = '2026-10-15',
	out = join(process.env.TEMP, 'lifeos-content-grid-audit-' + (process.argv[2] || 'baseline'));
mkdirSync(out, { recursive: true });
const app = await startAuthenticatedStage();
let browser;
try {
	await seedCatalog(app.DB);
	await seedPlans(app.DB);
	await app.DB.batch([
		app.DB.prepare(
			"INSERT INTO movements(source_row,category,amount,actual_date,account,status,movement_type,description) VALUES(600,'Benzina',-1234.56,'2026-10-15','Trade Republic','Eseguito','Spesa',?)",
		).bind('Pagamento sintetico manutenzione annuale, assicurazione automobile e riparazioni straordinarie'),
		app.DB.prepare("INSERT INTO finance_movement_category_v2 VALUES('synthetic',600,'fuel','Benzina','manual',1)"),
		app.DB.prepare(
			'INSERT INTO web_food_diary(id,day,at,name,grams,kcal,protein,carbs,fat,fibre,revision,modified,app) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)',
		).bind(
			'00000000-0000-4000-8000-000000000701',
			day,
			day + 'T12:00:00Z',
			'Piatto sintetico con ingredienti e preparazioni lunghe, pasta, pollo e verdure',
			450,
			2345.67,
			137.8,
			312.9,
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
		app.DB.prepare('UPDATE os_events SET title=? WHERE id=1').bind('Appuntamento sintetico di manutenzione e pianificazione settimanale'),
		app.DB.prepare('UPDATE os_tasks SET title=? WHERE id=1').bind(
			'Controllare la manutenzione programmata e verificare tutti i dettagli prima di confermare',
		),
	]);
	browser = await chromium.launch({ channel: 'chrome', headless: true });
	const page = await browser.newPage({ viewport: { width: 375, height: 900 }, reducedMotion: 'reduce', colorScheme: review === 'light' ? 'light' : 'dark' });
	await app.authorize(page);
	await page.clock.setFixedTime(new Date(day + 'T12:00:00Z'));
	page.setDefaultTimeout(7500);
	await page.goto(app.url);
	const records = [];
	const settle = async () => {
		await page.waitForFunction(
			() =>
				![...document.querySelectorAll('main [role="status"]')].some((e) =>
					/Aggiornamento|Caricamento|Ricerca\./.test(e.textContent || ''),
				),
		);
		await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
	};
	async function measure(id, width, variant = 'default') {
		await page.setViewportSize({ width, height: 900 });
		if (review === 'diary') await page.evaluate(() => document.activeElement?.blur());
		await page.evaluate(() => scrollTo(0, 0));
		await settle();
		const result = await page.evaluate(() => {
			const round = (n) => Math.round(n * 10) / 10;
			const box = (e) => {
				const r = e.getBoundingClientRect();
				return { x: round(r.x), y: round(r.y), w: round(r.width), h: round(r.height), right: round(r.right), bottom: round(r.bottom) };
			};
			const visible = (e) =>
				e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden' && e.getBoundingClientRect().width > 0;
			const desc = (e) => ({
				tag: e.tagName.toLowerCase(),
				cls: typeof e.className === 'string' ? e.className : '',
				text: e.textContent.trim().slice(0, 110),
			});
			const main = document.querySelector('main');
			const grids = [
				...main.querySelectorAll(
					'.panel,.metric-grid,.catalog-grid,.nutrition-layout,.nutrition-macros,.nutrition-nutrients,.dashboard-metrics,.dashboard-columns,.budget-hero,.budget-detail-grid,.filter-grid,.bloom-layout,.calendar-grid,.nutrition-chart,.actions:has(>[role="group"]),.period-filter',
				),
			].filter((e) => visible(e) && !e.closest('.page-header'));
			const geometry = grids.map((e) => {
				const css = getComputedStyle(e),
					b = box(e);
				const children = [...e.children].filter(visible).map((c) => ({ ...desc(c), ...box(c) }));
				const tracks = css.gridTemplateColumns
					.split(' ')
					.map((x) => parseFloat(x))
					.filter((x) => Number.isFinite(x) && x > 0);
				const groups = [];
				for (const c of children) {
					let row = groups.find((g) => Math.abs(g.y - c.y) < 2);
					if (!row) {
						row = { y: c.y, n: 0, left: c.x, right: c.right };
						groups.push(row);
					}
					row.n++;
					row.left = Math.min(row.left, c.x);
					row.right = Math.max(row.right, c.right);
				}
				return {
					...desc(e),
					...b,
					display: css.display,
					columns: css.gridTemplateColumns,
					tracks: tracks.length,
					gap: css.columnGap,
					justify: css.justifyContent,
					rows: groups,
					children: children.length <= 20 ? children : children.slice(0, 4).concat(children.slice(-1)),
					scroll: e.scrollWidth - e.clientWidth,
				};
			});
			const issues = [];
			for (const e of main.querySelectorAll('*')) {
				if (
					!visible(e) ||
					e.closest('.page-header') ||
					e.closest('svg') ||
					e.closest('.digit') ||
					e.closest('.food-results') ||
					e.classList.contains('bloom-list-preview') ||
					e.closest('.bloom-markdown')
				)
					continue;
				const b = box(e),
					p = e.parentElement;
				if (!p || p === main) continue;
				const c = getComputedStyle(e),
					pc = getComputedStyle(p),
					pb = box(p);
				if (
					['inline', 'contents'].includes(c.display) ||
					['inline', 'contents'].includes(pc.display) ||
					e.matches('input,select,textarea,option') ||
					e instanceof SVGElement
				)
					continue;
				const scroll = e.scrollWidth - e.clientWidth,
					delta = b.right - pb.right;
				if ((scroll > 2 && c.overflowX === 'visible') || delta > 2) {
					issues.push({ ...desc(e), ...b, scroll, parent: desc(p), parentRight: pb.right, delta: round(delta), overflow: c.overflowX });
				}
			}
			const controls = [...main.querySelectorAll('button,select,input:not([type="checkbox"]),a')]
				.filter((e) => e.getClientRects().length && !e.closest('.page-header') && getComputedStyle(e).visibility !== 'hidden')
				.map((e) => {
					const b = box(e),
						clip = [];
					for (let a = e.parentElement; a && a !== main; a = a.parentElement) {
						const css = getComputedStyle(a);
						if (!['hidden', 'clip', 'auto', 'scroll'].includes(css.overflowX)) continue;
						const r = a.getBoundingClientRect();
						if (b.x < r.left - 1 || b.right > r.right + 1) clip.push(desc(a));
					}
					return {
						...desc(e),
						...b,
						primary: e.classList.contains('button--primary'),
						scroll: e.scrollWidth - e.clientWidth,
						clipped: clip,
					};
				});
			const badControls = controls.filter((e) => e.primary && (e.w < 43.9 || e.h < 43.9 || e.scroll > 1 || e.clipped.length));
			const period = [...main.querySelectorAll('[role="group"]')]
				.filter((e) => visible(e) && e.getAttribute('aria-label')?.includes('Periodo'))
				.map((e) => ({
					group: box(e),
					buttons: [...e.querySelectorAll('button')].map((b) => ({ ...desc(b), ...box(b) })),
					parent: box(e.parentElement),
					select: e.parentElement.querySelector('select') ? box(e.parentElement.querySelector('select')) : null,
				}));
			return {
				main: box(main),
				viewportOverflow: document.documentElement.scrollWidth - innerWidth,
				geometry,
				issues,
				period,
				controlCount: controls.length,
				badControls,
			};
		});
		records.push({ id, width, variant, ...result });
		if (review || (id === 'nutrition' || id === 'stats') && [375, 430, 768, 1920].includes(width))
			await page.screenshot({ path: join(out, id + '-' + variant + '-' + width + '.png') });
	}
	for (const [id, title] of Object.entries(routes)) {
		if (selectedRoutes.size && !selectedRoutes.has(id)) continue;
		if ((review === 'calories' || review === 'diary') && id !== 'nutrition') continue;
		await page.evaluate((id) => (location.hash = id), id);
		await page.getByRole('heading', { name: title, exact: true }).first().waitFor();
		if (id === 'nutrition') {
			await page.getByLabel('Giorno', { exact: true }).fill(day);
			await page.getByText('Piatto sintetico con ingredienti e preparazioni lunghe, pasta, pollo e verdure', { exact: true }).waitFor();
		}
		if (id === 'stats') {
			await page.getByLabel('Giorno', { exact: true }).fill(day);
			await page.getByRole('img', { name: 'Andamento Peso', exact: true }).waitFor();
		}
		if (id === 'catalog') await page.getByText('Benzina', { exact: true }).waitFor();
		await settle();
		if (review === 'calories') await page.addStyleTag({path: fileURLToPath(new URL('./fixtures/nutrition-preview.css', import.meta.url))});
        for (const width of !review && focused.has(id) ? [...new Set([...widths, ...transitions])].sort((a, b) => a - b) : widths)
			await measure(id, width);
		if (review === 'diary') {
			const details = page.getByText('Tutti i 30 micronutrienti', { exact: true });
			await details.click();
			if ((await page.locator('[data-nutrient-row]:visible').count()) !== 30) throw Error('Expected 30 micronutrients');
			await details.click();
			await page.getByRole('button', { name: 'Aggiungi voce', exact: true }).click();
			await page.getByRole('button', { name: 'Annulla', exact: true }).first().waitFor();
			continue;
		}
		if (id === 'stats') {
			await page.getByRole('button', { name: '365 g', exact: true }).click();
			await page.locator('.nutrition-chart > span').nth(364).waitFor({ state: 'attached' });
			for (const width of widths) await measure(id, width, '365');
		}
		if (id === 'nutrition') {
			await page.getByRole('button', { name: 'Statistiche', exact: true }).click();
			await page.getByRole('img', { name: /Andamento di/ }).waitFor();
			for (const width of widths) await measure(id, width, 'statistics');
			await page.getByRole('button', { name: '365 g', exact: true }).click();
			await page.locator('.nutrition-chart > span').nth(364).waitFor({ state: 'attached' });
			for (const width of widths) await measure(id, width, 'statistics365');
		}
		console.log(
			id,
			records.filter((r) => r.id === id).length,
			records.filter((r) => r.id === id).map((r) => [r.width, r.variant, r.viewportOverflow, r.issues.length, r.badControls.length]),
		);
	}
	writeFileSync(join(out, 'audit.json'), JSON.stringify(records, null, 2));
	console.log('AUDIT', out, 'records', records.length);
} finally {
	await browser?.close();
	await app.close();
}
