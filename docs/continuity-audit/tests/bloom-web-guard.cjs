const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const [before, after] = process.argv.slice(2);
function hook(file, item) {
  const match = fs.readFileSync(file, "utf8").match(/async function nbSaveItem\(form\) \{[\s\S]*?\n\}/);
  assert(match);
  const copies = [], state = {closed:false};
  const ctx = vm.createContext({
    nb:{dialog:{item}, bloom:{items:[]}},
    workerRequest: async (method, [payload]) => {
      copies.push(payload);
      if (payload.expectModifiedAt === 90) return {conflict:true,current:{body:"Server version"}};
      return {id:payload.id || "new-id"};
    },
    nbClose: () => {state.closed=true;}, renderBloom:()=>{}, nbLoad:()=>{}
  });
  vm.runInContext(match[0], ctx);
  const form = {
    elements:{id:{value:item.id || ""}, title:{value:"Draft"},url:{value:""},body:{value:"Keep my unsent edit"},notes:{value:""}},
    querySelectorAll:()=>[]
  };
  return {run:()=>ctx.nbSaveItem(form), copies, state, form};
}
(async()=>{
  let h=hook(before,{id:"note",modifiedAt:90});
  await h.run();
  assert.equal(h.copies[0].expectModifiedAt,undefined);
  assert.equal(h.state.closed,true);
  h=hook(after,{id:"note",modifiedAt:90});
  await assert.rejects(h.run(),/La bozza resta qui/);
  assert.equal(h.copies[0].expectModifiedAt,90);
  assert.equal(h.state.closed,false);
  assert.equal(h.form.elements.body.value,"Keep my unsent edit");
  h=hook(after,{id:"note",modifiedAt:100});
  await h.run();
  assert.equal(h.copies[0].expectModifiedAt,100);
  assert.equal(h.state.closed,true);
  h=hook(after,{});
  await h.run();
  assert.equal(h.copies[0].expectModifiedAt,undefined);
  h=hook(after,{id:"note"});
  await assert.rejects(h.run(),/Non posso verificare/);
  assert.equal(h.copies.length,0);
  assert.equal(h.state.closed,false);
  console.log("Bloom web baseline and candidate: stale revision sent, conflict preserves draft, valid edit/new note succeed, unversioned edit refused.");
})().catch(err=>{console.error(err);process.exitCode=1;});
