import {quote,getTicketTableLabels} from './engine.mjs';
import {getReportPeriod} from './report-period.mjs';
import {encodeCsv} from './csv-file.mjs';
const validTime=value=>Number.isSafeInteger(value)&&value>0;
const settled=ticket=>['paid','departed'].includes(ticket.status);
const hourAt=at=>validTime(at)?new Date(at+9*3600000).getUTCHours():null;
const hours=()=>Array.from({length:24},(_,hour)=>({hour,sales:0,tickets:0}));

function mergedIntervals(values){
  const intervals=values.slice().sort((a,b)=>a.start-b.start||a.end-b.end);
  const merged=[];
  for(const interval of intervals){const last=merged.at(-1);if(last&&interval.start<=last.end)last.end=Math.max(last.end,interval.end);else merged.push({...interval});}
  return merged;
}

export function getAdvancedAnalytics(state,range={},includeCustomers=false){
  const period=range.days?range:getReportPeriod(state,{mode:'range',start:range.start??`${state.day.date.slice(0,7)}-01`,end:range.end??state.day.date});
  const hourly=hours(),tables=new Map(),firstVisits={new:0,repeat:0,unlinkedTickets:0};
  const notTimed={sales:0,tickets:0};let ticketSales=0,unattributedSales=0,unknownIntervals=0;
  const tableRow=(id,name)=>{const existing=tables.get(id)??{id,name,sales:0,tickets:0,intervals:[],occupiedMinutes:0,turns:0};tables.set(id,existing);return existing;};
  const names=new Map([...state.tables,...(state.archivedTables??[])].map(table=>[table.id,table.name]));
  for(const day of period.days){
    for(const ticket of day.settledTickets){
      const total=quote(day.state,ticket.id).total;ticketSales+=total;
      const hour=hourAt(ticket.settledAt);const bucket=hour===null?notTimed:hourly[hour];bucket.sales+=total;bucket.tickets++;
      // Split/linked tables must never multiply revenue: choose the recorded primary table.
      const primary=ticket.tableIds?.[0];
      if(primary){const row=tableRow(primary,getTicketTableLabels(day.state,ticket)[0]??names.get(primary)??primary);row.sales+=total;row.tickets++;}
      else unattributedSales+=total;
    }
    for(const ticket of day.tickets){
      const history=Array.isArray(ticket.tableHistory)&&ticket.tableHistory.length?ticket.tableHistory:(ticket.tableIds??[]).map(tableId=>({tableId,attachedAt:ticket.createdAt,releasedAt:ticket.departedAt??null}));
      for(const item of history){
        const start=item.attachedAt,end=item.releasedAt??(ticket.status==='departed'?ticket.departedAt:null);
        if(typeof item.tableId!=='string'||!validTime(start)||!validTime(end)||end<start){unknownIntervals++;continue;}
        if(end===start)continue;
        const row=tableRow(item.tableId,names.get(item.tableId)??item.tableId);
        row.intervals.push({start,end});
      }
    }
  }
  for(const row of tables.values()){
    const intervals=mergedIntervals(row.intervals);row.turns=intervals.length;row.occupiedMinutes=Math.round(intervals.reduce((sum,item)=>sum+item.end-item.start,0)/60000);delete row.intervals;
    row.turnsPerRecordedDay=period.days.length?Number((row.turns/period.days.length).toFixed(2)):null;
  }
  if(includeCustomers&&period.valid){
    // A customer appears once per business day, regardless of number of payments or split tickets.
    // Historical gaps mean this is the first *recorded* visit, not verified lifetime history.
    const days=new Map();
    for(const closed of state.closedDays??[])days.set(closed.date,(closed.ticketSnapshots??[]).filter(settled));
    if(!days.has(state.day.date))days.set(state.day.date,(state.tickets??[]).filter(settled));
    const seen=new Set();
    for(const [date,tickets] of [...days].sort(([a],[b])=>a.localeCompare(b))){
      if(date>period.end)break;
      const inRange=date>=period.start;
      const ids=new Set(tickets.flatMap(ticket=>typeof ticket.customerId==='string'&&ticket.customerId?[ticket.customerId]:[]));
      if(inRange){firstVisits.unlinkedTickets+=tickets.filter(ticket=>!ticket.customerId).length;for(const id of ids)firstVisits[seen.has(id)?'repeat':'new']++;}
      for(const id of ids)seen.add(id);
    }
  }
  return {period,hourly,notTimed,tables:[...tables.values()].sort((a,b)=>b.sales-a.sales||a.name.localeCompare(b.name,'ja')),
    unattributedSales,unknownIntervals,firstVisits:includeCustomers?firstVisits:null,ticketSales,unclassifiedSales:period.totals.sales-ticketSales,
    complete:period.days.every(day=>day.ticketDataComplete)&&period.totals.sales===ticketSales};
}
export function buildAdvancedAnalyticsCsv(state,range,includeCustomers=false){
  const data=getAdvancedAnalytics(state,range,includeCustomers);if(!data.period.valid||!data.period.days.length)return '';
  const output=[['開始日','終了日','分類','対象','売上','会計件数','完了利用回数','占有分','記録営業日あたり利用回数','件数']];
  const prefix=[data.period.start,data.period.end];
  for(const row of data.hourly)output.push([...prefix,'会計時刻',`${String(row.hour).padStart(2,'0')}:00`,row.sales,row.tickets,'','','','']);
  output.push([...prefix,'会計時刻','不明',data.notTimed.sales,data.notTimed.tickets,'','','','']);
  for(const row of data.tables)output.push([...prefix,'主卓・利用',row.name,row.sales,row.tickets,row.turns,row.occupiedMinutes,row.turnsPerRecordedDay,'']);
  output.push([...prefix,'主卓','不明',data.unattributedSales,'','','','',''],[...prefix,'未分類差額','明細未照合',data.unclassifiedSales,'','','','','']);
  if(data.firstVisits)for(const [key,label] of [['new','記録上初回'],['repeat','再来'],['unlinkedTickets','顧客未指定の伝票']])output.push([...prefix,'来店分析',label,'','','','','',data.firstVisits[key]]);
  return encodeCsv(output);
}
