import {test} from 'node:test';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {startAuthenticatedStage} from './helpers/authenticated-stage.mjs';
import {mkdir} from 'node:fs/promises';import {join} from 'node:path';

test('Floating glass attenuates a high-contrast background while retaining translucent response',async()=>{
 const s=await startAuthenticatedStage();let browser;
 try {
  browser=await chromium.launch({channel:'chrome',headless:true});
  for(const colorScheme of ['dark','light']){
   const p=await browser.newPage({viewport:{width:375,height:812},colorScheme,reducedMotion:'reduce'});await s.authorize(p);await p.goto(s.url+'/?mobileNav=1#nutrition');
   const nav=p.getByRole('navigation',{name:'Navigazione',exact:true});await p.locator('nav[data-lifeos-glass-role="floating"]').waitFor();
   await p.evaluate(()=>{const e=document.createElement('div');e.id='glass-fixture';Object.assign(e.style,{position:'fixed',inset:'0',zIndex:'4',pointerEvents:'none',background:'#000'});document.body.append(e);});
   const black=await nav.screenshot();await p.locator('#glass-fixture').evaluate(e=>e.style.background='#fff');const white=await nav.screenshot();
   const difference=await p.evaluate(async([a,b])=>{async function pixels(raw){const i=new Image();i.src='data:image/png;base64,'+raw;await i.decode();const c=document.createElement('canvas');c.width=i.width;c.height=i.height;const x=c.getContext('2d');x.drawImage(i,0,0);return {v:x.getImageData(0,0,c.width,c.height).data,w:c.width,h:c.height}}const x=await pixels(a),y=await pixels(b);let total=0,n=0;for(let j=8;j<x.h-8;j++)for(let i=8;i<x.w-8;i++){const k=(j*x.w+i)*4;for(let q=0;q<3;q++){total+=Math.abs(x.v[k+q]-y.v[k+q]);n++}}return total/n},[black.toString('base64'),white.toString('base64')]);
   console.log(colorScheme,difference); if(process.env.GLASS_CAPTURE){await mkdir(process.env.GLASS_CAPTURE,{recursive:true});await p.locator('#glass-fixture').evaluate(e=>e.style.background='repeating-linear-gradient(90deg, #000 0 8px,#fff 8px 16px)');await p.screenshot({path:join(process.env.GLASS_CAPTURE,`${colorScheme}.png`)});}
   assert.ok(difference>=4&&difference<=28,`${colorScheme}: backdrop can overpower text or glass is opaque (${difference})`);
   assert.equal(await p.locator('.panel').first().evaluate(e=>getComputedStyle(e).backdropFilter),'none');
   await p.close();
  }
 }finally{await browser?.close();await s.close()}
});
