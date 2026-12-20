import test from "node:test";
import assert from "node:assert/strict";
import {testSeed} from "./fixtures.mjs";
import {applyCatalogOps} from "../catalog.mjs";
import {reconcileCategories} from "../reconcile.mjs";
test("read-only reconciliation never double-counts raw/display, links archive and flags disagreements",()=>{
  const doc=applyCatalogOps(testSeed(),[{op:"archive",id:"people"},{op:"rename",id:"grocery",label:"Spesa"}]);
  const input={admin:{groups:[{items:["Persone","Spesa","Lavori casa"]}],income:["Stipendio"]},
    usage:[{type:"Spesa",raw:"Persone",shown:"Persone",n:3},{type:"Spesa",raw:"Alimentari",shown:"Altro",n:2},{type:"Spesa",raw:"Alimentari",shown:"Spesa",n:5},{type:"Spesa",raw:"",shown:"Alimentari",n:1},{type:"Trasferimento",raw:"Persone",shown:"Persone",n:4}],
    ruleTargets:[{kind:"expense",legacy:"Alimentari"},{kind:"expense",legacy:"Lavori casa"}]};
  const before=JSON.stringify([doc,input]);
  const {summary,rows}=reconcileCategories(doc,input);
  assert.deepEqual(summary,{movementCount:15,reviewMovementCount:7,reviewRuleCount:1,reviewAdminCount:2,rewrittenMovements:0});
  assert.equal(rows.find(r=>r.source==="movements"&&r.legacy==="Persone"&&r.count===3).active,false);
  assert.deepEqual(rows.find(r=>r.reason==="stored_display_disagree").candidateIds,["grocery","alt"]);
  assert.equal(rows.find(r=>r.source==="admin"&&r.legacy==="Spesa").reason,"candidate_not_exact");
  assert.equal(JSON.stringify([doc,input]),before);
});
