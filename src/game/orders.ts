import { CATEGORIES, FIXTURES, PRODUCTS, SUPPLIERS } from './catalog';
import { isCategoryUnlocked, planRackAllocations } from './inventory';
import { formatMoney } from './rng';
import type {
  ProductId,
  SimEvent,
  StoreState,
  SupplierId,
  SupplierOrder,
  SupplierOrderLine,
  SupplierOrderStatus,
} from './types';

export function computeOrderLeadMinutes(supplierId: SupplierId, totalCases: number): number {
  const sup = SUPPLIERS[supplierId];
  return sup.baseLeadMinutes + Math.max(0, totalCases - 1) * sup.extraCaseMinutes;
}

export function deriveOrderStatus(
  elapsedMinutes: number,
  totalTransitMinutes: number
): SupplierOrderStatus {
  if (elapsedMinutes >= totalTransitMinutes) return 'delivered';
  const ratio = totalTransitMinutes > 0 ? elapsedMinutes / totalTransitMinutes : 1;
  if (ratio < 0.15) return 'ordered';
  if (ratio < 0.4) return 'processing';
  return 'dispatched';
}

export function canCancelOrder(order: SupplierOrder): boolean {
  return order.status === 'ordered' || order.status === 'processing';
}

export function getRefundableInTransitCents(state: StoreState): number {
  let total = 0;
  for (const ord of state.orders) {
    if (canCancelOrder(ord)) total += ord.totalCostCents;
  }
  return total;
}

/**
 * Places a multi-line supplier Purchase Order for a single supplier (SUP-01..SUP-04).
 * Validates cash, category unlock, & free compatible storage rack capacity atomically.
 */
export function createSupplierOrder(
  state: StoreState,
  supplierId: SupplierId,
  requestedItems: Array<{ skuId: ProductId; cases: number }>
): { state: StoreState; ok: boolean; order?: SupplierOrder; error?: string } {
  const validItems = requestedItems.filter((i) => i.cases > 0);
  if (validItems.length === 0) {
    return { state, ok: false, error: 'Add at least one case to place an order.' };
  }

  const lines: SupplierOrderLine[] = [];
  let totalCases = 0;
  let totalUnits = 0;
  let totalCostCents = 0;

  for (const item of validItems) {
    const prod = PRODUCTS[item.skuId];
    if (!prod) return { state, ok: false, error: `Unknown SKU ${item.skuId}` };
    if (!isCategoryUnlocked(state, prod.categoryId)) {
      const catName = CATEGORIES[prod.categoryId]?.name ?? prod.categoryId;
      return {
        state,
        ok: false,
        error: `${catName} is locked. Unlock its product range in Store → Operations first.`,
      };
    }
    if (prod.supplierId !== supplierId) {
      return {
        state,
        ok: false,
        error: `${prod.name} is supplied by ${SUPPLIERS[prod.supplierId].name}, not ${SUPPLIERS[supplierId].name}.`,
      };
    }
    const cases = Math.floor(item.cases);
    const units = cases * prod.caseSize;
    const lineCostCents = units * prod.wholesaleCostCents;
    lines.push({
      skuId: prod.id,
      cases,
      units,
      unitWholesaleCents: prod.wholesaleCostCents,
      lineCostCents,
    });
    totalCases += cases;
    totalUnits += units;
    totalCostCents += lineCostCents;
  }

  if (state.cashCents < totalCostCents) {
    return {
      state,
      ok: false,
      error: `Need ${formatMoney(totalCostCents)} (have ${formatMoney(state.cashCents)}).`,
    };
  }

  const rackAllocations = planRackAllocations(
    state.fixtures,
    lines.map((l) => ({ skuId: l.skuId, units: l.units }))
  );

  if (!rackAllocations) {
    // Identify first SKU that lacks compatible rack space for a crystal-clear message
    for (const l of lines) {
      const check = planRackAllocations(state.fixtures, [{ skuId: l.skuId, units: l.units }]);
      if (!check) {
        const prod = PRODUCTS[l.skuId];
        const neededRackNames = prod.compatibleRackTypes
          .map((rt) => FIXTURES[rt].shortName)
          .join(' or ');
        return {
          state,
          ok: false,
          error: `Insufficient ${neededRackNames} capacity for ${l.units}× ${prod.shortName}. Add racks in Build Mode or restock shelves.`,
        };
      }
    }
    return {
      state,
      ok: false,
      error: 'Not enough compatible backroom storage capacity for this combined order.',
    };
  }

  const totalTransitMinutes = computeOrderLeadMinutes(supplierId, totalCases);
  const orderId = `ord-${state.nextEntitySeq}`;
  const order: SupplierOrder = {
    id: orderId,
    supplierId,
    lines,
    totalCases,
    totalUnits,
    totalCostCents,
    totalTransitMinutes,
    elapsedMinutes: 0,
    status: 'ordered',
    orderedDay: state.day,
    orderedMinuteOfDay: state.minuteOfDay,
    deliveryApplied: false,
    rackAllocations,
  };

  const nextFixtures = state.fixtures.map((f) => {
    const addedReserve = rackAllocations
      .filter((a) => a.rackId === f.id)
      .reduce((sum, a) => sum + a.units, 0);
    if (addedReserve === 0) return f;
    return {
      ...f,
      reservedIncomingUnits: f.reservedIncomingUnits + addedReserve,
    };
  });

  return {
    ok: true,
    order,
    state: {
      ...state,
      cashCents: state.cashCents - totalCostCents,
      todayWholesaleSpentCents: state.todayWholesaleSpentCents + totalCostCents,
      fixtures: nextFixtures,
      orders: [order, ...state.orders],
      nextEntitySeq: state.nextEntitySeq + 1,
    },
  };
}

/**
 * Convenience single-SKU order helper.
 */
export function orderSingleSku(
  state: StoreState,
  skuId: ProductId,
  cases = 1
): { state: StoreState; ok: boolean; order?: SupplierOrder; error?: string } {
  const prod = PRODUCTS[skuId];
  if (!prod) return { state, ok: false, error: 'Unknown product' };
  return createSupplierOrder(state, prod.supplierId, [{ skuId, cases }]);
}

/**
 * Cancels an order strictly BEFORE dispatch, refunding 100% of cash and releasing rack reservations.
 */
export function cancelSupplierOrder(
  state: StoreState,
  orderId: string
): { state: StoreState; ok: boolean; error?: string } {
  const order = state.orders.find((o) => o.id === orderId);
  if (!order) return { state, ok: false, error: 'Order not found' };
  if (!canCancelOrder(order)) {
    return {
      state,
      ok: false,
      error:
        order.status === 'dispatched'
          ? 'Order is already dispatched and in transit—cannot cancel.'
          : 'Order cannot be cancelled.',
    };
  }

  const nextFixtures = state.fixtures.map((f) => {
    const release = order.rackAllocations
      .filter((a) => a.rackId === f.id)
      .reduce((sum, a) => sum + a.units, 0);
    if (release === 0) return f;
    return {
      ...f,
      reservedIncomingUnits: Math.max(0, f.reservedIncomingUnits - release),
    };
  });

  return {
    ok: true,
    state: {
      ...state,
      cashCents: state.cashCents + order.totalCostCents,
      todayWholesaleSpentCents: Math.max(0, state.todayWholesaleSpentCents - order.totalCostCents),
      fixtures: nextFixtures,
      orders: state.orders.map((o) =>
        o.id === orderId ? { ...o, status: 'cancelled' as const, rackAllocations: [] } : o
      ),
    },
  };
}

/**
 * Advances all active supplier orders by `deltaMinutes`.
 * Applies completed deliveries strictly idempotently (`deliveryApplied` guard).
 */
export function stepSupplierOrders(
  state: StoreState,
  deltaMinutes: number,
  nextSeqRef: { seq: number }
): {
  fixtures: StoreState['fixtures'];
  orders: SupplierOrder[];
  receivingBuffer: StoreState['receivingBuffer'];
  events: SimEvent[];
} {
  const events: SimEvent[] = [];
  let fixturesCloned = false;
  let fixtures = state.fixtures;
  let receivingBuffer = state.receivingBuffer;

  const ensureMutableFixtures = () => {
    if (!fixturesCloned) {
      fixturesCloned = true;
      fixtures = state.fixtures.map((f) => ({
        ...f,
        storageBins: { ...f.storageBins },
        reservedOutBySku: { ...f.reservedOutBySku },
        slots: f.slots.map((s) => ({ ...s })),
      }));
      receivingBuffer = { ...state.receivingBuffer };
    }
  };

  const nextOrders = state.orders.map((ord) => {
    if (ord.status === 'delivered' || ord.status === 'cancelled') return ord;

    const elapsedMinutes = Math.min(ord.totalTransitMinutes, ord.elapsedMinutes + deltaMinutes);
    const nextStatus = deriveOrderStatus(elapsedMinutes, ord.totalTransitMinutes);

    if (nextStatus === 'delivered' && !ord.deliveryApplied) {
      ensureMutableFixtures();
      for (const alloc of ord.rackAllocations) {
        const rack = fixtures.find((f) => f.id === alloc.rackId);
        if (rack) {
          rack.reservedIncomingUnits = Math.max(0, rack.reservedIncomingUnits - alloc.units);
          rack.storageBins[alloc.skuId] = (rack.storageBins[alloc.skuId] ?? 0) + alloc.units;
        } else {
          // Failsafe buffer if rack somehow vanished externally
          receivingBuffer[alloc.skuId] = (receivingBuffer[alloc.skuId] ?? 0) + alloc.units;
        }
      }
      events.push({
        id: nextSeqRef.seq++,
        type: 'delivery',
        label: `${SUPPLIERS[ord.supplierId].name} delivered (${ord.totalUnits} units)`,
      });
      return {
        ...ord,
        elapsedMinutes,
        status: 'delivered' as const,
        deliveryApplied: true,
      };
    }

    return {
      ...ord,
      elapsedMinutes,
      status: nextStatus,
    };
  });

  // Retain all active orders + most recent 20 historical completed/cancelled orders
  const active = nextOrders.filter((o) => o.status !== 'delivered' && o.status !== 'cancelled');
  const finished = nextOrders
    .filter((o) => o.status === 'delivered' || o.status === 'cancelled')
    .slice(0, 20);

  return {
    fixtures,
    orders: [...active, ...finished],
    receivingBuffer,
    events,
  };
}
