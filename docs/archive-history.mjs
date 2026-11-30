import { isReportDate } from './report-period.mjs';

// Read-only archival list. Deliberately excludes customers, free-form notes,
// staff/commission information and tender/receivable details, even for admins.
// The canonical snapshot is the financial source of truth, not this projection.
const integer = value => Number.isSafeInteger(value) ? value : null;
const nonnegative = value => Number.isSafeInteger(value) && value >= 0 ? value : null;
const settled = status => status === 'paid' || status === 'departed';
const amount = ticket => nonnegative(ticket?.settlement?.total);
const ticketRow = (ticket,status,ordinal,at) => ({
  ordinal, number: nonnegative(ticket?.number), guests:nonnegative(ticket?.admittedGuests ?? ticket?.guests),
  status, at:nonnegative(at), total:status === 'void' ? null : amount(ticket),
});

export function buildArchiveProjection(state) {
  const closedDays = state?.closedDays ?? [];
  const dates = new Map();
  for (const day of closedDays) if (isReportDate(day?.date)) dates.set(day.date,(dates.get(day.date) ?? 0) + 1);
  const cancellations = new Map();
  for (const entry of state?.cancelledSettlements ?? []) {
    if (!entry?.receipt || !isReportDate(entry.date)) continue;
    if (!cancellations.has(entry.date)) cancellations.set(entry.date,[]);
    cancellations.get(entry.date).push(entry);
  }
  const entries = new Map();
  for (const day of closedDays) {
    if (dates.get(day?.date) !== 1) continue; // invalid or ambiguous legacy dates stay canonical-only
    const tickets = [];
    for (const ticket of day.ticketSnapshots ?? []) if (settled(ticket?.status) || ticket?.status === 'void') {
      tickets.push(ticketRow(ticket,ticket.status,tickets.length,
        ticket.voidedAt ?? ticket.settledAt ?? ticket.createdAt));
    }
    for (const entry of cancellations.get(day.date) ?? []) {
      tickets.push(ticketRow(entry.receipt,'cancelled',tickets.length,entry.at));
    }
    // Only call ticket details complete if every settled record's frozen amount
    // reconciles to stored closing totals. Missing legacy data is not recovered
    // or represented as zero merely to fill a row.
    const known = tickets.filter(row=>settled(row.status));
    const total = known.every(({total})=>total!==null) ? known.reduce((sum,row)=>sum+row.total,0) : null;
    const row={date:day.date,sales:nonnegative(day.sales),ticketCount:nonnegative(day.tickets),
      guests:nonnegative(day.guests),closedAt:nonnegative(day.closedAt),expectedCash:nonnegative(day.expectedCash),
      actualCash:nonnegative(day.actualCash),discrepancy:integer(day.discrepancy),
      archiveCount:tickets.length,detailsComplete:Array.isArray(day.ticketSnapshots)
        && nonnegative(day.tickets)===known.length && total!==null && Number.isSafeInteger(total) && nonnegative(day.sales)===total};
    entries.set(day.date,{day:row,tickets});
  }
  return {entries,unindexedDays:closedDays.length-entries.size};
}

export const maxArchivePage = 100;
export const defaultArchivePage = 30;

// This works equally on the synthetic demo and legacy snapshots. SQL-backed
// stores read the equivalent summaries and use the same keyset semantics.
export function archivePage(projection,{date=null,before=null,after=null,start=null,end=null,limit=defaultArchivePage}={}) {
  if(date!==null){
    const entry=projection.entries.get(date);
    if(!entry)return null;
    const found=entry.tickets.filter(row=>after===null||row.ordinal>after).slice(0,limit+1);
    const tickets=found.slice(0,limit);
    return {day:entry.day,tickets,nextAfter:found.length>limit?tickets.at(-1).ordinal:null};
  }
  const days=[...projection.entries.values()].map(({day})=>day)
    .filter(row=>(before===null||row.date<before)&&(start===null||row.date>=start)&&(end===null||row.date<=end))
    .sort((a,b)=>b.date.localeCompare(a.date)).slice(0,limit+1);
  const page=days.slice(0,limit);
  return {days:page,nextBefore:days.length>limit?page.at(-1).date:null,unindexedDays:projection.unindexedDays};
}
