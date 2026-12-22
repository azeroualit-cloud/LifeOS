import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const html = readFileSync(process.argv[2] || new URL('../app.html', import.meta.url), 'utf8');
const css = readFileSync(new URL('../ui/controls.css', import.meta.url), 'utf8');
const sidebar = html.match(/<aside[^>]*class="sidebar"[^>]*>[\s\S]*?<\/aside>/)[0];
// The retired toolbar is tested on web/app.html. shared-ui.mjs measures the active one.
const actions = html.match(/<div class="finance-actions">.*?<\/div>/)?.[0] ?? '';
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH });
try {
  const page = await browser.newPage({ reducedMotion: 'reduce' });
  await page.route('**/*', route => route.abort());
  await page.setContent([...html.matchAll(/<style[^>]*>[\s\S]*?<\/style>/g)].map(m=>m[0]).join('') +
    '<style>'+css+'</style><div style="width:var(--sidebar,240px)">'+sidebar+'</div><div class="view active">'+actions+
    '<span class="due-badge">Oggi</span><button class="save">Salva</button></div>');
  const nav = page.locator('.sidebar .nav button:visible');
  const icon = nav.first().locator('svg');
  const center = async loc => { const r = await loc.boundingBox(); return r.x + r.width/2; };
  assert.ok(Math.abs(await center(icon) - await center(page.locator('.brand .mark'))) < 1);
  await page.keyboard.press('Tab');
  assert.equal(await nav.first().evaluate(b=>getComputedStyle(b).outlineStyle),'solid');
  await nav.nth(1).hover();
  assert.equal(await nav.nth(1).locator('svg').evaluate(s=>getComputedStyle(s).transform),'none');
  if (actions) {
    const pill = page.locator('.finance-actions button').first();
    assert.deepEqual(await pill.evaluate(b=>[b.offsetHeight >= 44,getComputedStyle(b).paddingLeft,getComputedStyle(b).paddingRight]),[true,'10px','20px']);
    assert.equal(await page.locator('.save').evaluate(b=>getComputedStyle(b).paddingLeft),'20px');
  }
  assert.ok((await page.locator('.due-badge').boundingBox()).height >= 20);
  await page.setViewportSize({width:390,height:844});
  assert.equal(await nav.first().evaluate(b=>getComputedStyle(b).flexDirection),'column');
  console.log('Controls OK');
} finally { await browser.close(); }
