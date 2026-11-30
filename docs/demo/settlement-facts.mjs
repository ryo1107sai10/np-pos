import { quote,getTicketCommissionDetails } from './engine.mjs';
import {getReportPeriod,isReportDate} from './report-period.mjs';
import {getOrderLineDiscountAmount} from './order-line-discount.mjs';

export const settlementFactsFormat='np-pos.night-pallet.settlement-facts';
export const settlementFactsVersion=1;
const check=(condition,message)=>{if(!condition)throw new Error(message);};
const id=value=>typeof value==='string'&&value.length>0&&value.length<=128;
const integer=(value,label,{nonnegative=true}={})=>{
  check(Number.isSafeInteger(value)&&(!nonnegative||value>=0),label+'の確定値を確認できません。');
  return value;
};
const sorted=(rows,select)=>[...rows].sort((a,b)=>{const x=select(a),y=select(b);return x<y?-1:x>y?1:0;});
const pointUnits=value=>{
  check(Number.isFinite(value)&&Math.abs(value*1000-Math.round(value*1000))<0.000001,'歩合ポイントの確定値を確認できません。');
  return integer(Math.round(value*1000),'ポイント',{nonnegative:false});
};
function increment(map,{castId,personalSalesYen,commissionYen,pointUnits}){
  check(id(castId),'キャストIDを確認できません。');
  const row=map.get(castId)??{castId,personalSalesYen:0,commissionYen:0,pointUnits:0};
  row.personalSalesYen=integer(row.personalSalesYen+personalSalesYen,'個人売上',{nonnegative:false});
  row.commissionYen=integer(row.commissionYen+commissionYen,'確定歩合',{nonnegative:false});
  row.pointUnits=integer(row.pointUnits+pointUnits,'ポイント',{nonnegative:false});
  map.set(castId,row);
}
const castTotals=map=>sorted([...map.values()].filter(row=>row.personalSalesYen||row.commissionYen||row.pointUnits),row=>row.castId);
function frozenCommission(rows){
  check(Array.isArray(rows),'確定歩合の記録がありません。');
  const map=new Map();
  for(const row of rows)increment(map,{castId:row.castId,personalSalesYen:integer(row.sales,'個人売上',{nonnegative:false}),
    commissionYen:integer(row.amount,'確定歩合',{nonnegative:false}),pointUnits:pointUnits(row.points)});
  return map;
}
function verifyCommission(actual,expected,message){
  check(JSON.stringify(castTotals(actual))===JSON.stringify(castTotals(expected)),message);
}
function safeAt(value){return Number.isSafeInteger(value)&&value>=0?value:null;}

function ticketFact(day,ticket,namespace){
  check(id(ticket.id),'伝票IDを確認できません。');
  check(ticket.settlement!=null,'会計確定時の金額が保存されていない伝票があります。');
  const total=quote(day.state,ticket.id);
  const lineItems=sorted(ticket.lines.filter(row=>row.cancelledAt===null),row=>row.id).map(row=>{
    check(id(row.id)&&id(row.menuId)&&(row.castIds??[]).every(id),'注文明細の識別情報を確認できません。');
    check(row.total===row.price*row.quantity,'注文明細の単価と数量が一致しません。');
    return {factKey:JSON.stringify([namespace,day.date,ticket.id,'line',row.id]),sourceLineId:row.id,productId:row.menuId,
      category:typeof row.category==='string'?row.category:'',quantity:integer(row.quantity,'数量'),unitPriceYen:integer(row.price,'単価'),
      listedAmountYen:integer(row.total,'明細額'),discountYen:integer(getOrderLineDiscountAmount(row),'明細値引き'),
      taxRateBps:integer(row.taxRate,'税率'),createdAt:safeAt(row.createdAt),castIds:sorted(row.castIds??[],value=>value)};
  });
  check(lineItems.reduce((sum,row)=>sum+row.listedAmountYen,0)===total.subtotal,'会計時の小計と明細の合計が一致しません。');
  const activeIds=new Set(lineItems.map(row=>row.sourceLineId));
  const adjustments=new Set((ticket.personalSalesAdjustments??[]).map(row=>row.id));
  const commissionRows=getTicketCommissionDetails(day.state,ticket.id).map(row=>{
    check(id(row.castId),'キャストIDを確認できません。');
    const kind=row.lineId==null?'ticketAggregate':adjustments.has(row.lineId)?'personalSalesAdjustment':'orderLine';
    check(kind!=='orderLine'||activeIds.has(row.lineId),'歩合の根拠明細が見つかりません。');
    const sourceId=kind==='ticketAggregate'?ticket.id:row.lineId;
    check(id(sourceId),'歩合根拠IDを確認できません。');
    return {factKey:JSON.stringify([namespace,day.date,ticket.id,kind,sourceId,row.castId]),kind,sourceId,
      sourceLineId:kind==='orderLine'?sourceId:null,castId:row.castId,
      personalSalesYen:integer(row.sales,'個人売上',{nonnegative:false}),
      commissionYen:integer(row.amount,'確定歩合',{nonnegative:false}),pointUnits:pointUnits(row.points),
      createdAt:safeAt(row.createdAt)};
  });
  check(new Set(lineItems.map(row=>row.factKey)).size===lineItems.length&&new Set(commissionRows.map(row=>row.factKey)).size===commissionRows.length,
    '伝票または歩合の根拠IDが重複しています。');
  const actual=new Map();for(const row of commissionRows)increment(actual,row);
  verifyCommission(actual,frozenCommission(total.commission),`伝票 No. ${ticket.number} の歩合内訳と確定額が一致しません。`);
  return {factKey:JSON.stringify([namespace,day.date,ticket.id,'sale']),ticketId:ticket.id,ticketNumber:integer(ticket.number,'伝票番号'),
    businessDate:day.date,settlementRevision:integer(ticket.settlementRevision??0,'会計版'),settledAt:safeAt(ticket.settledAt),
    guests:integer(ticket.admittedGuests??ticket.guests,'来店人数'),
    subtotalYen:integer(total.subtotal,'小計'),discountYen:integer(total.discount,'値引き'),serviceYen:integer(total.service,'サービス料'),
    taxYen:integer(total.tax,'税'),totalYen:integer(total.total,'確定売上'),cardFeeYen:integer(total.cardFee??0,'決済加算'),
    priceMode:total.priceMode??'exclusive',
    taxBreakdown:sorted(total.taxBreakdown??[],row=>row.rate).map(row=>({rateBps:integer(row.rate,'税率'),baseYen:integer(row.base,'税額基準'),taxYen:integer(row.tax,'税')})),
    commissionDetailBasis:ticket.settlement.commissionDetails?'settlementRecorded':commissionRows.some(row=>row.kind==='ticketAggregate')?'legacyTicketAggregate':'legacyReconciled',
    lineItems,commissionFacts:sorted(commissionRows,row=>row.factKey)};
}

export function buildSettlementFacts(state,{start,end,role,storeId=null,revision=null}={}){
  check(role==='admin','店舗管理者のみ確定実績を出力できます。');
  check(isReportDate(start)&&isReportDate(end)&&start<=end&&(Date.parse(end)-Date.parse(start))/86_400_000<=365,
    '開始日と終了日を1年以内の範囲で指定してください。');
  const cloud=storeId!==null;
  check(cloud?id(storeId)&&Number.isSafeInteger(revision)&&revision>0:revision===null,'店舗と保存版を確認してください。');
  const namespace=cloud?storeId:'demo';
  const period=getReportPeriod(state,{mode:'range',start,end});
  check(period.valid&&period.days.length>0,'指定期間に営業日の記録がありません。');
  const allCommission=new Map();
  let salesYen=0,guestCount=0,ticketCount=0;
  const days=period.days.map(day=>{
    check(day.ticketDataComplete,`${day.date} の伝票内訳が不足しています。完全な営業日だけを指定してください。`);
    const tickets=sorted(day.settledTickets,row=>row.id).map(ticket=>ticketFact(day,ticket,namespace));
    check(new Set(tickets.map(row=>row.ticketId)).size===tickets.length,`${day.date} の伝票IDが重複しています。`);
    const dailySales=tickets.reduce((sum,row)=>sum+row.totalYen,0);
    const dailyGuests=tickets.reduce((sum,row)=>sum+row.guests,0);
    check(dailySales===day.current.sales&&dailyGuests===day.current.guests&&tickets.length===day.current.tickets,`${day.date} の日報と伝票の合計が一致しません。`);
    const dailyCommission=new Map();
    for(const ticket of tickets)for(const fact of ticket.commissionFacts){increment(dailyCommission,fact);increment(allCommission,fact);}
    verifyCommission(dailyCommission,frozenCommission(day.current.commission),`${day.date} の日報と歩合の合計が一致しません。`);
    salesYen=integer(salesYen+dailySales,'期間売上');guestCount=integer(guestCount+dailyGuests,'期間来店人数');ticketCount=integer(ticketCount+tickets.length,'期間伝票件数');
    return {businessDate:day.date,closed:Boolean(day.closed),salesYen:dailySales,guestCount:dailyGuests,ticketCount:tickets.length,
      commissionTotals:castTotals(dailyCommission),tickets};
  });
  const covered=new Set(days.map(row=>row.businessDate));
  const cancellations=sorted((state.cancelledSettlements??[]).filter(row=>covered.has(row.date)),row=>row.id).map(row=>{
    check(id(row.id)&&id(row.ticketId),'取消伝票の識別情報を確認できません。');
    return {factKey:JSON.stringify([namespace,row.date,row.id,'cancellation']),cancellationId:row.id,ticketId:row.ticketId,
      ticketNumber:integer(row.ticketNumber,'取消伝票番号'),businessDate:row.date,
      cancelledSettlementRevision:integer(row.receipt?.settlementRevision??0,'取消会計版'),cancelledAt:safeAt(row.at),
      mode:row.mode??'accountingCorrection',refundBusinessDate:row.mode==='actualRefund'?row.refundDate:null};
  });
  check(new Set(cancellations.map(row=>row.factKey)).size===cancellations.length,'取消履歴の識別情報が重複しています。');
  return {format:settlementFactsFormat,version:settlementFactsVersion,
    source:{system:'np-pos',kind:cloud?'cloud':'demo',storeId,storeRevision:revision,importable:cloud},
    // An importer must replace exactly these business dates, never add rows to an existing snapshot.
    semantics:'authoritative-covered-business-dates-replace',currency:'JPY',pointsScale:1000,
    period:{start,end,coveredBusinessDates:[...covered]},totals:{salesYen,guestCount,ticketCount,commissionTotals:castTotals(allCommission)},
    days,cancellations};
}
