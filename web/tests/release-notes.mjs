import {chromium} from 'playwright';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';

const html=readFileSync(new URL('../local-preview/site-release.html',import.meta.url),'utf8');
const start=html.indexOf('<dialog class="os-release" id="os-release"');
assert.ok(start>0);
const fragment=html.slice(html.lastIndexOf('<style>',start),html.indexOf('</script>',start)+9);
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH});
try {
  for(const width of [390,1366]){
    const page=await browser.newPage({viewport:{width,height:844},reducedMotion:'reduce'});
    page.setDefaultTimeout(2500);
    await page.route('**/*',r=>r.fulfill({contentType:'text/html; charset=utf-8',body:'<!doctype html>'+fragment}));
    await page.goto('https://lifeos.invalid/');
    const ready=()=>page.evaluate(()=>document.dispatchEvent(new Event('lifeos:ready')));
    const dialog=page.locator('#os-release');
    assert.equal(await dialog.isVisible(),false);
    await ready();
    for(const title of ['Integratori nel diario','Avvisi di spesa','Numeri più facili da seguire']){
      assert.equal(await dialog.locator('h3').innerText(),title);
      assert.ok(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth));
      await dialog.locator('[data-release-next]').click();
    }
    assert.equal(await dialog.isVisible(),false);
    await page.reload();
    await ready();
    assert.equal(await dialog.isVisible(),false);
    console.log(width,'release notes once per browser profile OK');
  }
} finally { await browser.close(); }
