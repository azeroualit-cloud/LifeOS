import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import assert from 'node:assert/strict';
import test from 'node:test';

// Generated offline by scripts/build-worker-68.py from the checked-in base
// and current guarded unified-activities transform. Never connect to live D1.
const source=readFileSync(process.env.LIFEOS_ACTIVITY_WORKER || new URL('../../../manual/build-68/worker.js',import.meta.url),'utf8');
const worker=await import('data:text/javascript;base64,'+Buffer.from(source+'\nexport {initializeLife,lifeAction};').toString('base64'));
async function fixture(){
 const sqlite=new DatabaseSync(':memory:');
 class Statement {
  constructor(sql,args=[]){this.sql=sql;this.args=args}
  bind(...args){return new Statement(this.sql,args)}
  async run(){const r=sqlite.prepare(this.sql).run(...this.args);return {meta:{changes:r.changes}}}
  async all(){return {results:sqlite.prepare(this.sql).all(...this.args)}}
  async first(){return sqlite.prepare(this.sql).get(...this.args)??null}
 }
 const env={DB:{prepare:sql=>new Statement(sql),async batch(items){sqlite.exec('BEGIN');try{const rows=[];for(const item of items)rows.push(await item.run());sqlite.exec('COMMIT');return rows}catch(e){sqlite.exec('ROLLBACK');throw e}}}};
 await worker.initializeLife(env);
 const rpc=(method,payload)=>worker.lifeAction(env,method,[payload]);
 await rpc('getLifeData','2026-03');
 const snapshot=()=>Object.fromEntries(['os_events','os_event_repeat','os_event_occurrences','os_activity_identity','os_activity_requests'].map(table=>[table,sqlite.prepare(`SELECT * FROM ${table} ORDER BY rowid`).all()]));
 return {sqlite,rpc,snapshot};
}
const event={title:'Synthetic date test',day:'2026-03-29',frequency:'none'};
const canonical={...event,uid:'activity-rome',requestId:'request-rome',source:'task',list_kind:'action'};
const reversed={start_time:'15:00',end_time:'14:00'};

test('legacy and canonical event creation reject reversed range without writing',async()=>{
 const {rpc,snapshot}=await fixture();
 const before=snapshot();
 await assert.rejects(()=>rpc('saveActivity',{...canonical,...reversed}),/inizio e fine/i);
 assert.deepEqual(snapshot(),before);
 await assert.rejects(()=>rpc('saveEvent',{...event,...reversed}),/orario/i);
 assert.deepEqual(snapshot(),before);
});
test('invalid edit cannot overwrite existing valid event',async()=>{
 const {rpc,snapshot,sqlite}=await fixture();
 await rpc('saveEvent',{...event,start_time:'14:00',end_time:'15:00'});
 const {id}=sqlite.prepare('SELECT id FROM os_events WHERE title=?').get(event.title);
 const before=snapshot();
 await assert.rejects(()=>rpc('saveEvent',{...event,id,...reversed}),/orario/i);
 assert.deepEqual(snapshot(),before);
});
test('invalid recurrence split leaves original rule, occurrences and identity untouched',async()=>{
 const {rpc,snapshot,sqlite}=await fixture();
 await rpc('saveActivity',{...canonical,day:'2026-03-22',frequency:'weekly',start_time:'09:00',end_time:'10:00'});
 const {id}=sqlite.prepare('SELECT id FROM os_events WHERE title=?').get(event.title);
 await rpc('setEventOccurrence',{id,day:'2026-03-22',status:'done'});
 const before=snapshot();
 await assert.rejects(()=>rpc('splitEventSeries',{...event,id,split_from:'2026-03-29',frequency:'weekly',...reversed}));
 assert.deepEqual(snapshot(),before);
});
test('all-day, start-only and equal clock fields retain Rome civil dates around DST',async()=>{
 const {rpc,sqlite}=await fixture();
 const cases=[['2026-03-29',null,null],['2026-10-25','01:30',null],['2026-03-29','03:30','03:30'],['2026-10-25','01:30','03:30']];
 for (const [index,[day,start_time,end_time]] of cases.entries()) {
  for(const method of ['saveActivity','saveEvent']){
   const title=`${method}-${index}`;
   await rpc(method,{...canonical,uid:`activity-case-${index}`,requestId:`request-case-${index}`,title,day,start_time,end_time});
   assert.deepEqual({...sqlite.prepare('SELECT day,start_time,end_time FROM os_events WHERE title=?').get(title)},{day,start_time,end_time});
   const response=await rpc('getLifeData',day.slice(0,7));
   const row=response.events.find(r=>r.title===title);assert(row);assert.equal(row.day,day);
  }
 }
});
test('valid date-only split preserves civil-day cutoff and same-day child on Rome spring DST',async()=>{
 const {rpc,sqlite}=await fixture();
 await rpc('saveActivity',{...canonical,day:'2026-03-22',frequency:'weekly'});
 const {id}=sqlite.prepare('SELECT id FROM os_events WHERE title=?').get(event.title);
 await rpc('splitEventSeries',{...event,title:'New child',id,split_from:'2026-03-29',frequency:'weekly'});
 assert.equal(sqlite.prepare('SELECT until_day FROM os_event_repeat WHERE event_id=?').get(id).until_day,'2026-03-28');
 const row=sqlite.prepare('SELECT day,start_time,end_time FROM os_events WHERE title=?').get('New child');
 assert.deepEqual({...row},{day:'2026-03-29',start_time:null,end_time:null});
 const response=await rpc('getLifeData','2026-03');
 assert(response.events.some(r=>r.title==='New child'&&r.day==='2026-03-29'));
 assert(!response.events.some(r=>r.title===event.title&&r.day==='2026-03-29'));
});

test('invalid clock types and end-only input rejected consistently, no stored records', async()=>{
 const {rpc,snapshot}=await fixture(); const before=snapshot();
 for(const extra of [{start_time:false},{start_time:0},{end_time:'10:00'},{start_time:'24:00'}]){
  await assert.rejects(()=>rpc('saveEvent',{...event,...extra}));
  await assert.rejects(()=>rpc('saveActivity',{...canonical,...extra}));
  assert.deepEqual(snapshot(),before);
 }
});

test('impossible civil dates or backward recurrence end cannot mutate a series',async()=>{
 const {rpc,snapshot,sqlite}=await fixture();
 await rpc('saveActivity',{...canonical,day:'2026-03-22',frequency:'weekly'});
 const {id}=sqlite.prepare('SELECT id FROM os_events WHERE title=?').get(event.title);
 const before=snapshot();
 for(const extra of [{day:'2026-02-30'},{until_day:'2026-03-28'},{split_from:'2026-03-30'}]){
  await assert.rejects(()=>rpc('splitEventSeries',{...event,id,split_from:'2026-03-29',frequency:'weekly',...extra}));
  assert.deepEqual(snapshot(),before);
 }
});
