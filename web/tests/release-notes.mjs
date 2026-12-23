import { chromium } from 'playwright';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const release = readFileSync(process.argv[2] || new URL('../local-preview/site-release.html',import.meta.url),'utf8');
const offline = readFileSync(process.argv[3] || new URL('../local-preview/site-test.html',import.meta.url),'utf8');
const releaseId = 'web-ui-2026-12-23-webmax-17d9ce0';
const key = 'lifeos:release-notes:'+releaseId;
const titles = ['Diario più leggibile','Inserimenti senza ripetizioni','Finanza con dati verificabili','Note più facili da scrivere','Controlli e calendario coerenti'];
function fragment(html){
 const start=html.indexOf('<dialog class="os-release" id="os-release"');
 assert.ok(start>0);
 return html.slice(html.lastIndexOf('<style>',start),html.indexOf('</script>',start)+9);
}
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH});
try{
 for(const width of [320,375,1366]){
  const context=await browser.newContext({viewport:{width,height:844},reducedMotion:'reduce'});
  const page=await context.newPage();page.setDefaultTimeout(3000);
  let html=fragment(release);
  await page.route('**/*',r=>r.fulfill({contentType:'text/html; charset=utf-8',body:'<!doctype html><button id="outside">Focus</button>'+html}));
  await page.addInitScript(()=>localStorage.setItem('lifeos:release-notes:web-ui-2026-12-22','1'));
  const ready=()=>page.evaluate(()=>document.dispatchEvent(new Event('lifeos:ready')));
  const dialog=page.locator('#os-release');
  await page.goto('https://lifeos.invalid/');
  assert.equal(await dialog.isVisible(),false);
  // A ready event during another editor must not consume this release.
  await page.evaluate(()=>{const el=document.createElement('div');el.className='modal-wrap';el.id='existing-editor';document.body.append(el)});
  await ready();assert.equal(await dialog.isVisible(),false);
  assert.equal(await page.evaluate(k=>localStorage.getItem(k),key),null);
  await page.evaluate(()=>document.querySelector('#existing-editor').remove());
  await page.reload();await page.locator('#outside').focus();await ready();
  assert.equal(await dialog.isVisible(),true);assert.equal(await dialog.locator('h3').innerText(),titles[0]);
  assert.equal(await page.evaluate(k=>localStorage.getItem(k),key),'1');
  await page.keyboard.press('ArrowRight');
  assert.equal(await dialog.locator('h3').innerText(),titles[1]);
  await page.keyboard.press('ArrowLeft');
  assert.equal(await dialog.locator('h3').innerText(),titles[0]);
  // Touch event path (synthetic only): swipe changes slide; vertical scroll does not.
  await dialog.locator('.os-release-slide').evaluate(el=>{
    const point=(x,y)=>new Touch({identifier:1,target:el,clientX:x,clientY:y});
    el.dispatchEvent(new TouchEvent('touchstart',{touches:[point(120,50)]}));
    el.dispatchEvent(new TouchEvent('touchend',{changedTouches:[point(40,52)]}));
  });
  assert.equal(await dialog.locator('h3').innerText(),titles[1]);
  await dialog.locator('.os-release-slide').evaluate(el=>{
    const point=(x,y)=>new Touch({identifier:1,target:el,clientX:x,clientY:y});
    el.dispatchEvent(new TouchEvent('touchstart',{touches:[point(100,50)]}));
    el.dispatchEvent(new TouchEvent('touchend',{changedTouches:[point(102,110)]}));
  });
  assert.equal(await dialog.locator('h3').innerText(),titles[1]);
  await page.keyboard.press('ArrowLeft');
  for(const [i,title] of titles.entries()){
   assert.equal(await dialog.locator('h3').innerText(),title);
   assert.ok(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth));
   assert.equal(await dialog.locator('.os-release-dots [aria-current="true"]').count(),1);
   assert.match(await dialog.locator('[role=status]').innerText(),new RegExp((i+1)+' di '+titles.length));
   assert.equal(await dialog.locator('.os-release-slide').evaluate(e=>e.getAnimations().length),0);
   if(i===1){
    await dialog.locator('[data-release-prev]').click();assert.equal(await dialog.locator('h3').innerText(),titles[0]);
    await dialog.locator('.os-release-dots button').nth(1).click();assert.equal(await dialog.locator('h3').innerText(),title);
   }
   await dialog.locator('[data-release-next]').click();
  }
  assert.equal(await dialog.isVisible(),false);await page.waitForFunction(()=>document.activeElement.id==='outside');
  await page.reload();await ready();assert.equal(await dialog.isVisible(),false);
  // Early dismiss and Escape consume the release once as intended.
  await page.evaluate(k=>localStorage.removeItem(k),key);await page.reload();await ready();
  await dialog.locator('[data-release-close]').click();await page.reload();await ready();assert.equal(await dialog.isVisible(),false);
  await page.evaluate(k=>localStorage.removeItem(k),key);await page.reload();await ready();
  await page.keyboard.press('Escape');await page.reload();await ready();assert.equal(await dialog.isVisible(),false);
  // Guarded preview must never consume the published-version storage key.
  await page.evaluate(k=>localStorage.removeItem(k),key);html=fragment(offline);await page.reload();await ready();
  assert.equal(await dialog.isVisible(),false);assert.equal(await page.evaluate(k=>localStorage.getItem(k),key),null);
  const text=await page.locator('body').textContent();assert.ok(!text.includes('iPhone')&&!text.includes('già pubblicato'));
  console.log(width,'release id, previous release seen, editor protection, carousel navigation, reduced motion, dismiss / Escape, no preview trigger');
  await context.close();
 }
 // Exercise the real guarded candidate entry, not only its carousel fragment.
 const page=await browser.newPage({viewport:{width:375,height:844}});
 await page.route('**/*',r=>r.request().isNavigationRequest()?r.fulfill({contentType:'text/html; charset=utf-8',body:offline}):r.abort());
 await page.goto('https://lifeos.invalid/');
 await page.waitForSelector('.loSummary button');
 await page.evaluate(()=>document.dispatchEvent(new Event('lifeos:ready')));
 assert.equal(await page.locator('#os-release').isVisible(),false);
 assert.equal(await page.evaluate(k=>localStorage.getItem(k),key),null);
 console.log('actual guarded website ready: no release dialog or seen key');
 await page.close();
}finally{await browser.close()}
