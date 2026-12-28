// V3 order-only transport: the server returns every projected live field and
// explicitly omits a single history-derived field. Never apply a delta to a
// different actor, tenant, role, revision, or archive generation.
const object=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
const natural=value=>Number.isSafeInteger(value)&&value>=0;
const omittedForRole={admin:'closedDays',manager:'closedDays',staff:'floorMonthSales'};

export function storageUsageModel(value){
  if(!natural(value?.bytes)||!natural(value.maxBytes)||value.maxBytes===0||(value.entityNormalized===true||value.inventoryNormalized===true||value.typedNormalized===true||value.nativeTickets===true)&&value.normalizedHistory!==true)return null;
  const result={bytes:value.bytes,maxBytes:value.maxBytes,warning:value.warning===true};
  if(value.normalizedHistory===true&&natural(value.normalizedHistoryBytes)&&value.normalizedHistoryBytes<=value.bytes){
    result.normalizedHistory=true;result.normalizedHistoryBytes=value.normalizedHistoryBytes;
    const {liveBytes,liveMaxBytes,historyMaxBytes,fullStateMaxBytes,fullStateAvailable}=value;
    const media=value.mediaNormalized===true,entities=value.entityNormalized===true,inventory=value.inventoryNormalized===true,typed=value.typedNormalized===true,relational=value.relationalNormalized===true,attendance=value.attendanceNormalized===true,schedule=value.scheduleNormalized===true,nativeTickets=value.nativeTickets===true,activeTicketMode=value.activeTicketMode===true,targetedTicketMode=value.targetedTicketMode===true,masterCatalog=value.masterCatalog===true,customerProfileMode=value.customerProfileMode===true,masterIntegrityMode=value.masterIntegrityMode===true;
    const printLedgerMode=value.printLedgerMode===true,streamedArchiveMode=value.streamedArchiveMode===true;
    if(streamedArchiveMode&&(!printLedgerMode||!natural(value.bookingBytes)||!natural(value.bookingCount)||!natural(value.bookingActiveCount)||value.bookingActiveCount>value.bookingCount||!natural(value.bookingMaxBytes)||value.bookingMaxBytes===0||value.bookingBytes>value.bookingMaxBytes))return null;
    if(printLedgerMode&&(!value.deepRelationsMode||!natural(value.printBytes)||!natural(value.printCount)||!natural(value.printMaxBytes)||value.printMaxBytes===0||value.printBytes>value.printMaxBytes))return null;
    if(value.deepRelationsMode===true&&(!masterIntegrityMode||value.inventoryMovementRelations!==true||value.compositeSettingRelations!==true))return null;
    if(value.targetedConfigRules===true&&!customerProfileMode)return null;
    if(masterIntegrityMode&&(!masterCatalog||value.targetedConfigRules!==true||['masterExtensionBytes','masterActiveWorkspaceBytes','masterActiveWorkspaceMaxBytes','stockValueCount','storeConfigBytes','storeConfigMaxBytes','storeConfigWorkspaceBytes','storeConfigWorkspaceMaxBytes','storeConfigCount','rolePolicyCount','rolePermissionCount'].some(k=>!natural(value[k]))||!value.masterActiveWorkspaceMaxBytes||!value.storeConfigMaxBytes||!value.storeConfigWorkspaceMaxBytes||value.masterExtensionBytes+value.masterActiveWorkspaceBytes!==value.masterActiveBytes||value.masterActiveWorkspaceBytes>value.masterActiveWorkspaceMaxBytes||value.storeConfigBytes>value.storeConfigMaxBytes||value.storeConfigWorkspaceBytes>value.storeConfigWorkspaceMaxBytes||value.storeConfigWorkspaceBytes>value.storeConfigBytes))return null;
    if(customerProfileMode&&(!masterCatalog||value.configRuleMode!==true||['customerProfileBytes','customerProfileMaxBytes','customerProfileCount','configRuleBytes','configRuleMaxBytes','configRuleCount','configRuleVersionCount'].some(k=>!natural(value[k]))||!value.customerProfileMaxBytes||!value.configRuleMaxBytes||value.customerProfileBytes>value.customerProfileMaxBytes||value.configRuleBytes>value.configRuleMaxBytes))return null;
    if(masterCatalog&&(!targetedTicketMode||['masterBytes','masterMaxBytes','masterActiveBytes','masterActiveMaxBytes','masterCount'].some(k=>!natural(value[k]))||!value.masterMaxBytes||!value.masterActiveMaxBytes||value.masterBytes>value.masterMaxBytes||value.masterActiveBytes>value.masterActiveMaxBytes||value.masterActiveBytes>value.masterBytes))return null;
    if(targetedTicketMode&&(!activeTicketMode||!natural(value.focusedTicketMaxBytes)||value.focusedTicketMaxBytes===0||value.focusedTicketMaxBytes>value.activeTicketMaxBytes))return null;
    if(activeTicketMode&&(!nativeTickets||!natural(value.activeTicketBytes)||value.activeTicketBytes<2||value.activeTicketBytes>value.ticketBytes||value.activeTicketBytes>value.activeTicketMaxBytes||!natural(value.activeTicketCount)||value.activeTicketCount>value.ticketCount||(value.activeTicketCount===0)!==(value.activeTicketBytes===2)))return null;
    if(nativeTickets&&(!schedule||['ticketBytes','ticketCount','lineCount','paymentCount','depositCount','ticketFieldCount','ticketMaxBytes','activeTicketMaxBytes'].some(key=>!natural(value[key]))||value.ticketBytes<2||value.ticketBytes>value.ticketMaxBytes||value.activeTicketMaxBytes===0||value.activeTicketMaxBytes>value.ticketMaxBytes||(value.ticketCount===0)!==(value.ticketBytes===2)||value.ticketCount===0&&value.lineCount+value.paymentCount+value.depositCount+value.ticketFieldCount!==0||value.ticketFieldCount<value.ticketCount+value.lineCount+value.paymentCount+value.depositCount))return null;
    if(schedule&&(!attendance||['dailyWork','shiftJournal'].some(key=>!natural(value[key+'Bytes'])||!natural(value[key+'Count'])||!natural(value[key+'MaxBytes'])||value[key+'MaxBytes']===0||value[key+'Bytes']>value[key+'MaxBytes'])))return null;
    if(attendance&&(!relational||!natural(value.attendanceBytes)||!natural(value.attendanceCount)||!natural(value.attendanceMaxBytes)||value.attendanceMaxBytes===0||value.attendanceBytes>value.attendanceMaxBytes))return null;
    if(relational&&(!typed||!natural(value.relationCellCount)||!natural(value.relationRecordBytes)||!natural(value.payrollBytes)||!natural(value.payrollCount)||!natural(value.payrollMaxBytes)||value.payrollMaxBytes===0||value.payrollBytes>value.payrollMaxBytes))return null;
    if(typed&&(!inventory||!natural(value.typedRowCount)||!natural(value.cashBytes)||!natural(value.cashCount)||!natural(value.cashMaxBytes)||value.cashMaxBytes===0||value.cashBytes>value.cashMaxBytes||typeof value.cashNormalized!=='boolean'||value.cashNormalized&&(value.cashBytes<2||(value.cashCount===0)!==(value.cashBytes===2))||!value.cashNormalized&&(value.cashBytes!==0||value.cashCount!==0)))return null;
    if(inventory&&(!entities||!natural(value.inventoryBytes)||value.inventoryBytes<2||!natural(value.inventoryCount)||!natural(value.inventoryMaxBytes)||value.inventoryMaxBytes===0||value.inventoryBytes>value.inventoryMaxBytes||(value.inventoryCount===0)!==(value.inventoryBytes===2)))return null;
    if(entities&&(!media||!natural(value.entityRowsCount)))return null;
    if(media&&(!natural(value.mediaBytes)||!natural(value.mediaCount)||!natural(value.mediaMaxBytes)||value.mediaMaxBytes===0||(value.mediaCount===0)!==(value.mediaBytes===0)))return null;
    const mediaBytes=media?value.mediaBytes:0,inventoryBytes=inventory?value.inventoryBytes:0,cashBytes=typed?value.cashBytes:0,payrollBytes=relational?value.payrollBytes:0,attendanceBytes=attendance?value.attendanceBytes:0,scheduleBytes=schedule?value.dailyWorkBytes+value.shiftJournalBytes:0,ticketBytes=nativeTickets?value.ticketBytes:0,masterBytes=masterCatalog?value.masterBytes:0,profileBytes=customerProfileMode?value.customerProfileBytes:0,ruleBytes=customerProfileMode?value.configRuleBytes:0,settingBytes=masterIntegrityMode?value.storeConfigBytes:0,printBytes=printLedgerMode?value.printBytes:0,bookingBytes=streamedArchiveMode?value.bookingBytes:0;
    if(natural(liveBytes)&&natural(liveMaxBytes)&&liveMaxBytes>0&&natural(historyMaxBytes)&&historyMaxBytes>0
      &&natural(fullStateMaxBytes)&&fullStateMaxBytes>0&&typeof fullStateAvailable==='boolean'
      &&liveBytes+value.normalizedHistoryBytes+mediaBytes+inventoryBytes+cashBytes+payrollBytes+attendanceBytes+scheduleBytes+ticketBytes+masterBytes+profileBytes+ruleBytes+settingBytes+printBytes+bookingBytes===value.bytes){
      Object.assign(result,{...(streamedArchiveMode&&{streamedArchiveMode:true,bookingBytes,bookingCount:value.bookingCount,bookingActiveCount:value.bookingActiveCount,bookingMaxBytes:value.bookingMaxBytes}),...(printLedgerMode&&{printLedgerMode:true,printBytes,printCount:value.printCount,printMaxBytes:value.printMaxBytes}),liveBytes,liveMaxBytes,historyMaxBytes,fullStateMaxBytes,fullStateAvailable,...(media&&{mediaNormalized:true,mediaBytes,mediaCount:value.mediaCount,mediaMaxBytes:value.mediaMaxBytes}),...(entities&&{entityNormalized:true,entityRowsCount:value.entityRowsCount}),...(inventory&&{inventoryNormalized:true,inventoryBytes,inventoryCount:value.inventoryCount,inventoryMaxBytes:value.inventoryMaxBytes}),...(typed&&{typedNormalized:true,typedRowCount:value.typedRowCount,cashNormalized:value.cashNormalized,cashBytes,cashCount:value.cashCount,cashMaxBytes:value.cashMaxBytes}),...(relational&&{relationalNormalized:true,relationCellCount:value.relationCellCount,relationRecordBytes:value.relationRecordBytes,payrollBytes,payrollCount:value.payrollCount,payrollMaxBytes:value.payrollMaxBytes}),...(attendance&&{attendanceNormalized:true,attendanceBytes,attendanceCount:value.attendanceCount,attendanceMaxBytes:value.attendanceMaxBytes}),...(schedule&&{scheduleNormalized:true,dailyWorkBytes:value.dailyWorkBytes,dailyWorkCount:value.dailyWorkCount,dailyWorkMaxBytes:value.dailyWorkMaxBytes,shiftJournalBytes:value.shiftJournalBytes,shiftJournalCount:value.shiftJournalCount,shiftJournalMaxBytes:value.shiftJournalMaxBytes}),...(nativeTickets&&{nativeTickets:true,ticketBytes,ticketCount:value.ticketCount,lineCount:value.lineCount,paymentCount:value.paymentCount,depositCount:value.depositCount,ticketFieldCount:value.ticketFieldCount,ticketMaxBytes:value.ticketMaxBytes,activeTicketMaxBytes:value.activeTicketMaxBytes}),...(activeTicketMode&&{activeTicketMode:true,activeTicketBytes:value.activeTicketBytes,activeTicketCount:value.activeTicketCount}),...(targetedTicketMode&&{targetedTicketMode:true,focusedTicketMaxBytes:value.focusedTicketMaxBytes}),...(masterCatalog&&{masterCatalog:true,masterBytes,masterMaxBytes:value.masterMaxBytes,masterActiveBytes:value.masterActiveBytes,masterActiveMaxBytes:value.masterActiveMaxBytes,masterCount:value.masterCount}),...(customerProfileMode&&{customerProfileMode:true,customerProfileBytes:profileBytes,customerProfileMaxBytes:value.customerProfileMaxBytes,customerProfileCount:value.customerProfileCount,configRuleMode:true,configRuleBytes:ruleBytes,configRuleMaxBytes:value.configRuleMaxBytes,configRuleCount:value.configRuleCount,configRuleVersionCount:value.configRuleVersionCount,...(value.targetedConfigRules===true&&{targetedConfigRules:true})}),...(masterIntegrityMode&&{masterIntegrityMode:true,...(value.deepRelationsMode===true&&{deepRelationsMode:true,inventoryMovementRelations:true,compositeSettingRelations:true}),masterExtensionBytes:value.masterExtensionBytes,masterActiveWorkspaceBytes:value.masterActiveWorkspaceBytes,masterActiveWorkspaceMaxBytes:value.masterActiveWorkspaceMaxBytes,stockValueCount:value.stockValueCount,storeConfigBytes:settingBytes,storeConfigMaxBytes:value.storeConfigMaxBytes,storeConfigWorkspaceBytes:value.storeConfigWorkspaceBytes,storeConfigWorkspaceMaxBytes:value.storeConfigWorkspaceMaxBytes,storeConfigCount:value.storeConfigCount,rolePolicyCount:value.rolePolicyCount,rolePermissionCount:value.rolePermissionCount})});
    }else if(media)return null;
  }
  return result;
}

export function verifiedHistoryRevision(response){
  return natural(response?.historyRevision)&&natural(response.revision)&&response.historyRevision<=response.revision?response.historyRevision:null;
}

export function liveOrderBasis(current){
  const {store,state,revision,historyRevision,restricted,coldOffline,historyReadOnly,liveScope}=current;
  const role=store?.role,omitted=omittedForRole[role];
  if(!store?.id||!current.user?.uid||!omitted||store.profileId!=null||restricted||coldOffline||historyReadOnly||liveScope
    ||!object(state)||!natural(revision)||revision===0||!natural(historyRevision)||historyRevision>revision)return null;
  if(!Object.hasOwn(state,omitted)||(omitted==='closedDays'?!Array.isArray(state.closedDays):!natural(state.floorMonthSales)))return null;
  if(!object(state.day)||!['tables','tickets','stock','menu','cast'].every(key=>Array.isArray(state[key])))return null;
  return {uid:current.user.uid,storeId:store.id,role,profileId:store.profileId??null,state,revision,historyRevision,omitted};
}

export function mergeLiveOrderResponse(current,result,basis){
  if(!basis||basis.uid!==current.user?.uid||basis.storeId!==current.store?.id||basis.state!==current.state
    ||basis.role!==current.store?.role||basis.profileId!==(current.store?.profileId??null)||basis.revision!==current.revision
    ||basis.historyRevision!==current.historyRevision||current.restricted||current.coldOffline||current.historyReadOnly||current.liveScope)return null;
  const patch=result?.liveOrderPatch;
  if(!object(patch)||Object.hasOwn(result,'state')||result.unchanged||result.restricted||result.historyReadOnly
    ||result.role!==basis.role||(result.profileId??null)!==basis.profileId||verifiedHistoryRevision(result)!==basis.historyRevision
    ||!natural(result.revision)||result.revision<=basis.revision||result.revision-basis.revision>65||patch.baseRevision!==basis.revision
    ||!Array.isArray(patch.omittedFields)||patch.omittedFields.length!==1||patch.omittedFields[0]!==basis.omitted
    ||!object(patch.state)||Object.hasOwn(patch.state,basis.omitted))return null;
  // Ordinary order and checkout revisions cannot change the trading day or close it.
  // All non-omitted fields are replacements, not a shallow merge with the old
  // live state; this also discards any fields removed by the current policy.
  const next=patch.state;
  if(!object(next.day)||next.day.date!==basis.state.day.date||next.day.status!==basis.state.day.status
    ||!['tables','stock','menu','cast'].every(key=>Array.isArray(next[key])))return null;
  let tickets=next.tickets;
  if(Object.hasOwn(patch,'ticketChanges')){
    const changes=patch.ticketChanges;
    const expected=basis.state.tickets;
    if(!object(changes)||Object.hasOwn(next,'tickets')||changes.count!==expected.length||!Array.isArray(changes.updates)||
      changes.updates.length===0||changes.updates.length>result.revision-basis.revision)return null;
    const updates=new Map();
    for(const ticket of changes.updates){
      if(!object(ticket)||typeof ticket.id!=='string'||!ticket.id||updates.has(ticket.id)||!Array.isArray(ticket.lines)||
        !Array.isArray(ticket.payments)||!Array.isArray(ticket.deposits)||!Array.isArray(ticket.tableIds))return null;
      updates.set(ticket.id,ticket);
    }
    tickets=expected.map(ticket=>{
      const updated=updates.get(ticket.id);
      if(!updated)return ticket;
      updates.delete(ticket.id);
      return updated;
    });
    if(updates.size)return null;
  }
  if(!Array.isArray(tickets))return null;
  return {...next,tickets,[basis.omitted]:basis.state[basis.omitted]};
}
