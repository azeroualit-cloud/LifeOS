import {test} from 'node:test';
import assert from 'node:assert/strict';
import {startLocal} from '../local/server.mjs';

test('activities and calendar share stable identity and exact recurrence dates on the same legacy D1 rows',async()=>{
 const app=await startLocal(); try{
 const read=async()=>{const r=await fetch(app.url+'/api/v2/activities?month=2026-10');assert.equal(r.status,200);return r.json()};
 const s=await read();assert.equal(s.month,'2026-10');assert.equal(s.tasks[0].title,'Attivita prova');assert.equal(s.events.filter(e=>e.title==='Serie prova').map(e=>e.day).join(','),'2026-10-04,2026-10-18,2026-10-25');assert.equal(s.events.find(e=>e.title==='Serie prova').uid,'event:1');assert.equal(s.shifts[0].kind,'morning');
 const before=(await app.DB.prepare('SELECT COUNT(*) n FROM os_activity_requests').first()).n;
 await read();assert.equal((await app.DB.prepare('SELECT COUNT(*) n FROM os_activity_requests').first()).n,before);
 }finally{await app.close()}});

test('new activity create is idempotent on D1, dates route it into calendar, and invalid clock range has no side effects',async()=>{
 const app=await startLocal(); try{
 const get=await fetch(app.url+'/api/v2/activities?month=2026-10');const data=await get.json();
 const post=async(input)=>fetch(app.url+'/api/v2/activities',{method:'POST',headers:{'content-type':'application/json','x-lifeos-scope':data.clientScope},body:JSON.stringify(input)});
 const command={requestId:'create-task-2026',title:'Nuovo compito',notes:'Test',category:'action',day:null};
 assert.equal((await post(command)).status,200);assert.equal((await post(command)).status,200);assert.equal((await app.DB.prepare("SELECT count(*) n FROM os_tasks WHERE title='Nuovo compito'").first()).n,1);
 assert.equal((await post({...command,title:'Modifica non autorizzata'})).status,409);
 assert.equal((await post({...command,requestId:'create-event-2026',title:'Nuovo incontro',day:'2026-10-12',startTime:'10:00',endTime:'11:00'})).status,200);
 const state=await (await fetch(app.url+'/api/v2/activities?month=2026-10')).json();assert.equal(state.events.find(r=>r.title==='Nuovo incontro').startTime,'10:00');
 const before=(await app.DB.prepare('SELECT count(*) n FROM os_events').first()).n;
 assert.equal((await post({...command,requestId:'bad-event-2026',day:'2026-10-12',startTime:'11:00',endTime:'10:00'})).status,400);
 assert.equal((await app.DB.prepare('SELECT count(*) n FROM os_events').first()).n,before);
 }finally{await app.close()}});

test('task edit checks content token, preserves identity when dated, and rejects stale legacy writes',async()=>{
 const app=await startLocal(); try{
 const get=async()=>await (await fetch(app.url+'/api/v2/activities?month=2026-10')).json();let view=await get();let task=view.tasks[0];assert.match(task.token,/^[a-f0-9]{64}$/);
 const post=input=>fetch(app.url+'/api/v2/activities',{method:'POST',headers:{'content-type':'application/json','x-lifeos-scope':view.clientScope},body:JSON.stringify(input)});
 const command={requestId:'edit-task-2026',type:'edit_task',uid:task.uid,sourceId:task.id,expectedToken:task.token,title:'Incontro da compito',notes:task.notes,category:task.category,day:'2026-10-12',startTime:'10:00',endTime:'11:00'};
 await app.DB.prepare("UPDATE os_tasks SET title='Modificato da iPhone' WHERE id=?").bind(task.id).run();
 assert.equal((await post(command)).status,409);assert.equal((await app.DB.prepare('SELECT title FROM os_tasks WHERE id=?').bind(task.id).first()).title,'Modificato da iPhone');
 view=await get();task=view.tasks[0];const updated={...command,requestId:'convert-task-2026',expectedToken:task.token};assert.equal((await post(updated)).status,200);assert.equal((await post(updated)).status,200);
 view=await get();assert.equal(view.tasks.some(t=>t.uid===task.uid),false);const event=view.events.find(e=>e.uid===task.uid);assert.equal(event.title,command.title);assert.equal(event.day,command.day);assert.equal(event.notes,command.notes);
 }finally{await app.close()}});

test('an interleaved legacy update between task read and receipt CAS cannot be overwritten',async()=>{
 const app=await startLocal(); try{
 const {createActivity}=await import('../../activities/application/create.mjs');const {readActivities}=await import('../../activities/application/read.mjs');const view=await readActivities(app.DB,'synthetic','single-principal','2026-10');const t=view.tasks[0];let raced=false;const db={prepare:app.DB.prepare.bind(app.DB),async batch(steps){if(!raced&&steps.length>2){raced=true;await app.DB.prepare("UPDATE os_tasks SET notes='Aggiornamento legacy concorrente' WHERE id=?").bind(t.id).run();}return app.DB.batch(steps)}};
 const result=await createActivity(db,'synthetic','single-principal',{type:'edit_task',requestId:'race-task-2026',uid:t.uid,sourceId:t.id,expectedToken:t.token,title:'Non deve sovrascrivere',notes:t.notes,category:t.category,day:null});
 assert.equal(raced,true);assert.equal(result.status,'stale');const row=await app.DB.prepare('SELECT title,notes FROM os_tasks WHERE id=?').bind(t.id).first();assert.equal(row.title,t.title);assert.equal(row.notes,'Aggiornamento legacy concorrente');assert.equal(await app.DB.prepare("SELECT id FROM os_activity_requests WHERE id='v2-race-task-2026'").first(),null);
 }finally{await app.close()}});
