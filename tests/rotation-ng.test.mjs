import test from 'node:test';
import assert from 'node:assert/strict';
import {validRotationNgSnapshot,rotationNgReason} from '../docs/rotation-ng.mjs';

test('rotation NG accepts older empty snapshots and validates both directions and active assignments',()=>{
  assert.equal(validRotationNgSnapshot({cast:[],tickets:[],rotationNgs:[]}),true);
  const state={customers:[{id:'customer-1',name:'顧客'}],cast:[{id:'cast-1',name:'キャスト'}],tickets:[],
    rotationNgs:[{id:'ng-1',customerId:'customer-1',castId:'cast-1',side:'customer'}]};
  assert.equal(validRotationNgSnapshot(state),true);
  assert.match(rotationNgReason(state,{customerId:'customer-1'},'cast-1'),/NG/);
  const duplicate=structuredClone(state);duplicate.rotationNgs.push({...duplicate.rotationNgs[0],id:'ng-2'});
  assert.equal(validRotationNgSnapshot(duplicate),false);
  const missing=structuredClone(state);missing.rotationNgs[0].castId='missing';
  assert.equal(validRotationNgSnapshot(missing),false);
  const conflict=structuredClone(state);conflict.tickets=[{status:'open',activeCustomerLink:{id:'customer-1'},
    castRotation:[{castId:'cast-1',endedAt:null}]}];
  assert.equal(validRotationNgSnapshot(conflict),false);
  conflict.tickets[0].castRotation[0].endedAt=123;
  assert.equal(validRotationNgSnapshot(conflict),true);
  const reverse=structuredClone(state);reverse.rotationNgs[0].side='cast';
  assert.match(rotationNgReason(reverse,{customerId:'customer-1'},'cast-1'),/キャスト/);
});

test('cloud role projection keeps rotation NG limited to visible customer records',async()=>{
  const {createDemo}=await import('../docs/engine.mjs');
  const {projectState}=await import('../server/policy.mjs');
  const state=createDemo('closed');
  state.customers=[{id:'own',name:'担当',createdByUid:'manager-1'},{id:'other',name:'別担当',createdByUid:'manager-2'}];
  state.rotationNgs=[{id:'ng-own',customerId:'own',castId:state.cast[0].id,side:'customer'},
    {id:'ng-other',customerId:'other',castId:state.cast[0].id,side:'cast'}];
  const manager=projectState(state,'manager','manager-1');
  assert.deepEqual(manager.rotationNgs.map(row=>row.id),['ng-own']);
  assert.deepEqual(projectState(state,'staff','staff-1').rotationNgs,[]);
  const disabled=structuredClone(state);
  disabled.rolePolicy={...disabled.rolePolicy,manager:{disabled:['customers','floor']}};
  assert.equal(projectState(disabled,'manager','manager-1').rotationNgs,undefined);
  assert.equal(state.rotationNgs.length,2);
});
