import {chromium} from 'playwright';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const html=readFileSync(process.argv[2],'utf8');const browser=await chromium.launch({executablePath:process.env.CHROME_PATH});
const actions={nutrition:'.n98-seg button,.n98-right .n3-btn,.n98-right .n98-round', calendar:'.os-month-header .os-times-month-open,.os-palette button',alerts:'.al9-ct .al9-btn,.al9-seg button,.al9-kv .al9-btn',bloom:'.b100-rows .b100-row,.b100-links button',overview:'.sc-mode button'};
try{for(const width of [320,375,1440,1792]){
  const mobile=width<761,page=await browser.newPage({viewport:{width,height:900},isMobile:mobile,hasTouch:mobile,reducedMotion:'reduce'});
  await page.route('**/*',r=>r.request().isNavigationRequest()?r.fulfill({body:html,contentType:'text/html'}):r.abort());await page.goto('https://lifeos.invalid/');await page.waitForSelector('.loSummary button');
  for(const [view,selector] of Object.entries(actions)){
    await page.evaluate(v=>setView(v),view);
    const buttons=page.locator(`#${view} :is(${selector}):visible`);
    await buttons.first().waitFor();
    const measure=()=>buttons.evaluateAll(els=>els.map(el=>{const r=el.getBoundingClientRect();return {text:el.textContent.trim(),x:r.x,y:r.y,w:r.width,h:r.height,parent:el.parentElement.className};}));
    for(const theme of ['dark','light']){
      await page.evaluate(t=>document.documentElement.dataset.theme=t,theme);
      const before=await measure();assert.ok(before.length>0,view);
      if(mobile){
        assert.ok(before.every(r=>r.h>=43.5&&r.w>=43.5),JSON.stringify({view,width,before}));
        for(let i=0;i<before.length;i++)for(let j=i+1;j<before.length;j++){const a=before[i],b=before[j];if(a.parent!==b.parent)continue;const overlapX=Math.min(a.x+a.w,b.x+b.w)-Math.max(a.x,b.x),overlapY=Math.min(a.y+a.h,b.y+b.h)-Math.max(a.y,b.y);assert.ok(overlapX<=1||overlapY<=1,JSON.stringify({view,width,a,b}));}
      }
      if(view==='nutrition'){
        const [prev,next]=before.filter(r=>['‹','›'].includes(r.text));
        assert.ok(Math.abs((prev.y+prev.h/2)-(next.y+next.h/2))<1,JSON.stringify({width,prev,next}));
        assert.ok(Math.abs(prev.w-prev.h)<1&&Math.abs(next.w-next.h)<1);
        if(!mobile)assert.equal(before.find(r=>r.text==='Diario').h,36);
      }
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);
      // Confirm a real hit target, not a pseudo-element that overlaps neighbors.
      if(mobile){
        const first=buttons.first();await first.scrollIntoViewIfNeeded();
        assert.equal(await first.evaluate(el=>{const r=el.getBoundingClientRect();return el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));}),true);
      }
      await page.keyboard.press('Tab');await buttons.first().focus();
      assert.equal(await buttons.first().evaluate(el=>getComputedStyle(el).outlineStyle),'solid');
      if(mobile){await page.evaluate(()=>document.documentElement.style.setProperty('--ui-target','50px'));const after=await measure();assert.ok(after.every(r=>r.h>=49.5&&r.w>=49.5),JSON.stringify({view,width,after}));await page.evaluate(()=>document.documentElement.style.removeProperty('--ui-target'));}
    }
  }
  console.log(width,'shared primary mobile actions, dense desktop, token propagation, focus and no overlap/overflow');await page.close();
}}finally{await browser.close()}
