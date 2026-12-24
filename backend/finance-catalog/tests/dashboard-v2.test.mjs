import {test} from 'node:test';
import assert from 'node:assert/strict';
import {startLocal} from '../local/server.mjs';

test('dashboard composes canonical data with explicit unavailable state; routine schedule and check idempotence',async()=>{const app=await startLocal();try{
 const day='2026-10-05',url=app.url+'/api/v2/dashboard?day='+day;const read=async()=>{const r=await fetch(url);assert.equal(r.status,200);return r.json()};let d=await read();assert.equal(d.day,day);assert.equal(d.budget.remainingCents,null);assert.equal(d.nutrition.macros.calories.amount,0);assert.equal(d.activities.openTasks,1);assert.equal(d.habits.total,2);assert.equal(d.habits.done,0);const h=d.habits.routines[0];assert.match(h.token,/^[a-f0-9]{64}$/);
 const cmd={requestId:'00000000-0000-4000-8000-000000000901',id:h.id,day,checked:true,expectedToken:h.token};const post=async x=>fetch(app.url+'/api/v2/habits',{method:'POST',headers:{'content-type':'application/json','x-lifeos-scope':d.clientScope},body:JSON.stringify(x)});assert.equal((await post(cmd)).status,200);assert.equal((await post(cmd)).status,200);d=await read();assert.equal(d.habits.done,1);assert.equal((await app.DB.prepare('SELECT count(*) n FROM os_routine_checks').first()).n,1);
 const tuesday=await (await fetch(app.url+'/api/v2/dashboard?day=2026-10-06')).json();assert.equal(tuesday.habits.total,1);assert.equal(tuesday.habits.done,0);await app.DB.prepare("INSERT INTO web_settings VALUES('nutrition-targets','{bad',1)").run();d=await read();assert.equal(d.nutrition,null);assert.equal(d.habits.done,1);assert.equal(d.activities.openTasks,1);
 }finally{await app.close()}});
