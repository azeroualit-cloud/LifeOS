import {test} from 'node:test';
import assert from 'node:assert/strict';
import {expectedDiaryRevision,requireDiaryAcknowledgement,diaryUndoToken} from '../features/nutrition/mutations.js';

test('strict acknowledgement does not accept queue, coercion or bare negative',()=>{
  for (const result of [{queued:true},{saved:1},{saved:false},null]) assert.throws(()=>requireDiaryAcknowledgement(result,'saved'),/non confermata/);
  assert.throws(()=>requireDiaryAcknowledgement({deleted:false,entry:{id:'a'}},'deleted'),/cambiata/);
  assert.deepEqual(requireDiaryAcknowledgement({saved:true},'saved'),{saved:true});
});
test('undo only uses exact confirmed creation receipt',()=>{
  const attempt={id:'AA',modified:100}, entry={id:'aa',revision:0,modified:100,deleted:false};
  const receipt={saved:true,entry};
  assert.deepEqual(diaryUndoToken(attempt,receipt),{id:'aa',revision:0});
  for (const edited of [{revision:1},{modified:101},{deleted:true},{id:'bb'}]) {
    assert.equal(diaryUndoToken(attempt,{...receipt,entry:{...entry,...edited}}),null);
  }
  assert.equal(diaryUndoToken(attempt,{saved:true}),null);
  assert.equal(expectedDiaryRevision(entry),0);
  assert.throws(()=>expectedDiaryRevision({revision:'0'}),/Versione/);
});
