const auditLabels = {
  saveStocktakeApprovalSetting:'棚卸二者承認の設定',requestStocktake:'棚卸の申請',reviewStocktake:'棚卸の審査・反映',
  setMenuSoldOut:'本日の売切設定',
  saveSupplier:'仕入先の登録・訂正', requestPurchaseOrder:'発注申請', approvePurchaseOrder:'発注承認',
  cancelPurchaseOrder:'発注取消', receivePurchaseOrder:'発注の入庫',cancelPurchaseReceipt:'発注入庫取消',
  discount: '値引き', discountRequest: '値引き申請', approveDiscount: '値引き承認', rejectDiscount: '値引き却下',
  adjustPersonalSales: '個人売上の調整',
  splitTicket:'伝票分割',mergeTicket:'伝票統合',partialSettleTicket:'同卓先行会計',cancelLine: '注文取消', void: '伝票取消', settle: '会計確定', cancelSettlement: '会計取消', reopenTicket: '伝票の再オープン',
  correctSettledTicketPayments: '会計済み伝票の支払方法訂正',
  refundSettledLine:'会計の部分返金',enableRefundApproval:'返金二者承認の有効化',requestRefundApproval:'返金・会計取消の承認依頼',reviewRefundApproval:'返金・会計取消の審査',executeRefundApproval:'返金承認の実行',
  correctSettledContents:'会計済み伝票の注文・値引き訂正',
  deposit: '前受金の登録', editDeposit: '前受金の訂正', cancelDeposit: '前受金の取消', stockAdjust: '在庫調整', recordStockOperation: '在庫の入出庫・棚卸',
  saveStoreSettings: '店舗設定の変更', saveLayout: '卓レイアウトの変更', importStoreConfiguration: '店舗設定の読み込み',
  saveRolePolicy:'役職・権限の設定変更',
  saveCashAccounts:'金庫・出金先の設定変更',
  saveCustomer: '顧客情報の登録・変更', setTicketCustomer: '伝票の顧客設定', correctSettledTicketCustomer: '会計済み伝票の顧客訂正',
  setTicketCompanion: '伝票の同席者を変更', correctSettledTicketCompanion: '会計済み伝票の同席者訂正',
  mergeCustomers: '顧客の統合', linkCustomer: '来店と顧客の関連づけ',
  importCustomers: '顧客の一括登録',
  recordCashMovement: '入出金の記録', editCashMovement:'入出金の訂正', voidCashMovement:'入出金の取消',
  correctRegisterCount:'閉店時の実残高の訂正', saveAccountingCsv:'会計CSV設定の変更', close: '閉店・レジ締め',
  savePrintSettings: '印刷設定の変更', issuePrintDocument: '伝票・領収書の発行', recordPrintResult:'印刷結果の記録',
  saveAutoExtensionSettings: '自動延長設定の変更', setTableAutoExtension: '卓別の自動延長設定', syncAutoExtensions: '自動延長',
  pauseVisitAutoExtension: '来店単位の自動延長停止', resumeVisitAutoExtension: '来店単位の自動延長再開', saveCardFeeSettings: 'カード会計加算設定の変更',
  importLayout: '卓レイアウトの読み込み', saveControls: '運用設定の変更', migrate: '営業データの移行', compactClosedHistory: '締め済み履歴の保存方式切替', compactWorkSchedule: '日別勤務・シフト台帳の保存方式切替', compactNativeTickets:'営業伝票専用台帳の保存方式切替', compactActiveTicketScope:'営業中の対象別台帳への切替', compactStreamedArchive:'伝票追加明細・予約履歴台帳への切替', compactPrintLedger:'印刷履歴・対象別営業台帳への切替', compactDeepRelations:'入出庫・複合設定台帳への切替', compactMasterIntegrity:'有効マスター・在庫・店舗設定台帳への切替', compactConfigRuleScope:'料金・歩合の適用日別台帳への切替', compactProfileRules:'顧客詳細・料金・歩合の独立保存への切替', compactTargetedTicketScope:'利用中伝票の個別取得への切替',
  savePayrollDraft: '給与の下書き保存', finalizePayroll: '給与の確定', savePayrollRate: '時給の変更', saveHelpRate:'ヘルプ手当の時給版の追加', reviewHelpInterval:'ヘルプ手当の承認・訂正', savePayrollSettings: '給与設定の変更',
  savePayrollTemplate: '給与テンプレートの保存', assignPayrollTemplate: '給与テンプレートの割り当て', removePayrollTemplate: '給与テンプレートの削除',
  savePayrollVariables:'給与の個人別変数の更新',
  saveEmployeeProfile:'従業員台帳の変更', saveAttendanceItems:'勤怠項目の変更', saveManagedAttendance:'勤怠の代理登録・訂正',
  saveAttendanceBatch:'勤怠の一括登録・訂正',
  saveStaffPerson:'勤務者台帳の変更',saveStaffRate:'勤務者の時給変更',saveStaffAttendance:'役職別勤怠の記録・訂正',voidStaffAttendance:'役職別勤怠の取消',
  saveStaffPayrollDraft:'従業員給与の下書き保存',finalizeStaffPayroll:'従業員給与の確定',bindStaffPayrollAccount:'従業員支給明細のアカウント連携',
  requestDailyPay: '日払いの申請', reviewDailyPay: '日払いの審査', payDailyPay: '日払いの支給',
  saveTicketNote: '伝票メモの変更', setCheckoutRequest:'会計依頼の変更', adjustTicketEnd: '終了時刻の調整', adjustTicketGuests: '利用人数の変更',
  extendOverdue:'一括延長', seat:'来店登録', order:'注文登録', move:'卓移動・連結', extend:'延長登録',
  depart:'退店', serve:'提供済み', kitchenStage:'厨房の提供状況',reviewOperationalAlert:'営業確認候補の確認記録',saveProfitInputs:'月次費用の変更',savePayrollCarrySetting:'確定給与の繰越設定',saveAlertThresholds:'営業確認基準の変更',saveCustomerRankSettings:'顧客ランク基準の変更',saveTerminalPaymentControl:'端末決済確認設定の変更',beginTerminalPlan:'端末決済確認開始',beginTerminalAttempt:'端末処理開始記録',resolveTerminalAttempt:'端末結果照合',reverseTerminalAttempt:'端末取消照合',abandonTerminalPlan:'端末決済確認解除',issueCoupon:'クーポン発行',revokeCoupon:'クーポン無効化',applyCoupon:'クーポン適用',removeCoupon:'クーポン解除', editTicketLine:'注文訂正', cancelTicketExtension:'延長の取消',
  issueGuestOrderSession:'QR注文リンク発行',revokeGuestOrderSession:'QR注文リンク無効化',reviewGuestOrderRequest:'QR注文依頼の確認',submitGuestOrder:'ゲスト注文依頼',
  changeCastRotation:'付け回しの変更',
  saveFloorBooking:'予約・待機の保存',markFloorBookingArrival:'予約来店の受付',closeFloorBooking:'予約・待機の終了',
  addCommissionCampaign:'歩合キャンペーンの登録',cancelCommissionCampaign:'歩合キャンペーンの取消',
  bindCastAccount:'キャストアカウントの設定', castClockIn:'出勤打刻', castClockOut:'退勤打刻', reviewCastAttendance:'勤怠の確認',
  castRequestShift:'勤務希望の申請', castRequestDailyPay:'本人の日払い申請',
  saveCalculationSettings:'税とサービス料の計算設定',saveMenuPrice:'料金の適用版・予約',cancelMenuPrice:'料金予約の取消',saveCastRateSchedule:'個人歩合の適用版・予約',cancelCastRateSchedule:'個人歩合予約の取消',open:'開店・会計計算設定・料金の適用',
  saveShift: 'シフトの登録・更新', removeShift: 'シフトの削除', saveShiftBatch: 'シフトの一括登録',
  saveInitialSetSchedule: 'セット料金・フリータイムの変更',
};

export const auditQueryLimit = 100;
const dayMilliseconds = 86_400_000;

export function auditDateBounds(date) {
  const start = Date.parse(`${date}T00:00:00+09:00`);
  return {start,end:start+dayMilliseconds};
}

// Keep search case folding consistent with SQLite's lower() for older names and IDs.
export function auditQuery(value) {
  return (value ?? '').trim().replace(/[A-Z]/g,character=>character.toLowerCase());
}

export function auditActionLabel(entry) {
  return (entry.action==='saveCustomer'&&entry.after?.bottleAction) || auditLabels[entry.action] || entry.action || '操作';
}

export function auditActionIds(query) {
  return Object.entries(auditLabels).filter(([,label])=>auditQuery(label).includes(query)).map(([id])=>id);
}

export function matchesAuditFilters(entry,{date,actorQuery,actionQuery,ticketId,registerDate}={}) {
  if (date) {
    const {start,end}=auditDateBounds(date);
    if (!Number.isFinite(entry.at)||!(entry.at>=start&&entry.at<end)) return false;
  }
  if (actorQuery) {
    const query=auditQuery(actorQuery);
    if (![entry.actor?.label,entry.actor?.id].some(value=>typeof value==='string'&&auditQuery(value).includes(query))) return false;
  }
  if (actionQuery) {
    const query=auditQuery(actionQuery);
    if (![auditActionLabel(entry),auditLabels[entry.action],entry.action].some(value=>typeof value==='string'&&auditQuery(value).includes(query))) return false;
  }
  if (ticketId && !(entry.target?.kind==='ticket'&&(entry.target.id===ticketId||entry.relatedTicketIds?.includes(ticketId)))) return false;
  return !registerDate || entry.businessDate===registerDate&&['close','correctRegisterCount'].includes(entry.action);
}
