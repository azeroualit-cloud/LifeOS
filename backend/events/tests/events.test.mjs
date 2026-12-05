import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import assert from 'node:assert/strict';
const src=readFileSync(new URL('../../../web/events-api.js',import.meta.url),'utf8');
const sqlite=new DatabaseSync(':memory:');
sqlite.exec("CREATE TABLE web_settings (key TEXT PRIMARY KEY, doc TEXT NOT NULL DEFAULT '{}', modified REAL NOT NULL DEFAULT 0)");
class St{constructor(s,a=[]){this.s=s;this.a=a}bind(...a){return new St(this.s,a)}
 async run(){const r=sqlite.prepare(this.s).run(...this.a);return {meta:{changes:r.changes}}}
 async first(){return sqlite.prepare(this.s).get(...this.a)??null}}
const env={DB:{prepare:s=>new St(s)}};
const w=await import('data:text/javascript;base64,'+Buffer.from('async function hubTables(){}\n'+src+'\nexport {applyEventOps,applyTypeOps};').toString('base64'));
const doc=k=>JSON.parse(sqlite.prepare('SELECT doc FROM web_settings WHERE key=?').get(k).doc);
// aggiungi
let r=await w.applyEventOps(env,[{op:'add',entry:{id:'a',day:'2026-12-04',type:'incontro',people:['Persona A'],note:' x '}}]);
assert.equal(r.saved,true);assert.equal(doc('private-log').entries.length,1);assert.equal(doc('private-log').entries[0].note,'x');
// un altro dispositivo aggiunge: niente sovrascrittura
await w.applyEventOps(env,[{op:'add',entry:{id:'b',day:'2026-12-05',type:'incontro'}}]);
assert.deepEqual(doc('private-log').entries.map(e=>e.id),['a','b']);
// add ripetuto = stesso id, nessun doppione
await w.applyEventOps(env,[{op:'add',entry:{id:'b',day:'2026-12-06',type:'incontro'}}]);
assert.equal(doc('private-log').entries.length,2);assert.equal(doc('private-log').entries[1].day,'2026-12-06');
// modifica parziale, ora tolta con null
await w.applyEventOps(env,[{op:'update',id:'a',patch:{time:'20:30',values:{f1:['Cinema']}}}]);
let a=doc('private-log').entries[0];assert.equal(a.time,'20:30');assert.deepEqual(a.values,{f1:['Cinema']});assert.equal(a.note,'x');
await w.applyEventOps(env,[{op:'update',id:'a',patch:{time:null}}]);assert.equal(doc('private-log').entries[0].time,undefined);
// id mancante: segnalato, non errore
r=await w.applyEventOps(env,[{op:'remove',id:'zzz'}]);assert.deepEqual(r.missing,['zzz']);
// rimozione
await w.applyEventOps(env,[{op:'remove',id:'a'}]);assert.deepEqual(doc('private-log').entries.map(e=>e.id),['b']);
// validazione
await assert.rejects(w.applyEventOps(env,[{op:'add',entry:{id:'c',day:'4 dicembre'}}]),/Giorno/);
await assert.rejects(w.applyEventOps(env,[{op:'add',entry:{id:'c',day:'2026-12-04',time:'25:00'}}]),/Ora/);
await assert.rejects(w.applyEventOps(env,[{op:'boh'}]),/sconosciuta/);
// tipi
r=await w.applyTypeOps(env,[{op:'upsertType',type:{name:'Cena',icon:'fork.knife',color:'orange',brush:true,fields:[{name:'Voto',kind:'rating'},{name:'Cosa',kind:'multi',options:['Cinema','Cena']}]}}]);
const t=doc('event-types').types.find(x=>x.name==='Cena');assert.ok(t.id.startsWith('cena-'));assert.equal(t.fields.length,2);assert.equal(t.private,true);
// tipo con eventi: archiviato, non cancellato
await w.applyEventOps(env,[{op:'add',entry:{id:'d',day:'2026-12-07',type:t.id}}]);
r=await w.applyTypeOps(env,[{op:'removeType',id:t.id}]);assert.deepEqual(r.archived,[t.id]);assert.equal(doc('event-types').types.find(x=>x.id===t.id).archived,true);
// tipo senza eventi: cancellato
r=await w.applyTypeOps(env,[{op:'upsertType',type:{name:'Vuoto'}}]);const vid=r.types[0];
await w.applyTypeOps(env,[{op:'removeType',id:vid}]);assert.ok(!doc('event-types').types.some(x=>x.id===vid));
// persone: aggiungi, rinomina negli eventi
await w.applyEventOps(env,[{op:'add',entry:{id:'e',day:'2026-12-08',type:'incontro',people:['Persona A','Persona B']}}]);
await w.applyTypeOps(env,[{op:'addPeople',names:['Persona A','Persona A','Persona B']}]);assert.equal(doc('event-types').people.length,2);
await w.applyTypeOps(env,[{op:'renamePerson',from:'Persona A',to:'Persona B'}]);
assert.deepEqual(doc('private-log').entries.find(e=>e.id==='e').people,['Persona B']);
assert.deepEqual(doc('event-types').people.map(p=>p.name),['Persona B']);
// archivia persona: sparisce dai menu, gli eventi restano; si ripristina
await w.applyTypeOps(env,[{op:'archivePerson',name:'Persona B'}]);
assert.equal(doc('event-types').people.find(p=>p.name==='Persona B').archived,true);
assert.deepEqual(doc('private-log').entries.find(e=>e.id==='e').people,['Persona B']);
await w.applyTypeOps(env,[{op:'archivePerson',name:'Persona B',archived:false}]);
assert.equal(doc('event-types').people.find(p=>p.name==='Persona B').archived,undefined);
await w.applyTypeOps(env,[{op:'archivePerson',name:'Persona Nuova'}]);
assert.equal(doc('event-types').people.find(p=>p.name==='Persona Nuova').archived,true);
console.log('events ops: ok');
