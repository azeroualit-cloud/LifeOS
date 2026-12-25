import { chromium } from 'playwright';
import { startAuthenticatedStage } from './helpers/authenticated-stage.mjs';
import { mkdirSync } from 'node:fs';
const app = await startAuthenticatedStage();
const browser = await chromium.launch({ channel: 'chrome' });
const dir = '../../shell-1225';
mkdirSync(dir, { recursive: true });
try {
	const p = await browser.newPage({ colorScheme: 'dark', reducedMotion: 'reduce' });
	await app.authorize(p);
	await p.clock.setFixedTime(new Date('2026-10-15T12:00:00Z'));
	for (const [width, height] of [
		[2560, 1440],
		[1440, 900],
		[768, 800],
		[375, 812],
	])
		for (const variant of ['before', 'after']) {
			await p.setViewportSize({ width, height });
			await p.goto(app.url + '/?sidebar=' + (variant === 'before' ? '0' : '1') + '#dashboard');
			await p.locator('.dashboard-metrics').waitFor();
			await p.evaluate(() => document.fonts.ready);
			await p.screenshot({ path: dir + '/' + variant + width + '.png' });
			console.log(width, variant, await p.locator('.page').evaluate((e) => [e.offsetLeft, e.offsetWidth, e.scrollWidth]));
		}
} finally {
	await browser.close();
	await app.close();
}
