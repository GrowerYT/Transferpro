import {
  CATEGORY_LIST,
  CHUNK_SIZE,
  FIXTURES,
  LEGACY_V1_SKU_MAP,
  MINUTES_PER_DAY,
  PRODUCT_LIST,
  PRODUCTS,
  STARTER_CHUNKS,
  STARTER_UNLOCKED_CATEGORIES,
  STORE_TIERS,
  WEATHER_LIST,
  WORLD_CHUNKS,
  createEmptyBuildInventory,
} from './catalog';
import { depositStockToCompatibleRacks } from './inventory';
import {
  canPlaceFixture,
  chunkKey,
  createStarterTopology,
  detectRooms,
  edgeKey,
  getFixtureCells,
  parseChunkKey,
  syncFloorZeroMirror,
  syncTileZonesFromRooms,
  syncTopologyPerimeters,
  tileKey,
} from './rooms';
import { clampPriceCents, toCents } from './rng';
import { createInitialState, SAVE_VERSION } from './simulation';
import type {
  CategoryId,
  Customer,
  DailyReport,
  EdgeType,
  Employee,
  EmployeeTask,
  FixtureType,
  PlacedFixture,
  ProductId,
  RoomZone,
  RotationQuarter,
  StoreState,
  StoreTopology,
  UserSettings,
  WeatherKind,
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

function isV2OrV3Payload(obj: unknown): obj is Partial<StoreState> {
  if (!obj || typeof obj !== 'object') return false;
  const p = obj as Record<string, unknown>;
  return (
    (p.version === 2 || p.version === SAVE_VERSION) &&
    typeof p.cashCents === 'number' &&
    Array.isArray(p.fixtures) &&
    typeof p.topology === 'object' &&
    p.topology !== null
  );
}

function createLegacyScratchTopology(gridWidth: number, gridDepth: number): StoreTopology {
  const horizontalEdges: Record<string, EdgeType> = {};
  const verticalEdges: Record<string, EdgeType> = {};
  const tileZones: Record<string, RoomZone> = {};
  const mid = Math.floor(gridWidth / 2);
  const doorLeft = mid - 1;
  const doorRight = mid;

  for (let x = 0; x < gridWidth; x++) {
    horizontalEdges[edgeKey(x, 0)] = 'exterior_wall';
    horizontalEdges[edgeKey(x, gridDepth)] =
      x === doorLeft || x === doorRight ? 'entrance_door' : 'exterior_wall';
    for (let z = 1; z < gridDepth; z++) {
      horizontalEdges[edgeKey(x, z)] = 'open';
    }
  }
  for (let z = 0; z < gridDepth; z++) {
    verticalEdges[edgeKey(0, z)] = 'exterior_wall';
    verticalEdges[edgeKey(gridWidth, z)] = 'exterior_wall';
    for (let x = 1; x < gridWidth; x++) {
      verticalEdges[edgeKey(x, z)] = 'open';
    }
  }
  verticalEdges[edgeKey(4, 0)] = 'wall';
  verticalEdges[edgeKey(4, 1)] = 'wall';
  horizontalEdges[edgeKey(0, 2)] = 'wall';
  horizontalEdges[edgeKey(1, 2)] = 'door';
  horizontalEdges[edgeKey(2, 2)] = 'wall';
  horizontalEdges[edgeKey(3, 2)] = 'wall';
  for (let x = 0; x < gridWidth; x++) {
    for (let z = 0; z < gridDepth; z++) {
      tileZones[tileKey(x, z)] = x <= 3 && z <= 1 ? 'storage' : 'retail';
    }
  }
  return {
    gridWidth,
    gridDepth,
    ownedChunks: [...STARTER_CHUNKS],
    minTileX: 0,
    maxTileX: gridWidth - 1,
    minTileZ: 0,
    maxTileZ: gridDepth - 1,
    unlockedFloors: 1,
    floors: { 0: { horizontalEdges, verticalEdges, tileZones } },
    horizontalEdges,
    verticalEdges,
    tileZones,
    topologyVersion: 1,
  };
}

/**
 * Lifts a v2 (pre-chunk, origin at 0,0) topology + coordinates by (+20, +20) into v3 10x10 chunks.
 */
function upgradeLegacyV2TopologyToChunks(rawTopo: Partial<StoreTopology>): {
  topology: StoreTopology;
  offset: number;
} {
  const offset = 20;
  const oldW = Math.max(10, Math.min(30, Math.floor(rawTopo.gridWidth ?? 10)));
  const oldD = Math.max(10, Math.min(30, Math.floor(rawTopo.gridDepth ?? 10)));
  const chunksX = Math.max(2, Math.ceil(oldW / CHUNK_SIZE));
  const chunksZ = Math.max(2, Math.ceil(oldD / CHUNK_SIZE));

  const ownedChunks: string[] = [];
  for (let cx = 4; cx < Math.min(WORLD_CHUNKS, 4 + chunksX); cx++) {
    for (let cz = 4; cz < Math.min(WORLD_CHUNKS, 4 + chunksZ); cz++) {
      ownedChunks.push(chunkKey(cx, cz));
    }
  }

  const horizontalEdges: Record<string, EdgeType> = {};
  const verticalEdges: Record<string, EdgeType> = {};
  const tileZones: Record<string, RoomZone> = {};

  const oldH = rawTopo.horizontalEdges ?? {};
  for (const [k, edge] of Object.entries(oldH)) {
    if (edge === 'wall' || edge === 'door') {
      const { cx: ox, cz: oz } = parseChunkKey(k);
      horizontalEdges[edgeKey(ox + offset, oz + offset)] = edge;
    }
  }
  const oldV = rawTopo.verticalEdges ?? {};
  for (const [k, edge] of Object.entries(oldV)) {
    if (edge === 'wall' || edge === 'door') {
      const { cx: ox, cz: oz } = parseChunkKey(k);
      verticalEdges[edgeKey(ox + offset, oz + offset)] = edge;
    }
  }
  const oldZones = rawTopo.tileZones ?? {};
  for (const [k, zone] of Object.entries(oldZones)) {
    const { cx: ox, cz: oz } = parseChunkKey(k);
    tileZones[tileKey(ox + offset, oz + offset)] = zone === 'storage' ? 'storage' : 'retail';
  }

  const baseTopo = syncTopologyPerimeters({
    gridWidth: chunksX * CHUNK_SIZE,
    gridDepth: chunksZ * CHUNK_SIZE,
    ownedChunks,
    minTileX: 20,
    maxTileX: 20 + chunksX * CHUNK_SIZE - 1,
    minTileZ: 20,
    maxTileZ: 20 + chunksZ * CHUNK_SIZE - 1,
    unlockedFloors: 1,
    floors: {
      0: { horizontalEdges, verticalEdges, tileZones },
    },
    horizontalEdges,
    verticalEdges,
    tileZones,
    topologyVersion: Math.max(1, rawTopo.topologyVersion ?? 1),
  });

  return { topology: baseTopo, offset };
}

/**
 * Reconciles every structural and accounting invariant on a loaded v2/v3 state:
 * - Losslessly uplifts v2 (0..W-1) coordinates into v3 10x10 chunk coordinates (+20, +20)
 * - Idempotent when already v3 (has `ownedChunks` and `floors`)
 * - Recomputes rack.reservedIncomingUnits strictly from active orders[].rackAllocations
 */
export function reconcileLoadedState(rawState: Partial<StoreState>): StoreState {
  const base = createInitialState();
  const level = (rawState.storeLevel === 2 || rawState.storeLevel === 3 ? rawState.storeLevel : 1) as 1 | 2 | 3;

  const isLegacyV2Layout =
    !rawState.topology ||
    !Array.isArray((rawState.topology as StoreTopology).ownedChunks) ||
    (rawState.topology as StoreTopology).ownedChunks.length === 0;

  let coordOffset = 0;
  let initialTopo: StoreTopology;

  if (isLegacyV2Layout && rawState.topology) {
    const upgraded = upgradeLegacyV2TopologyToChunks(rawState.topology);
    initialTopo = upgraded.topology;
    coordOffset = upgraded.offset;
  } else if (rawState.topology && Array.isArray(rawState.topology.ownedChunks)) {
    const rawT = rawState.topology;
    const ownedChunks = Array.from(new Set(rawT.ownedChunks)).sort();
    const unlockedFloors = (
      rawT.unlockedFloors === 2 || rawT.unlockedFloors === 3 ? rawT.unlockedFloors : 1
    ) as 1 | 2 | 3;
    const rawFloors = rawT.floors ?? {
      0: {
        horizontalEdges: rawT.horizontalEdges ?? {},
        verticalEdges: rawT.verticalEdges ?? {},
        tileZones: rawT.tileZones ?? {},
      },
    };
    initialTopo = syncTopologyPerimeters({
      ...rawT,
      ownedChunks,
      unlockedFloors,
      floors: rawFloors,
    });
  } else {
    initialTopo = createStarterTopology();
  }

  const pricesBySkuCents: Record<ProductId, number> = { ...base.pricesBySkuCents };
  if (rawState.pricesBySkuCents && typeof rawState.pricesBySkuCents === 'object') {
    for (const p of PRODUCT_LIST) {
      const savedPrice = rawState.pricesBySkuCents[p.id];
      if (typeof savedPrice === 'number' && Number.isFinite(savedPrice)) {
        pricesBySkuCents[p.id] = clampPriceCents(savedPrice, p.minPriceCents, p.maxPriceCents);
      }
    }
  }

  const unlockedFloors = initialTopo.unlockedFloors ?? 1;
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
          const rawFloor = typeof f.floor === 'number' ? Math.floor(f.floor) : 0;
          return {
            id: f.id,
            type: f.type,
            floor: Math.max(0, Math.min(unlockedFloors - 1, rawFloor)),
            gridX: Math.floor((f.gridX || 0) + coordOffset),
            gridZ: Math.floor((f.gridZ || 0) + coordOffset),
            rotation: ((f.rotation ?? 0) % 4) as RotationQuarter,
            slots: cleanSlots,
            storageBins: cleanBins,
            reservedOutBySku: {},
            reservedIncomingUnits: 0,
            assignedCashierId: null,
          };
        })
    : base.fixtures;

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

  let syncedTopo = initialTopo;
  for (let fl = 0; fl < unlockedFloors; fl++) {
    const rooms = detectRooms(syncedTopo, fixtures, fl);
    syncedTopo = syncTileZonesFromRooms(syncedTopo, rooms, fl);
  }
  syncedTopo = syncFloorZeroMirror(syncedTopo);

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
        const eFloor = typeof e.floor === 'number' ? Math.max(0, Math.min(unlockedFloors - 1, Math.floor(e.floor))) : 0;
        return {
          id: e.id,
          name: e.name || 'Associate',
          assignedTask: task,
          resolvedTask: task === 'auto' ? 'idle' : task,
          dailyWageCents: Number.isFinite(e.dailyWageCents) ? Math.round(e.dailyWageCents) : 4000,
          shirtHex: e.shirtHex || '#0f766e',
          x: (Number.isFinite(e.x) ? e.x : 1.5) + coordOffset,
          z: (Number.isFinite(e.z) ? e.z : 2.5) + coordOffset,
          floor: eFloor,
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

  const customers: Customer[] = Array.isArray(rawState.customers)
    ? rawState.customers.map((c) => ({
        ...c,
        x: (Number.isFinite(c.x) ? c.x : 25) + coordOffset,
        z: (Number.isFinite(c.z) ? c.z : 29) + coordOffset,
        floor: typeof c.floor === 'number' ? Math.max(0, Math.min(unlockedFloors - 1, Math.floor(c.floor))) : 0,
        path: Array.isArray(c.path)
          ? c.path.map((wp) => ({
              x: wp.x + coordOffset,
              z: wp.z + coordOffset,
              floor: wp.floor ?? 0,
            }))
          : [],
      }))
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

  // Unlocked categories: preserve saved v3 list or auto-unlock legacy stocked/ordered/tier categories
  const validCatIds = new Set(CATEGORY_LIST.map((c) => c.id));
  const unlockedCatsSet = new Set<CategoryId>(
    Array.isArray(rawState.unlockedCategoryIds)
      ? rawState.unlockedCategoryIds.filter((id): id is CategoryId => validCatIds.has(id))
      : STARTER_UNLOCKED_CATEGORIES
  );
  if (isLegacyV2Layout) {
    for (const f of fixtures) {
      for (const s of f.slots) {
        if (PRODUCTS[s.skuId]) unlockedCatsSet.add(PRODUCTS[s.skuId].categoryId);
      }
      for (const [skuId, qty] of Object.entries(f.storageBins)) {
        if (qty > 0 && PRODUCTS[skuId]) unlockedCatsSet.add(PRODUCTS[skuId].categoryId);
      }
    }
    for (const [skuId, qty] of Object.entries(receivingBuffer)) {
      if (qty > 0 && PRODUCTS[skuId]) unlockedCatsSet.add(PRODUCTS[skuId].categoryId);
    }
    for (const ord of orders) {
      for (const line of ord.lines) {
        if (PRODUCTS[line.skuId]) unlockedCatsSet.add(PRODUCTS[line.skuId].categoryId);
      }
    }
    if (level >= 2) {
      unlockedCatsSet.add('CAT-04');
      unlockedCatsSet.add('CAT-06');
      unlockedCatsSet.add('CAT-10');
      unlockedCatsSet.add('CAT-11');
      unlockedCatsSet.add('CAT-12');
    }
    if (level >= 3) {
      for (const c of CATEGORY_LIST) unlockedCatsSet.add(c.id);
    }
  }

  const seenDays = new Set<number>();
  const rawHistory: DailyReport[] = Array.isArray(rawState.history)
    ? rawState.history
        .map((h) => ({
          ...h,
          overtimeWagesPaidCents:
            typeof h.overtimeWagesPaidCents === 'number' ? h.overtimeWagesPaidCents : 0,
        }))
        .filter((h) => {
          if (seenDays.has(h.day)) return false;
          seenDays.add(h.day);
          return true;
        })
    : [];

  const rawDay = Math.max(1, Math.floor(rawState.day || 1));
  const hadPendingV2Closing = isLegacyV2Layout && Boolean(rawState.pendingDayReport);
  const maxHistoryDay = rawHistory.reduce((m, h) => Math.max(m, h.day), 0);
  const resolvedDay =
    hadPendingV2Closing || (isLegacyV2Layout && seenDays.has(rawDay))
      ? Math.max(rawDay + 1, maxHistoryDay + 1)
      : rawDay;

  const weather: WeatherKind =
    rawState.weather && WEATHER_LIST.includes(rawState.weather) ? rawState.weather : 'clear';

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
    day: resolvedDay,
    minuteOfDay: hadPendingV2Closing
      ? base.minuteOfDay
      : Number.isFinite(rawState.minuteOfDay)
      ? ((rawState.minuteOfDay! % MINUTES_PER_DAY) + MINUTES_PER_DAY) % MINUTES_PER_DAY
      : base.minuteOfDay,
    speed: rawState.speed === 2 ? 2 : 1,
    storeRating: Number.isFinite(rawState.storeRating)
      ? Math.max(1.0, Math.min(5.0, rawState.storeRating!))
      : base.storeRating,
    operatingHourUpgrades: Number.isFinite(rawState.operatingHourUpgrades)
      ? Math.max(0, Math.min(6, Math.floor(rawState.operatingHourUpgrades!)))
      : 0,
    activeFloor: Number.isFinite(rawState.activeFloor)
      ? Math.max(0, Math.min(unlockedFloors - 1, Math.floor(rawState.activeFloor!)))
      : 0,
    unlockedCategoryIds: Array.from(unlockedCatsSet),
    activeCampaign: rawState.activeCampaign ?? null,
    reviews: Array.isArray(rawState.reviews) ? rawState.reviews.slice(0, 30) : [],
    weather,
    cleanliness: Number.isFinite(rawState.cleanliness)
      ? Math.max(0, Math.min(100, rawState.cleanliness!))
      : 100,
    topology: syncedTopo,
    player:
      rawState.player && Number.isFinite(rawState.player.x) && Number.isFinite(rawState.player.z)
        ? {
            x: rawState.player.x + coordOffset,
            z: rawState.player.z + coordOffset,
            floor:
              typeof rawState.player.floor === 'number'
                ? Math.max(0, Math.min(unlockedFloors - 1, Math.floor(rawState.player.floor)))
                : 0,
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
    customers,
    todayRevenueCents: hadPendingV2Closing ? 0 : rawState.todayRevenueCents ?? 0,
    todayCogsCents: hadPendingV2Closing ? 0 : rawState.todayCogsCents ?? 0,
    todayWholesaleSpentCents: hadPendingV2Closing ? 0 : rawState.todayWholesaleSpentCents ?? 0,
    todayBuildSpentCents: hadPendingV2Closing ? 0 : rawState.todayBuildSpentCents ?? 0,
    todayRefundsReceivedCents: hadPendingV2Closing ? 0 : rawState.todayRefundsReceivedCents ?? 0,
    todayRecoveryGrantCents: hadPendingV2Closing ? 0 : rawState.todayRecoveryGrantCents ?? 0,
    todayCustomersServed: hadPendingV2Closing ? 0 : rawState.todayCustomersServed ?? 0,
    todayCustomersAbandoned: hadPendingV2Closing ? 0 : rawState.todayCustomersAbandoned ?? 0,
    todayItemsSold: hadPendingV2Closing ? 0 : rawState.todayItemsSold ?? 0,
    todayStockoutMisses: hadPendingV2Closing ? 0 : rawState.todayStockoutMisses ?? 0,
    history: rawHistory,
    pendingDayReport: null,
  };
}

/**
 * Deterministic, idempotent v1/v2 -> v3 migration with spatial de-confliction and
 * +20/+20 chunk world lifting.
 */
export function migrateV1ToV2(v1OrV2OrV3: unknown): StoreState {
  if (isV2OrV3Payload(v1OrV2OrV3)) {
    return reconcileLoadedState(v1OrV2OrV3);
  }
  if (!isLegacyV1Payload(v1OrV2OrV3)) {
    throw new Error('Unsupported save payload format');
  }

  const v1 = v1OrV2OrV3;
  const level = (v1.storeLevel === 2 || v1.storeLevel === 3 ? v1.storeLevel : 1) as 1 | 2 | 3;
  const tier = STORE_TIERS[level];
  const scratchTopo = createLegacyScratchTopology(tier.gridWidth, tier.gridDepth);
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

  const isReservedForStorageOrDoor = (x: number, z: number): boolean =>
    (x <= 3 && z <= 1) || (x === 1 && z === 2);

  const migratedFixtures: PlacedFixture[] = [
    {
      id: 'fix-storage-ambient-migrated',
      type: 'storage',
      floor: 0,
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
      floor: 0,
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

  const pendingStorageStock: Record<ProductId, number> = {};
  if (v1.storageStock) {
    for (const [legacyId, qty] of Object.entries(v1.storageStock)) {
      const mapped = LEGACY_V1_SKU_MAP[legacyId];
      if (mapped && typeof qty === 'number' && qty > 0) {
        pendingStorageStock[mapped] = (pendingStorageStock[mapped] ?? 0) + Math.floor(qty);
      }
    }
  }

  // Use a temporary chunk-less scratch topology matching 0..W-1 for legacy placement checks
  const tempCheckTopo: StoreTopology = {
    ...scratchTopo,
    ownedChunks: ['0,0', '0,1', '0,2', '1,0', '1,1', '1,2', '2,0', '2,1', '2,2'],
  };
  const needsRelocation: PlacedFixture[] = [];
  const tempStateForChecks: StoreState = {
    ...base,
    storeLevel: level,
    gridWidth: tier.gridWidth,
    gridDepth: tier.gridDepth,
    topology: tempCheckTopo,
    fixtures: migratedFixtures,
  };

  for (const lf of v1.fixtures) {
    if (lf.type === 'storage') {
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
      floor: 0,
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
    const inLegacyBounds = cells.every(
      (c) => c.x >= 0 && c.z >= 0 && c.x < tier.gridWidth && c.z < tier.gridDepth
    );
    tempStateForChecks.fixtures = migratedFixtures;
    const validHere =
      inLegacyBounds &&
      !overlapsReserved &&
      canPlaceFixture(
        tempStateForChecks,
        candidate.type,
        candidate.gridX,
        candidate.gridZ,
        candidate.rotation,
        undefined,
        0
      ).valid;

    if (validHere) {
      migratedFixtures.push(candidate);
    } else {
      needsRelocation.push(candidate);
    }
  }

  for (const fix of needsRelocation) {
    tempStateForChecks.fixtures = migratedFixtures;
    let bestPos: { x: number; z: number } | null = null;
    let bestDist = Infinity;
    for (let z = 0; z < tier.gridDepth; z++) {
      for (let x = 0; x < tier.gridWidth; x++) {
        const check = canPlaceFixture(tempStateForChecks, fix.type, x, z, fix.rotation, undefined, 0);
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
      floor: 0,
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
    overtimeWagesPaidCents: 0,
    rentPaidCents: toCents(h.rentPaid || 0),
    recoveryGrantCents: 0,
    customersServed: h.customersServed || 0,
    customersAbandoned: 0,
    itemsSold: h.itemsSold || 0,
    stockoutMisses: 0,
    netProfitCents: toCents(h.netProfit || 0),
    endingCashCents: toCents(v1.cash || 0),
  }));

  const rooms = detectRooms(scratchTopo, migratedFixtures, 0);
  const syncedScratch = syncTileZonesFromRooms(scratchTopo, rooms, 0);

  // Strip chunk fields on scratchTopo so reconcileLoadedState lifts (+20, +20) cleanly into v3 chunks
  const legacyV2Intermediate: Partial<StoreState> = {
    ...base,
    version: 2,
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
    topology: {
      ...syncedScratch,
      ownedChunks: [],
    },
    player: v1.player
      ? {
          x: v1.player.x,
          z: v1.player.z,
          floor: 0,
          facingY: v1.player.facingY ?? Math.PI,
          walkPhase: 0,
          activeTask: null,
        }
      : { ...base.player, x: 4.8, z: 6.4 },
    fixtures: migratedFixtures,
    buildInventory,
    receivingBuffer,
    pricesBySkuCents,
    employees: migratedEmployees,
    history: migratedHistory,
    nextEntitySeq: Math.max(50, v1.nextEntitySeq ?? 50),
    migrationNotice: 'Store upgraded to v3 — legacy backup saved.',
  };

  return reconcileLoadedState(legacyV2Intermediate);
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
    if (isV2OrV3Payload(parsed)) {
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
        if (isV2OrV3Payload(parsed)) {
          return {
            state: reconcileLoadedState(parsed),
            migratedFromV1: false,
            corruptDetected: false,
            hasV1Backup: Boolean(rawV1Backup || rawV1),
          };
        }
        throw new Error('Invalid v2/v3 payload');
      } catch {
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
      if (!rawV1Backup) {
        storage.setItem(SAVE_STORAGE_KEY_V1_BACKUP, rawV1);
      }
      const parsed = JSON.parse(rawV1);
      const migrated = migrateV1ToV2(parsed);
      const serialized = serializeState(migrated);
      storage.setItem(SAVE_STORAGE_KEY_V2, serialized);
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
      wallsVisible: Boolean(parsed.wallsVisible ?? detectedDefault.wallsVisible),
      dockCollapsed: Boolean(parsed.dockCollapsed ?? detectedDefault.dockCollapsed ?? false),
      buildPaletteCollapsed: Boolean(
        parsed.buildPaletteCollapsed ?? detectedDefault.buildPaletteCollapsed ?? false
      ),
      warehouseCapacityExpanded: Boolean(
        parsed.warehouseCapacityExpanded ?? detectedDefault.warehouseCapacityExpanded ?? false
      ),
      floorInspectorCollapsed: Boolean(
        parsed.floorInspectorCollapsed ?? detectedDefault.floorInspectorCollapsed ?? false
      ),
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
