import {
  CATEGORY_LIST,
  DISPLAY_MAX_CAPACITY,
  DISPLAY_MAX_SLOTS,
  FIXTURES,
  PRODUCT_LIST,
  PRODUCTS,
  STARTER_UNLOCKED_CATEGORIES,
  STORAGE_RACK_CAPACITY,
} from './catalog';
import type {
  CategoryDef,
  CategoryId,
  DisplayFixtureType,
  PlacedFixture,
  ProductDef,
  ProductId,
  RackAllocation,
  StorageRackType,
  StoreState,
} from './types';

export function getDisplayTotalUnits(fixture: PlacedFixture): number {
  let total = 0;
  for (const s of fixture.slots) total += s.qty;
  return total;
}

export function getDisplayReservedIncoming(fixture: PlacedFixture): number {
  let total = 0;
  for (const s of fixture.slots) total += s.incomingStockerQty;
  return total;
}

export function getDisplayRemainingCapacity(fixture: PlacedFixture): number {
  const def = FIXTURES[fixture.type];
  if (!def.isDisplay) return 0;
  const slotCap = def.slotCapacity || 10;
  let remaining = 0;
  for (const s of fixture.slots) {
    remaining += Math.max(0, slotCap - s.qty - s.incomingStockerQty);
  }
  const emptySlots = Math.max(0, (def.maxSlots || 4) - fixture.slots.length);
  remaining += emptySlots * slotCap;
  return remaining;
}

export function getDisplaySlotRemainingCapacity(
  fixture: PlacedFixture,
  skuId: ProductId
): number {
  const def = FIXTURES[fixture.type];
  if (!def.isDisplay) return 0;
  const slot = fixture.slots.find((s) => s.skuId === skuId);
  if (!slot) return 0;
  const slotCap = def.slotCapacity || 10;
  return Math.max(0, slotCap - slot.qty - slot.incomingStockerQty);
}

export function getRackUsedUnits(rack: PlacedFixture): number {
  let total = 0;
  for (const qty of Object.values(rack.storageBins)) {
    total += qty;
  }
  return total;
}

export function getRackFreeCapacity(rack: PlacedFixture): number {
  const def = FIXTURES[rack.type];
  if (!def.isStorage) return 0;
  return Math.max(0, def.capacity - getRackUsedUnits(rack) - rack.reservedIncomingUnits);
}

export function getRackAvailableSkuUnits(rack: PlacedFixture, skuId: ProductId): number {
  const stocked = rack.storageBins[skuId] ?? 0;
  const reservedOut = rack.reservedOutBySku[skuId] ?? 0;
  return Math.max(0, stocked - reservedOut);
}

export function getStorageRacks(state: StoreState): PlacedFixture[] {
  return state.fixtures.filter((f) => FIXTURES[f.type].isStorage);
}

export function getCompatibleRacksForSku(
  fixtures: PlacedFixture[],
  skuId: ProductId,
  ignoreRackId?: string
): PlacedFixture[] {
  const prod = PRODUCTS[skuId];
  if (!prod) return [];
  const racks: PlacedFixture[] = [];
  // Iterate in compatibleRackTypes priority order (e.g. CAT-02 fills Ambient 'storage' before 'chilled_storage')
  for (const rackType of prod.compatibleRackTypes) {
    for (const f of fixtures) {
      if (ignoreRackId && f.id === ignoreRackId) continue;
      if (f.type === rackType) racks.push(f);
    }
  }
  return racks;
}

export function getTotalAvailableStorageForSku(state: StoreState, skuId: ProductId): number {
  let total = 0;
  for (const rack of getCompatibleRacksForSku(state.fixtures, skuId)) {
    total += getRackAvailableSkuUnits(rack, skuId);
  }
  return total;
}

export function getTotalStockedStorageForSku(state: StoreState, skuId: ProductId): number {
  let total = 0;
  for (const rack of getCompatibleRacksForSku(state.fixtures, skuId)) {
    total += rack.storageBins[skuId] ?? 0;
  }
  return total + (state.receivingBuffer[skuId] ?? 0);
}

export function getTotalDisplayStockForSku(state: StoreState, skuId: ProductId): number {
  let total = 0;
  for (const f of state.fixtures) {
    if (!FIXTURES[f.type].isDisplay) continue;
    for (const s of f.slots) {
      if (s.skuId === skuId) total += s.qty;
    }
  }
  return total;
}

export function getInTransitUnitsForSku(state: StoreState, skuId: ProductId): number {
  let total = 0;
  for (const ord of state.orders) {
    if (ord.status === 'delivered' || ord.status === 'cancelled') continue;
    for (const line of ord.lines) {
      if (line.skuId === skuId) total += line.units;
    }
  }
  return total;
}

export interface StorageClassSummary {
  rackType: StorageRackType;
  label: string;
  rackCount: number;
  used: number;
  reservedIncoming: number;
  capacity: number;
  free: number;
}

export function getStorageSummaryByRackType(state: StoreState): Record<StorageRackType, StorageClassSummary> {
  const summary: Record<StorageRackType, StorageClassSummary> = {
    storage: { rackType: 'storage', label: 'Ambient', rackCount: 0, used: 0, reservedIncoming: 0, capacity: 0, free: 0 },
    chilled_storage: { rackType: 'chilled_storage', label: 'Chilled / Fresh', rackCount: 0, used: 0, reservedIncoming: 0, capacity: 0, free: 0 },
    frozen_storage: { rackType: 'frozen_storage', label: 'Frozen', rackCount: 0, used: 0, reservedIncoming: 0, capacity: 0, free: 0 },
  };
  for (const f of state.fixtures) {
    if (!FIXTURES[f.type].isStorage) continue;
    const rt = f.type as StorageRackType;
    const entry = summary[rt];
    entry.rackCount++;
    entry.used += getRackUsedUnits(f);
    entry.reservedIncoming += f.reservedIncomingUnits;
    entry.capacity += STORAGE_RACK_CAPACITY;
    entry.free += getRackFreeCapacity(f);
  }
  return summary;
}

export function getTotalStorageCapacity(state: StoreState): number {
  let total = 0;
  for (const f of state.fixtures) {
    if (FIXTURES[f.type].isStorage) total += FIXTURES[f.type].capacity;
  }
  return total;
}

export function getTotalStorageUsed(state: StoreState): number {
  let total = 0;
  for (const f of state.fixtures) {
    if (FIXTURES[f.type].isStorage) total += getRackUsedUnits(f);
  }
  return total;
}

export function getTotalStorageReservedIncoming(state: StoreState): number {
  let total = 0;
  for (const f of state.fixtures) {
    if (FIXTURES[f.type].isStorage) total += f.reservedIncomingUnits;
  }
  return total;
}

export function getFreeCapacityForSku(
  fixtures: PlacedFixture[],
  skuId: ProductId,
  ignoreRackId?: string
): number {
  let free = 0;
  for (const rack of getCompatibleRacksForSku(fixtures, skuId, ignoreRackId)) {
    free += getRackFreeCapacity(rack);
  }
  return free;
}

/**
 * Plans rack allocations for placing `units` of `skuId` into compatible racks
 * (strictly obeying Ambient-first priority for CAT-02).
 * Does NOT mutate fixtures; returns null if capacity is insufficient.
 */
export function planRackAllocations(
  fixtures: PlacedFixture[],
  items: Array<{ skuId: ProductId; units: number }>,
  ignoreRackId?: string
): RackAllocation[] | null {
  const virtualFree = new Map<string, number>();
  for (const f of fixtures) {
    if (FIXTURES[f.type].isStorage && f.id !== ignoreRackId) {
      virtualFree.set(f.id, getRackFreeCapacity(f));
    }
  }

  const allocations: RackAllocation[] = [];
  for (const item of items) {
    let remaining = item.units;
    if (remaining <= 0) continue;
    const racks = getCompatibleRacksForSku(fixtures, item.skuId, ignoreRackId);
    for (const rack of racks) {
      const avail = virtualFree.get(rack.id) ?? 0;
      if (avail <= 0) continue;
      const take = Math.min(avail, remaining);
      virtualFree.set(rack.id, avail - take);
      allocations.push({ rackId: rack.id, skuId: item.skuId, units: take });
      remaining -= take;
      if (remaining === 0) break;
    }
    if (remaining > 0) return null;
  }
  return allocations;
}

/**
 * Deposits physical units into compatible storage racks mutating a cloned fixtures array.
 * Returns any overflow units that could not fit (caller decides whether to block or buffer).
 */
export function depositStockToCompatibleRacks(
  fixtures: PlacedFixture[],
  skuId: ProductId,
  units: number,
  ignoreRackId?: string
): number {
  let remaining = units;
  if (remaining <= 0) return 0;
  const racks = getCompatibleRacksForSku(fixtures, skuId, ignoreRackId);
  for (const rack of racks) {
    const free = getRackFreeCapacity(rack);
    if (free <= 0) continue;
    const add = Math.min(free, remaining);
    rack.storageBins[skuId] = (rack.storageBins[skuId] ?? 0) + add;
    remaining -= add;
    if (remaining === 0) break;
  }
  return remaining;
}

/**
 * Assign a SKU to a display fixture slot (up to 4 distinct compatible SKUs per display).
 */
export function assignDisplaySkuSlot(
  state: StoreState,
  fixtureId: string,
  skuId: ProductId
): { state: StoreState; ok: boolean; error?: string } {
  const target = state.fixtures.find((f) => f.id === fixtureId);
  if (!target) return { state, ok: false, error: 'Fixture not found' };

  const def = FIXTURES[target.type];
  if (!def.isDisplay) return { state, ok: false, error: 'Not a display fixture' };

  const prod = PRODUCTS[skuId];
  if (!prod) return { state, ok: false, error: 'Unknown product' };

  if (!prod.compatibleDisplayTypes.includes(target.type as DisplayFixtureType)) {
    return {
      state,
      ok: false,
      error: `${prod.name} requires ${prod.displayFamilyLabel}, not ${def.name}.`,
    };
  }

  if (target.slots.some((s) => s.skuId === skuId)) {
    return { state, ok: false, error: `${prod.shortName} is already assigned to this display.` };
  }

  if (target.slots.length >= DISPLAY_MAX_SLOTS) {
    return {
      state,
      ok: false,
      error: `Display already has all ${DISPLAY_MAX_SLOTS} SKU slots assigned. Clear a slot first.`,
    };
  }

  const nextFixtures = state.fixtures.map((f) =>
    f.id === fixtureId
      ? {
          ...f,
          slots: [
            ...f.slots,
            { skuId, qty: 0, reservedByCustomerQty: 0, incomingStockerQty: 0 },
          ],
        }
      : f
  );

  return {
    ok: true,
    state: {
      ...state,
      fixtures: nextFixtures,
    },
  };
}

/**
 * Clears a SKU slot from a display fixture, safely returning any stocked units to compatible storage.
 * Blocks clearing if compatible storage racks lack space (zero stock deletion).
 */
export function clearDisplaySkuSlot(
  state: StoreState,
  fixtureId: string,
  skuId: ProductId
): { state: StoreState; ok: boolean; error?: string } {
  const target = state.fixtures.find((f) => f.id === fixtureId);
  if (!target) return { state, ok: false, error: 'Fixture not found' };

  const slot = target.slots.find((s) => s.skuId === skuId);
  if (!slot) return { state, ok: false, error: 'SKU slot not found' };

  if (slot.incomingStockerQty > 0) {
    return {
      state,
      ok: false,
      error: 'An associate is currently restocking this slot. Wait a moment before clearing.',
    };
  }

  if (slot.qty > 0) {
    const plan = planRackAllocations(state.fixtures, [{ skuId, units: slot.qty }]);
    if (!plan) {
      return {
        state,
        ok: false,
        error: `Need ${slot.qty} free compatible storage units to return ${PRODUCTS[skuId].shortName} before clearing.`,
      };
    }
  }

  const nextFixtures = state.fixtures.map((f) => ({
    ...f,
    slots: f.slots.map((s) => ({ ...s })),
    storageBins: { ...f.storageBins },
    reservedOutBySku: { ...f.reservedOutBySku },
  }));

  const clonedTarget = nextFixtures.find((f) => f.id === fixtureId)!;
  if (slot.qty > 0) {
    depositStockToCompatibleRacks(nextFixtures, skuId, slot.qty);
  }
  clonedTarget.slots = clonedTarget.slots.filter((s) => s.skuId !== skuId);

  return {
    ok: true,
    state: {
      ...state,
      fixtures: nextFixtures,
    },
  };
}

/**
 * Validates and executes stock & incoming-reservation migration when removing or moving
 * a storage rack or display fixture. Returns cloned updated fixtures/orders or blocks with error.
 */
export function prepareFixtureRemovalOrMove(
  state: StoreState,
  fixtureId: string
): {
  ok: boolean;
  error?: string;
  fixtures: PlacedFixture[];
  orders: StoreState['orders'];
} {
  const target = state.fixtures.find((f) => f.id === fixtureId);
  if (!target) {
    return { ok: false, error: 'Fixture not found', fixtures: state.fixtures, orders: state.orders };
  }

  const def = FIXTURES[target.type];
  const clonedFixtures = state.fixtures.map((f) => ({
    ...f,
    slots: f.slots.map((s) => ({ ...s })),
    storageBins: { ...f.storageBins },
    reservedOutBySku: { ...f.reservedOutBySku },
  }));
  const clonedOrders = state.orders.map((o) => ({
    ...o,
    lines: o.lines.map((l) => ({ ...l })),
    rackAllocations: o.rackAllocations.map((a) => ({ ...a })),
  }));

  if (def.isStorage) {
    // 1. Check if any active employee/player has reserved outgoing units from this rack
    const reservedOutTotal = Object.values(target.reservedOutBySku).reduce((s, n) => s + n, 0);
    if (reservedOutTotal > 0) {
      return {
        ok: false,
        error: 'Stock is currently being picked from this rack. Wait for pickup to finish.',
        fixtures: state.fixtures,
        orders: state.orders,
      };
    }

    // 2. Migrate incoming supplier reservations pointing to this rack
    const incomingToMigrate: Array<{ orderIdx: number; allocIdx: number; skuId: ProductId; units: number }> = [];
    clonedOrders.forEach((ord, oIdx) => {
      if (ord.status === 'delivered' || ord.status === 'cancelled') return;
      ord.rackAllocations.forEach((alloc, aIdx) => {
        if (alloc.rackId === fixtureId && alloc.units > 0) {
          incomingToMigrate.push({ orderIdx: oIdx, allocIdx: aIdx, skuId: alloc.skuId, units: alloc.units });
        }
      });
    });

    const physicalItems: Array<{ skuId: ProductId; units: number }> = [];
    for (const [skuId, qty] of Object.entries(target.storageBins)) {
      if (qty > 0) physicalItems.push({ skuId, units: qty });
    }

    // Plan combined migration of incoming reservations + physical stock onto OTHER racks
    const combinedPlan = planRackAllocations(
      clonedFixtures,
      [
        ...incomingToMigrate.map((m) => ({ skuId: m.skuId, units: m.units })),
        ...physicalItems,
      ],
      fixtureId
    );

    if (!combinedPlan) {
      if (incomingToMigrate.length > 0) {
        const resUnits = incomingToMigrate.reduce((s, m) => s + m.units, 0);
        return {
          ok: false,
          error: `Cancel or await ${resUnits} reserved delivery units before moving this rack.`,
          fixtures: state.fixtures,
          orders: state.orders,
        };
      }
      const stockUnits = physicalItems.reduce((s, p) => s + p.units, 0);
      return {
        ok: false,
        error: `Need ${stockUnits} free ${def.shortName} capacity before moving or selling this rack.`,
        fixtures: state.fixtures,
        orders: state.orders,
      };
    }

    // Apply incoming reservation migration
    const remainingFixtures = clonedFixtures.filter((f) => f.id !== fixtureId);
    for (const ord of clonedOrders) {
      if (ord.status === 'delivered' || ord.status === 'cancelled') continue;
      const oldAllocs = ord.rackAllocations.filter((a) => a.rackId === fixtureId);
      if (oldAllocs.length === 0) continue;
      ord.rackAllocations = ord.rackAllocations.filter((a) => a.rackId !== fixtureId);
      for (const oldA of oldAllocs) {
        const subPlan = planRackAllocations(remainingFixtures, [{ skuId: oldA.skuId, units: oldA.units }]);
        if (!subPlan) {
          return {
            ok: false,
            error: 'Could not migrate reserved delivery allocations to another compatible rack.',
            fixtures: state.fixtures,
            orders: state.orders,
          };
        }
        for (const step of subPlan) {
          ord.rackAllocations.push(step);
          const destRack = remainingFixtures.find((f) => f.id === step.rackId)!;
          destRack.reservedIncomingUnits += step.units;
        }
      }
    }

    // Apply physical stock migration
    for (const item of physicalItems) {
      depositStockToCompatibleRacks(remainingFixtures, item.skuId, item.units);
    }

    return { ok: true, fixtures: remainingFixtures, orders: clonedOrders };
  }

  if (def.isDisplay) {
    const itemsToReturn: Array<{ skuId: ProductId; units: number }> = [];
    for (const s of target.slots) {
      if (s.qty > 0) itemsToReturn.push({ skuId: s.skuId, units: s.qty });
    }
    if (itemsToReturn.length > 0) {
      const plan = planRackAllocations(clonedFixtures, itemsToReturn);
      if (!plan) {
        const total = itemsToReturn.reduce((s, i) => s + i.units, 0);
        return {
          ok: false,
          error: `Need ${total} free compatible storage units to return shelf stock before moving/selling.`,
          fixtures: state.fixtures,
          orders: state.orders,
        };
      }
      for (const item of itemsToReturn) {
        depositStockToCompatibleRacks(clonedFixtures, item.skuId, item.units);
      }
    }
    return {
      ok: true,
      fixtures: clonedFixtures.filter((f) => f.id !== fixtureId),
      orders: clonedOrders,
    };
  }

  // Checkout or plant
  return {
    ok: true,
    fixtures: clonedFixtures.filter((f) => f.id !== fixtureId),
    orders: clonedOrders,
  };
}

export function getDisplayBalancedSlotTarget(slotCount: number): number {
  const k = Math.max(1, Math.min(DISPLAY_MAX_SLOTS, slotCount));
  return Math.ceil(DISPLAY_MAX_CAPACITY / k);
}

export const CATEGORY_TIER_REQUIREMENTS: Record<CategoryId, 1 | 2 | 3> = {
  'CAT-01': 1,
  'CAT-02': 1,
  'CAT-03': 1, // Equipment-gated by frozen_storage rack
  'CAT-04': 1,
  'CAT-05': 1,
  'CAT-06': 1,
  'CAT-07': 1,
  'CAT-08': 1,
  'CAT-09': 2, // Also unlocks early when a Secure Cabinet is placed
  'CAT-10': 1,
  'CAT-11': 1,
  'CAT-12': 1,
  'CAT-13': 2,
  'CAT-14': 2,
  'CAT-15': 2,
  'CAT-16': 2,
  'CAT-17': 2,
  'CAT-18': 3,
  'CAT-19': 3,
  'CAT-20': 3, // Also unlocks early when a Secure Cabinet is placed
};

export function getInstalledRackTypes(state: StoreState): Set<StorageRackType> {
  const set = new Set<StorageRackType>();
  for (const f of state.fixtures) {
    if (FIXTURES[f.type].isStorage) {
      set.add(f.type as StorageRackType);
    }
  }
  return set;
}

export function isProductOrderableInStore(
  state: StoreState,
  product: ProductDef,
  installedRacks?: Set<StorageRackType>
): boolean {
  const racks = installedRacks ?? getInstalledRackTypes(state);
  return product.compatibleRackTypes.some((rt) => racks.has(rt));
}

export function isCategoryUnlocked(state: StoreState, categoryId: CategoryId): boolean {
  const list = state.unlockedCategoryIds ?? STARTER_UNLOCKED_CATEGORIES;
  return list.includes(categoryId);
}

export function getUnlockedCategories(state: StoreState): CategoryDef[] {
  const installedRacks = getInstalledRackTypes(state);
  const unlockedSet = new Set<CategoryId>(state.unlockedCategoryIds ?? STARTER_UNLOCKED_CATEGORIES);

  const ownedOrOrderedCategories = new Set<CategoryId>();
  for (const f of state.fixtures) {
    for (const s of f.slots) {
      if (s.qty > 0 && PRODUCTS[s.skuId]) ownedOrOrderedCategories.add(PRODUCTS[s.skuId].categoryId);
    }
    for (const [skuId, qty] of Object.entries(f.storageBins)) {
      if (qty > 0 && PRODUCTS[skuId]) ownedOrOrderedCategories.add(PRODUCTS[skuId].categoryId);
    }
  }
  for (const [skuId, qty] of Object.entries(state.receivingBuffer)) {
    if (qty > 0 && PRODUCTS[skuId]) ownedOrOrderedCategories.add(PRODUCTS[skuId].categoryId);
  }
  for (const ord of state.orders) {
    if (ord.status === 'delivered' || ord.status === 'cancelled') continue;
    for (const line of ord.lines) {
      if (PRODUCTS[line.skuId]) ownedOrOrderedCategories.add(PRODUCTS[line.skuId].categoryId);
    }
  }

  return CATEGORY_LIST.filter((cat) => {
    const unlocked = unlockedSet.has(cat.id) || ownedOrOrderedCategories.has(cat.id);
    if (!unlocked) return false;

    return PRODUCT_LIST.some(
      (p) => p.categoryId === cat.id && isProductOrderableInStore(state, p, installedRacks)
    );
  });
}

export function getUnlockedCategoryProducts(state: StoreState, categoryId: CategoryId): ProductDef[] {
  const installedRacks = getInstalledRackTypes(state);
  if (!isCategoryUnlocked(state, categoryId)) return [];
  return PRODUCT_LIST.filter(
    (p) => p.categoryId === categoryId && isProductOrderableInStore(state, p, installedRacks)
  );
}

export interface WarehouseOwnedItem {
  product: ProductDef;
  storageQty: number;
  displayQty: number;
  transitQty: number;
  totalOwned: number;
}

export function getWarehouseOwnedItems(state: StoreState): WarehouseOwnedItem[] {
  const items: WarehouseOwnedItem[] = [];
  for (const p of PRODUCT_LIST) {
    const storageQty = getTotalStockedStorageForSku(state, p.id);
    const displayQty = getTotalDisplayStockForSku(state, p.id);
    const transitQty = getInTransitUnitsForSku(state, p.id);
    const totalOwned = storageQty + displayQty + transitQty;
    if (totalOwned <= 0) continue;
    items.push({
      product: p,
      storageQty,
      displayQty,
      transitQty,
      totalOwned,
    });
  }
  return items;
}

export function getAssignedSpotCountForSku(state: StoreState, skuId: ProductId): number {
  let count = 0;
  for (const f of state.fixtures) {
    if (!FIXTURES[f.type].isDisplay) continue;
    for (const s of f.slots) {
      if (s.skuId === skuId) count++;
    }
  }
  return count;
}

export function getActiveStoreProducts(state: StoreState): ProductDef[] {
  const activeSkus = new Set<ProductId>();
  for (const f of state.fixtures) {
    if (!FIXTURES[f.type].isDisplay) continue;
    for (const s of f.slots) {
      if (s.skuId) activeSkus.add(s.skuId);
    }
  }
  return PRODUCT_LIST.filter((p) => activeSkus.has(p.id));
}


