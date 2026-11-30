import test from 'node:test';
import assert from 'node:assert/strict';
import { createDemo,apply,quote,summary } from '../docs/engine.mjs';
import { getReportPeriod } from '../docs/report-period.mjs';
import { buildReportWorkbook,workbookMime } from '../docs/report-workbook.mjs';
import { dailyReportRows,registerCloseRows } from '../docs/report-export.mjs';
const at=Date.parse('2026-11-30T20:00:00+09:00'),date='2026-11-30';
const run=(s,a,i)=>apply(s,a,at+i);
function fixture(){let s=run(createDemo('closed',at),{type:'open',date,openingCash:20000},0);s=run(s,{type:'seat',tableIds:['a1'],guests:1,setId:'set60'},1);const id=s.tickets[0].id;s=run(s,{type:'settle',ticketId:id,payments:[{method:'cash',amount:quote(s,id).remaining}]},2);s=run(s,{type:'depart',ticketId:id},3);return run(s,{type:'close',actualCash:summary(s).expectedCash-100,reason:'=HYPERLINK("https://example.test")'},4);}
function unpack(bytes){const decoder=new TextDecoder(),view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength),out=new Map();let position=0;while(view.getUint32(position,true)===0x04034b50){const size=view.getUint32(position+18,true),len=view.getUint16(position+26,true),extra=view.getUint16(position+28,true);const name=decoder.decode(bytes.slice(position+30,position+30+len)),start=position+30+len+extra;out.set(name,decoder.decode(bytes.slice(start,start+size)));position=start+size;}return out;}
test('native workbook contains daily and register sheets with typed money and safe literal text',async()=>{
 const s=fixture(),period=getReportPeriod(s,{mode:'day'}),store='店 & <サンプル>';
 const blob=await buildReportWorkbook(period,store);assert.equal(blob.type,workbookMime);const files=unpack(new Uint8Array(await blob.arrayBuffer()));
 assert.equal(files.size,7);assert.match(files.get('xl/workbook.xml'),/name="日報"/);assert.match(files.get('xl/workbook.xml'),/name="レジ締め"/);
 const daily=files.get('xl/worksheets/sheet1.xml'),register=files.get('xl/worksheets/sheet2.xml');
 assert.ok(daily.includes(`<c r="D2" s="2" t="n"><v>${dailyReportRows(period,store)[1][3]}</v>`));assert.match(daily,/店 &amp; &lt;サンプル&gt;/);
 assert.ok(register.includes(`<c r="H2" s="2" t="n"><v>${registerCloseRows(period,store)[1][7]}</v>`));
 assert.match(register,/t="inlineStr"[^>]*><is><t xml:space="preserve">=HYPERLINK/);assert.ok(!register.includes('<f>'));
 assert.match(daily,/state="frozen"/);assert.match(daily,/autoFilter ref="A1:/);
 assert.equal(daily.includes('売掛'),false);
});
test('empty period is rejected instead of writing a misleading workbook',async()=>{
 const period=getReportPeriod(fixture(),{mode:'month',month:'2026-01'});await assert.rejects(buildReportWorkbook(period,'店'),/営業日/);
});
