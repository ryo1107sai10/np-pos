import { getReportDates, getReportPeriod, isReportDate } from './report-period.mjs';
import { sumInventoryCosts } from './inventory-operations.mjs';
import { getCustomerRankSettings } from './customer-rank-settings.mjs';
import { encodeCsv } from './csv-file.mjs';

const dayMs = 86400000;
const cents = 1000000;
const money = value => Number.isSafeInteger(value) && value>=0;
const fixedQty = value => Number.isFinite(value) && Number.isSafeInteger(Math.round(value*cents));
const quantityUnits = value => Math.round(value*cents);
const plusDays = (date,days) => new Date(Date.parse(date)+days*dayMs).toISOString().slice(0,10);
function plusMonths(month,offset){const d=new Date(`${month}-01T00:00:00Z`);d.setUTCMonth(d.getUTCMonth()+offset);return d.toISOString().slice(0,7);}

export const customerRankLabels = Object.freeze({vip:'VIP',regular:'常連',standard:'一般',none:'対象会計なし',unknown:'履歴不足',disabled:'ランク停止中'});
const rank = (row,settings,complete) => !settings.enabled?'disabled':!complete?'unknown':!row.primaryDays.size?'none':
  row.primaryDays.size>=settings.vipMinVisits&&row.gross>=settings.vipMinSales?'vip':
    row.primaryDays.size>=settings.regularMinVisits&&row.gross>=settings.regularMinSales?'regular':'standard';

// Stock movements follow immutable line IDs, not the current menu recipe. All historical
// outflows/returns attached to a currently settled line are examined (even a later refund).
// A migrated or reopened record without matching movement quantities is unknown, not zero.
function movementIndex(state) {
  const byLine=new Map(),missingLine=new Set();
  for(const row of state.movements??[]){
    if(!['order','return'].includes(row.kind))continue;
    if(typeof row.sourceLineId!=='string'||!row.sourceLineId){if(row.ticketId)missingLine.add(row.ticketId);continue;}
    const rows=byLine.get(row.sourceLineId)??[];rows.push(row);byLine.set(row.sourceLineId,rows);
  }
  return {byLine,missingLine};
}
function lineCost(line,index) {
  if(!Array.isArray(line.stockUses))return null;
  const expected=new Map(),actual=new Map(),costs=[];
  for(const use of line.stockUses){
    if(!use||typeof use.stockId!=='string'||!use.stockId||expected.has(use.stockId)||!fixedQty(use.quantity)||use.quantity<=0
      ||!Number.isFinite(use.unitCost)||use.unitCost<0)return null;
    expected.set(use.stockId,quantityUnits(use.quantity));
  }
  for(const movement of index.byLine.get(line.id)??[]){
    if(typeof movement.stockId!=='string'||!movement.stockId||!fixedQty(movement.quantity)||movement.quantity===0
      ||!Number.isFinite(movement.cost)||movement.cost<0||movement.kind==='order'&&movement.quantity>=0||movement.kind==='return'&&movement.quantity<=0)return null;
    const remaining=(actual.get(movement.stockId)??0)-quantityUnits(movement.quantity);
    if(!Number.isSafeInteger(remaining))return null;
    actual.set(movement.stockId,remaining);costs.push(movement.kind==='return'?-movement.cost:movement.cost);
  }
  for(const id of new Set([...actual.keys(),...expected.keys()])){
    const target=expected.get(id)??0,net=actual.get(id)??0;
    if(net<0||line.cancelledAt==null&&net!==target||line.cancelledAt!=null&&(net>target||target>0&&!actual.has(id)))return null;
  }
  const cost=sumInventoryCosts(costs);
  return Number.isFinite(cost)&&cost>=0?cost:null;
}
function directContribution(ticket,index,duplicates) {
  const s=ticket.settlement;
  if(!s||!money(s.total)||!money(s.tax)||s.tax>s.total||!Array.isArray(s.commission)
    ||s.commission.some(row=>!row||!money(row.amount))||!Array.isArray(ticket.lines)||!ticket.lines.length
    ||index.missingLine.has(ticket.id)||ticket.reopenedFrom||ticket.mergedInto)return null;
  // A transferred order containing a cancelled/split-away predecessor cannot claim the
  // predecessor's unattributed loss as this customer's cost. For these cases omit profit-like estimates.
  if(ticket.splitFrom||index.transferAmbiguous.has(ticket.id))return null;
  const costs=ticket.lines.map(line=>duplicates.has(line.id)?null:lineCost(line,index));
  if(costs.some(value=>value===null))return null;
  const stockCost=Math.round(sumInventoryCosts(costs));
  const commission=s.commission.reduce((total,row)=>total+row.amount,0);
  const contribution=s.total-s.tax-stockCost-commission;
  return money(stockCost)&&money(commission)&&Number.isSafeInteger(contribution)?{stockCost,commission,contribution}:null;
}

export function getCustomerInsights(state,{role,asOf=state.day.date}={}) {
  if(role!=='admin')return null;
  if(!isReportDate(asOf)||asOf>state.day.date)throw new Error('営業日を確認してください。');
  const settings=getCustomerRankSettings(state),start=plusDays(asOf,1-settings.lookbackDays),currentMonth=asOf.slice(0,7);
  const dates=getReportDates(state).filter(date=>date<=asOf),historyStart=dates[0]??asOf;
  const period=getReportPeriod(state,{mode:'range',start:historyStart,end:asOf});
  const rows=new Map((state.customers??[]).filter(customer=>!customer.restricted).map(customer=>[customer.id,{id:customer.id,name:customer.name,
    primaryDays:new Set(),companionDays:new Set(),allDays:new Set(),firstDate:'',gross:0,tickets:0,stockCost:0,commission:0,contribution:0,missingDirect:0}]));
  let linkedGross=0,unlinkedGross=0,windowSales=0,windowDetailsSales=0,unlinkedTickets=0,windowTickets=0,windowDays=0;
  const incompleteDates=new Set(),seenTickets=new Set(),seenLines=new Set(),duplicateLines=new Set();
  const index=movementIndex(state);
  index.transferAmbiguous=new Set(period.days.flatMap(day=>day.tickets.flatMap(ticket=>[ticket.splitFrom?.ticketId,ticket.mergedInto?.ticketId].filter(Boolean))));
  for(const day of period.days)for(const ticket of day.settledTickets)for(const line of ticket.lines??[]){
    if(seenLines.has(line.id))duplicateLines.add(line.id);else seenLines.add(line.id);
  }
  for(const day of period.days){
    const inWindow=day.date>=start;
    if(!day.ticketDataComplete)incompleteDates.add(day.date);
    if(inWindow){windowDays++;if(money(day.current.sales))windowSales+=day.current.sales;else incompleteDates.add(day.date);}
    for(const ticket of day.settledTickets){
      // Resettlements and archival duplicates are not additional visits/revenue.
      if(seenTickets.has(ticket.id)){incompleteDates.add(day.date);continue;}seenTickets.add(ticket.id);
      const primary=rows.get(ticket.customerId);
      const gross=ticket.settlement?.total;
      if(!money(gross))incompleteDates.add(day.date);
      if(ticket.customerId&&!primary)incompleteDates.add(day.date);
      if(primary){
        primary.allDays.add(day.date);if(!primary.firstDate)primary.firstDate=day.date;
        if(inWindow){primary.primaryDays.add(day.date);primary.tickets++;if(money(gross))primary.gross+=gross;
          const direct=directContribution(ticket,index,duplicateLines);
          if(direct){primary.stockCost+=direct.stockCost;primary.commission+=direct.commission;primary.contribution+=direct.contribution;}
          else primary.missingDirect++;
        }
      }
      if(inWindow){
        windowTickets++;if(money(gross)){windowDetailsSales+=gross;if(primary)linkedGross+=gross;else unlinkedGross+=gross;}
        if(!primary)unlinkedTickets++;
        for(const id of new Set(ticket.companionCustomerIds??[]))if(id!==ticket.customerId)rows.get(id)?.companionDays.add(day.date);
      }
    }
  }
  const windowMissing=[...incompleteDates].filter(date=>date>=start);
  const rankComplete=!windowMissing.length&&windowSales===windowDetailsSales&&Number.isSafeInteger(windowSales)&&windowDays>0;
  const countByRank=Object.fromEntries(Object.keys(customerRankLabels).map(key=>[key,0]));
  const customers=[...rows.values()].map(row=>{
    const key=rank(row,settings,rankComplete);countByRank[key]++;
    const contributionKnown=rankComplete&&row.tickets>0&&row.missingDirect===0&&[row.stockCost,row.commission,row.contribution].every(Number.isSafeInteger);
    return {id:row.id,name:row.name,rank:key,primaryDays:row.primaryDays.size,companionDays:row.companionDays.size,
      tickets:row.tickets,gross:row.gross,firstDate:row.firstDate,lastDate:[...row.allDays].at(-1)??'',
      contribution:contributionKnown?row.contribution:null,stockCost:contributionKnown?row.stockCost:null,commission:contributionKnown?row.commission:null,
      missingDirect:row.missingDirect};
  }).sort((a,b)=>b.gross-a.gross||b.primaryDays-a.primaryDays||a.name.localeCompare(b.name,'ja')||a.id.localeCompare(b.id));
  // First *recorded* representative settlement, not profile creation or a presumed lifetime first visit.
  // A follow-up month is final only once the later business date reaches the next month.
  const observedMonths=new Set(period.days.map(day=>day.date.slice(0,7)));
  const cohorts=Array.from({length:12},(_,i)=>plusMonths(currentMonth,i-11)).map(month=>{
    const group=[...rows.values()].filter(row=>row.firstDate?.slice(0,7)===month);
    const cohortMissing=[...incompleteDates].some(date=>date.slice(0,7)<=month);
    return {month,customers:group.length,provisional:cohortMissing||month===currentMonth,
      followups:[1,2,3].map(offset=>{
        const followMonth=plusMonths(month,offset);
        const eligible=group.length>0&&followMonth<currentMonth&&observedMonths.has(followMonth)&&!cohortMissing&&![...incompleteDates].some(date=>date.slice(0,7)===followMonth);
        return {month:followMonth,count:eligible?group.filter(row=>[...row.allDays].some(date=>date.startsWith(followMonth))).length:null};
      })};
  });
  return {settings,start,end:asOf,historyStart,rankComplete,customers,countByRank,cohorts,windowDays,windowSales,linkedGross,unlinkedGross,
    unlinkedTickets,windowTickets,missingDates:[...incompleteDates].sort(),windowMissing};
}
export function buildCustomerCohortCsv(model) {
  if(!model)return '';
  return encodeCsv([['判定基準営業日','記録上初回月','記録内初回顧客数','暫定','翌月来店人数','2か月後来店人数','3か月後来店人数'],
    ...model.cohorts.map(row=>[model.end,row.month,row.customers,row.provisional?'はい':'いいえ',...row.followups.map(item=>item.count??'')])]);
}
