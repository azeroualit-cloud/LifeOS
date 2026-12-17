import assert from 'node:assert/strict';
import fs from 'node:fs';
const source=fs.readFileSync(0,'utf8');
globalThis.fetch=async()=>{throw Error("Unexpected external request");};
const {default: service}=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
const origin="https://test.invalid";
const fixture="fixture-only-not-a-real-password-110";
const DB={
 prepare(sql){
  return {bind(...args){this.args=args;return this;},
    async first(){
      if(sql.includes('Estratto TR verificato'))return {values_json:'[{"version":2}]'};
      if(sql.includes('finance_categories_ready_v2'))return {value:1};
      return sql.includes('SELECT source_row')?{source_row:this.args[0]}:null;},
    async all(){
      if(sql.includes('lo_revision110'))return {results:[{area:'food',rev:9},{area:'bloom',rev:1}]};
      if(sql.includes('SELECT source_row'))return {results:[{source_row:8}]};
      if(sql.includes('AS displayCategory'))return {results:[{date:'2026-01-02',amount:-42}]};
      return {results:[]};},
    async run(){return {meta:{changes:0}};}};
 },
 async batch(items){return Promise.all(items.map(item=>item.run()));}
};
async function call(method,args,auth=true){
 const headers={origin,'content-type':'application/json','X-LifeOS-Plans-Version':'2'};
 if(auth){headers.authorization='Basic '+btoa('nas:'+fixture);headers.cookie='liquidita_session=fixture';}
 return service.fetch(new Request(origin+'/api/'+method,{method:'POST',headers,body:JSON.stringify(args)}),{DB,APP_PASSWORD:fixture,NATIVE_DATA_MODE:'shared'},{waitUntil(){}});
}
for(const method of ['getMovementIdentity110','getRevisions110','getReportSpending110']){
 assert.equal((await call(method,[],false)).status,401);
}
assert.equal((await call('getMovementIdentity110',[{}])).status,400);
assert.deepEqual(await (await call('getMovementIdentity110',[{row:7}])).json(),{row:7});
assert.deepEqual(await (await call('getMovementIdentity110',[{id:'00000000-0000-0000-0000-000000000001'}])).json(),{row:8});
const version=await (await call('getRevisions110',[])).json();
assert.equal(version.food,9);
assert.equal(version.scope.length,64);
const report=await (await call('getReportSpending110',['2026-01','2026-12'])).json();
assert.equal(report.transactions?.[0]?.amount,-42,JSON.stringify(report).slice(0,200));
console.log('Native API fixture OK');
