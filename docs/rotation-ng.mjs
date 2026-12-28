const sides = new Set(['customer','cast']);
const validId = value => typeof value === 'string' && value.length > 0 && value.length <= 128
  && !/[\u0000-\u001f]/u.test(value);

export const rotationNgSideLabels = Object.freeze({customer:'お客様からのNG',cast:'キャストからのNG'});

export function rotationNgIdsForCustomer(state, customerId, side) {
  if (!customerId || !sides.has(side)) return [];
  return (state.rotationNgs ?? []).filter(row => row.customerId === customerId && row.side === side)
    .map(row => row.castId);
}

export function rotationNgReason(state, ticket, castId, overrides = null) {
  const customerIds = [...new Set([ticket?.customerId,...(ticket?.companionCustomerIds ?? []),ticket?.activeCustomerLink?.id,
    ...(ticket?.activeCompanionLinks ?? []).map(link => link?.id)].filter(Boolean))];
  for (const customerId of customerIds) {
    const customer = (state.customers ?? []).find(row => row.id === customerId);
    if (!customer) continue;
    const changed = overrides?.customerId === customerId ? overrides : null;
    const customerSide = changed?.customerNgCastIds ?? rotationNgIdsForCustomer(state,customerId,'customer');
    if (customerSide.includes(castId)) return `${customer.name}様からNGに指定されているキャストです。`;
    const castSide = changed?.castNgCustomerIds ?? rotationNgIdsForCustomer(state,customerId,'cast');
    if (castSide.includes(castId)) {
      const cast = [...(state.cast ?? []),...(state.archivedCast ?? [])].find(row => row.id === castId);
      return `${cast?.name ?? 'このキャスト'}からこのお客様との接客を避ける設定です。`;
    }
  }
  return '';
}

export function rotationNgConflictForCustomer(state, customerId, lists) {
  if (!customerId) return '';
  const customer = (state.customers ?? []).find(row => row.id === customerId);
  if (!customer) return '';
  const overrides = {customerId,...lists};
  for (const ticket of state.tickets ?? []) {
    if (ticket.status !== 'open' || ![ticket.customerId,...(ticket.companionCustomerIds ?? [])].includes(customerId)) continue;
    for (const assignment of ticket.castRotation ?? []) {
      if (assignment.endedAt !== null) continue;
      const reason = rotationNgReason(state,ticket,assignment.castId,overrides);
      if (reason) return `${reason} ${ticket.number ? `伝票 No.${ticket.number}の` : '対象卓の'}付け回しを解除してからNGを保存してください。`;
    }
  }
  return '';
}

export function rotationNgConflictForTicket(state, ticket, customerIds) {
  const nextIds = new Set(customerIds.filter(Boolean));
  for (const assignment of ticket.castRotation ?? []) {
    if (assignment.endedAt !== null) continue;
    for (const customerId of nextIds) {
      const customer = (state.customers ?? []).find(row => row.id === customerId);
      const reason = rotationNgReason(state,{customerId},assignment.castId);
      if (reason) return `${customer?.name ?? '顧客'}様と付け回し中の${assignment.castName}はNGの組み合わせです。先に付け回しを見直してください。`;
    }
  }
  return '';
}

export function replaceCustomerRotationNgs(state, customerId, lists, allocateId) {
  const customerNgCastIds = [...new Set(lists.customerNgCastIds ?? [])];
  const castNgCustomerIds = [...new Set(lists.castNgCustomerIds ?? [])];
  const wanted = new Map([
    ...customerNgCastIds.map(castId => [`customer:${castId}`,{castId,side:'customer'}]),
    ...castNgCustomerIds.map(castId => [`cast:${castId}`,{castId,side:'cast'}]),
  ]);
  const existing = (state.rotationNgs ?? []).filter(row => row.customerId === customerId);
  const existingByKey = new Map(existing.map(row => [`${row.side}:${row.castId}`,row]));
  const retained = [...wanted].map(([key,value]) => existingByKey.get(key) ?? ({
    id:allocateId('rotation-ng'),customerId,...value,
  }));
  state.rotationNgs = [...(state.rotationNgs ?? []).filter(row => row.customerId !== customerId),...retained];
}

export function validRotationNgSnapshot(state) {
  if (state.rotationNgs === undefined) return true;
  if (!Array.isArray(state.rotationNgs) || state.rotationNgs.length > 100_000
    || state.customers !== undefined && !Array.isArray(state.customers) || !Array.isArray(state.cast) || !Array.isArray(state.tickets)
    || state.archivedCast !== undefined && !Array.isArray(state.archivedCast)) return false;
  const customers = new Set((state.customers ?? []).map(row => row?.id).filter(validId));
  const casts = new Set([...state.cast,...(state.archivedCast ?? [])].map(row => row?.id).filter(validId));
  const ids = new Set(),pairs = new Set();
  const relationsValid=state.rotationNgs.every(row => {
    if (!row || Array.isArray(row) || Object.keys(row).some(key => !['id','customerId','castId','side'].includes(key))
      || !validId(row.id) || ids.has(row.id) || !customers.has(row.customerId) || !casts.has(row.castId) || !sides.has(row.side)) return false;
    const pair = `${row.customerId}\u0000${row.side}\u0000${row.castId}`;
    if (pairs.has(pair)) return false;
    ids.add(row.id);pairs.add(pair);return true;
  });
  if (!relationsValid) return false;
  for (const ticket of state.tickets) {
    if (ticket?.status !== 'open') continue;
    if (ticket.castRotation !== undefined && !Array.isArray(ticket.castRotation)) return false;
    for (const assignment of ticket.castRotation ?? []) {
      if (assignment?.endedAt === null && rotationNgReason(state,ticket,assignment.castId)) return false;
    }
  }
  return true;
}
