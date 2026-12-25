import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startAuthenticatedStage } from './helpers/authenticated-stage.mjs';

test('preview Checkmark sequentially reveals the two original stroke segments using only transform/opacity',async()=>{
	const s=await startAuthenticatedStage();let browser;
	try{browser=await chromium.launch({channel:'chrome',headless:true});const p=await browser.newPage({viewport:{width:375,height:900},reducedMotion:'no-preference'});await s.authorize(p);await p.goto(s.url+'/#dashboard?day=2026-10-05');const b=p.getByRole('button',{name:'Allenamento',exact:true});await b.waitFor();const before=await b.boundingBox();await b.press('Enter');await p.getByRole('button',{name:'Allenamento',exact:true,pressed:true}).waitFor();
		const data=await b.evaluate(e=>{const glyph=e.querySelector('.habit-check'),paths=[...glyph.querySelectorAll('path')],a=paths.map(x=>x.getAnimations()[0]);for(const x of a)x.pause();const times=[0,45,90,165,240];const samples=times.map(t=>{for(const x of a)x.currentTime=t;return paths.map(p=>({scale:new DOMMatrix(getComputedStyle(p).transform).a,opacity:Number(getComputedStyle(p).opacity)}))});return {count:paths.length,geometry:[glyph.getBoundingClientRect().width,glyph.getBoundingClientRect().height],timings:a.map(x=>({duration:x.effect.getTiming().duration,delay:x.effect.getTiming().delay,keys:[...new Set(x.effect.getKeyframes().flatMap(k=>Object.keys(k)))].filter(k=>['transform','opacity'].includes(k))})),samples};});
		assert.equal(data.count,2);assert.deepEqual(data.geometry,[26,26]);assert.deepEqual(data.timings.map(x=>[x.duration,x.delay]),[[90,0],[150,90]]);assert.ok(data.timings.every(x=>x.keys.includes('transform')&&x.keys.includes('opacity')));
		assert.equal(data.samples[0][0].scale,0);assert.equal(data.samples[0][1].scale,0);assert.ok(data.samples[1][0].scale>.4&&data.samples[1][0].scale<.6);assert.equal(data.samples[1][1].scale,0);assert.equal(data.samples[2][0].scale,1);assert.equal(data.samples[2][1].scale,0);assert.ok(data.samples[3][1].scale>.4&&data.samples[3][1].scale<.6);assert.deepEqual(data.samples[4],[{scale:1,opacity:1},{scale:1,opacity:1}]);
		const after=await b.boundingBox();assert.deepEqual([after.width,after.height],[before.width,before.height]);
		await p.emulateMedia({reducedMotion:'reduce'});const reduced=await b.locator('.checkmark-stroke').evaluateAll(es=>es.map(e=>({animation:getComputedStyle(e).animationName,transform:getComputedStyle(e).transform,opacity:getComputedStyle(e).opacity})));assert.deepEqual(reduced,[{animation:'none',transform:'none',opacity:'1'},{animation:'none',transform:'none',opacity:'1'}]);
		await b.press('Enter');await p.getByRole('button',{name:'Allenamento',exact:true,pressed:false}).waitFor();assert.equal(await b.locator('svg').evaluate(e=>getComputedStyle(e).opacity),'0');
	}finally{await browser?.close();await s.close();}
});
