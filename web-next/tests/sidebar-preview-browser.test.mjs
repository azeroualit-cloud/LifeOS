import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright';
import { startAuthenticatedStage } from './helpers/authenticated-stage.mjs';
import { join } from 'node:path';

for (const engine of [chromium, webkit])
	test(engine.name() + ' desktop sidebar disclosure and mobile continuity', async () => {
		const stage = await startAuthenticatedStage();
		let browser;
		try {
			browser = await engine.launch(engine === chromium ? { channel: 'chrome' } : {});
			const p = await browser.newPage({ viewport: { width: 1440, height: 900 }, colorScheme: 'dark', reducedMotion: 'reduce' });
			p.setDefaultTimeout(5000);
			await stage.authorize(p);
			await p.goto(stage.url + '/?sidebar=1&mobileNav=legacy#nutrition');
			const nav = p.getByRole('navigation');
			const toggle = nav.getByRole('button', { name: 'Sezioni Finanza' });
			await toggle.waitFor();
			const links = nav.getByRole('link');
			assert.equal(await links.count(), 14);
			assert.ok(await links.evaluateAll((xs) => xs.every((x) => x.offsetHeight >= 44 && x.offsetWidth >= 44)));
			await toggle.focus();
			await p.keyboard.press('Space');
			assert.equal(await links.count(), 9);
			await p.keyboard.press('Enter');
			await nav.getByRole('link', { name: 'Movimenti', exact: true }).waitFor();
			if (engine === chromium) {
				await p.keyboard.press('Tab');
				assert.equal(await p.evaluate(() => document.activeElement.hash), '#movements');
				await toggle.focus();
			}
			await p.keyboard.press('ArrowDown');
			assert.equal(await p.evaluate(() => document.activeElement.hash), '#movements');
			await p.keyboard.press('Enter');
			await nav.locator('[aria-current=page][href="#movements"]').waitFor();
			await p.evaluate(() => document.fonts.ready);
			if (process.env.SIDEBAR_OUTPUT) await nav.screenshot({ path: join(process.env.SIDEBAR_OUTPUT, engine.name() + '.png') });
			await p.setViewportSize({ width: 375, height: 720 });
			await toggle.waitFor({ state: 'detached' });
			assert.equal(await links.count(), 14);
			assert.equal(await links.nth(5).getAttribute('href'), '#bloom');
			assert.equal(await nav.locator('[aria-current=page]').getAttribute('href'), '#movements');
		} finally {
			await browser?.close();
			await stage.close();
		}
	});
