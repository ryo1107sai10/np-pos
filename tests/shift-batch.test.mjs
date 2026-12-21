import assert from 'node:assert/strict';
import test from 'node:test';
import {apply,createDemo} from '../docs/engine.mjs';
import {verifyCommand,validateSnapshot} from '../server/policy.mjs';

const now=Date.parse('2026-11-16T20:00:00+09:00');
const manager={id:'manager-1',role:'manager',label:'マネージャー'};
const initial=()=>createDemo('closed',now);
const batch={type:'saveShiftBatch',castIds:['cast1','cast2'],date:'2026-11-17',startMinute:1200,endMinute:1500,note:' 週次予定 '};

test('a shift batch is one audited update and uses the same role limits as individual scheduling',()=>{
  const before=initial();
  assert.doesNotThrow(()=>verifyCommand('manager',batch,before));
  assert.throws(()=>verifyCommand('staff',batch,before),{code:'forbidden'});
  assert.throws(()=>verifyCommand('manager',{...batch,castIds:['cast1','cast1']},before),{code:'invalid-command'});
  const after=apply(before,batch,now,manager);
  assert.equal(after.shifts.length,2);
  assert.equal(new Set(after.shifts.map(row=>row.id)).size,2);
  assert.ok(after.shifts.every(row=>row.status==='confirmed' && row.note==='週次予定'));
  assert.deepEqual(after.auditLog[0].after.rows,after.shifts);
  assert.doesNotThrow(()=>validateSnapshot(after));
});

test('a conflicting overnight shift or an invalid cast prevents the entire batch',()=>{
  const before=apply(initial(),{type:'saveShift',castId:'cast2',date:'2026-11-17',
    startMinute:1380,endMinute:1560,status:'confirmed'},now,manager);
  const snapshot=structuredClone(before);
  assert.throws(()=>apply(before,{...batch,date:'2026-11-18',startMinute:30,endMinute:180},now,manager),/重複/);
  assert.throws(()=>apply(before,{...batch,castIds:['cast1','unknown']},now,manager),/有効なキャスト/);
  assert.deepEqual(before,snapshot);
});
