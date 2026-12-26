import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startAuthenticatedStage } from './helpers/authenticated-stage.mjs';
const day = '2026-10-05';
const widths = [320, 375, 1440, 1792];
async function keyboardWalk(page) {
	await page.locator('main h1').focus();
	const visited = [];
	for (let i = 0; i < 35; i++) {
		await page.keyboard.press('Tab');
		const item = await page.evaluate(async () => {
			await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
			const e = document.activeElement,
				n = document.querySelector('.navigation'),
				a = e.getBoundingClientRect(),
				b = n.getBoundingClientRect();
			const id = e.matches('.dashboard-link')
				? 'calendar'
				: e.matches('.habit-row')
					? 'habit'
					: (e.getAttribute('data-dashboard-metric') ?? (e.matches('.web-layout-settings > summary') ? 'settings' : null));
			return {
				main: !!e.closest('main'),
				id,
				overlap: getComputedStyle(n).position === 'fixed' && a.y < b.bottom && a.bottom > b.y && a.x < b.right && a.right > b.x,
			};
		});
		if (!item.main) break;
		assert.equal(item.overlap, false, JSON.stringify(item));
		if (item.id) visited.push(item.id);
	}
	assert.deepEqual(visited, ['calendar', 'habit', 'habit', 'budget', 'calories', 'tasks', 'events', 'settings']);
}
for (const colorScheme of ['dark', 'light'])
	test(`approved Dashboard agenda and habits precede indicators, real 0/2/10 events at four widths (${colorScheme})`, async () => {
		const stage = await startAuthenticatedStage();
		let browser;
		try {
			await stage.DB.batch([
				stage.DB.prepare(
					"INSERT INTO movements(source_row,category,amount,actual_date,account,status,movement_type) VALUES(2,'Stipendio',1200,'2026-10-10','Trade Republic','Eseguito','Entrata')",
				),
				stage.DB.prepare("INSERT INTO finance_movement_category_v2 VALUES('synthetic',2,'salary','Stipendio','manual',1)"),
				stage.DB.prepare('INSERT INTO web_food_diary(id,day,at,name,kcal,revision,modified,app) VALUES(?,?,?,?,?,?,?,?)').bind(
					'00000000-0000-4000-8000-000000000701',
					day,
					day + 'T12:00:00Z',
					'Pasto sintetico',
					321,
					1,
					1,
					'{}',
				),
			]);
			browser = await chromium.launch({ channel: 'chrome', headless: true });
			for (const events of [0, 2, 10]) {
				if (events) {
					const low = events === 2 ? 0 : 2;
					for (let i = events - 1; i >= low; i--)
						await stage.DB.prepare(
							"INSERT INTO os_events(title,day,start_time,end_time,location,notes) VALUES(?,?,?,'18:00','Synthetic room','')",
						)
							.bind('Evento sintetico ' + (i + 1), day, `${String(8 + i).padStart(2, '0')}:00`)
							.run();
				}
				for (const width of widths) {
					const page = await browser.newPage({
						viewport: { width, height: width < 500 ? 812 : 950 },
						colorScheme,
						reducedMotion: 'reduce',
					});
					await stage.authorize(page);
					await page.goto(stage.url + `/?mobileNav=legacy#dashboard?day=${day}`);
					await page.getByRole('button', { name: 'Allenamento', exact: true }).waitFor();
					await page.locator('[data-dashboard-metric=calories]').getByText('321 kcal', { exact: true }).waitFor();
					const g = await page.evaluate(() => {
						const box = (e) => {
							const r = e.getBoundingClientRect();
							return { y: r.y, bottom: r.bottom };
						};
						const agenda = document.querySelector('.dashboard-columns > section:first-child'),
							habits = document.querySelector('.dashboard-columns > section:nth-child(2)'),
							metrics = document.querySelector('.dashboard-metrics'),
							settings = document.querySelector('.web-layout-settings'),
							first = document.querySelector('.habit-row'),
							nav = document.querySelector('.navigation');
						return {
							panelsBeforeMetrics: !!(agenda.compareDocumentPosition(metrics) & Node.DOCUMENT_POSITION_FOLLOWING),
							habitsBeforeMetrics: !!(habits.compareDocumentPosition(metrics) & Node.DOCUMENT_POSITION_FOLLOWING),
							settingsAfterMetrics: !!(metrics.compareDocumentPosition(settings) & Node.DOCUMENT_POSITION_FOLLOWING),
							agenda: box(agenda),
							habits: box(habits),
							metrics: box(metrics),
							firstHabit: box(first),
							nav: box(nav),
							overflow: document.documentElement.scrollWidth > innerWidth,
						};
					});
					assert.equal(g.overflow, false);
					assert.equal(g.panelsBeforeMetrics, true);
					assert.equal(g.habitsBeforeMetrics, true);
					assert.equal(g.settingsAfterMetrics, true);
					assert.ok(g.metrics.y >= g.habits.bottom);
					assert.deepEqual(
						await page.locator('.dashboard-columns > section:first-child .category-row strong').allTextContents(),
						Array.from({ length: events }, (_, i) => 'Evento sintetico ' + (i + 1)),
					);
					assert.equal(await page.getByText('Nessun incontro.', { exact: true }).count(), events === 0 ? 1 : 0);
					// Odometer renders one digit per span; its exact accessible number is the contract.
					assert.equal(await page.locator('[data-dashboard-metric=events] .odometer').getAttribute('aria-label'), String(events));
					assert.equal(await page.locator('[data-dashboard-metric=events] .odometer').textContent(), String(events));
					assert.equal(await page.locator('[data-dashboard-metric=tasks] small').innerText(), 'Attività aperte (totale)');
					assert.equal(await page.locator('[data-dashboard-metric=tasks]').getAttribute('href'), '#activities');
					assert.equal(await page.locator('[data-dashboard-metric=budget] small').innerText(), 'Budget residuo (mese)');
					assert.equal(await page.locator('.dashboard-link').getAttribute('href'), '#calendar?month=2026-10');
					if (events <= 2 && width === 375) assert.ok(g.firstHabit.bottom < g.nav.y);
					if (events === 10 && width === 375) assert.ok(g.metrics.y > g.nav.y, 'busy agenda intentionally scrolls indicators');
					if (width === 375 || width === 320) await keyboardWalk(page);
					console.log(JSON.stringify({ colorScheme, events, width, ...g }));
					await page.close();
				}
			}
		} finally {
			await browser?.close();
			await stage.close();
		}
	});
