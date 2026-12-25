import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startAuthenticatedStage } from './authenticated-stage.mjs';
export function fieldActionRowGate(name,engine,opts){
 test(name+' shared search/action row stays on field guide and uses one control baseline',async()=>{
 const stage=await startAuthenticatedStage();let browser;
 try{
 browser=await engine.launch({headless:true,...opts});const p=await browser.newPage({viewport:{width:393,height:900},reducedMotion:'reduce'});await stage.authorize(p);
 const issues=[];
 for(const [route,toggle,label,actionNames] of [
 ['nutrition','Catalogo alimenti','Cerca nel catalogo',['Nuovo alimento']],
 ['catalog','Utilizzo storico','Cerca categoria storica',['Solo non riconciliate','Aggiorna utilizzo']]
 ]){
  await p.goto(stage.url+'/#'+route);await p.getByRole('button',{name:toggle,exact:true}).click();
  const field=p.getByLabel(label,{exact:true});await field.waitFor();
  const widths=[320,393,402,403,411,412,423,424,425,426,430,431,432,433,434,435,436,437,438,439,440,441,442,450,451,452,458,459,460,599,600,601,607,608,609,767,768,769,801,802,803,810,811,812,1024,1440,1920];
  const transitions=[]; let previous;
  for(const width of widths){await p.setViewportSize({width,height:900});const g=await field.evaluate((e,names)=>{
    const parent=e.closest('.actions'),r=x=>{const b=x.getBoundingClientRect();return {x:b.x,y:b.y,w:b.width,h:b.height,right:b.right,bottom:b.bottom}};
    return {parent:r(parent),field:r(e),actions:[...parent.querySelectorAll('button')].map(b=>({label:b.textContent?.trim(),rect:r(b),enabled:!b.disabled})),overflow:document.documentElement.scrollWidth>innerWidth};
  },actionNames);
  assert.deepEqual(g.actions.map(x=>x.label),actionNames);
  const sameLine=g.actions.map(x=>Math.min(x.rect.bottom,g.field.bottom)-Math.max(x.rect.y,g.field.y)>20);
  if(previous!==undefined&&previous!==sameLine.join(','))transitions.push({width,prior:previous,next:sameLine.join(',')});
  previous=sameLine.join(',');
  const base=g.field.x-g.parent.x;
  if(Math.abs(base)>.5||g.field.w<44||g.field.h<44||g.field.w>448.5||g.overflow)issues.push({route,width,base,field:g.field,parent:g.parent});
  for(let i=0;i<g.actions.length;i++){const a=g.actions[i];const err=sameLine[i]?Math.abs(a.rect.bottom-g.field.bottom)>.5:false;
    if(err||a.rect.w<44||a.rect.h<44||a.rect.x<g.parent.x-.5||a.rect.right>g.parent.right+.5)issues.push({route,width,baseline:err,action:a,field:g.field,parent:g.parent});
  }
  }
  console.log(name,route,'wrap transitions',JSON.stringify(transitions));
  await p.setViewportSize({width:393,height:900});await field.focus();await p.keyboard.type('zz-nonexistent');
  assert.equal(await field.inputValue(),'zz-nonexistent');
  const button=p.getByRole('button',{name:actionNames[0],exact:true});await button.focus();assert.equal(await button.evaluate(e=>document.activeElement===e),true);
  if(route==='nutrition'){await button.click();await p.getByRole('heading',{name:'Nuovo alimento',exact:true}).waitFor();}
  else{await button.click();assert.equal(await button.getAttribute('aria-pressed'),'true');}
 }
 assert.deepEqual(issues,[]);
 }finally{await browser?.close();await stage.close();}
 });
}
