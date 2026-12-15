import {
  createEmptyBuildInventory,
  FIXTURES,
  LEGACY_V1_SKU_MAP,
  PRODUCT_LIST,
  PRODUCTS,
  STORE_TIERS,
} from './catalog';
import { depositStockToCompatibleRacks } from './inventory';
import {
  canPlaceFixture,
  createStarterTopology,
  detectRooms,
  getFixtureCells,
  syncTileZonesFromRooms,
} from './rooms';
import { clampPriceCents, toCents } from './rng';
import { createInitialState, SAVE_VERSION } from './simulation';
import type {
  DailyReport,
  Employee,
  EmployeeTask,
  FixtureType,
  PlacedFixture,
  ProductId,
  RotationQuarter,
  StoreState,
  UserSettings,
} from './types';

export const SAVE_STORAGE_KEY_V2 = 'retail_tycoon_save_v2';
export const SAVE_STORAGE_KEY_V1 = 'retail_tycoon_save_v1';
export const SAVE_STORAGE_KEY_V1_BACKUP = 'retail_tycoon_save_v1_backup';
export const SAVE_STORAGE_KEY_V2_CORRUPT_BACKUP = 'retail_tycoon_save_v2_corrupt_backup';
export const USER_SETTINGS_STORAGE_KEY = 'retail_tycoon_settings_v2';

export interface LoadSaveResult {
  state: StoreState | null;
  migratedFromV1: boolean;
  corruptDetected: boolean;
  hasV1Backup: boolean;
  error?: string;
}

interface LegacyV1Fixture {
  id: string;
  type: string;
  gridX: number;
  gridZ: number;
  rotation: number;
  productId: string | null;
  stock: number;
}

interface LegacyV1State {
  version: 1;
  storeName?: string;
  storeLevel?: number;
  gridWidth?: number;
  gridDepth?: number;
  cash: number;
  day?: number;
  minuteOfDay?: number;
  speed?: number;
  storeRating?: number;
  totalRevenue?: number;
  totalCustomersServed?: number;
  totalItemsSold?: number;
  grantsClaimed?: number;
  player?: { x: number; z: number; facingY?: number; walkPhase?: number };
  fixtures: LegacyV1Fixture[];
  storageStock?: Record<string, number>;
  prices?: Record<string, number>;
  employees?: Array<{
    id: string;
    name: string;
    assignedTask: string;
    dailyWage?: number;
    shirtHex?: string;
    x?: number;
    z?: number;
  }>;
  history?: Array<{
    day: number;
    revenue: number;
    wholesaleSpent: number;
    buildSpent: number;
    wagesPaid: number;
    rentPaid: number;
    customersServed: number;
    itemsSold: number;
    netProfit: number;
  }>;
  nextEntitySeq?: number;
}

function isLegacyV1Payload(obj: unknown): obj is LegacyV1State {
  if (!obj || typeof obj !== 'object') return false;
  const p = obj as Record<string, unknown>;
  return (
    p.version === 1 &&
    typeof p.cash === 'number' &&
    Array.isArray(p.fixtures)
  );
}

function isV2Payload(obj: unknown): obj is Partial<StoreState> {
  if (!obj || typeof obj !== 'object') return false;
  const p = obj as Record<string, unknown>;
  return (
    p.version === SAVE_VERSION &&
    typeof p.cashCents === 'number' &&
    Array.isArray(p.fixtures) &&
    typeof p.topology === 'object' &&
    p.topology !== null
  );
}

/**
 * Reconciles every structural and accounting invariant on a loaded v2 state:
 * - Finite integer-cent balances
 * - Clamped prices for all 179 SKUs
 * - Recomputes rack.reservedIncomingUnits strictly from active orders[].rackAllocations
 * - Strips unknown SKU IDs & rebuilds room topology cleanly
 */
export function reconcileLoadedState(rawState: Partial<StoreState>): StoreState {
  const base = createInitialState();
  const level = (rawState.storeLevel === 2 || rawState.storeLevel === 3 ? rawState.storeLevel : 1) as 1 | 2 | 3;
  const tier = STORE_TIERS[level];

  const pricesBySkuCents: Record<ProductId, number> = { ...base.pricesBySkuCents };
  if (rawState.pricesBySkuCents && typeof rawState.pricesBySkuCents === 'object') {
    for (const p of PRODUCT_LIST) {
      const savedPrice = rawState.pricesBySkuCents[p.id];
      if (typeof savedPrice === 'number' && Number.isFinite(savedPrice)) {
        pricesBySkuCents[p.id] = clampPriceCents(savedPrice, p.minPriceCents, p.maxPriceCents);
      }
    }
  }

  const fixtures: PlacedFixture[] = Array.isArray(rawState.fixtures)
    ? rawState.fixtures
        .filter((f) => f && typeof f.id === 'string' && f.type in FIXTURES)
        .map((f) => {
          const cleanSlots = Array.isArray(f.slots)
            ? f.slots
                .filter((s) => s && typeof s.skuId === 'string' && s.skuId in PRODUCTS)
                .slice(0, 4)
                .map((s) => ({
                  skuId: s.skuId,
                  qty: Math.max(0, Math.floor(s.qty || 0)),
                  reservedByCustomerQty: 0,
                  incomingStockerQty: 0,
                }))
            : [];
          const cleanBins: Record<ProductId, number> = {};
          if (f.storageBins && typeof f.storageBins === 'object') {
            for (const [k, v] of Object.entries(f.storageBins)) {
              if (k in PRODUCTS && typeof v === 'number' && v > 0) {
                cleanBins[k] = Math.floor(v);
              }
            }
          }
          return {
            id: f.id,
            type: f.type,
            gridX: Math.floor(f.gridX || 0),
            gridZ: Math.floor(f.gridZ || 0),
            rotation: ((f.rotation ?? 0) % 4) as RotationQuarter,
            slots: cleanSlots,
            storageBins: cleanBins,
            reservedOutBySku: {},
            reservedIncomingUnits: 0,
            assignedCashierId: null,
          };
        })
    : base.fixtures;

  // Recompute rack reservedIncomingUnits strictly from active orders
  const orders = Array.isArray(rawState.orders)
    ? rawState.orders.map((ord) => ({
        ...ord,
        lines: Array.isArray(ord.lines) ? ord.lines : [],
        rackAllocations: Array.isArray(ord.rackAllocations) ? ord.rackAllocations : [],
      }))
    : [];

  for (const ord of orders) {
    if (ord.status === 'delivered' || ord.status === 'cancelled' || ord.deliveryApplied) continue;
    for (const alloc of ord.rackAllocations) {
      const rack = fixtures.find((f) => f.id === alloc.rackId);
      if (rack && alloc.units > 0) {
        rack.reservedIncomingUnits += Math.floor(alloc.units);
      }
    }
  }

  const rawTopo =
    rawState.topology &&
    typeof rawState.topology.gridWidth === 'number' &&
    typeof rawState.topology.gridDepth === 'number'
      ? rawState.topology
      : createStarterTopology(tier.gridWidth, tier.gridDepth);

  const rooms = detectRooms(rawTopo, fixtures);
  const syncedTopo = syncTileZonesFromRooms(rawTopo, rooms);

  // Cleanly re-hydrate employees (returning any stale carried stock safely if mid-fetch)
  const receivingBuffer: Record<ProductId, number> = {};
  if (rawState.receivingBuffer && typeof rawState.receivingBuffer === 'object') {
    for (const [k, v] of Object.entries(rawState.receivingBuffer)) {
      if (k in PRODUCTS && typeof v === 'number' && v > 0) receivingBuffer[k] = Math.floor(v);
    }
  }

  const employees: Employee[] = Array.isArray(rawState.employees)
    ? rawState.employees.map((e) => {
        if (
          (e.state === 'delivering_stock' || e.state === 'shelving') &&
          e.carryingSkuId &&
          e.carryingSkuId in PRODUCTS &&
          e.carryingQty > 0
        ) {
          const overflow = depositStockToCompatibleRacks(fixtures, e.carryingSkuId, e.carryingQty);
          if (overflow > 0) {
            receivingBuffer[e.carryingSkuId] = (receivingBuffer[e.carryingSkuId] ?? 0) + overflow;
          }
        }
        const task: EmployeeTask =
          e.assignedTask === 'cashier' ||
          e.assignedTask === 'stocker' ||
          e.assignedTask === 'auto'
            ? e.assignedTask
            : 'idle';
        return {
          id: e.id,
          name: e.name || 'Associate',
          assignedTask: task,
          resolvedTask: task === 'auto' ? 'idle' : task,
          dailyWageCents: Number.isFinite(e.dailyWageCents) ? Math.round(e.dailyWageCents) : 4000,
          shirtHex: e.shirtHex || '#0f766e',
          x: Number.isFinite(e.x) ? e.x : 1.5,
          z: Number.isFinite(e.z) ? e.z : 2.5,
          facingY: Number.isFinite(e.facingY) ? e.facingY : 0,
          state: 'standing',
          path: [],
          carryingSkuId: null,
          carryingQty: 0,
          sourceRackId: null,
          targetFixtureId: null,
          targetCustomerId: null,
          workElapsedMinutes: 0,
          workDurationMinutes: 0,
          walkPhase: 0,
          blockedTopologyVersion: null,
          level: Number.isFinite(e.level) ? Math.max(1, Math.min(10, Math.floor(e.level))) : 1,
          xp: Number.isFinite(e.xp) ? Math.max(0, Math.floor(e.xp)) : 0,
        };
      })
    : [];

  const buildInventory = createEmptyBuildInventory();
  if (rawState.buildInventory) {
    buildInventory.walls = Math.max(0, Math.floor(rawState.buildInventory.walls || 0));
    buildInventory.doors = Math.max(0, Math.floor(rawState.buildInventory.doors || 0));
    if (rawState.buildInventory.fixtures) {
      for (const ft of Object.keys(FIXTURES) as FixtureType[]) {
        buildInventory.fixtures[ft] = Math.max(
          0,
          Math.floor(rawState.buildInventory.fixtures[ft] || 0)
        );
      }
    }
  }

  return {
    ...base,
    ...rawState,
    version: SAVE_VERSION,
    savedAtIso: typeof rawState.savedAtIso === 'string' ? rawState.savedAtIso : new Date().toISOString(),
    rngState: typeof rawState.rngState === 'number' ? rawState.rngState >>> 0 : base.rngState,
    storeLevel: level,
    gridWidth: syncedTopo.gridWidth,
    gridDepth: syncedTopo.gridDepth,
    cashCents: Number.isFinite(rawState.cashCents) ? Math.max(0, Math.round(rawState.cashCents!)) : base.cashCents,
    day: Math.max(1, Math.floor(rawState.day || 1)),
    minuteOfDay: Number.isFinite(rawState.minuteOfDay) ? rawState.minuteOfDay! : base.minuteOfDay,
    speed: rawState.speed === 2 ? 2 : 1,
    storeRating: Number.isFinite(rawState.storeRating)
      ? Math.max(1.0, Math.min(5.0, rawState.storeRating!))
      : base.storeRating,
    topology: syncedTopo,
    player:
      rawState.player && Number.isFinite(rawState.player.x) && Number.isFinite(rawState.player.z)
        ? {
            x: rawState.player.x,
            z: rawState.player.z,
            facingY: rawState.player.facingY ?? Math.PI,
            walkPhase: 0,
            activeTask: null,
          }
        : base.player,
    fixtures,
    buildInventory,
    receivingBuffer,
    pricesBySkuCents,
    orders,
    employees,
    customers: Array.isArray(rawState.customers) ? rawState.customers : [],
    history: Array.isArray(rawState.history) ? rawState.history : [],
  };
}

/**
 * Deterministic, idempotent v1 -> v2 migration with spatial de-confliction for
 * the rear-left 4x2 Storage Room (x=0..3, z=0..1) and south door clearance (1,2).
 */
export function migrateV1ToV2(v1OrV2: unknown): StoreState {
  if (isV2Payload(v1OrV2)) {
    return reconcileLoadedState(v1OrV2);
  }
  if (!isLegacyV1Payload(v1OrV2)) {
    throw new Error('Unsupported save payload format');
  }

  const v1 = v1OrV2;
  const level = (v1.storeLevel === 2 || v1.storeLevel === 3 ? v1.storeLevel : 1) as 1 | 2 | 3;
  const tier = STORE_TIERS[level];
  const topology = createStarterTopology(tier.gridWidth, tier.gridDepth);
  const base = createInitialState();

  const buildInventory = createEmptyBuildInventory();
  const pricesBySkuCents: Record<ProductId, number> = { ...base.pricesBySkuCents };
  if (v1.prices) {
    for (const [legacyId, legacyPrice] of Object.entries(v1.prices)) {
      const mapped = LEGACY_V1_SKU_MAP[legacyId];
      if (mapped && typeof legacyPrice === 'number' && Number.isFinite(legacyPrice)) {
        const def = PRODUCTS[mapped];
        pricesBySkuCents[mapped] = clampPriceCents(
          toCents(legacyPrice),
          def.minPriceCents,
          def.maxPriceCents
        );
      }
    }
  }

  // Reserve rear-left 4x2 Storage Room (x=0..3, z=0..1) and door clearance tile (1,2)
  const isReservedForStorageOrDoor = (x: number, z: number): boolean =>
    (x <= 3 && z <= 1) || (x === 1 && z === 2);

  // Place required Ambient + Chilled storage racks inside the enclosed Storage Room
  const migratedFixtures: PlacedFixture[] = [
    {
      id: 'fix-storage-ambient-migrated',
      type: 'storage',
      gridX: 0,
      gridZ: 0,
      rotation: 0,
      slots: [],
      storageBins: {},
      reservedOutBySku: {},
      reservedIncomingUnits: 0,
      assignedCashierId: null,
    },
    {
      id: 'fix-storage-chilled-migrated',
      type: 'chilled_storage',
      gridX: 2,
      gridZ: 0,
      rotation: 0,
      slots: [],
      storageBins: {},
      reservedOutBySku: {},
      reservedIncomingUnits: 0,
      assignedCashierId: null,
    },
  ];

  // Collect all legacy backroom stock mapped to canonical SKUs
  const pendingStorageStock: Record<ProductId, number> = {};
  if (v1.storageStock) {
    for (const [legacyId, qty] of Object.entries(v1.storageStock)) {
      const mapped = LEGACY_V1_SKU_MAP[legacyId];
      if (mapped && typeof qty === 'number' && qty > 0) {
        pendingStorageStock[mapped] = (pendingStorageStock[mapped] ?? 0) + Math.floor(qty);
      }
    }
  }

  // Migrate non-storage legacy fixtures with spatial de-confliction
  const needsRelocation: PlacedFixture[] = [];
  const tempStateForChecks: StoreState = {
    ...base,
    storeLevel: level,
    gridWidth: tier.gridWidth,
    gridDepth: tier.gridDepth,
    topology,
    fixtures: migratedFixtures,
  };

  for (const lf of v1.fixtures) {
    if (lf.type === 'storage') {
      // First storage rack is already placed at (0,0); any extra legacy storage racks go to Build Inventory
      const extraCount = v1.fixtures.filter((x) => x.type === 'storage').indexOf(lf);
      if (extraCount > 0) {
        buildInventory.fixtures.storage += 1;
      }
      continue;
    }
    if (!(lf.type in FIXTURES)) continue;
    const fType = lf.type as FixtureType;
    const mappedSku = lf.productId ? LEGACY_V1_SKU_MAP[lf.productId] : undefined;
    const slots =
      mappedSku && FIXTURES[fType].isDisplay
        ? [
            {
              skuId: mappedSku,
              qty: Math.min(30, Math.max(0, Math.floor(lf.stock || 0))),
              reservedByCustomerQty: 0,
              incomingStockerQty: 0,
            },
          ]
        : [];

    const candidate: PlacedFixture = {
      id: lf.id,
      type: fType,
      gridX: Math.floor(lf.gridX || 0),
      gridZ: Math.floor(lf.gridZ || 0),
      rotation: ((lf.rotation ?? 0) % 4) as RotationQuarter,
      slots,
      storageBins: {},
      reservedOutBySku: {},
      reservedIncomingUnits: 0,
      assignedCashierId: null,
    };

    const cells = getFixtureCells(candidate.type, candidate.gridX, candidate.gridZ, candidate.rotation);
    const overlapsReserved = cells.some((c) => isReservedForStorageOrDoor(c.x, c.z));
    tempStateForChecks.fixtures = migratedFixtures;
    const validHere =
      !overlapsReserved &&
      canPlaceFixture(
        tempStateForChecks,
        candidate.type,
        candidate.gridX,
        candidate.gridZ,
        candidate.rotation
      ).valid;

    if (validHere) {
      migratedFixtures.push(candidate);
    } else {
      needsRelocation.push(candidate);
    }
  }

  // Relocate overlapping legacy fixtures to nearest open Retail Floor coordinates (or Build Inventory if full)
  for (const fix of needsRelocation) {
    tempStateForChecks.fixtures = migratedFixtures;
    let bestPos: { x: number; z: number } | null = null;
    let bestDist = Infinity;
    for (let z = 0; z < tier.gridDepth; z++) {
      for (let x = 0; x < tier.gridWidth; x++) {
        const check = canPlaceFixture(tempStateForChecks, fix.type, x, z, fix.rotation);
        if (!check.valid) continue;
        const d = Math.hypot(x - fix.gridX, z - fix.gridZ);
        if (d < bestDist) {
          bestDist = d;
          bestPos = { x, z };
        }
      }
    }
    if (bestPos) {
      migratedFixtures.push({ ...fix, gridX: bestPos.x, gridZ: bestPos.z });
    } else {
      buildInventory.fixtures[fix.type] += 1;
      for (const s of fix.slots) {
        if (s.qty > 0) {
          pendingStorageStock[s.skuId] = (pendingStorageStock[s.skuId] ?? 0) + s.qty;
        }
      }
    }
  }

  // Deposit migrated backroom stock into compatible racks (overflow safely preserved in receivingBuffer)
  const receivingBuffer: Record<ProductId, number> = {};
  for (const [skuId, qty] of Object.entries(pendingStorageStock)) {
    const overflow = depositStockToCompatibleRacks(migratedFixtures, skuId, qty);
    if (overflow > 0) {
      receivingBuffer[skuId] = (receivingBuffer[skuId] ?? 0) + overflow;
    }
  }

  const migratedEmployees: Employee[] = (v1.employees ?? []).map((e) => {
    const task: EmployeeTask =
      e.assignedTask === 'cashier' || e.assignedTask === 'stocker' ? e.assignedTask : 'idle';
    return {
      id: e.id,
      name: e.name,
      assignedTask: task,
      resolvedTask: task,
      dailyWageCents: toCents(e.dailyWage ?? 40),
      shirtHex: e.shirtHex ?? '#0f766e',
      x: Number.isFinite(e.x) ? Math.max(1.5, e.x!) : 1.5,
      z: Number.isFinite(e.z) ? Math.max(2.5, e.z!) : 2.5,
      facingY: 0,
      state: 'standing',
      path: [],
      carryingSkuId: null,
      carryingQty: 0,
      sourceRackId: null,
      targetFixtureId: null,
      targetCustomerId: null,
      workElapsedMinutes: 0,
      workDurationMinutes: 0,
      walkPhase: 0,
      blockedTopologyVersion: null,
      level: 1,
      xp: 0,
    };
  });

  const migratedHistory: DailyReport[] = (v1.history ?? []).map((h) => ({
    day: h.day,
    revenueCents: toCents(h.revenue || 0),
    cogsCents: 0,
    grossProfitCents: toCents(h.revenue || 0),
    wholesaleSpentCents: toCents(h.wholesaleSpent || 0),
    buildSpentCents: toCents(h.buildSpent || 0),
    refundsReceivedCents: 0,
    wagesPaidCents: toCents(h.wagesPaid || 0),
    rentPaidCents: toCents(h.rentPaid || 0),
    recoveryGrantCents: 0,
    customersServed: h.customersServed || 0,
    customersAbandoned: 0,
    itemsSold: h.itemsSold || 0,
    stockoutMisses: 0,
    netProfitCents: toCents(h.netProfit || 0),
    endingCashCents: toCents(v1.cash || 0),
  }));

  const rooms = detectRooms(topology, migratedFixtures);
  const syncedTopo = syncTileZonesFromRooms(topology, rooms);

  return reconcileLoadedState({
    ...base,
    storeName: v1.storeName || base.storeName,
    storeLevel: level,
    gridWidth: tier.gridWidth,
    gridDepth: tier.gridDepth,
    cashCents: Math.max(0, toCents(v1.cash)),
    day: Math.max(1, Math.floor(v1.day ?? 1)),
    minuteOfDay: v1.minuteOfDay ?? base.minuteOfDay,
    speed: v1.speed === 2 ? 2 : 1,
    storeRating: v1.storeRating ?? base.storeRating,
    totalRevenueCents: toCents(v1.totalRevenue ?? 0),
    totalCustomersServed: v1.totalCustomersServed ?? 0,
    totalItemsSold: v1.totalItemsSold ?? 0,
    grantsClaimed: v1.grantsClaimed ?? 0,
    topology: syncedTopo,
    player: v1.player
      ? {
          x: v1.player.x,
          z: v1.player.z,
          facingY: v1.player.facingY ?? Math.PI,
          walkPhase: 0,
          activeTask: null,
        }
      : base.player,
    fixtures: migratedFixtures,
    buildInventory,
    receivingBuffer,
    pricesBySkuCents,
    employees: migratedEmployees,
    history: migratedHistory,
    nextEntitySeq: Math.max(50, v1.nextEntitySeq ?? 50),
    migrationNotice: 'Store upgraded to v2 — legacy backup saved.',
  });
}

export function serializeState(state: StoreState): string {
  return JSON.stringify({
    ...state,
    version: SAVE_VERSION,
    savedAtIso: new Date().toISOString(),
  });
}

export function deserializeState(raw: string): StoreState | null {
  try {
    const parsed = JSON.parse(raw);
    if (isV2Payload(parsed)) {
      return reconcileLoadedState(parsed);
    }
    if (isLegacyV1Payload(parsed)) {
      return migrateV1ToV2(parsed);
    }
    return null;
  } catch {
    return null;
  }
}

export function saveToLocalStorage(
  state: StoreState
): { ok: boolean; savedAtIso: string; error?: string } {
  const savedAtIso = new Date().toISOString();
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return { ok: false, savedAtIso, error: 'Local storage unavailable' };
    }
    const payload = JSON.stringify({ ...state, version: SAVE_VERSION, savedAtIso });
    window.localStorage.setItem(SAVE_STORAGE_KEY_V2, payload);
    return { ok: true, savedAtIso };
  } catch (err) {
    const msg =
      err instanceof DOMException && err.name === 'QuotaExceededError'
        ? 'Browser storage is full — could not save.'
        : 'Unable to access browser storage.';
    return { ok: false, savedAtIso, error: msg };
  }
}

/**
 * Loads v2 save if present; otherwise safely migrates legacy v1 save while preserving
 * an untouched backup in `retail_tycoon_save_v1_backup`. Isolates corrupt v2 payloads cleanly.
 */
export function loadOrMigrateFromLocalStorage(): LoadSaveResult {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return { state: null, migratedFromV1: false, corruptDetected: false, hasV1Backup: false };
    }
    const storage = window.localStorage;
    const rawV2 = storage.getItem(SAVE_STORAGE_KEY_V2);
    const rawV1 = storage.getItem(SAVE_STORAGE_KEY_V1);
    const rawV1Backup = storage.getItem(SAVE_STORAGE_KEY_V1_BACKUP);

    if (rawV2) {
      try {
        const parsed = JSON.parse(rawV2);
        if (isV2Payload(parsed)) {
          return {
            state: reconcileLoadedState(parsed),
            migratedFromV1: false,
            corruptDetected: false,
            hasV1Backup: Boolean(rawV1Backup || rawV1),
          };
        }
        throw new Error('Invalid v2 payload');
      } catch {
        // Isolate corrupt v2 payload without crashing
        try {
          storage.setItem(SAVE_STORAGE_KEY_V2_CORRUPT_BACKUP, rawV2);
        } catch {
          // ignore quota error during backup
        }
        return {
          state: null,
          migratedFromV1: false,
          corruptDetected: true,
          hasV1Backup: Boolean(rawV1Backup || rawV1),
          error: 'Saved store file appears corrupted. Corrupt data was backed up safely.',
        };
      }
    }

    if (rawV1) {
      // Preserve untouched raw v1 backup BEFORE writing migrated v2
      if (!rawV1Backup) {
        storage.setItem(SAVE_STORAGE_KEY_V1_BACKUP, rawV1);
      }
      const parsed = JSON.parse(rawV1);
      const migrated = migrateV1ToV2(parsed);
      const serialized = serializeState(migrated);
      storage.setItem(SAVE_STORAGE_KEY_V2, serialized);
      // Verify round-trip deserialization before confirming success
      const verified = deserializeState(storage.getItem(SAVE_STORAGE_KEY_V2) ?? '');
      if (!verified) {
        throw new Error('Round-trip verification failed after v1 migration');
      }
      return {
        state: verified,
        migratedFromV1: true,
        corruptDetected: false,
        hasV1Backup: true,
      };
    }

    return {
      state: null,
      migratedFromV1: false,
      corruptDetected: false,
      hasV1Backup: Boolean(rawV1Backup),
    };
  } catch (err) {
    return {
      state: null,
      migratedFromV1: false,
      corruptDetected: true,
      hasV1Backup: false,
      error: err instanceof Error ? err.message : 'Failed to load save',
    };
  }
}

export function retryV1MigrationFromBackup(): LoadSaveResult {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return { state: null, migratedFromV1: false, corruptDetected: false, hasV1Backup: false };
    }
    const raw =
      window.localStorage.getItem(SAVE_STORAGE_KEY_V1_BACKUP) ??
      window.localStorage.getItem(SAVE_STORAGE_KEY_V1);
    if (!raw) {
      return { state: null, migratedFromV1: false, corruptDetected: false, hasV1Backup: false };
    }
    const migrated = migrateV1ToV2(JSON.parse(raw));
    saveToLocalStorage(migrated);
    return {
      state: migrated,
      migratedFromV1: true,
      corruptDetected: false,
      hasV1Backup: true,
    };
  } catch (err) {
    return {
      state: null,
      migratedFromV1: false,
      corruptDetected: true,
      hasV1Backup: true,
      error: err instanceof Error ? err.message : 'Legacy backup could not be migrated',
    };
  }
}

/**
 * Resets v2 store save cleanly while strictly preserving `retail_tycoon_save_v1_backup`.
 */
export function clearLocalSaveV2(): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.removeItem(SAVE_STORAGE_KEY_V2);
    }
  } catch {
    // ignore storage errors
  }
}

export function loadUserSettings(detectedDefault: UserSettings): UserSettings {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return detectedDefault;
    const raw = window.localStorage.getItem(USER_SETTINGS_STORAGE_KEY);
    if (!raw) return detectedDefault;
    const parsed = JSON.parse(raw) as Partial<UserSettings>;
    const validGfx =
      parsed.graphicsQuality === 'low' ||
      parsed.graphicsQuality === 'medium' ||
      parsed.graphicsQuality === 'high';
    return {
      graphicsQuality:
        parsed.graphicsOverridden && validGfx
          ? parsed.graphicsQuality!
          : detectedDefault.graphicsQuality,
      graphicsOverridden: Boolean(parsed.graphicsOverridden),
      audio: {
        muted: Boolean(parsed.audio?.muted ?? detectedDefault.audio.muted),
        master: Math.max(0, Math.min(100, Math.round(parsed.audio?.master ?? detectedDefault.audio.master))),
        ambience: Math.max(0, Math.min(100, Math.round(parsed.audio?.ambience ?? detectedDefault.audio.ambience))),
        effects: Math.max(0, Math.min(100, Math.round(parsed.audio?.effects ?? detectedDefault.audio.effects))),
      },
    };
  } catch {
    return detectedDefault;
  }
}

export function saveUserSettings(settings: UserSettings): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(USER_SETTINGS_STORAGE_KEY, JSON.stringify(settings));
    }
  } catch {
    // ignore storage errors
  }
}
