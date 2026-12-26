import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startLocal } from '../../backend/finance-catalog/local/server.mjs';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';

test('Bloom writer exposes Save before long text and keeps destructive actions secondary',async()=>{
 const app=await startLocal();let browser;
 try {
  browser=await chromium.launch({channel:'chrome',headless:true});
  for(const width of [320,375,1440]){
   const p=await browser.newPage({viewport:{width,height:812}, reducedMotion:'reduce'});
   await p.goto(app.url+'/#bloom'); await p.getByRole('button',{name:'Nota esempio',exact:true}).click();
   const text=p.getByLabel('Testo',{exact:true});await text.waitFor();
   const save=p.getByRole('button',{name:'Salva nota',exact:true});await save.waitFor();
   const trash=p.getByRole('button',{name:'Sposta nel cestino',exact:true});await trash.waitFor();
   await p.evaluate(()=>scrollTo(0,0));
   const a=await save.boundingBox(),b=await text.boundingBox(),c=await trash.boundingBox();
   assert.ok(a.y+a.height<=b.y && a.y+a.height<700,`Save hidden below long note: ${JSON.stringify({a,b})}`);
   assert.ok(c.y>=b.y+b.height,'destructive operation should not occupy the writer toolbar');
   assert.ok(a.width>=44&&a.height>=44&&b.height>=320);
   assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
   if(process.env.BLOOM_EDITOR_CAPTURE){await mkdir(process.env.BLOOM_EDITOR_CAPTURE,{recursive:true});await p.screenshot({path:join(process.env.BLOOM_EDITOR_CAPTURE,`${width}.png`)});console.log(JSON.stringify({width,save:a,editor:b}));}
   await p.close();
  }
 } finally {await browser?.close();await app.close()}
});
