import {test} from 'node:test';
import assert from 'node:assert/strict';
import {focusTrends} from '../domain/trends.mjs';
const month=(month,amount,complete=true)=>({month,complete,observed:amount!==undefined,categories:amount===undefined?[]:[{id:'fuel',name:'Carburante',cents:amount}]});
test('current closed category only: stable 210/225/220 is not noteworthy; 300 is, id survives rename',()=>{
 const months=[month('2026-08',21000),month('2026-09',22500),month('2026-10',22000),month('2026-11',99900)];
 const stable=focusTrends(months,'2026-10','2026-11');assert.equal(stable.reference,'2026-10');assert.deepEqual(stable.focused,[]);
 months[2]=month('2026-10',30000);const changed=focusTrends(months,'2026-11','2026-11');assert.deepEqual(changed.focused,[{id:'fuel',name:'Carburante',actualCents:30000,averageCents:21750,deltaCents:8250,observations:2}]);
});
test('missing observation or unresolved classification stops comparison; no earlier anomaly promoted',()=>{
 const months=[month('2026-07',10000),month('2026-08',10000),month('2026-09',30000),month('2026-10',undefined)];assert.deepEqual(focusTrends(months,'2026-10','2026-11'),{reference:null,focused:[]});
 months[3]=month('2026-10',40000,false);assert.deepEqual(focusTrends(months,'2026-10','2026-11'),{reference:null,focused:[]});
 months[3]=month('2026-10',40000);months[1]=month('2026-08',undefined);assert.deepEqual(focusTrends(months,'2026-10','2026-11').focused,[]);
});
