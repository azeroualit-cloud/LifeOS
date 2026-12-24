import {test} from 'node:test';
import assert from 'node:assert/strict';
import {startLocal} from '../local/server.mjs';
import {readFileSync} from 'node:fs';
const capsules=JSON.parse(readFileSync(new URL('../../../native-next/Tests/Fixtures/diary-capsules.json',import.meta.url)));

test('canonical diary: Rome day, capsule classification, portion micros and goals are same as native fixture',async()=>{
 const app=await startLocal(); try{
 const get=async(day)=>{const r=await fetch(app.url+'/api/v2/nutrition/day?day='+day);assert.equal(r.status,200);return r.json()};
 for(const row of capsules.entries){await app.DB.prepare('INSERT INTO web_food_diary(id,day,at,name,grams,ml,kcal,protein,carbs,fat,fibre,revision,modified,deleted,app) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)').bind(row.id,row.day,row.at,row.name,row.grams,row.ml,row.kcal,row.protein,row.carbs,row.fat,row.fibre,row.revision,row.modified,0,JSON.stringify(row.app)).run();}
 let data=await get('2026-12-21');assert.equal(data.entries.length,1);assert.equal(data.entries[0].kind,'supplement');assert.equal(data.entries[0].quantity,2);assert.equal(data.entries[0].unit,'capsule');assert.equal(data.nutrients.find(n=>n.key==='magnesium').amount,70);assert.equal(data.nutrients.find(n=>n.key==='magnesium').percent,20);assert.equal(data.nutrients.find(n=>n.key==='potassium').amount,210);assert.equal(data.nutrients.find(n=>n.key==='potassium').percent,6);assert.equal(data.nutrients.find(n=>n.key==='zinc').amount,null);assert.equal(data.nutrients.length,30);
 await app.DB.prepare("INSERT INTO web_settings VALUES('nutrition-goals',?,1)").bind(JSON.stringify({micro:{magnesium:280,potassium:3000},fibre:35})).run();data=await get('2026-12-21');assert.equal(data.nutrients.find(n=>n.key==='magnesium').percent,25);assert.equal(data.nutrients.find(n=>n.key==='potassium').percent,7);assert.equal(data.macros.fibre.goal,35);
 data=await get('2026-07-14');assert.equal(data.nutrients.find(n=>n.key==='magnesium').amount,105);assert.equal(data.entries[0].quantity,3);data=await get('2026-12-20');assert.equal(data.entries.length,0);assert.equal(data.macros.calories.amount,0);assert.equal(data.nutrients.find(n=>n.key==='magnesium').amount,null);
 }finally{await app.close()}});

test('grouped K and EPA+DHA use both components exactly once, explicit zero is known, tombstones and Health mirror are not diary rows',async()=>{
 const app=await startLocal(); try{
 const insert=(id,appPart,deleted=0)=>app.DB.prepare('INSERT INTO web_food_diary(id,day,at,name,kcal,protein,carbs,fat,revision,modified,deleted,app) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)').bind(id,'2026-10-25','2026-10-25T01:30:00Z','Test',null,10,20,5,1,1,deleted,JSON.stringify(appPart)).run();
 await insert('00000000-0000-4000-8000-000000000101',{nutrientValues:{vitaminK1:30,vitaminK2:20,vitaminK:900,epa:100,dha:{amount:150,estimateSource:'label'},epaDha:800,zinc:0,folateMass:10}});
 await insert('00000000-0000-4000-8000-000000000102',{nutrientValues:{vitaminK1:40,epa:90,magnesium:10}});
 await insert('00000000-0000-4000-8000-000000000103',{nutrientValues:{vitaminK1:1000,vitaminK2:1000,magnesium:1000}},1);
 const response=await fetch(app.url+'/api/v2/nutrition/day?day=2026-10-25');assert.equal(response.status,200);const d=await response.json();const n=key=>d.nutrients.find(r=>r.key===key);assert.equal(d.entries.length,2);assert.equal(d.macros.calories.amount,330);assert.equal(n('vitaminK').amount,50);assert.equal(n('vitaminK').partial,true);assert.equal(n('vitaminK1').amount,70);assert.equal(n('epaDha').amount,250);assert.equal(n('epaDha').estimated,true);assert.equal(n('zinc').amount,0);assert.equal(n('zinc').percent,0);assert.equal(n('folate').amount,10);assert.equal(n('magnesium').amount,10);assert.equal(n('magnesium').partial,true);
 }finally{await app.close()}});

test('invalid or ambiguous native diary identity and corrupt goals fail closed; no false zeros',async()=>{
 const app=await startLocal();try{
 const date='2026-12-21',url=app.url+'/api/v2/nutrition/day?day='+date;
 await app.DB.prepare("INSERT INTO web_settings VALUES('nutrition-goals','{broken',1)").run();assert.equal((await fetch(url)).status,503);await app.DB.prepare("DELETE FROM web_settings WHERE key='nutrition-goals'").run();
 const r=capsules.entries[0];await app.DB.prepare('INSERT INTO web_food_diary(id,day,at,name,revision,modified,app) VALUES(?,?,?,?,?,?,?)').bind(r.id,r.day,r.at,r.name,r.revision,r.modified,JSON.stringify({...r.app,id:'00000000-0000-4000-8000-000000000099'})).run();assert.equal((await fetch(url)).status,503);
 }finally{await app.close()}});

test('Health mirror samples are not added to recorded diary; external Health amounts remain separately identified',async()=>{
 const app=await startLocal(); try{
 const day='2026-12-21',at=day+'T12:00:00Z';
 await app.DB.prepare('INSERT INTO web_food_diary(id,day,at,name,kcal,revision,modified,app) VALUES(?,?,?,?,?,?,?,?)').bind('00000000-0000-4000-8000-000000000101',day,at,'Pasto',200,1,1,'{}').run();
 const insert=(id,value,sync)=>app.DB.prepare('INSERT INTO web_health_samples(uuid,type,start,end,day,value,unit,sync_id) VALUES(?,?,?,?,?,?,?,?)').bind(id,'HKQuantityTypeIdentifierDietaryEnergyConsumed',at,at,day,value,'kcal',sync).run();
 await insert('00000000-0000-4000-8000-000000000201',200,'lifeos-nutrition-00000000-0000-4000-8000-000000000101-3');await insert('00000000-0000-4000-8000-000000000202',50,'external');
 const res=await fetch(app.url+'/api/v2/nutrition/day?day='+day);assert.equal(res.status,200);const d=await res.json();assert.equal(d.macros.calories.amount,200);assert.equal(d.health.calories.mirrored,200);assert.equal(d.health.calories.external,50);assert.equal(d.health.calories.observedTotal,250);assert.equal(d.health.protein.observedTotal,null);
 }finally{await app.close()}});

test('catalog-selected supplement uses native per-100 basis, exact original quantity and stable retry identity',async()=>{
 const app=await startLocal();try{
 const day='2026-12-21';await app.DB.prepare("INSERT INTO web_foods(id,name,family,basis,not_declared,micro,updated_at) VALUES('mg-k','Magnesio Potassio','supplement','g',1,?,'2026-12-01T12:00:00Z')").bind(JSON.stringify({magnesium:3500,potassium:10500})).run();await app.DB.prepare("INSERT INTO web_foods_app VALUES('mg-k',?)").bind(JSON.stringify({supplementUnit:'capsule'})).run();
 const catalog=await fetch(app.url+'/api/v2/nutrition/foods?q=Magnesio');assert.equal(catalog.status,200);const c=await catalog.json();assert.equal(c.foods[0].unit,'capsule');assert.equal(c.foods[0].id,'mg-k');assert.equal(c.foods[0].per100.magnesium,3500);
 const command={requestId:'00000000-0000-4000-8000-000000000221',type:'create',foodId:'mg-k',foodToken:c.foods[0].token,quantity:2,day,time:'09:30'};
 const post=input=>fetch(app.url+'/api/v2/nutrition/day',{method:'POST',headers:{'content-type':'application/json','x-lifeos-scope':c.clientScope},body:JSON.stringify(input)});
 assert.equal((await post(command)).status,200);assert.equal((await post(command)).status,200);assert.equal((await post({...command,quantity:3})).status,409);
 const state=await (await fetch(app.url+'/api/v2/nutrition/day?day='+day)).json();assert.equal(state.entries.length,1);const e=state.entries[0];assert.equal(e.kind,'supplement');assert.equal(e.quantity,2);assert.equal(e.app.supplementUnit,'capsule');assert.equal(e.app.nutrientValues.magnesium.amount,70);assert.equal(e.app.nutrientValues.potassium.amount,210);assert.equal(e.app.nutritionNotDeclared,true);assert.equal(e.app.portionGrams,undefined);assert.equal(e.app.portionMillilitres,undefined);assert.equal(state.nutrients.find(n=>n.key==='magnesium').percent,20);assert.equal(state.nutrients.find(n=>n.key==='potassium').percent,6);
 }finally{await app.close()}});

test('diary quantity edit scales portion micronutrients once, preserves supplement and metadata; stale app edits and deletion retries are safe',async()=>{
 const app=await startLocal(); try{
 const r=capsules.entries[0];await app.DB.prepare('INSERT INTO web_food_diary(id,day,at,name,revision,modified,app) VALUES(?,?,?,?,?,?,?)').bind(r.id,r.day,r.at,r.name,r.revision,r.modified,JSON.stringify({...r.app,extraField:'keep'})).run();
 const url=app.url+'/api/v2/nutrition/day',read=async()=>await (await fetch(url+'?day='+r.day)).json();let d=await read(),e=d.entries[0];assert.match(e.token,/^[a-f0-9]{64}$/);
 const post=input=>fetch(url,{method:'POST',headers:{'content-type':'application/json','x-lifeos-scope':d.clientScope},body:JSON.stringify(input)});
 const edit={requestId:'00000000-0000-4000-8000-000000000311',type:'rescale',id:e.id,expectedToken:e.token,quantity:3};
 await app.DB.prepare('UPDATE web_food_diary SET modified=modified+1,revision=revision+1 WHERE id=?').bind(e.id).run();assert.equal((await post(edit)).status,409);
 d=await read();e=d.entries[0];const fresh={...edit,requestId:'00000000-0000-4000-8000-000000000312',expectedToken:e.token};assert.equal((await post(fresh)).status,200);assert.equal((await post(fresh)).status,200);
 d=await read();e=d.entries[0];assert.equal(e.quantity,3);assert.equal(e.app.extraField,'keep');assert.equal(e.app.nutrientValues.magnesium.amount,105);assert.equal(e.app.nutrientValues.potassium.amount,315);assert.equal(e.app.nutrientValues.potassium.estimateSource,'label');assert.equal(e.revision,3);assert.equal(d.nutrients.find(n=>n.key==='magnesium').percent,30);
 const del={requestId:'00000000-0000-4000-8000-000000000313',type:'delete',id:e.id,expectedToken:e.token};assert.equal((await post(del)).status,200);assert.equal((await post(del)).status,200);d=await read();assert.equal(d.entries.length,0);const tomb=await app.DB.prepare('SELECT revision,deleted FROM web_food_diary WHERE id=?').bind(e.id).first();assert.deepEqual(tomb,{revision:4,deleted:1});
 }finally{await app.close()}});

test('new receipt UI and exact legacy diary RPC read and update the same table, no second diary',async()=>{
 const app=await startLocal();try{
 const {bloomFoodsAction,resetBloomFoodsForTests}=await import('../../bloom-foods/bloomfoods.mjs');resetBloomFoodsForTests();const env={DB:app.DB};
 const row=capsules.entries[0];await bloomFoodsAction(env,'saveFoodDiaryEntry',[row]);
 const url=app.url+'/api/v2/nutrition/day',get=async()=>await (await fetch(url+'?day='+row.day)).json();let d=await get();assert.equal(d.entries[0].kind,'supplement');const e=d.entries[0];
 const post=input=>fetch(url,{method:'POST',headers:{'content-type':'application/json','x-lifeos-scope':d.clientScope},body:JSON.stringify(input)});
 assert.equal((await post({requestId:'00000000-0000-4000-8000-000000000411',type:'rescale',id:e.id,expectedToken:e.token,quantity:4})).status,200);
 const rpc=await bloomFoodsAction(env,'listFoodDiaryDays',[row.day,row.day]);assert.equal(rpc.entries.length,1);const legacy=rpc.entries[0];assert.equal(legacy.app.supplementQuantity,4);assert.equal(legacy.app.nutrientValues.magnesium.amount,140);assert.equal(legacy.app.nutrientValues.potassium.amount,420);
 const updated=await bloomFoodsAction(env,'saveFoodDiaryEntry',[{...legacy,modified:legacy.modified+1,app:{...legacy.app,nutrientValues:{magnesium:{amount:141},potassium:{amount:421}}}}]);assert.equal(updated.saved,true);d=await get();assert.equal(d.entries.length,1);assert.equal(d.nutrients.find(n=>n.key==='magnesium').amount,141);assert.equal(d.nutrients.find(n=>n.key==='potassium').amount,421);
 }finally{await app.close()}});

test('native-invalid explicit null id or malformed micronutrient does not become a web-only total',async()=>{
 const app=await startLocal();try{const r=capsules.entries[0],url=app.url+'/api/v2/nutrition/day?day='+r.day;await app.DB.prepare('INSERT INTO web_food_diary(id,day,at,name,revision,modified,app) VALUES(?,?,?,?,?,?,?)').bind(r.id,r.day,r.at,r.name,r.revision,r.modified,JSON.stringify({...r.app,id:null})).run();assert.equal((await fetch(url)).status,503);await app.DB.prepare('UPDATE web_food_diary SET app=? WHERE id=?').bind(JSON.stringify({...r.app,nutrientValues:{magnesium:{amount:'70'}}}),r.id).run();assert.equal((await fetch(url)).status,503);await app.DB.prepare('UPDATE web_food_diary SET app=? WHERE id=?').bind(JSON.stringify({...r.app,protein:'0'}),r.id).run();assert.equal((await fetch(url)).status,503);
 }finally{await app.close()}});

test('catalog revision interleaving and late diary failure cannot issue receipt or lose quantity; retry is atomic',async()=>{
 const app=await startLocal();try{
 const {searchFoods}=await import('../../nutrition/application/foods.mjs');const {writeDiary}=await import('../../nutrition/application/write.mjs');await app.DB.prepare("INSERT INTO web_foods(id,name,family,basis,kcal,protein,carbs,fat,micro,updated_at) VALUES('rice','Riso','grain','g',350,8,78,1,'{}','2026-12-01T12:00:00Z')").run();const lookup=async()=>await searchFoods(app.DB,'synthetic','single-principal','Riso');let food=(await lookup()).foods[0];const cmd={requestId:'00000000-0000-4000-8000-000000000511',type:'create',foodId:food.id,foodToken:food.token,quantity:100,day:'2026-12-21',time:'09:30'};let raced=false;const proxy={prepare:app.DB.prepare.bind(app.DB),async batch(steps){if(!raced&&steps.length===2){raced=true;await app.DB.prepare("UPDATE web_foods SET kcal=360 WHERE id='rice'").run();}return app.DB.batch(steps)}};
 assert.equal((await writeDiary(proxy,'synthetic','single-principal',cmd)).status,'stale');assert.equal(raced,true);assert.equal((await app.DB.prepare('SELECT count(*) n FROM web_diary_v2_receipts').first()).n,0);assert.equal((await app.DB.prepare('SELECT count(*) n FROM web_food_diary').first()).n,0);
 food=(await lookup()).foods[0];const next={...cmd,foodToken:food.token};await app.DB.prepare("CREATE TRIGGER reject_diary BEFORE INSERT ON web_food_diary BEGIN SELECT RAISE(ABORT,'synthetic late failure'); END").run();await assert.rejects(()=>writeDiary(app.DB,'synthetic','single-principal',next));assert.equal((await app.DB.prepare('SELECT count(*) n FROM web_diary_v2_receipts').first()).n,0);await app.DB.prepare('DROP TRIGGER reject_diary').run();const two=await Promise.all([writeDiary(app.DB,'synthetic','single-principal',next),writeDiary(app.DB,'synthetic','single-principal',next)]);assert.deepEqual(two.map(r=>r.status),['applied','applied']);assert.equal((await app.DB.prepare('SELECT count(*) n FROM web_food_diary').first()).n,1);assert.equal((await app.DB.prepare('SELECT kcal FROM web_food_diary').first()).kcal,360);
 }finally{await app.close()}});

test('nutrition period uses only known nutrient days; zero observed remains zero, no food day is unknown, average rounds after sum',async()=>{
 const app=await startLocal(); try{
 const add=(id,day,appPart)=>app.DB.prepare('INSERT INTO web_food_diary(id,day,at,name,kcal,revision,modified,app) VALUES(?,?,?,?,?,?,?,?)').bind(id,day,day+'T12:00:00Z','Test',100,1,1,JSON.stringify(appPart)).run();
 await add('00000000-0000-4000-8000-000000000601','2026-10-01',{nutrientValues:{magnesium:100,potassium:0}});await add('00000000-0000-4000-8000-000000000602','2026-10-01',{nutrientValues:{magnesium:25}});await add('00000000-0000-4000-8000-000000000603','2026-10-03',{nutrientValues:{magnesium:200}});await add('00000000-0000-4000-8000-000000000604','2026-10-04',{});
 const res=await fetch(app.url+'/api/v2/nutrition/period?from=2026-10-01&to=2026-10-04');assert.equal(res.status,200);const d=await res.json();assert.equal(d.days.length,4);assert.equal(d.days[1].macros.calories.amount,null);assert.equal(d.days[1].nutrients.magnesium,null);const mg=d.nutrients.find(n=>n.key==='magnesium'),k=d.nutrients.find(n=>n.key==='potassium');assert.equal(mg.amount,162.5);assert.equal(mg.percent,46);assert.equal(mg.daysWithValues,2);assert.equal(mg.daysWithEntries,3);assert.equal(mg.partial,true);assert.equal(k.amount,0);assert.equal(k.daysWithValues,1);assert.equal(d.nutrients.find(n=>n.key==='zinc').amount,null);
 }finally{await app.close()}});
