import assert from 'node:assert/strict';
import test from 'node:test';
import {apply,createDemo,quote,exportStoreConfiguration,parseStoreConfiguration} from '../docs/engine.mjs';
import {getStoreSettings,stockDeletionBlocker} from '../docs/store-settings.mjs';
import {resolveOrderMenu,validMenuOptionSnapshot} from '../docs/menu-options.mjs';
import {validateSnapshot,projectState,verifyCommand} from '../server/policy.mjs';
import {readDemoBackup,writeDemoBackup} from '../docs/demo-backup.mjs';
import {createPhaseTwoDemo} from '../docs/phase-two-demo.mjs';

const now=Date.parse('2026-11-30T20:00:00+09:00');
const admin={id:'owner',label:'管理者',role:'admin'};
const staff={id:'staff',label:'担当者',role:'staff'};
const find=(rows,id)=>rows.find(row=>row.id===id);
const groups=()=>[
  {id:'size',name:'サイズ',required:true,choices:[{id:'regular',name:'通常',priceDelta:0,recipeDelta:[]},{id:'large',name:'大',priceDelta:300,recipeDelta:[{stockId:'whisky',quantity:0.02},{stockId:'soda',quantity:0.1}]}]},
  {id:'mixer',name:'割材',required:false,choices:[{id:'tea',name:'烏龍茶割り',priceDelta:-100,recipeDelta:[{stockId:'soda',quantity:-0.25},{stockId:'tea',quantity:0.25}]}]},
];
const select=[{groupId:'size',choiceId:'large'},{groupId:'mixer',choiceId:'tea'}];
const item={menuId:'highball',quantity:2,castIds:['cast1'],optionSelections:select,expectedUnitPrice:1100};
function configure(state,update) {
  const settings=getStoreSettings(state);const menu=find(settings.menu,'highball');menu.optionGroups=groups();menu.commission={rate:10};update?.(menu,settings);
  return apply(state,{type:'saveStoreSettings',settings},now,admin);
}
function visit() {
  let state=configure(createDemo('closed',now));
  state=apply(state,{type:'open',openingCash:0},now,admin);
  state=apply(state,{type:'seat',tableIds:['a1'],guests:1,setId:'set60'},now,staff);
  const ticketId=state.tickets[0].id;
  return {state,ticketId,order:{type:'order',ticketId,items:[item]}};
}

test('option price, rate commission, tax, combined inventory and cancellation are based on one immutable order line',()=>{
  const {state,ticketId,order}=visit();
  const ordered=apply(state,order,now,staff);const line=ordered.tickets[0].lines.at(-1);
  assert.equal(line.price,1100);assert.equal(line.total,2200);assert.match(line.name,/大・烏龍茶割り/);
  assert.deepEqual(line.stockRecipe,[{stockId:'whisky',unitsPerOrder:70000},{stockId:'soda',unitsPerOrder:100000},{stockId:'tea',unitsPerOrder:250000}]);
  assert.equal(find(ordered.stock,'whisky').quantity,11.86);assert.equal(find(ordered.stock,'soda').quantity,23.8);assert.equal(find(ordered.stock,'tea').quantity,9.5);
  assert.equal(quote(ordered,ticketId).commission[0].amount,220);assert.equal(quote(ordered,ticketId).subtotal,7200);
  assert.ok(validMenuOptionSnapshot(line));assert.deepEqual(validateSnapshot(ordered).tickets,ordered.tickets);
  const cancelled=apply(ordered,{type:'cancelLine',ticketId,lineId:line.id,reason:'注文取消',returnStock:true},now+1,admin);
  for(const id of ['whisky','soda','tea']) assert.equal(find(cancelled.stock,id).quantity,find(state.stock,id).quantity);
  assert.equal(quote(cancelled,ticketId).subtotal,5000);assert.equal(quote(cancelled,ticketId).commission.length,0);
  assert.ok(validMenuOptionSnapshot(cancelled.tickets[0].lines.at(-1)));
});

test('price and recipe frozen across catalog replacement, preserving inventory and commission on quantity edit',async()=>{
  const {state,ticketId,order}=visit();
  let ordered=apply(state,order,now,staff);const original=structuredClone(ordered.tickets[0].lines.at(-1));
  ordered=configure(ordered,menu=>{delete menu.optionGroups;menu.recipe=[{stockId:'beer',quantity:1}];menu.price=2000;});
  assert.throws(()=>apply(ordered,{type:'editTicketLine',ticketId,lineId:original.id,quantity:3,price:2000,reason:'単価訂正'},now+1,admin),/単価/);
  ordered=apply(ordered,{type:'editTicketLine',ticketId,lineId:original.id,quantity:3,price:1100,reason:'数量訂正'},now+1,admin);
  const line=ordered.tickets[0].lines.at(-1);
  assert.deepEqual(line.optionSnapshot,original.optionSnapshot);assert.deepEqual(line.stockRecipe,original.stockRecipe);
  assert.equal(find(ordered.stock,'whisky').quantity,11.79);assert.equal(find(ordered.stock,'tea').quantity,9.25);assert.equal(find(ordered.stock,'beer').quantity,18);
  assert.equal(quote(ordered,ticketId).commission[0].amount,330);
  const paid=apply(ordered,{type:'settle',ticketId,payments:[{method:'cash',amount:quote(ordered,ticketId).remaining}]},now+2,staff);
  assert.ok(validMenuOptionSnapshot(paid.tickets[0].lines.at(-1)));
  const backup=await readDemoBackup(await writeDemoBackup(paid,now));
  assert.deepEqual(backup.snapshot.tickets[0].lines.at(-1),line);
  const changed=structuredClone(paid);changed.tickets[0].lines.at(-1).optionSnapshot.selections[0].priceDelta++;
  assert.throws(()=>validateSnapshot(changed));
});

test('invalid options, stale price and insufficient modified stock reject atomically',()=>{
  const {state,ticketId,order}=visit();const before=structuredClone(state);
  for (const bad of [{...item,expectedUnitPrice:900},{...item,optionSelections:[]},{...item,optionSelections:[...select,select[0]]},{...item,optionSelections:[{groupId:'size',choiceId:'unknown'}]}, {...item,quantity:100}]) {
    assert.throws(()=>apply(state,{...order,items:[bad]},now,staff));
  }
  assert.throws(()=>verifyCommand('staff',{...order,items:[{...item,optionSelections:[select[0],select[0]]}]},state));
  assert.deepEqual(state,before);
  assert.throws(()=>configure(state,menu=>{menu.optionGroups[1].choices[0].recipeDelta[0].quantity=-0.4}),/在庫使用量/);
  assert.throws(()=>configure(state,menu=>{menu.optionGroups[1].choices[0].priceDelta=-1000}),/商品価格/);
  assert.throws(()=>configure(state,menu=>{menu.optionGroups[0].choices[0].recipeDelta=[{stockId:'missing',quantity:1}]}),/在庫品目/);
  assert.throws(()=>configure(state,menu=>{menu.optionGroups[0].choices[0].priceDelta=0.1}),/増減額/);
  assert.throws(()=>configure(state,(_menu,settings)=>{find(settings.menu,'set60').optionGroups=groups()}),/セット・延長/);
});

test('configuration transfer retains groups and recipes; demo has sample and stock references are guarded',()=>{
  const {state}=visit();const file=parseStoreConfiguration(JSON.stringify(exportStoreConfiguration(state)));
  const imported=apply(createDemo('closed',now),{type:'importStoreConfiguration',configuration:file},now,admin);
  assert.deepEqual(find(imported.menu,'highball').optionGroups,groups());
  find(imported.stock,'tea').quantity=0;
  assert.match(stockDeletionBlocker(imported,'tea',[find(imported.menu,'highball')]),/ひもづいて/);
  const demo=createPhaseTwoDemo('closed',now);const product=demo.menu.find(row=>row.optionGroups?.length);
  assert.ok(product&&resolveOrderMenu(product,{optionSelections:[{groupId:'size',choiceId:'large'}],expectedUnitPrice:1100}));
});

test('product bundles are one billed item with fixed price, immutable component counts and combined stock recipe',()=>{
  const {state,ticketId}=visit();
  const settings=getStoreSettings(state);
  const parent=find(settings.menu,'fruits');
  parent.bundleComponents=[{menuId:'beer',quantity:2},{menuId:'nuts',quantity:1}];
  let next=apply(state,{type:'saveStoreSettings',settings},now,admin);
  const command={type:'order',ticketId,items:[{menuId:'fruits',quantity:2,expectedUnitPrice:3500,expectedBundleSignature:JSON.stringify([['beer',2],['nuts',1]])}]};
  const before=structuredClone(next);
  assert.throws(()=>apply(next,{...command,items:[{...command.items[0],expectedBundleSignature:'[]'}]},now,staff),/変更/);
  assert.deepEqual(next,before);
  next=apply(next,command,now,staff);
  const line=next.tickets[0].lines.at(-1);
  assert.equal(line.price,3500);assert.equal(line.total,7000);assert.equal(line.bundleSnapshot.components[0].name,'瓶ビール');
  assert.deepEqual(line.stockRecipe,[{stockId:'fruit',unitsPerOrder:1000000},{stockId:'beer',unitsPerOrder:2000000},{stockId:'nuts',unitsPerOrder:1000000}]);
  assert.equal(find(next.stock,'beer').quantity,14);assert.equal(find(next.stock,'nuts').quantity,find(state.stock,'nuts').quantity-2);
  assert.equal(quote(next,ticketId).subtotal,12000);assert.doesNotThrow(()=>validateSnapshot(next));
  const sold=apply(next,{type:'setMenuSoldOut',menuId:'beer',soldOut:true,reason:'在庫確認'},now,admin);
  assert.throws(()=>apply(sold,command,now,staff),/売切/);
  const portable=parseStoreConfiguration(JSON.stringify(exportStoreConfiguration(next)));
  assert.deepEqual(find(portable.settings.menu,'fruits').bundleComponents,parent.bundleComponents);
  const changed=getStoreSettings(next);delete find(changed.menu,'fruits').bundleComponents;
  find(changed.menu,'beer').recipe=[{stockId:'soda',quantity:1}];
  next=apply(next,{type:'saveStoreSettings',settings:changed},now+1,admin);
  next=apply(next,{type:'editTicketLine',ticketId,lineId:line.id,quantity:1,price:3500,reason:'数量訂正'},now+2,admin);
  assert.deepEqual(next.tickets[0].lines.at(-1).bundleSnapshot,line.bundleSnapshot);
  assert.equal(find(next.stock,'beer').quantity,16);assert.equal(find(next.stock,'soda').quantity,find(state.stock,'soda').quantity);
  const cancelled=apply(next,{type:'cancelLine',ticketId,lineId:line.id,returnStock:true,reason:'全数取消'},now+3,admin);
  assert.equal(find(cancelled.stock,'beer').quantity,18);assert.equal(find(cancelled.stock,'nuts').quantity,find(state.stock,'nuts').quantity);
});

test('bundle rejects circular, mixed-tax and optioned components and prevents catalog deletion',()=>{
  const {state}=visit();const settings=getStoreSettings(state);const parent=find(settings.menu,'fruits');
  for(const child of ['set60','fruits','highball','castDrink','nomination','missing']) {
    parent.bundleComponents=[{menuId:child,quantity:1}];assert.throws(()=>apply(state,{type:'saveStoreSettings',settings},now,admin));
  }
  parent.bundleComponents=[{menuId:'beer',quantity:1}];find(settings.menu,'beer').taxRate=800;
  assert.throws(()=>apply(state,{type:'saveStoreSettings',settings},now,admin),/税率/);
  find(settings.menu,'beer').taxRate=1000;
  const valid=apply(state,{type:'saveStoreSettings',settings},now,admin);
  const invalid=getStoreSettings(valid);invalid.menu=invalid.menu.filter(row=>row.id!=='beer');
  assert.throws(()=>apply(valid,{type:'saveStoreSettings',settings:invalid,removeMenuIds:['beer']},now,admin),/セット商品/);
});

test('restricted cloud roles keep selection pricing but not inventory recipes or consumption snapshots',()=>{
  const {state,ticketId,order}=visit();let ordered=apply(state,order,now,staff);
  ordered.rolePolicy={manager:{disabled:['inventory']},staff:{disabled:['inventory']}};
  for (const role of ['staff','manager']) {
    const projected=projectState(ordered,role,'operator');const view=find(projected.menu,'highball');
    assert.equal(view.recipe,undefined);assert.equal(view.optionGroups[0].choices[1].recipeDelta.length,0);
    assert.equal(projected.stock.length,0);
    const line=projected.tickets[0].lines.at(-1);assert.equal(line.stockRecipe,undefined);assert.deepEqual(line.optionSnapshot.baseRecipe,[]);assert.equal(line.price,1100);
    assert.equal(resolveOrderMenu(view,item).price,1100);
  }
});
