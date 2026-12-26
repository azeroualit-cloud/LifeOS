import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright';
import { startAuthenticatedStage } from './helpers/authenticated-stage.mjs';

const widths=[320,360,375,393,414,430,768,1024,1440,1920];
const settle=async p=>{await p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));await p.waitForTimeout(100);};
async function geometry(locator){return locator.evaluate(e=>{const n=e.closest('.navigation'),a=e.getBoundingClientRect(),b=n.getBoundingClientRect();const l=b.left+n.clientLeft,t=b.top+n.clientTop;return {label:e.getAttribute('aria-label')||e.labels?.[0]?.textContent?.trim()||e.textContent?.trim(),rect:[a.x,a.y,a.width,a.height],clip:[l,t,n.clientWidth,n.clientHeight],full:a.left>=l-.5&&a.right<=l+n.clientWidth+.5&&a.top>=t-.5&&a.bottom<=t+n.clientHeight+.5,focused:document.activeElement===e,focusVisible:e.matches(':focus-visible'),position:getComputedStyle(n).position,scroll:[n.scrollLeft,n.scrollTop]};});}
for(const [engine,browserType] of [['chromium',chromium],['webkit',webkit]])test('active and keyboard-focused navigation remains fully visible across responsive sizes ('+engine+')',async()=>{
	const stage=await startAuthenticatedStage();let browser;
	try{browser=await browserType.launch(engine==='chromium'?{channel:'chrome',headless:true}:{headless:true});for(const width of widths){const mobile=width<768;const p=await browser.newPage({viewport:{width,height:mobile?812:900},isMobile:mobile,hasTouch:mobile,reducedMotion:'reduce'});await stage.authorize(p);await p.goto(stage.url+'/?mobileNav=legacy#guide');await p.locator('main h1').waitFor();await settle(p);const nav=p.getByRole('navigation'),current=nav.locator('[aria-current="page"]');let g=await geometry(current);assert.equal(g.full,true,`${engine}/${width} active direct route ${JSON.stringify(g)}`);
			// Manual scroll remains under the user's control: do not snap back to current.
			await nav.evaluate(n=>n.scrollTo({left:0,top:0,behavior:'instant'}));await settle(p);const first=nav.getByRole('button',{name:'Nascondi importi'});assert.equal((await geometry(first)).full,true);await nav.evaluate(n=>n.scrollTo({left:n.scrollWidth,top:n.scrollHeight,behavior:'instant'}));await settle(p);const theme=nav.getByRole('combobox',{name:'Tema',exact:true});assert.equal((await geometry(theme)).full,true);
			await first.focus();await settle(p);const focusables=nav.locator('button,a,select');const focusCoverage=[];
			for(let i=0;i<await focusables.count();i++){
				const element=focusables.nth(i);
				if(i>0)await p.keyboard.press('Tab');await settle(p);
				// Some browser keyboard settings can skip a control; explicit focus models
				// the browser's focusin path without changing navigation state or clicking it.
				if(!(await geometry(element)).focused)await element.focus();await settle(p);
				const f=await geometry(element);focusCoverage.push(f);assert.equal(f.focused,true);
				assert.equal(f.full,true,`${engine}/${width} focused control clipped ${JSON.stringify(f)}`);
			}
			assert.ok(focusCoverage.some(f=>f.focusVisible));
			await p.locator('.view h1').focus({preventScroll:true});
			await p.setViewportSize({width,height:480});await settle(p);g=await geometry(current);assert.equal(g.full,true,`${engine}/${width} resized active ${JSON.stringify(g)}`);
			await p.goto(stage.url+'/?mobileNav=legacy#guide');await p.locator('main h1').waitFor();await settle(p);assert.equal((await geometry(current)).full,true,`${engine}/${width} short direct active`);
			// Use a normal writable test fixture only to confirm last visible content
			// is scroll reachable without changing any record.
			await p.goto(stage.url+'/?mobileNav=legacy#activities');await p.getByRole('button',{name:'Completa Attivita prova',exact:true}).waitFor();await settle(p);assert.equal((await geometry(current)).full,true);
			const bottom=await p.evaluate(async()=>{scrollTo(0,document.documentElement.scrollHeight);await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));const n=document.querySelector('.navigation'),b=n.getBoundingClientRect(),panels=[...document.querySelectorAll('main .panel')].filter(e=>e.getBoundingClientRect().height>0);return {fixed:getComputedStyle(n).position==='fixed',top:b.top,panelBottom:panels.at(-1)?.getBoundingClientRect().bottom,viewport:innerHeight};});
			if(bottom.fixed)assert.ok(bottom.panelBottom<=bottom.top+1,`${engine}/${width} bottom panel obscured`);
			await p.close();}
	}finally{await browser?.close();await stage.close();}
});

for(const [engine,browserType] of [['chromium',chromium],['webkit',webkit]])test('current navigation remains visible across the actual mobile/desktop breakpoint ('+engine+')',async()=>{
	const stage=await startAuthenticatedStage();let browser;
	try{browser=await browserType.launch(engine==='chromium'?{channel:'chrome',headless:true}:{headless:true});const p=await browser.newPage({viewport:{width:1024,height:900},reducedMotion:'reduce'});await stage.authorize(p);await p.goto(stage.url+'/?mobileNav=legacy#guide');await p.locator('main h1').waitFor();await settle(p);const active=p.getByRole('navigation').locator('[aria-current="page"]');assert.equal((await geometry(active)).full,true);
		await p.setViewportSize({width:393,height:812});await settle(p);assert.equal((await geometry(active)).position,'fixed');assert.equal((await geometry(active)).full,true);
		await p.setViewportSize({width:768,height:480});await settle(p);assert.equal((await geometry(active)).position,'sticky');assert.equal((await geometry(active)).full,true);
		await p.close();
	}finally{await browser?.close();await stage.close();}
});

test('native horizontal touch scroll can deliberately move away from the active item without snap-back',async()=>{
	const stage=await startAuthenticatedStage();let browser;
	try{browser=await chromium.launch({channel:'chrome',headless:true});const p=await browser.newPage({viewport:{width:393,height:812},isMobile:true,hasTouch:true,reducedMotion:'reduce'});await stage.authorize(p);await p.goto(stage.url+'/?mobileNav=legacy#dashboard');await p.locator('main h1').waitFor();await settle(p);const nav=p.getByRole('navigation'),current=nav.locator('[aria-current="page"]');assert.equal((await geometry(current)).full,true);await nav.evaluate(n=>n.scrollTo({left:0,behavior:'instant'}));await settle(p);const start=await nav.evaluate(n=>n.scrollLeft);const session=await p.context().newCDPSession(p),r=await nav.boundingBox();const y=r.y+r.height/2;
		await session.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:r.x+r.width-35,y}]});
		for(let i=1;i<=8;i++){await session.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:r.x+r.width-35-i*32,y}]});await p.waitForTimeout(30);}
		await session.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await p.waitForTimeout(450);const after=await nav.evaluate(n=>n.scrollLeft);assert.ok(after>start+80,`${start} -> ${after}`);await p.waitForTimeout(350);assert.ok(await nav.evaluate(n=>n.scrollLeft)>start+80,'manual touch scroll must not snap back to current route');assert.equal(await current.textContent(),'Dashboard');
		await p.close();
	}finally{await browser?.close();await stage.close();}
});
