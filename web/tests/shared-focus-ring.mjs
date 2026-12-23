import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const [base,candidate]=process.argv.slice(2).map(p=>readFileSync(p,'utf8'));
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH});
const buttons={nav:'.sidebar .nav button[data-view]',nutrition:'.n98-seg button',calendar:'.os-month-header .os-times-month-open',alerts:'.al9-seg button',bloom:'.b100-rows .b100-row',overview:'.sc-mode button'};
try{for(const width of [320,375,1440]){
const metrics=new Map();
for(const [i,html] of [base,candidate].entries()){
 const page=await browser.newPage({viewport:{width,height:900},reducedMotion:'reduce'});
 await page.route('**/*',r=>r.request().isNavigationRequest()?r.fulfill({body:html,contentType:'text/html'}):r.abort());
 await page.goto('https://lifeos.invalid/');await page.waitForSelector('.loSummary button');
 for(const theme of ['dark','light']){
  await page.evaluate(t=>document.documentElement.dataset.theme=t,theme);
  for(const [view,selector] of Object.entries(buttons)){
   if(view!=='nav')await page.evaluate(v=>setView(v),view);
   const button=page.locator((view==='nav'?'':'#'+view+' ')+selector+':visible').first();await button.waitFor();
   await page.keyboard.press('Tab');await button.focus();
   const measure=()=>button.evaluate(e=>{const c=getComputedStyle(e),r=e.getBoundingClientRect();return {style:c.outlineStyle,width:c.outlineWidth,offset:c.outlineOffset,color:c.outlineColor,geometry:[r.width,r.height]}});
   const before=await measure();assert.equal(before.style,'solid');assert.equal(before.width,'2px');
   const key=theme+view;
   if(!i)metrics.set(key,before);
   else{
    assert.deepEqual(before,metrics.get(key),JSON.stringify({width,theme,view}));
    await page.evaluate(()=>document.documentElement.style.setProperty('--ui-focus-width','3px'));
    const after=await measure();assert.equal(after.width,'3px');assert.deepEqual(after.geometry,before.geometry);assert.equal(after.color,before.color);assert.equal(after.offset,before.offset);
    await page.evaluate(()=>document.documentElement.style.removeProperty('--ui-focus-width'));
   }
  }
 }
 await page.close();
}
console.log(width,'default focus computed styles preserved; shared focus width propagated across navigation and five pages without geometry or hue changes');
}}finally{await browser.close()}
