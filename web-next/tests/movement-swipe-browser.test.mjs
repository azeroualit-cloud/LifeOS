import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startAuthenticatedStage } from './helpers/authenticated-stage.mjs';
const exact = (name) => ({ name, exact: true }),
	masked = '\u2022\u2022\u2022\u2022 \u20ac';
const frame = (p) => p.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
test(
	'Finance movement touch swipe opens only the existing editor; blocked/noneditable/cancel/vertical gestures never write',
	{ timeout: 45000 },
	async () => {
		const s = await startAuthenticatedStage();
		let browser, release;
		try {
			await s.DB.batch([
				s.DB.prepare(
					"INSERT INTO movements(source_row,description,category,amount,actual_date,account,status,movement_type) VALUES(88,'Swipe editable expense fixture','Benzina',-42.37,'2026-10-15','Trade Republic','Eseguito','Spesa'),(89,'Swipe unpaired transfer fixture','',-60,'2026-10-15','Trade Republic','Eseguito','Trasferimento')",
				),
				s.DB.prepare("INSERT INTO finance_movement_category_v2 VALUES('synthetic',88,'fuel','Benzina','manual',1)"),
				s.DB.prepare("UPDATE movements SET transfer_id='synthetic-incomplete-pair' WHERE source_row=89"),
			]);
			const before = (await s.DB.prepare('SELECT * FROM movements ORDER BY source_row').all()).results;
			browser = await chromium.launch({ channel: 'chrome', headless: true });
			const context = await browser.newContext({
					viewport: { width: 375, height: 900 },
					hasTouch: true,
					isMobile: true,
					reducedMotion: 'reduce',
				}),
				p = await context.newPage();
			p.setDefaultTimeout(7500);
			await p.clock.setFixedTime(new Date('2026-10-15T12:00:00Z'));
			await s.authorize(p);
			await p.goto(s.url + '/#movements');
			const row = (title) => p.locator('.movement-list > li').filter({ hasText: title }),
				good = row('Swipe editable expense fixture'),
				bad = row('Swipe unpaired transfer fixture'),
				edit = good.getByRole('button', exact('Modifica movimento')),
				heading = p.getByRole('heading', exact('Modifica movimento'));
			await edit.and(p.locator('button:enabled')).waitFor();
			await bad.waitFor();
			assert.equal(await bad.getByRole('button', exact('Modifica movimento')).isDisabled(), true);
			const posts = [];
			p.on('request', (req) => {
				if (req.method() === 'POST' && new URL(req.url()).pathname.startsWith('/api/')) posts.push(req.postDataJSON());
			});
			const cdp = await context.newCDPSession(p);
			async function gesture(target, dx, dy, cancel = false, mouse = false) {
				await target.scrollIntoViewIfNeeded();
				const b = await target.boundingBox();
				assert.ok(b);
				const x = dx > 0 ? b.x + 10 : b.x + b.width - 10,
					y = b.y + Math.min(b.height / 2, 20);
				assert.ok(x + dx > 0 && x + dx < 375, 'touch inside viewport');
				if (mouse) {
					await p.mouse.move(x, y);
					await p.mouse.down();
					await p.mouse.move(x + dx, y + dy, { steps: 5 });
					await p.mouse.up();
				} else {
					await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
					for (let i = 1; i <= 5; i++)
						await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + (dx * i) / 5, y: y + (dy * i) / 5 }] });
					await cdp.send('Input.dispatchTouchEvent', { type: cancel ? 'touchCancel' : 'touchEnd', touchPoints: [] });
				}
				await frame(p);
			}
			async function absent() {
				assert.equal(await heading.count(), 0);
				assert.equal(posts.length, 0);
			}
			// A real CDP touch gesture over the direct text grid cell, never the action rail.
			const area = good.locator(':scope > div').first();
			await gesture(area, -5, 45);
			await absent();
			await gesture(area, -100, 0, true);
			await absent();
			await gesture(area, 100, 0);
			await absent();
			await gesture(area, -20, 0);
			await absent();
			await gesture(area, -100, 0, false, true);
			await absent();
			await gesture(bad.locator(':scope > div').first(), -100, 0);
			await absent();
			let entered;
			const held = new Promise((r) => (entered = r)),
				hold = new Promise((r) => (release = r));
			const trap = async (r) => {
				const target = await r.fetch();
				entered();
				await hold;
				await r.fulfill({ response: target });
			};
			await p.route('**/api/v2/finance/movements?*', trap);
			await p.getByRole('button', exact('Aggiorna')).click();
			await held;
			assert.equal(await edit.isDisabled(), true);
			await gesture(area, -100, 0);
			await absent();
			release();
			await edit.and(p.locator('button:enabled')).waitFor();
			await p.unroute('**/api/v2/finance/movements?*', trap);
			await gesture(area, -100, 0);
			await heading.waitFor();
			assert.equal(await p.getByLabel('Descrizione modifica', { exact: true }).inputValue(), 'Swipe editable expense fixture');
			assert.equal(await heading.evaluate((e) => document.activeElement === e), true);
			assert.equal(posts.length, 0);
			await p.getByRole('button', exact('Annulla')).click();
			assert.equal(await edit.evaluate((e) => document.activeElement === e), true);
			await absent();
			await p.getByRole('button', exact('Nascondi importi')).click();
			assert.equal((await good.locator('.number').innerText()).replace(/\s/g, ''), masked.replace(/\s/g, ''));
			await gesture(area, -100, 0);
			await heading.waitFor();
			assert.equal(await p.getByLabel('Importo modifica', { exact: true }).inputValue(), masked);
			assert.equal(await p.getByLabel('Importo modifica', { exact: true }).isDisabled(), true);
			await p.getByRole('button', exact('Annulla')).click();
			assert.equal(await edit.evaluate((e) => document.activeElement === e), true);
			// The normal explicit button and keyboard path remain available.
			await p.getByRole('button', exact('Nascondi importi')).click();
			await edit.focus();
			await p.keyboard.press('Enter');
			await heading.waitFor();
			await p.getByRole('button', exact('Annulla')).click();
			assert.equal(await edit.evaluate((e) => document.activeElement === e), true);
			await absent();
			assert.deepEqual((await s.DB.prepare('SELECT * FROM movements ORDER BY source_row').all()).results, before);
			assert.equal(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
		} finally {
			release?.();
			await browser?.close();
			await s.close();
		}
	},
);
