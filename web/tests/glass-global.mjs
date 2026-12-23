import { chromium } from 'playwright';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';

assert.equal(process.argv.length,4,'Pass baseline and candidate guarded HTML paths');
const base=readFileSync(process.argv[2],'utf8');
const candidate=readFileSync(process.argv[3],'utf8');
console.log('candidate sha256',createHash('sha256').update(candidate).digest('hex'));
const browser = await chromium.launch({executablePath:process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe'});
const failures = [];
const selfCheck = base===candidate;
const modes = [[320,'dark'],[320,'light'],[393,'dark'],[393,'light'],[1440,'dark'],[1440,'light']];
const views = ['today','tasks','calendar','nutrition','overview','budget','analysis','movements','bloom','alerts','stats','admin'];
const check = (name, fn) => {try{fn()} catch(e){failures.push(name+': '+e.message);console.error('FAIL',name,e.message.slice(0,800));}};
async function setup(html,width,theme,options={}) {
  const page = await browser.newPage({viewport:{width,height:width<500?852:960},reducedMotion:'reduce',...options.context});
  if(options.fallback) await page.addInitScript(()=>Object.defineProperty(navigator,'userAgentData',{get:()=>undefined}));
  await page.route('**/*',r=>r.request().isNavigationRequest()?r.fulfill({body:html,contentType:'text/html'}):r.abort());
  await page.goto('https://lifeos.invalid/');
  await page.waitForSelector('.loSummary button');
  await page.evaluate(t=>{document.documentElement.dataset.theme=t},theme);
  return page;
}
const round = n=>Math.round(n*100)/100;
async function snapshot(page){
  return page.evaluate(()=>{
    const round=n=>Math.round(n*100)/100;
    const visible=e=>e.getClientRects().length&&!e.closest('svg')&&!['SCRIPT','STYLE','LINK','META','TEMPLATE'].includes(e.tagName)&&getComputedStyle(e).visibility!=='hidden';
    const nodes=[...document.querySelectorAll('body *')].filter(visible);
    // Compare canonical visible layout, excluding injected hidden SVG, without counting
    // raw childNodes (hidden library filter defs and broken status timers are irrelevant).
    const layout=nodes.map(e=>{let r=e.getBoundingClientRect(),s=getComputedStyle(e);
      return [e.tagName,e.id,round(r.x),round(r.y),round(r.width),round(r.height),s.position];});
    const mats=nodes.filter(e=>e.matches('section.view :is(.os-card,.fh-card,.finance-chart,.finance-recent,[class$="-card"],[class$="-card-head"])'))
      .map(e=>{let s=getComputedStyle(e);return [e.tagName,e.id,s.backgroundColor,s.backgroundImage,s.boxShadow,s.backdropFilter,s.color];});
    const text=nodes.filter(e=>e.childElementCount===0).map(e=>e.textContent.trim()).filter(Boolean);
    return {layout,mats,text};
  });
}
async function navContrast(page){
  const shot=await page.screenshot();
  return page.evaluate(async data=>{
    const im=new Image(); im.src='data:image/png;base64,'+data;await im.decode();
    const canvas=document.createElement('canvas');canvas.width=im.width;canvas.height=im.height;
    const ctx=canvas.getContext('2d');ctx.drawImage(im,0,0);
    const lin=v=>{v/=255;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4};
    const lum=rgb=>.2126*lin(rgb[0])+.7152*lin(rgb[1])+.0722*lin(rgb[2]);
    return [...document.querySelectorAll('.sidebar .nav button')].filter(e=>e.getClientRects().length).map(e=>{
      const svg=e.querySelector('svg'),r=svg?.getBoundingClientRect();
      if(!r)return null;
      const col=(getComputedStyle(svg).color.match(/[\d.]+/g)||[]).slice(0,3).map(Number);
      if(col.length!==3)return null;
      const points=[[r.x-2,r.y+r.height/2],[r.right+2,r.y+r.height/2],[r.x+r.width/2,r.y-2],[r.x+r.width/2,r.bottom+2]];
      const ratios=points.map(([x,y])=>{let bg=ctx.getImageData(Math.round(x),Math.round(y),1,1).data;let a=lum(col),b=lum(bg);return (Math.max(a,b)+.05)/(Math.min(a,b)+.05)});
      return {id:e.dataset.view||'more',ratio:Math.round(Math.min(...ratios)*100)/100};
    }).filter(Boolean);
  },shot.toString('base64'));
}
async function inspect(page){
  return page.evaluate(()=>({
    supported:window.__lifeosGlass?.supported??null,count:window.__lifeosGlass?.count??null,
    surfaces:[...document.querySelectorAll('.lifeos-lg')].map(e=>{
      const s=getComputedStyle(e),r=e.getBoundingClientRect();return {
        tag:e.tagName,id:e.id,role:e.dataset.lifeosLgRole,position:s.position,
        visible:!!(r.width&&r.height&&s.visibility!=='hidden'),filter:s.backdropFilter,handle:!!window.LiquidGlass?.get?.(e),
        card:e.matches('section.view :is(.os-card,.fh-card,.finance-chart,.finance-recent,[class$="-card"])'),
        sidebar:e.matches('.sidebar'),sheet:e.matches('.nav-more-sheet'),zoom:e.matches('.b99-zoom button')&&getComputedStyle(e.closest('.b99-zoom')).position==='absolute'
      };
    }),
    filters:document.querySelectorAll('filter[id^="lg"]:has(feDisplacementMap)').length
  }));
}
function validateState(s,w,label,opts={}){
  if(selfCheck)return;
  check(label+' count',()=>assert.equal(s.count,s.surfaces.length));
  check(label+' filter/handle lifecycle',()=>{assert.equal(s.filters,s.supported?s.surfaces.length:0);for(const surface of s.surfaces)assert.ok(surface.handle,JSON.stringify(surface));});
  check(label+' visible floating-only',()=>{for(const e of s.surfaces){
    assert.ok(e.visible,JSON.stringify(e)); assert.ok(!e.card,JSON.stringify(e));
    assert.ok(['floating','dialog','popover'].includes(e.role),JSON.stringify(e));
    if(e.sidebar)assert.equal(e.position,'fixed');
    if(e.role==='floating')assert.ok(e.position==='fixed'||e.sheet||e.zoom,JSON.stringify(e));
    if(!opts.suppressed)assert.ok(opts.fallback?e.filter.includes('blur(')&&!e.filter.includes('url('):e.filter.includes('url('),JSON.stringify(e));
  }});
  if(w<500&&!opts.suppressed)check(label+' mobile bar',()=>assert.ok(s.surfaces.some(s=>s.sidebar)));
  if(w>1000)check(label+' desktop sidebar not glass',()=>assert.ok(!s.surfaces.some(s=>s.sidebar)));
}
async function waitStable(page,view){
  await page.evaluate(v=>{setView(v);window.scrollTo(0,0)},view);
  await page.waitForSelector('#'+view+'.active');
  await page.waitForTimeout(360);
}
function compare(label,b,c){
  // Report only the first difference; complete arrays would swamp output.
  for(const key of ['layout','mats','text'])check(label+' '+key,()=>{
    if(b[key].length!==c[key].length)throw Error('node count '+b[key].length+' vs '+c[key].length);
    for(let i=0;i<b[key].length;i++)if(JSON.stringify(b[key][i])!==JSON.stringify(c[key][i]))throw Error('index '+i+' '+JSON.stringify(b[key][i])+' != '+JSON.stringify(c[key][i]));
  });
}
try{
  for(const [w,t] of (process.env.GLASS_RESIZE_ONLY?[]:modes)){
    const [b,c]=await Promise.all([setup(base,w,t),setup(candidate,w,t)]);
    for(const v of views){
      await Promise.all([waitStable(b,v),waitStable(c,v)]);
      compare(w+' '+t+' '+v,await snapshot(b),await snapshot(c));
      validateState(await inspect(c),w,w+' '+t+' '+v);
    }
    await Promise.all([waitStable(b,'overview'),waitStable(c,'overview')]);
    await Promise.all([b.getByRole('button',{name:'Nuova spesa',exact:true}).click(),c.getByRole('button',{name:'Nuova spesa',exact:true}).click()]);
    await Promise.all([b.waitForSelector('#dialog .modal'),c.waitForSelector('#dialog .modal')]);await c.waitForTimeout(350);
    compare(w+' '+t+' expense dialog',await snapshot(b),await snapshot(c));
    const opened=await inspect(c);validateState(opened,w,w+' '+t+' dialog');
    if(!selfCheck)check(w+' '+t+' dialog attached',()=>assert.ok(opened.surfaces.some(e=>e.role==='dialog')));
    await Promise.all([b.locator('#dialog .modal .form-actions button').filter({hasText:'Annulla'}).click(),c.locator('#dialog .modal .form-actions button').filter({hasText:'Annulla'}).click()]);await c.waitForTimeout(350);
    check(w+' '+t+' cleanup',()=>assert.ok(c));const closed=await inspect(c);
    check(w+' '+t+' no stale dialog',()=>assert.ok(!closed.surfaces.some(e=>e.role==='dialog')));
    validateState(closed,w,w+' '+t+' after dialog close');
    if(w===393){
      await Promise.all([b.evaluate(()=>window.scrollTo(0,500)),c.evaluate(()=>window.scrollTo(0,500))]);
      const bContrast=await navContrast(b),cContrast=await navContrast(c);
      console.log(w,t,'nav contrast over content',bContrast,cContrast);
      check(w+' '+t+' nav icon contrast not materially degraded',()=>{
        for(const n of cContrast){let previous=bContrast.find(i=>i.id===n.id);if(previous&&previous.ratio>=3)assert.ok(n.ratio>=3,JSON.stringify({previous,n}));}
      });
      await Promise.all([b.locator('[data-nav-more]').click(),c.locator('[data-nav-more]').click()]);
      await c.waitForTimeout(350);
      compare(w+' '+t+' menu',await snapshot(b),await snapshot(c));
      const menu=await inspect(c);validateState(menu,w,w+' '+t+' menu');
      if(!selfCheck)check(w+' '+t+' menu attached',()=>assert.ok(menu.surfaces.some(e=>e.sheet)));
      const menuGeom=await c.locator('.nav-more-sheet').evaluate(e=>{let z=e.getBoundingClientRect(),n=e.closest('.sidebar').getBoundingClientRect();return [z.bottom,n.top,z.left,z.right,innerWidth]});
      check(w+' '+t+' menu anchored',()=>assert.ok(menuGeom[0]<=menuGeom[1]&&menuGeom[2]>=0&&menuGeom[3]<=menuGeom[4]+1,JSON.stringify(menuGeom)));
      await Promise.all([b.locator('.nav-more-sheet button[data-view="bloom"]').click(),c.locator('.nav-more-sheet button[data-view="bloom"]').click()]);
      await Promise.all([b.waitForSelector('#bloom.active'),c.waitForSelector('#bloom.active')]);await c.waitForTimeout(350);
      compare(w+' '+t+' bloom after menu tap',await snapshot(b),await snapshot(c));
      await Promise.all([b.locator('[data-nav-more]').focus(),c.locator('[data-nav-more]').focus()]);
      await Promise.all([b.keyboard.press('Enter'),c.keyboard.press('Enter')]);await c.waitForTimeout(200);
      await Promise.all([b.keyboard.press('Home'),c.keyboard.press('Home')]);
      const focusState=async p=>p.evaluate(()=>[document.activeElement?.tagName,document.activeElement?.dataset.view||document.activeElement?.id||document.activeElement?.textContent.trim()]);
      const bf=await focusState(b),cf=await focusState(c);
      check(w+' '+t+' menu focus matches',()=>assert.deepEqual(cf,bf));
      await Promise.all([b.keyboard.press('Escape'),c.keyboard.press('Escape')]);await c.waitForTimeout(250);
      const br=await focusState(b),cr=await focusState(c);
      check(w+' '+t+' Escape focus restore',()=>assert.deepEqual(cr,br));
      const after=await inspect(c);check(w+' '+t+' no stale menu',()=>assert.ok(!after.surfaces.some(e=>e.sheet)));
      validateState(after,w,w+' '+t+' after menu close');
      await Promise.all([b.locator('.nav button[data-view="calendar"]').click(),c.locator('.nav button[data-view="calendar"]').click()]);
      await c.waitForSelector('#calendar.active');await c.waitForTimeout(350);
      compare(w+' '+t+' calendar after tap',await snapshot(b),await snapshot(c));
    }
    console.log(w,t,'completed',views.length,'views + dialog/menu flows');
    await Promise.all([b.close(),c.close()]);
  }
  if(!selfCheck){
    const [b,c]=await Promise.all([setup(base,393,'dark'),setup(candidate,393,'dark')]);
    await Promise.all([waitStable(b,'overview'),waitStable(c,'overview')]);
    for(const width of [1440,393]){
      await Promise.all([b.setViewportSize({width,height:width<500?852:960}),c.setViewportSize({width,height:width<500?852:960})]);
      await c.waitForTimeout(600);
      const state=await inspect(c);validateState(state,width,'resize '+width);
      compare('resize '+width,await snapshot(b),await snapshot(c));
      console.log('resize',width,state);
    }
    await Promise.all([b.close(),c.close()]);
  }
  if(!selfCheck&&!process.env.GLASS_RESIZE_ONLY)for(const [label,opts] of [['fallback',{fallback:true}],['forced-colors',{context:{forcedColors:'active'}}],['reduced-motion',{}]]){
    const p=await setup(candidate,393,'dark',opts);await waitStable(p,'overview');
    const s=await inspect(p);validateState(s,393,label,{fallback:label==='fallback',suppressed:label==='forced-colors'});
    if(label==='forced-colors')check(label,()=>assert.equal(s.surfaces.length,0));
    if(label==='fallback')check(label+' no physics',()=>assert.equal(s.supported,false));
    if(label==='reduced-motion'){
      const d=await p.locator('.lifeos-lg').first().evaluate(e=>({transition:getComputedStyle(e).transitionDuration,animation:getComputedStyle(e).animationDuration}));
      check(label,()=>assert.ok(d.transition.split(',').every(i=>parseFloat(i)<=.001)&&d.animation.split(',').every(i=>parseFloat(i)<=.001),JSON.stringify(d)));
    }
    await p.close();console.log(label,s);
  }
}finally{await browser.close();}
if(failures.length){console.error(failures.length+' regression failures');process.exitCode=1}else console.log('PASS all regression checks');






