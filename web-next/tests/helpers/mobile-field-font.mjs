import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startAuthenticatedStage } from './authenticated-stage.mjs';

const cases = [
 ['nutrition','Macro a mano',['Nome voce','Proteine (g)','Fibre (g)']],
 ['activities','Nuova attività',['Titolo','Note']],
 ['movements','Nuovo movimento',['Descrizione','Importo','Note']],
 ['plans','Nuovo piano',['Nome piano','Importo piano']],
 ['alerts','Nuova regola',['Nome regola']],
];
export function mobileFieldFontGate(name,engine,opts) {
 test(name+' shared form font mobile and desktop, without changing semantics or overflow',async()=>{
  const stage=await startAuthenticatedStage(); let browser;
  try {
   browser=await engine.launch({headless:true,...opts});
   const issues=[];
   for(const [width,hasTouch,isMobile] of [[320,true,true],[393,true,true],[430,true,true],[767,false,false],[768,false,false],[1024,true,true],[1440,false,false]]) {
    const p=await browser.newPage({viewport:{width,height:900},hasTouch,isMobile,reducedMotion:'reduce'});await stage.authorize(p);
    for(const [route,action,names] of cases) {
     await p.goto(stage.url+'/#'+route);await p.getByRole('button',{name:action,exact:true}).click();
     for(const label of names) {
      const field=p.getByLabel(label,{exact:true});await field.waitFor();
      const v=await field.evaluate(e=>{const r=e.getBoundingClientRect();return {size:parseFloat(getComputedStyle(e).fontSize),w:r.width,h:r.height,x:r.left,right:r.right,viewport:innerWidth,label:e.labels?.length??0,mode:e.inputMode,type:e.type,coarse:matchMedia('(pointer:coarse)').matches};});
      const want=width<768||v.coarse?16:14;
      if(v.size!==want||v.w<43.9||v.h<43.9||v.x<-.5||v.right>v.viewport+.5||v.label<1)issues.push({width,hasTouch,route,label,want,...v});
      if(label==='Importo'||label==='Proteine (g)') assert.equal(v.mode,'decimal');
     }
     assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'no document overflow '+route+' '+width);
    }
    const meta=await p.locator('meta[name=viewport]').getAttribute('content');
    assert.doesNotMatch(meta??'',/user-scalable\s*=\s*no|maximum-scale\s*=\s*1(?:\D|$)/i);
    await p.close();
   }
   assert.deepEqual(issues,[]);
  }finally{await browser?.close();await stage.close();}
 });
}
