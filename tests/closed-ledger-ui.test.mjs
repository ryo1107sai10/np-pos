import test from 'node:test';
import assert from 'node:assert/strict';
import {demoArchiveCapacity,demoClosedLedgerPage,renderArchiveHistory} from '../docs/archive-history-ui.mjs';

const escape=value=>String(value??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const render=modal=>renderArchiveHistory(modal,{escape,yen:value=>`¥${value}`,button:(label,action,{id}={})=>`<button data-action="${action}" data-id="${escape(id)}">${label}</button>`});

test('detailed ledger demo pages preserve ordinals but never render a private customer, note or hidden tender',()=>{
  const date='2026-11-01';
  const ticket={id:'ticket1',number:7,status:'departed',customer:'SYNTHETIC_PRIVATE_CUSTOMER',note:'SYNTHETIC_PRIVATE_NOTE',settlement:{total:10000},
    lines:Array.from({length:31},(_,index)=>({id:`line-${index}`,name:index===0?'商品<script>':'商品',price:100,quantity:1,total:100,cancelledAt:null,note:'PRIVATE_LINE_NOTE'})),
    payments:[{id:'a',method:'cash',amount:100},{id:'b',method:'card',amount:200,cardFee:10},{id:'c',method:'qr',amount:300},
      {id:'hidden',method:'receivable',amount:987654}],deposits:[{id:'d',method:'cash',amount:1000,memo:'PRIVATE_DEPOSIT_NOTE'}]};
  const state={closedDays:[{date,sales:10000,ticketSnapshots:[ticket]}],cancelledSettlements:[]};
  const header=demoClosedLedgerPage(state,{date}),list=demoClosedLedgerPage(state,{date,kind:'tickets'}),selected=list.records[0];
  assert.equal(header.visitCount,1);assert.equal(selected.counts.lines,31);
  const ledger={date,header,selected};
  for(const kind of ['tickets','lines','payments','deposits']){
    const result=kind==='tickets'?list:demoClosedLedgerPage(state,{date,kind,record:0});
    const html=render({ledger:{...ledger,kind,result}});
    for(const prohibited of ['SYNTHETIC_PRIVATE_CUSTOMER','SYNTHETIC_PRIVATE_NOTE','PRIVATE_LINE_NOTE','PRIVATE_DEPOSIT_NOTE','receivable','売掛','987654'])assert.equal(html.includes(prohibited),false);
    if(kind==='lines'){assert.equal(result.records.length,30);assert.equal(result.nextAfter,29);assert.match(html,/商品&lt;script&gt;/);assert.equal(html.includes('<script>'),false);}
    if(kind==='payments')for(const label of ['現金','カード','QR決済'])assert.ok(html.includes(label));
  }
  const last=demoClosedLedgerPage(state,{date,kind:'lines',record:0,after:29});assert.equal(last.records.length,1);assert.equal(last.records[0].ordinal,30);assert.equal(last.nextAfter,null);
});


test('capacity check is a non-mutating demo estimate and discloses the aggregate limit',()=>{
  const state={closedDays:[{date:'2026-11-01',privateNote:'NOT_DISPLAYED',ticketSnapshots:[]}],day:{status:'closed'}};
  const before=JSON.stringify(state),capacity=demoArchiveCapacity(state);
  assert.equal(JSON.stringify(state),before);assert.equal(capacity.closedDays,1);assert.equal(capacity.reason,'demo-estimate');
  const html=render({capacity,result:{days:[]}});assert.match(html,/保存方式の事前確認/);assert.match(html,/端末内のデモデータの概算/);
  assert.match(html,/合計208 MiB/);assert.match(html,/容量制限/);assert.equal(html.includes('NOT_DISPLAYED'),false);
});
