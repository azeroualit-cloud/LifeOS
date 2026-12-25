import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startAuthenticatedStage } from './helpers/authenticated-stage.mjs';
const luminance = (s) => s.match(/[\d.]+/g).slice(0,3).map(Number).map(v=>{v/=255;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4;}).reduce((a,v,i)=>a+v*[.2126,.7152,.0722][i],0);
const contrast=(a,b)=>{const x=luminance(a),y=luminance(b);return(Math.max(x,y)+.05)/(Math.min(x,y)+.05);};
async function geometry(action) {
	return action.evaluate(b=>{
		const e=b.querySelector('.habit-check'),svg=e.querySelector('svg'),path=svg.querySelector('path'),s=getComputedStyle(e),bb=b.getBoundingClientRect(),box=e.getBoundingClientRect();
		let p=e.parentElement;
		while(p&&getComputedStyle(p).backgroundColor==='rgba(0, 0, 0, 0)')p=p.parentElement;
		return {border:s.borderTopColor,borderWidth:s.borderTopWidth,fill:s.backgroundColor,outside:getComputedStyle(p).backgroundColor,stroke:getComputedStyle(path).stroke,opacity:getComputedStyle(svg).opacity,animation:getComputedStyle(svg).animationName,pressed:b.getAttribute('aria-pressed'),disabled:b.disabled,buttonSize:[bb.width,bb.height],iconSize:[box.width,box.height],center:[(box.left+box.right-bb.left-bb.right)/2,(box.top+box.bottom-bb.top-bb.bottom)/2]};
	});
}
for(const colorScheme of ['dark','light']) {
	test('unchecked shared Checkmark is visible and checked appearance and geometry unchanged ('+colorScheme+')',async()=>{
		const stage=await startAuthenticatedStage();let browser;
		try{browser=await chromium.launch({channel:'chrome',headless:true});for(const width of [320,375,1440,1792]){
			const p=await browser.newPage({viewport:{width,height:812},colorScheme,reducedMotion:'reduce'});await stage.authorize(p);
			for(const [route,name,selectedName] of [['dashboard?day=2026-10-05','Allenamento','Allenamento'],['activities','Completa Attivita prova','Riapri Attivita prova']]){
				await p.goto(stage.url+'/#'+route);
				const action=p.getByRole('button',{name,exact:true});await action.waitFor();
				const g=await geometry(action);
				console.log(JSON.stringify({colorScheme,width,route,g,ratio:contrast(g.border,g.outside)}));
				assert.equal(g.pressed,'false');assert.equal(g.disabled,false);assert.equal(g.opacity,'0');assert.deepEqual(g.iconSize,[26,26]);assert.equal(g.borderWidth,'1px');assert.ok(g.buttonSize[0]>=44&&g.buttonSize[1]>=44);
				assert.ok(contrast(g.border,g.outside)>=3,'unchecked state icon must contrast with actual adjacent surface');
				await action.focus();await action.press('Enter');
				const selected=p.getByRole('button',{name:selectedName,exact:true,pressed:true});await selected.waitFor();
				const c=await geometry(selected);
				assert.equal(c.pressed,'true');assert.equal(c.fill,'rgb(56, 107, 79)');assert.equal(c.stroke,'rgb(255, 255, 255)');assert.equal(c.opacity,'1');assert.equal(c.animation,'none');
				assert.equal(c.border,colorScheme==='dark'?'rgb(31, 31, 31)':'rgb(221, 221, 221)');
				assert.ok(contrast(c.stroke,c.fill)>=3);assert.deepEqual(c.iconSize,g.iconSize);assert.deepEqual(c.buttonSize,g.buttonSize);assert.deepEqual(c.center,g.center);
				await selected.press('Enter');await p.getByRole('button',{name,exact:true,pressed:false}).waitFor();
				assert.deepEqual(await geometry(action),g);
			}
			await p.close();
		}}finally{await browser?.close();await stage.close();}
	});
}
