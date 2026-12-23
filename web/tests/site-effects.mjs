import {chromium} from 'playwright';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {Script} from 'node:vm';
const folder=new URL('../local-preview/',import.meta.url);
const release=readFileSync(new URL('site-release.html',folder),'utf8');
const candidate=readFileSync(new URL('site-test.html',folder),'utf8');
const start='<style id="life-floating-1222">';
for(const text of [release,candidate]) {
  assert.equal(text.split(start).length,2);
  assert.ok(!text.includes('preview-tools'));
  for(const [,script] of text.matchAll(/<script(?:\s+id="[^"]+")?>([\s\S]*?)<\/script>/gi))new Script(script);
}
assert.equal(release.split(start)[1].split('</style>')[0],candidate.split(start)[1].split('</style>')[0]);
assert.equal(release.slice(release.lastIndexOf('<script>\n/*!')),candidate.slice(candidate.lastIndexOf('<script>\n/*!')));
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe'});
try{
  for(const width of [390,1366]){
    const p=await browser.newPage({viewport:{width,height:844},reducedMotion:'no-preference'});
    p.setDefaultTimeout(4500);
    const errors=[];
    p.on('pageerror',e=>errors.push(e.message));
    p.on('request',r=>{if(/^https?:/.test(r.url()))errors.push(r.url())});
    await p.goto(new URL('site-test.html',folder).href);
    await p.waitForSelector('.loSummary .life-pixels rect',{state:'attached'});
    await p.waitForSelector('.w9-ban tegaki-renderer');
    await p.waitForTimeout(3300);
    const state=await p.evaluate(()=>({
      lenses:[...document.querySelectorAll('.lifeos-lg')].map(e=>e.classList.contains('sidebar')?'sidebar':e.className),
      filter:getComputedStyle(document.querySelector('.sidebar')).backdropFilter,
      subtitle:getComputedStyle(document.querySelector('.d-sub')).color,
      icons:[...document.querySelectorAll('.sidebar .nav .nav-symbol')].filter(e=>e.clientWidth>0).length,
      speed:document.querySelector('tegaki-renderer').getAttribute('speed'),
      width:document.documentElement.scrollWidth
    }));
    console.log(width,state,errors);
    await p.screenshot({path:'web/local-preview/live-'+width+'.png'});
    assert.equal(state.speed,'1.6');
    assert.ok(state.icons>=4);
    assert.ok(await p.locator('.life-pixels').isVisible());
    assert.ok(await p.locator('.life-pixels rect').first().isVisible());
    assert.equal(state.width,width);
    assert.deepEqual(state.lenses,width===390?['sidebar']:[]);
    assert.equal(await p.locator('.loSummary .life-pixels').count(),1);
    assert.equal(await p.locator('[data-desk-go="habits"] .life-pixels').count(),1);
    if(width===390){
      assert.match(state.filter,/url\(.*#lg/);
      await p.evaluate(()=>{
        const stripes=document.createElement('div');
        stripes.id='test-stripes';
        stripes.style.cssText='position:fixed;bottom:0;left:0;right:0;height:100px;z-index:45;background:repeating-linear-gradient(45deg,red 0 16px,blue 16px 32px)';
        document.body.append(stripes);
      });
      const shot=()=>p.locator('.sidebar').screenshot({animations:'disabled'});
      const bent=await shot();
      await p.evaluate(()=>document.querySelectorAll('filter[id^=lg] feDisplacementMap').forEach(e=>e.setAttribute('scale','0')));
      await p.waitForTimeout(160);
      assert.ok(!bent.equals(await shot()),'Lens did not refract the test backdrop');
      await p.evaluate(()=>document.querySelector('#test-stripes').remove());
      await p.click('[data-nav-more]');
      await p.waitForSelector('.nav-more-sheet.lifeos-lg');
      await p.click('[data-nav-more]');
      await p.setViewportSize({width:1366,height:844});
      await p.waitForFunction(()=>!document.querySelector('.sidebar.lifeos-lg'));
    }
    await p.emulateMedia({reducedMotion:'reduce'});
    await p.waitForSelector('tegaki-renderer',{state:'detached'});
    for(const theme of ['light','dark']){
      await p.evaluate(t=>{document.documentElement.dataset.theme=t},theme);
      for(const view of ['tasks','calendar','movements','nutrition','bloom','today']){
        await p.evaluate(v=>setView(v),view);
        await p.waitForTimeout(100);
        assert.equal(await p.locator('.loSummary .lifeos-lg,.top .lifeos-lg,.card.lifeos-lg').count(),0);
      }
    }
    assert.deepEqual(errors,[]);
    await p.close();
  }
}finally{await browser.close()}
console.log('Verified production HTML',createHash('sha256').update(release).digest('hex'));
