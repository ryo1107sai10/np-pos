import {test} from 'node:test';import assert from 'node:assert/strict';
import {apply,createDemo} from '../docs/engine.mjs';
import {stocktakeBasis,stocktakeRequestFresh,validateStocktakeApprovalSnapshot} from '../docs/stocktake-approval.mjs';
import {validateSnapshot,verifyCommand,projectState} from '../server/policy.mjs';
import {writeDemoBackup,readDemoBackup} from '../docs/demo-backup.mjs';
const now=Date.parse('2026-11-30T20:00:00+09:00');
const alice={id:'manager-a',label:'棚卸担当A',role:'manager'},bob={id:'admin-b',label:'管理者B',role:'admin'},other={id:'admin-c',label:'管理者C',role:'admin'};
const run=(s,c,actor=bob,at=now)=>apply(s,c,at,actor);
function fixture(){let s=createDemo('closed',now);s=run(s,{type:'open',date:s.day.date,openingCash:20000});s=run(s,{type:'saveStocktakeApprovalSetting',enabled:true,reason:'棚卸承認を導入'});return s;}
const request=(s,stockId,amount,basis=stocktakeBasis(s,stockId))=>({type:'requestStocktake',stockId,basis,actualQuantity:amount,reason:'閉店前の実数確認'});
const review=(row,decision='approve',amount=row.actualQuantity)=>({type:'reviewStocktake',requestId:row.id,decision,reason:'現物を確認済み',...(decision==='approve'&&{confirmedActualQuantity:amount})});
test('manager requests a recount, separate admin approves and exact stock and audit change once',async()=>{
 let s=fixture(),stock=s.stock[0],amount=stock.quantity-1,base=stocktakeBasis(s,stock.id),command=request(s,stock.id,amount,base);
 assert.doesNotThrow(()=>verifyCommand('manager',command,s));const movements=s.movements.length;
 s=run(s,command,alice,now+1);const row=s.stocktakeApproval.entries[0];assert.equal(row.status,'pending');assert.equal(s.stock[0].quantity,base.quantity);assert.equal(s.movements.length,movements);
 assert.equal(projectState(s,'staff','x').stocktakeApproval,undefined);assert.equal(projectState(s,'manager','other').stocktakeApproval.entries.length,0);assert.equal(projectState(s,'manager',alice.id).stocktakeApproval.entries.length,1);
 assert.throws(()=>run(s,review(row),alice,now+2));assert.throws(()=>run(s,review(row,'approve',amount+1),bob,now+2));
 assert.throws(()=>run(s,{type:'recordStockOperation',kind:'stocktake',stockId:stock.id,bookQuantity:base.quantity,actualQuantity:amount,reason:'直接棚卸'},bob,now+2),/申請/);
 s=run(s,review(row),bob,now+2);assert.equal(s.stocktakeApproval.entries[0].status,'applied');assert.equal(s.stock[0].quantity,amount);assert.equal(s.movements.length,movements+1);assert.equal(s.movements[0].kind,'stocktake');assert.equal(s.movements[0].id,s.stocktakeApproval.entries[0].movementId);
 assert.throws(()=>run(s,review(row),other,now+3));assert.ok(s.auditLog.some(entry=>entry.action==='reviewStocktake'));
 assert.doesNotThrow(()=>validateStocktakeApprovalSnapshot(s));const imported=validateSnapshot(s);assert.doesNotThrow(()=>validateStocktakeApprovalSnapshot(imported));const restored=await readDemoBackup(await writeDemoBackup(s,now+4));assert.deepEqual(restored.snapshot.stocktakeApproval,s.stocktakeApproval);
 const broken=structuredClone(s);broken.stocktakeApproval.entries[0].actualQuantity++;assert.throws(()=>validateSnapshot(broken));
});
test('even when the book quantity returns to its prior value, movement version prevents stale approval',()=>{
 let s=fixture(),stock=s.stock[0],base=stocktakeBasis(s,stock.id);s=run(s,request(s,stock.id,stock.quantity,base),bob,now+1);const row=s.stocktakeApproval.entries[0];
 assert.throws(()=>run(s,review(row),bob,now+2),/別/);
 s=run(s,{type:'stockAdjust',stockId:stock.id,quantity:1,reason:'入庫'},bob,now+2);s=run(s,{type:'stockAdjust',stockId:stock.id,quantity:-1,reason:'出庫'},bob,now+3);assert.equal(s.stock[0].quantity,base.quantity);assert.equal(stocktakeRequestFresh(s,row,now+4),false);
 assert.throws(()=>run(s,review(row),other,now+4),/帳簿在庫/);assert.throws(()=>run(s,{type:'saveStocktakeApprovalSetting',enabled:false,reason:'設定'},bob,now+4),/未処理/);
 s=run(s,review(row,'withdraw'),bob,now+4);assert.equal(s.stocktakeApproval.entries[0].status,'withdrawn');
 s=run(s,request(s,stock.id,base.quantity),alice,now+5);assert.throws(()=>run(s,review(s.stocktakeApproval.entries[0]),other,now+3600005),/1時間/);
 const imported=validateSnapshot(s);assert.equal(imported.stocktakeApproval.entries[0].status,'invalidated');assert.doesNotThrow(()=>validateStocktakeApprovalSnapshot(imported));
});
