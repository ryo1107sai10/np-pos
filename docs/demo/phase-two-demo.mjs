import { apply, createDemo, quote, summary,previewPartialRefund } from './engine.mjs';
import {getStoreSettings} from './store-settings.mjs';
import {getRegisterSettings} from './register-config.mjs';
import { getCalculationSettings } from './calculation-settings.mjs';
import { getPayrollDraft, previewPayroll } from './payroll.mjs';

const demoAdmin = { id: 'demo-admin', label: 'デモの店舗管理者', role: 'admin' };
const demoCustomer = {name:'山本 花子', kana:'やまもと はなこ',
  castId:'cast1', creditEnabled:true, creditLimit:30_000};

export function createVisitWorkflowDemo(now = Date.now()) {
  const minute=60_000;
  let state=createDemo('closed',now);
  const step=(command,minutesAgo)=>{state=apply(state,command,now-minutesAgo*minute,demoAdmin);};
  step({type:'open',openingCash:20_000},68);
  step({type:'seat',tableIds:['a4'],guests:2,setId:'set60'},52);
  step({type:'seat',tableIds:['a1','a2'],guests:4,setId:'set60'},19);
  step({type:'seat',tableIds:['a3'],guests:2,setId:'set60'},12);
  const ticketId=state.tickets.at(-1).id;
  step({type:'settle',ticketId,payments:[{method:'cash',amount:quote(state,ticketId).remaining}]},3);
  return state;
}

export function createFloorAttentionDemo(now=Date.now()){
  const areas=['メイン','ラウンジ','VIP'];
  const prefixes=['A','B','VIP'];
  const tables=areas.flatMap((area,areaIndex)=>Array.from({length:10},(_,index)=>({
    id:`table-5ce650b0-e52d-45cc-9112-${String(areaIndex*10+index+1).padStart(12,'0')}`,
    name:`${prefixes[areaIndex]}-${String(index+1).padStart(2,'0')}`,area,capacity:areaIndex===2?6:4,
    x:index%4*3,y:Math.floor(index/4)*3,
  })));
  let state=createDemo('closed',now);
  const step=(command,minutesAgo)=>{state=apply(state,command,now-minutesAgo*60_000,demoAdmin);};
  step({type:'saveLayout',areas,tables},105);
  step({type:'open',openingCash:20_000},100);
  const link=tables[0].id;
  for(const [index,table] of tables.entries()){
    if([1,8,14,19,26,29].includes(index))continue;
    const minutesAgo=index===0?67:index===2?54:index===20?51:43-index%20;
    step({type:'seat',tableIds:table.id===link?[link,tables[1].id]:[table.id],guests:index%3+1,setId:'set60'},minutesAgo);
  }
  const ticketAt=index=>state.tickets.find(ticket=>ticket.tableIds.includes(tables[index].id));
  step({type:'order',ticketId:ticketAt(21).id,items:[
    {menuId:'nomination',quantity:1,castIds:['cast1']},
    {menuId:'champagne',quantity:1,castIds:['cast1']},
    ...['highball','oolong','nuts','beer','fruits','highball','beer','oolong','highball'].map(menuId=>({menuId,quantity:1})),
  ]},12);
  step({type:'setCheckoutRequest',ticketId:ticketAt(11).id,requested:true},9);
  step({type:'settle',ticketId:ticketAt(6).id,payments:[{method:'cash',amount:quote(state,ticketAt(6).id).remaining}]},8);
  step({type:'deposit',ticketId:ticketAt(21).id,amount:2000,method:'cash'},7);
  step({type:'setCheckoutRequest',ticketId:ticketAt(21).id,requested:true},6);
  step({type:'settle',ticketId:ticketAt(27).id,payments:[{method:'card',amount:quote(state,ticketAt(27).id).remaining}]},5);
  step({type:'saveCardFeeSettings',settings:{enabled:true,rateBps:750,brands:[
    {id:'ab11cf00-21a6-4c5a-8dd6-08bea7c22056',method:'qr',name:'デモQR',rateBps:300,enabled:true},
  ]}},4);
  return state;
}

export function createPhaseTwoDemo(mode = 'live', now = Date.now()) {
  let state = createDemo(mode, now);
  const step = (command, at = now) => { state = apply(state, command, at, demoAdmin); };
  const settings=getStoreSettings(state);
  settings.menu.push({id:'menu-5ba524fa-9e39-455f-b86a-a99246c43125',name:'選べるハイボール（お試し）',category:'ドリンク',price:900,recipe:[{stockId:'whisky',quantity:0.05},{stockId:'soda',quantity:0.25}],
    optionGroups:[{id:'size',name:'サイズ',required:true,choices:[{id:'regular',name:'通常',priceDelta:0,recipeDelta:[]},{id:'large',name:'大',priceDelta:200,recipeDelta:[{stockId:'whisky',quantity:0.02}]}]},
      {id:'mixer',name:'割材',required:false,choices:[{id:'tea',name:'烏龍茶割り',priceDelta:0,recipeDelta:[{stockId:'soda',quantity:-0.25},{stockId:'tea',quantity:0.25}]}]}]});
  settings.menu.push({id:'menu-21a9261d-20d5-42f0-94ff-9a9bc834c499',name:'瓶ビールとナッツセット（お試し）',category:'フード',price:1600,bundleComponents:[{menuId:'beer',quantity:1},{menuId:'nuts',quantity:1}]});
  settings.menu.push({id:'menu-f2de8810-66d0-4fed-9afd-f01246750999',name:'フリータイム（お試し）',category:'セット',price:12000,duration:60});
  step({type:'saveStoreSettings',settings},now-181*60_000);
  step({type:'saveInitialSetSchedule',rules:[],seatPricing:{areaRules:[{area:'VIP',setId:'vip60'}],
    freeTimeRules:[{setId:'menu-f2de8810-66d0-4fed-9afd-f01246750999',end:'02:00'}]}},now-181*60_000);
  step({ type:'saveCustomer', customer:demoCustomer }, now - 180 * 60_000);
  if (mode === 'closed') return state;

  const customerId = state.customers[0].id;
  step({type:'saveCustomer', customer:{name:'佐藤 彩',kana:'さとう あや'}},now - 175 * 60_000);
  const past = now - 80 * 60_000;
  step({ type:'seat', tableIds:['a3'], guests:2, setId:'set60', customerId }, past);
  const ticketId = state.tickets.at(-1).id;
  step({ type:'order', ticketId, items:[{menuId:'nomination', quantity:1, castIds:['cast1']}] }, past + 60_000);
  const creditDueDate = new Date(Date.parse(state.day.date) + 7 * 86_400_000).toISOString().slice(0,10);
  const amount = quote(state,ticketId).remaining;
  step({ type:'settle', ticketId, payments:[{method:'cash', amount:amount - 10_000}, {method:'receivable', amount:10_000}],
    creditDueDate }, now - 20 * 60_000);
  step({ type:'depart', ticketId }, now - 19 * 60_000);
  step({ type:'recoverReceivable', receivableId:state.receivables[0].id, amount:4_000,
    method:'bank', date:state.day.date }, now - 5 * 60_000);
  return state;
}

export function createCustomerNoticeDemo(now = Date.now()) {
  let state = createPhaseTwoDemo('live', now);
  const date = (offset) => new Date(Date.parse(state.day.date) + offset * 86_400_000).toISOString().slice(0,10);
  const [birthday, anniversary] = state.customers;
  state = apply(state, {type:'saveCustomer',customerId:birthday.id,customer:{castId:'cast2',birthday:`2000-${date(0).slice(5)}`,
    bottleKeeps:[{name:'サンプルウイスキー',quantity:0.7,unit:'本',expiresAt:date(5)}]}}, now, demoAdmin);
  return apply(state, {type:'saveCustomer',customerId:anniversary.id,customer:{
    anniversaries:[{label:'初回来店記念日',monthDay:date(2).slice(5)}],
    bottleKeeps:[{name:'サンプル焼酎',quantity:0.4,unit:'本',expiresAt:date(-1)}]}}, now, demoAdmin);
}

export function createBottleKeepDemo(now=Date.now()) {
  let state=createPhaseTwoDemo('live',now);
  const date=days=>new Date(Date.parse(state.day.date)+days*86_400_000).toISOString().slice(0,10);
  const bottle=(name,quantity,days)=>({name,quantity,unit:'本',expiresAt:days==null?'':date(days)});
  const [first,second]=state.customers;
  state=apply(state,{type:'saveCustomer',customerId:first.id,customer:{bottleKeeps:[
    bottle('サンプルウイスキー',0.7,2),bottle('シングルモルト',0.25,18),bottle('飲み切りボトル',0,null),
  ]}},now,demoAdmin);
  state=apply(state,{type:'saveCustomer',customerId:second.id,customer:{bottleKeeps:[
    bottle('サンプル焼酎',0.4,-1),bottle('ジャパニーズジン',1,null),
  ]}},now,demoAdmin);
  return apply(state,{type:'saveCustomer',customer:{name:'橘 さくら',kana:'たちばな さくら',
    bottleKeeps:[bottle('サンプルブランデー',0.6,5)]}},now,{id:'demo-manager',label:'デモのマネージャー',role:'manager'});
}

export function createRotationDemo(now = Date.now()) {
  let state = createPhaseTwoDemo('live',now);
  const ticket=state.tickets.find(row=>row.status==='open'&&row.tableIds.includes('a1'));
  const customer=state.customers[1];
  if(ticket&&customer){
    state=apply(state,{type:'setTicketCustomer',ticketId:ticket.id,customerId:customer.id},now-14*60_000,demoAdmin);
    state=apply(state,{type:'saveCustomer',customerId:customer.id,customer:{customerNgCastIds:['cast2'],castNgCustomerIds:['cast3']}},now-13*60_000,demoAdmin);
  }
  const assign = (tableId,castId,minutesAgo,assignmentKind='main',start=false) => {
    const ticketId = state.tickets.find(ticket=>ticket.status==='open'&&ticket.tableIds.includes(tableId)).id;
    const at = now - minutesAgo * 60_000;
    const command = {type:'changeCastRotation',ticketId};
    state = apply(state,{...command,mode:'enqueue',castId,assignmentKind},at,demoAdmin);
    if(start){
      const assignmentId = state.tickets.find(ticket=>ticket.id===ticketId).castRotation.at(-1).id;
      state = apply(state,{...command,mode:'start',assignmentId},at,demoAdmin);
    }
  };
  assign('a1','cast1',12,'main',true);
  assign('a2','cast2',10,'main',true);
  assign('a1','cast4',6);
  assign('b1','cast3',3,'help');
  return state;
}

export function createCashDemo(now = Date.now(),{fromReport=false}={}) {
  const minute = 60_000;
  let state = createDemo('closed', now);
  const latestDate = state.day.date;
  const previousDate = new Date(Date.parse(latestDate) - 86_400_000).toISOString().slice(0,10);
  const previousOpening = Date.parse(`${previousDate}T19:00:00+09:00`);
  state = apply(state,{type:'open',date:previousDate,openingCash:20_000},previousOpening,demoAdmin);
  state = apply(state,{type:'recordCashMovement',kind:'expense',category:'transport',amount:700,reason:'備品受け取りの交通費'},
    previousOpening + 30 * minute,demoAdmin);
  state = apply(state,{type:'close',actualCash:19_300},previousOpening + 180 * minute,demoAdmin);
  const step = (command, minutesAgo) => { state = apply(state, command, now - minutesAgo * minute, demoAdmin); };
  step({type:'open',date:latestDate,openingCash:20_000},100);
  if(fromReport){
    for(const [index,[tableId,method]] of [['a1','cash'],['a2','card'],['a4','qr']].entries()){
      const shift=index*16;
      step({type:'seat',tableIds:[tableId],guests:index+1,setId:'set60'},90-shift);
      const ticketId=state.tickets.at(-1).id;
      step({type:'settle',ticketId,payments:[{method,amount:quote(state,ticketId).remaining}]},81-shift);
      step({type:'depart',ticketId},80-shift);
    }
  }else{
    step({type:'saveCustomer',customer:demoCustomer},85);
    step({type:'seat',tableIds:['a3'],guests:2,setId:'set60',customerId:state.customers[0].id},80);
    const ticketId = state.tickets[0].id;
    const creditAmount = 10_000;
    const tenderAmount = quote(state,ticketId).remaining - creditAmount;
    step({type:'settle',ticketId,creditDueDate:state.day.date,
      payments:[{method:'cash',amount:tenderAmount},{method:'receivable',amount:creditAmount}]},34);
    step({type:'depart',ticketId},32);
  }
  step({type:'recordCashMovement',kind:'deposit',category:'float',amount:5_000,
    reason:'釣銭が不足したため補充',destination:'店内金庫'},30);
  step({type:'recordCashMovement',kind:'withdrawal',category:'safe',amount:2_000,
    reason:'レジの現金を金庫へ移動',destination:'店内金庫'},20);
  step({type:'recordCashMovement',kind:'expense',category:'supplies',amount:1_200,
    reason:'レジロールを購入',destination:'文具店'},14);
  if(!fromReport)step({type:'recoverReceivable',receivableId:state.receivables[0].id,amount:4_000,
    method:'cash',date:state.day.date},9);
  step({type:'saveStaffPerson',name:'佐伯',role:'manager',enabled:true},8);
  const personId = state.staffLabor.people.at(-1).id;
  const clockInAt = Math.max(Date.parse(`${latestDate}T06:00:00+09:00`),now - 7 * minute);
  state = apply(state,{type:'saveStaffAttendance',personId,date:latestDate,clockInAt,clockOutAt:null,breakMinutes:0,
    reason:'閉店前確認のサンプル'},now,demoAdmin);
  state = apply(state,{type:'saveManagedAttendance',castId:'cast1',date:latestDate,clockInAt,clockOutAt:null,
    classification:'worked',reason:'閉店前確認のサンプル'},now,demoAdmin);
  return state;
}

export function createAuditDemo(now = Date.now()) {
  let state=createCashDemo(now);
  const manager={id:'audit-demo-manager',label:'佐伯マネージャー',role:'manager'};
  state=apply(state,{type:'recordCashMovement',kind:'expense',category:'supplies',amount:900,
    reason:'備品を購入',destination:'文具店'},now,manager);
  const movement=state.cashMovements.at(-1);
  return apply(state,{type:'editCashMovement',movementId:movement.id,kind:movement.kind,category:movement.category,
    amount:1200,destination:movement.destination,reason:movement.reason,correctionReason:'レシートの金額を照合'},now,demoAdmin);
}

export function createPeriodReportDemo(now = Date.now(), {commission=false} = {}) {
  const minute = 60_000;
  const day = 86_400_000;
  let state = createDemo('closed',now);
  const latest = state.day.date;
  const previousDates = [2,1].map((offset) => new Date(Date.parse(latest) - day * offset).toISOString().slice(0,10));
  const step = (command,at) => { state = apply(state,command,at,demoAdmin); };
  step({type:'saveCustomer',customer:demoCustomer},now - 3 * day);
  const customerId = state.customers[0].id;

  for (const [index,date] of [...previousDates,latest].entries()) {
    const opening = index === 2 ? now - 56 * minute : Date.parse(`${date}T18:00:00+09:00`);
    const at = (minutes) => opening + minute * minutes;
    step({type:'open',date,openingCash:20_000},opening);
    step({type:'seat',tableIds:['a1'],guests:index === 1 ? 3 : 2,setId:'set60',...(index === 0 ? {customerId} : {})},at(5));
    const ticket = state.tickets.at(-1);
    if(commission)step({type:'order',ticketId:ticket.id,items:[
      {menuId:'castDrink',quantity:index+1,castIds:['cast2']},
      {menuId:'nomination',quantity:1,castIds:['cast2']},
    ]},at(8));
    if (index === 2) step({type:'deposit',ticketId:ticket.id,amount:2_000,method:'cash'},at(10));
    const amount = quote(state,ticket.id).remaining;
    const payments = index === 0 ? [{method:'card',amount:amount - 10_000},{method:'receivable',amount:10_000}]
      : [{method:index === 1 ? 'qr' : 'cash',amount}];
    step({type:'settle',ticketId:ticket.id,payments,...(index === 0 ? {creditDueDate:latest} : {})},at(38));
    step({type:'depart',ticketId:ticket.id},at(39));
    if (index === 1) {
      step({type:'recoverReceivable',receivableId:state.receivables[0].id,amount:4_000,method:'bank',date},at(42));
      step({type:'recordCashMovement',kind:'expense',category:'supplies',amount:900,
        reason:'レジロールを購入',destination:'文具店'},at(44));
    }
    if (index < 2) step({type:'close',actualCash:summary(state).expectedCash},at(55));
  }
  if(commission){
    step({type:'seat',tableIds:['a2'],guests:2,setId:'set60'},now-5*minute);
    step({type:'order',ticketId:state.tickets.at(-1).id,items:[
      {menuId:'nomination',quantity:1,castIds:['cast3']},
    ]},now-3*minute);
  }
  return state;
}

export function createBillingDemo(now = Date.now()) {
  const minute = 60_000;
  const step = (state,command,at) => apply(state,command,at,demoAdmin);
  let sample = createDemo('closed',now);
  sample = step(sample,{type:'open',date:sample.day.date,openingCash:20_000},now - 75 * minute);
  sample = step(sample,{type:'saveAutoExtensionSettings',enabled:true,menuId:'extend30'},now - 74 * minute);
  sample = step(sample,{type:'saveCardFeeSettings',settings:{enabled:true,rateBps:500}},now - 73 * minute);
  sample = step(sample,{type:'setTableAutoExtension',tableId:'a2',enabled:false},now - 72 * minute);
  const seatedAt = now - 60 * minute + 30_000;
  sample = step(sample,{type:'seat',tableIds:['a1'],guests:2,setId:'set60'},seatedAt);
  sample = step(sample,{type:'seat',tableIds:['a2'],guests:1,setId:'set60'},seatedAt);
  return step(sample,{type:'saveCalculationSettings',settings:{
    ...getCalculationSettings(sample),allowOrderServiceExclusion:true,allowOrderTaxOverride:true,allowOrderLineDiscount:true,
  }},now);
}

export function createShiftDemo(now = Date.now()) {
  let state=createPhaseTwoDemo('live',now);
  const {date}=state.day;
  const nextDay=new Date(Date.parse(date)+86_400_000).toISOString().slice(0,10);
  state=apply(state,{type:'saveShift',castId:'cast2',date,startMinute:1200,endMinute:1500,status:'confirmed'},now,demoAdmin);
  state=apply(state,{type:'saveShift',castId:'cast3',date,startMinute:1260,endMinute:1500,status:'requested',note:'シフトのサンプル'},now,demoAdmin);
  return apply(state,{type:'saveShift',castId:'cast4',date:nextDay,startMinute:1140,endMinute:1440,status:'confirmed'},now,demoAdmin);
}

export function createBookingDemo(now = Date.now()) {
  let state=createDemo('live',now);
  const tomorrow=new Date(Date.parse(state.day.date)+86_400_000).toISOString().slice(0,10);
  const nextBusinessDay=Date.parse(`${tomorrow}T${getRegisterSettings(state).cutoff}:00+09:00`);
  const nextEvening=Date.parse(`${tomorrow}T21:00:00+09:00`);
  const base={type:'saveFloorBooking',guests:2,visitType:'standard',tableIds:[]};
  const reserve=(alias,startAt)=>({ ...base,kind:'reservation',alias,startAt,endAt:startAt+3_600_000 });
  state=apply(state,reserve('橘 さくら',Math.min(now+20*60_000,nextBusinessDay-60_000)),now,demoAdmin);
  state=apply(state,reserve('小野 ゆき',nextEvening),now,demoAdmin);
  return apply(state,{...base,kind:'walkIn',alias:'宮本 あおい'},now-6*60_000,demoAdmin);
}

export function createCastDutyDemo(now = Date.now()) {
  let state = createPhaseTwoDemo('live',now);
  const {date} = state.day;
  const minute = 60_000;
  const midnight = Date.parse(`${date}T00:00:00+09:00`);
  const elapsed = Math.floor((now - midnight) / minute);
  const step = (command) => { state = apply(state,command,now,demoAdmin); };
  const times = {date,startMinute:Math.min(1_439,Math.max(0,elapsed - 30)),endMinute:elapsed + 180};
  step({type:'saveShift',castId:'cast2',status:'confirmed',...times});
  step({type:'saveShift',castId:'cast3',status:'requested',...times});
  step({type:'saveManagedAttendance',castId:'cast1',date,classification:'worked',
    clockInAt:Math.max(midnight,now - 20 * minute),clockOutAt:null,reason:'勤務中キャストのサンプル'});
  step({type:'saveControls',managerDiscountRateBps:1_000,castDutyMode:'attendance'});
  return state;
}

export function createPayrollDemo(now = Date.now()) {
  let state = createPhaseTwoDemo('live',now);
  const date = state.day.date;
  const month = date.slice(0,7);
  const castId = 'cast1';
  const step = (action) => { state = apply(state,action,now,demoAdmin); };
  step({type:'saveCashAccounts',accounts:[{id:'cash-account-payroll-demo',kind:'vault',name:'日払い用金庫',openingBalance:30_000,enabled:true}]});
  step({type:'savePayrollRate',castId,effectiveDate:`${month}-01`,hourlyRate:3500});
  step({type:'savePayrollDraft',month,castId,work:[{date,minutes:180}],
    allowances:[{label:'交通費',amount:500}],deductions:[]});
  step({type:'requestDailyPay',castId,month,amount:1000,reason:'サンプルの日払い申請'});
  const previousDate = new Date(Date.parse(`${month}-01`) - 86_400_000).toISOString().slice(0,10);
  for (const [id,workDate,minutes,hourlyRate] of [['cast2',date,240,3000],[castId,previousDate,225,3200]]) {
    const payrollMonth = workDate.slice(0,7);
    step({type:'savePayrollRate',castId:id,effectiveDate:workDate,hourlyRate});
    step({type:'savePayrollDraft',month:payrollMonth,castId:id,work:[{date:workDate,minutes}]});
    step({type:'finalizePayroll',month:payrollMonth,castId:id,
      expectedNet:previewPayroll(state,getPayrollDraft(state,payrollMonth,id)).net});
  }
  step({type:'saveShift',castId,date,startMinute:1200,endMinute:1500,status:'confirmed'});
  step({type:'saveShift',castId:'cast2',date,startMinute:1260,endMinute:1560,status:'requested'});
  step({type:'savePayrollTemplate',name:'実績連動サンプル',rules:[
    {label:'個人売上の5％',kind:'allowance',basis:'formula',left:'personalSales',operator:'*',right:'number',rightValue:0.05},
    {label:'勤務日手当',kind:'allowance',basis:'formula',left:'workdays',operator:'*',right:'number',rightValue:200},
    {label:'本指名の件数手当',kind:'allowance',basis:'formula',left:'menu:quantity:nomination',operator:'*',right:'number',rightValue:100},
  ]});
  return state;
}

export function createLaborDemo(now = Date.now()) {
  let state = createPayrollDemo(now);
  const dates = [2,1].map((offset)=>new Date(Date.parse(state.day.date) - offset * 86_400_000).toISOString().slice(0,10));
  const step = (command) => { state = apply(state,command,now,demoAdmin); };
  const roster = [['高橋','admin',0],['佐伯','manager',3000],['森','staff',1800],['望月','trainee',null]];
  for (const [index,[name,role,hourlyRate]] of roster.entries()) {
    step({type:'saveStaffPerson',name,role,enabled:true});
    const {id:personId} = state.staffLabor.people.at(-1);
    if (hourlyRate !== null) step({type:'saveStaffRate',personId,effectiveDate:dates[0],hourlyRate});
    for (const date of index < 3 ? dates : dates.slice(1)) {
      const clockInAt = Date.parse(`${date}T20:00:00+09:00`);
      step({type:'saveStaffAttendance',personId,date,clockInAt,clockOutAt:clockInAt + (5+index) * 60 * 60_000,
        breakMinutes:30,reason:'勤怠・人件費サンプル'});
    }
    if (role === 'staff') {
      const month = dates[1].slice(0,7);
      const amount = 500;
      const hourlyPay = dates.filter((date) => date.startsWith(month)).length * (5 + index - .5) * hourlyRate;
      step({type:'saveStaffPayrollDraft',month,personId,allowances:[{label:'業務手当',amount}]});
      step({type:'finalizeStaffPayroll',month,personId,expectedNet:hourlyPay + amount});
      step({type:'bindStaffPayrollAccount',memberUid:'demo-staff',personId});
    }
  }
  return state;
}

export function createVisitAnalyticsDemo(now = Date.now()) {
  const minute = 60_000;
  let state = createDemo('closed',now);
  const date = state.day.date;
  const prior = new Date(Date.parse(date) - 86_400_000).toISOString().slice(0,10);
  const step = (command,at) => { state = apply(state,command,at,demoAdmin); };
  const sampleDays = [
    {date:prior,start:Date.parse(`${prior}T20:00:00+09:00`),stays:[55,35],close:true},
    {date,start:now - 175 * minute,stays:[75,45,null],close:false},
  ];
  for (const day of sampleDays) {
    let at = day.start;
    step({type:'open',date:day.date,openingCash:20_000},at);
    for (const [index,stay] of day.stays.entries()) {
      at += 5 * minute;
      step({type:'seat',tableIds:[`a${index + 1}`],guests:index === 0 ? 2 : 1,setId:'set60'},at);
      const {id:ticketId} = state.tickets.at(-1);
      const item = index === 0 ? {menuId:'nomination',quantity:1,castIds:['cast1']}
        : {menuId:'highball',quantity:1,castIds:[]};
      step({type:'order',ticketId,items:[item]},at + 4 * minute);
      step({type:'settle',ticketId,payments:[{method:'cash',amount:quote(state,ticketId).remaining}]},at + 25 * minute);
      at += (stay ?? 25) * minute;
      if (stay !== null) step({type:'depart',ticketId},at);
    }
    if (day.close) step({type:'close',actualCash:summary(state).expectedCash},at + 10 * minute);
  }
  return state;
}

export function createOperationalReviewDemo(now=Date.now()) {
  const start=now-10*60000;
  let state=createDemo('closed',start);
  const run=(command,offset)=>{state=apply(state,command,start+offset*1000,demoAdmin);};
  run({type:'open',openingCash:20000},0);
  run({type:'seat',tableIds:['a1'],guests:2,setId:'set60'},1);
  const ticketId=state.tickets.at(-1).id;
  run({type:'discount',ticketId,mode:'amount',value:4000,reasonCode:'coupon',reason:'デモのキャンペーン'},2);
  run({type:'settle',ticketId,payments:[{method:'cash',amount:quote(state,ticketId).remaining}]},3);
  run({type:'depart',ticketId},4);
  run({type:'close',actualCash:summary(state).expectedCash-2000,reason:'デモの差額確認'},5);
  return state;
}

export function createHelpCompensationDemo(now=Date.now()){
  const start=now-55*60_000;let state=createDemo('closed',now);
  const step=(action,offset)=>{state=apply(state,action,start+offset*60_000,demoAdmin);};
  step({type:'open',date:state.day.date,openingCash:20000},0);
  step({type:'saveHelpRate',effectiveDate:state.day.date,hourlyRate:1800,reason:'デモ ヘルプ追加時給'},1);
  step({type:'seat',tableIds:['a1'],guests:2,setId:'set60'},2);
  const ticketId=state.tickets.at(-1).id,castId=state.cast[0].id;
  step({type:'changeCastRotation',ticketId,mode:'enqueue',castId,assignmentKind:'help'},3);
  const assignmentId=state.tickets.at(-1).castRotation.at(-1).id;
  step({type:'changeCastRotation',ticketId,mode:'start',assignmentId},4);
  step({type:'changeCastRotation',ticketId,mode:'finish',assignmentId},34);
  step({type:'settle',ticketId,payments:[{method:'cash',amount:quote(state,ticketId).remaining}]},40);
  step({type:'depart',ticketId},41);
  step({type:'savePayrollDraft',castId,month:state.day.date.slice(0,7),work:[],allowances:[],deductions:[],manualAdvance:0},42);
  return state;
}

// Synthetic historical settlements only. These examples never connect to a real customer list.
export function createCustomerInsightsDemo(now=Date.now()) {
  const minute=60_000,dayMs=86_400_000;
  let state=createDemo('closed',now);
  const latest=state.day.date;
  const step=(command,at)=>{state=apply(state,command,at,demoAdmin);};
  const dateAgo=offset=>new Date(Date.parse(latest)-offset*dayMs).toISOString().slice(0,10);
  const signup=Date.parse(`${dateAgo(75)}T18:00:00+09:00`);
  const ids=[];
  for(const name of ['サンプル 花子','サンプル 太郎','サンプル 葵','サンプル 同席者','サンプル 未来店']){
    step({type:'saveCustomer',customer:{name}},signup);ids.push(state.customers.at(-1).id);
  }
  const [vip,regular,standard,companion]=ids;
  for(const offset of [75,45,14,0]){
    const date=dateAgo(offset);
    let at=offset===0?Math.max(Date.parse(`${latest}T06:00:00+09:00`),now-4*60*minute):Date.parse(`${date}T19:00:00+09:00`);
    step({type:'open',date,openingCash:20_000},at);
    const visit=(customerId,guests,companionIds=[])=>{
      at+=5*minute;
      step({type:'seat',tableIds:['a1'],guests,setId:'set60',...(customerId&&{customerId}),...(companionIds.length&&{companionCustomerIds:companionIds})},at);
      const ticketId=state.tickets.at(-1).id;
      step({type:'order',ticketId,items:[{menuId:'beer',quantity:1,castIds:[]}]},at+minute);
      step({type:'settle',ticketId,payments:[{method:'cash',amount:quote(state,ticketId).remaining}]},at+20*minute);
      step({type:'depart',ticketId},at+21*minute);
      at+=22*minute;
    };
    visit(vip,3,offset===0?[companion]:[]);
    if(offset===45||offset===0)visit(regular,2);
    if(offset===0){visit(standard,1);visit(null,1);}
    if(offset!==0)step({type:'close',actualCash:summary(state).expectedCash},at+minute);
  }
  return state;
}

export function createPayrollCarryDemo(now=Date.now(),{advanced=false}={}){
  const current=createDemo('closed',now).day.date;
  const [year,month]=current.slice(0,7).split('-').map(Number);
  const previous=new Date(Date.UTC(year,month-1,0)).toISOString().slice(0,10);
  let at=Date.parse(`${previous}T20:00:00+09:00`),state=createDemo('closed',at);
  const castId='cast2',step=cmd=>{state=apply(state,cmd,++at,demoAdmin);};
  step({type:'open',date:previous,openingCash:20000});step({type:'seat',tableIds:['a1'],guests:1,setId:'set60'});
  const ticketId=state.tickets[0].id;
  step({type:'order',ticketId,items:[{menuId:'castDrink',quantity:1,castIds:[castId]}]});
  step({type:'settle',ticketId,payments:[{method:'cash',amount:quote(state,ticketId).remaining}]});step({type:'depart',ticketId});step({type:'close',actualCash:summary(state).expectedCash});
  step({type:'savePayrollRate',castId,effectiveDate:previous,hourlyRate:3000});
  step({type:'savePayrollSettings',settings:{pointRate:100,commissionRounding:'nearest',commissionUnit:1,statementRules:advanced?[
    {label:'商品数量手当',kind:'allowance',basis:'formula',left:'menu:quantity:castDrink',operator:'*',right:'number',rightValue:100},
    {label:'個人売上手当',kind:'allowance',basis:'formula',left:'personalSales',operator:'*',right:'number',rightValue:0.1},
    {label:'達成ボーナス',kind:'allowance',basis:'threshold',left:'personalSales',threshold:1000,below:0,above:200}
  ]:[]}});
  const draft=(date)=>({type:'savePayrollDraft',castId,month:date.slice(0,7),work:[{date,minutes:60}],allowances:[],deductions:[],manualAdvance:0});
  step(draft(previous));const source=previous.slice(0,7);step({type:'finalizePayroll',castId,month:source,expectedNet:previewPayroll(state,getPayrollDraft(state,source,castId)).net});
  at=Math.max(now-60_000,at+1);step({type:'open',date:current,openingCash:20000});step({type:'savePayrollCarrySetting',enabled:true,reason:'デモ 確定給与を保ったまま調整'});
  const ticket=state.closedDays[0].ticketSnapshots.find(row=>row.id===ticketId),lineId=ticket.lines.find(row=>row.menuId==='castDrink').id;
  if(advanced)step({type:'savePayrollSettings',settings:{pointRate:0,commissionRounding:'floor',commissionUnit:1,statementRules:[]}});
  const preview=previewPartialRefund(state,ticket,lineId,at+1);step({type:'refundSettledLine',ticketId,lineId,method:'cash',reason:'デモ 前月のキャストドリンク返金記録',expectedRevision:ticket.settlementRevision??0,expectedPaymentsCorrectedAt:ticket.paymentsCorrectedAt??0,expectedAmount:preview.amount,expectedTotal:preview.totals.total});
  step(draft(current));return state;
}
