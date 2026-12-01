import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {databaseAdapter} from './restore-drill.mjs';
import {applyCommand,createStore,inviteMember,listStores,readState,listAudit} from './database.mjs';
import {businessDate} from '../docs/engine.mjs';
import {getCalculationSettings} from '../docs/calculation-settings.mjs';
const owner={uid:'rule-owner',email:'rules-owner@example.test'},manager={uid:'rule-manager',email:'rules-manager@example.test'};
test('cloud future calculation schedule is authorized, revision fenced and applies atomically to explicitly opened date',async t=>{
 const sqlite=new DatabaseSync(':memory:');t.after(()=>sqlite.close());sqlite.exec(readFileSync(new URL('./schema.sql',import.meta.url),'utf8'));const db=databaseAdapter(sqlite);const {store:{id}}=await createStore(db,owner,'適用日検証店');await inviteMember(db,owner,id,manager.email,'manager');await listStores(db,manager);
 let current=await readState(db,owner,id);const nextDate=businessDate(Date.now()+86400000),settings={...getCalculationSettings(current.state),serviceRateBps:500,priceMode:'inclusive'},save={type:'saveCalculationSettings',effectiveFrom:nextDate,reason:'将来の計算ルール',settings};
 const cmd=(actor,command,operationId,revision=current.revision)=>applyCommand(db,actor,id,{operationId,expectedRevision:revision,command});await assert.rejects(cmd(manager,save,'rule-denied-manager'),{code:'forbidden'});
 const revision=current.revision;current=await cmd(owner,save,'rule-save-at-future');assert.equal(current.state.calculationRuleHistory.versions.length,1);assert.notEqual(getCalculationSettings(current.state).serviceRateBps,500);const repeated=await cmd(owner,save,'rule-save-at-future',revision);assert.equal(repeated.state.calculationRuleHistory.versions.length,1);assert.equal((await readState(db,manager,id)).state.calculationRuleHistory,undefined);
 current=await cmd(owner,{type:'open',date:nextDate,openingCash:20000},'rule-open-future-date');assert.equal(getCalculationSettings(current.state).serviceRateBps,500);current=await cmd(owner,{type:'seat',tableIds:['a1'],guests:1,setId:'set60'},'rule-seat-future-date');assert.equal(current.state.tickets[0].calculationRuleId,current.state.calculationRuleHistory.versions[0].id);assert.deepEqual(current.state.tickets[0].calculationSettings,settings);
 const audit=(await listAudit(db,owner,id)).events;assert.equal(audit.find(row=>row.action==='saveCalculationSettings').after.rule.effectiveFrom,nextDate);assert.equal(audit.find(row=>row.action==='open').after.effectiveFrom,nextDate);
});
