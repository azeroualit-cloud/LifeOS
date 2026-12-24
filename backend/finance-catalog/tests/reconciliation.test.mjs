import {test} from 'node:test';
import assert from 'node:assert/strict';
import { planReconciliation } from '../application/reconciliation.mjs';
const catalog={version:2,revision:7,groups:[{id:'g',name:'Trasporti'}],categories:[
 {id:'fuel',groupId:'g',name:'Carburante',legacyKeys:['Benzina','Carburante'],aliases:['gas']},
 {id:'old',groupId:'g',name:'Oggetti',legacyKeys:['Oggetti'],aliases:[],archived:true},
 {id:'service',groupId:'g',name:'Manutenzione',legacyKeys:['Manutenzione'],aliases:[]}
]};
const rows=[
 {sourceRow:1,rawKey:'Benzina',detailKey:'Benzina',manual:true,projectionCurrent:true,cents:-3500},
 {sourceRow:2,rawKey:'Oggetti',detailKey:'Oggetti',manual:false,projectionCurrent:true,cents:-800},
 {sourceRow:3,rawKey:'gas',detailKey:'gas',manual:false,projectionCurrent:true,cents:-1200},
 {sourceRow:4,rawKey:'Benzina',detailKey:'Manutenzione',manual:true,projectionCurrent:true,cents:-500},
 {sourceRow:5,rawKey:'Benzina',detailKey:'Manutenzione',manual:false,projectionCurrent:false,cents:-100},
 {sourceRow:6,rawKey:'Carburante',detailKey:null,manual:false,projectionCurrent:false,cents:0}
];
test('dry run preserves historical label, includes archived category and reconciles every cent; aliases are not history',()=>{
 const copy=structuredClone(rows);const result=planReconciliation(catalog,rows);
 assert.deepEqual(result.resolved,[{sourceRow:1,categoryId:'fuel',labelAtWrite:'Benzina',provenance:'manual',revision:7,cents:-3500},{sourceRow:2,categoryId:'old',labelAtWrite:'Oggetti',provenance:'legacy',revision:7,cents:-800},{sourceRow:6,categoryId:'fuel',labelAtWrite:'Carburante',provenance:'legacy',revision:7,cents:0}]);
 assert.deepEqual(result.unresolved.map(x=>[x.sourceRow,x.reason]),[[3,'unknown_legacy_key'],[4,'manual_projection_conflict'],[5,'stale_projection']]);
 assert.deepEqual(result.coverage,{count:6,resolvedCount:3,unresolvedCount:3,totalCents:-6100,resolvedCents:-4300,unresolvedCents:-1800,complete:false});
 assert.deepEqual(rows,copy);
});
test('duplicate ledger identity, ambiguous aliases and invalid cent arithmetic fail closed',()=>{
 assert.throws(()=>planReconciliation(catalog,[rows[0],rows[0]]),/duplicate/i);
 assert.throws(()=>planReconciliation(catalog,[{...rows[0],cents:1.9}]),/cents/i);
 const collision=structuredClone(catalog);collision.categories[1].legacyKeys.push('Benzina');assert.throws(()=>planReconciliation(collision,rows),/ambiguous/i);
});
