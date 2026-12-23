import {
  CHUNK_EXTRA_RENT_CENTS,
  CLEANLINESS_DECAY_PER_SALE,
  CLEANLINESS_LOW_THRESHOLD,
  EMPLOYEE_DAILY_WAGE_CENTS,
  EMPLOYEE_HIRE_COST_CENTS,
  EMPLOYEE_ROSTER_NAMES,
  FIXED_SIM_STEP_SEC,
  FIXTURES,
  FLOOR_EXTRA_RENT_CENTS,
  FLOOR_UNLOCK_COSTS_CENTS,
  IN_GAME_MINUTES_PER_SIM_SEC,
  MARKETING_CAMPAIGNS,
  MAX_FRAME_DELTA_SEC,
  MAX_OPERATING_HOUR_UPGRADES,
  MAX_REVIEWS,
  MAX_UNLOCKED_FLOORS,
  MINUTES_PER_DAY,
  OPENING_MINUTE,
  OPERATING_HOUR_UPGRADE_COSTS_CENTS,
  PLAYER_RADIUS,
  PLAYER_RESTOCK_CANCEL_REACH,
  PLAYER_RESTOCK_START_REACH,
  PRODUCT_LIST,
  PRODUCT_UNLOCK_PACKS,
  PRODUCTS,
  RECOVERY_GRANT_AMOUNT_CENTS,
  RECOVERY_GRANT_THRESHOLD_CENTS,
  STARTER_CHUNKS,
  STARTER_UNLOCKED_CATEGORIES,
  STARTING_CASH_CENTS,
  STORE_TIERS,
  WEATHER_LIST,
  computeEmployeeDailyWageBreakdown,
  computeNextChunkCostCents,
  createEmptyBuildInventory,
  getOperatingSchedule,
  isStoreOpenAtMinute,
} from './catalog';
import {
  buildCustomerExitPath,
  computePriceAppeal,
  createCustomerReview,
  spawnCustomerIfReady,
  stepCustomers,
} from './customers';
import {
  relocateInvalidEntitiesAfterBuild,
  releaseEmployeeReservationsAndCargo,
  stepEmployees,
} from './employees';
import {
  getCompatibleRacksForSku,
  getDisplayTotalUnits,
  getTotalStorageCapacity,
  getTotalStorageUsed,
} from './inventory';
import { getRefundableInTransitCents, stepSupplierOrders } from './orders';
import {
  addChunkToTopology,
  addFloorToTopology,
  chunkKey,
  createStarterTopology,
  findGridPath,
  findNearestValidTile,
  getAdjacentBuyableChunks,
  getEntranceCoords,
  getEntranceDoorInfo,
  getFixtureCenter,
  isOwnedTile,
  isPointBlockedByFixture,
  isPointBlockedByInteriorWall,
  resolveActorCollisionEscape,
} from './rooms';
import { clampPriceCents, formatMoney, nextNickelUp, prevNickelDown, SeededRng } from './rng';
import type {
  DailyReport,
  Employee,
  EmployeeTask,
  MarketingCampaignId,
  OperationsAlert,
  PlacedFixture,
  PlayerTimedTask,
  ProductId,
  ProductUnlockPackId,
  SimEvent,
  StoreState,
} from './types';

export {
  assignDisplaySkuSlot,
  clearDisplaySkuSlot,
  getActiveStoreProducts,
  getAssignedSpotCountForSku,
  getDisplayRemainingCapacity,
  getDisplaySlotRemainingCapacity,
  getDisplayTotalUnits,
  getFreeCapacityForSku,
  getInTransitUnitsForSku,
  getInstalledRackTypes,
  getRackAvailableSkuUnits,
  getRackFreeCapacity,
  getRackUsedUnits,
  getStorageSummaryByRackType,
  getTotalAvailableStorageForSku,
  getTotalDisplayStockForSku,
  getTotalStockedStorageForSku,
  getTotalStorageCapacity,
  getTotalStorageReservedIncoming,
  getTotalStorageUsed,
  getUnlockedCategories,
  getUnlockedCategoryProducts,
  getWarehouseOwnedItems,
  isCategoryUnlocked,
  isProductOrderableInStore,
} from './inventory';
export {
  canCancelOrder,
  cancelSupplierOrder,
  computeOrderLeadMinutes,
  createSupplierOrder,
  getRefundableInTransitCents,
  orderSingleSku,
} from './orders';
export {
  applyFoundationChanges,
  checkoutBuildCart,
  computeBuildCartTotalCents,
  computeFoundationDelta,
  moveFixtureToInventory,
  placeFixtureFromInventory,
  rotateInstalledFixture,
  sellInstalledFixture,
  type BuildCart,
  type FoundationEdgeChange,
} from './buildShop';
export {
  canPlaceFixture,
  detectAllRooms,
  detectRooms,
  getAdjacentBuyableChunks,
  getEntranceCoords,
  getEntranceDoorInfo,
  getFixtureCells,
  getFixtureCenter,
  getFixtureDimensions,
  getFixtureFrontTiles,
  getRoomAtTile,
  getTileZone,
  isOwnedTile,
  setRoomZone,
  validateEdgeEdit,
  type EdgeSpec,
} from './rooms';
export { computePriceAppeal } from './customers';
export { relocateInvalidEntitiesAfterBuild } from './employees';

export const SAVE_VERSION = 3;
const EMPLOYEE_SHIRTS = ['#0f766e', '#047857', '#1d4ed8', '#0e7490'];
export const PLAYER_MOVE_SPEED = 4.2;

export function createInitialState(seed = 20261214): StoreState {
  const topology = createStarterTopology(); // starter chunks 4,4..5,5 -> tiles 20..29

  const fixtures: PlacedFixture[] = [
    {
      id: 'fix-storage-ambient-1',
      type: 'storage',
      floor: 0,
      gridX: 20,
      gridZ: 20,
      rotation: 0,
      slots: [],
      storageBins: {
        'PROD-01-01': 8, // Milk Chocolate Bar
        'PROD-05-01': 6, // White Bread
      },
      reservedOutBySku: {},
      reservedIncomingUnits: 0,
      assignedCashierId: null,
    },
    {
      id: 'fix-storage-chilled-1',
      type: 'chilled_storage',
      floor: 0,
      gridX: 22,
      gridZ: 20,
      rotation: 0,
      slots: [],
      storageBins: {
        'PROD-02-01': 8, // Bottled Still Water
      },
      reservedOutBySku: {},
      reservedIncomingUnits: 0,
      assignedCashierId: null,
    },
    {
      id: 'fix-cooler-1',
      type: 'cooler',
      floor: 0,
      gridX: 26,
      gridZ: 22,
      rotation: 0,
      slots: [
        { skuId: 'PROD-02-01', qty: 8, reservedByCustomerQty: 0, incomingStockerQty: 0 },
      ],
      storageBins: {},
      reservedOutBySku: {},
      reservedIncomingUnits: 0,
      assignedCashierId: null,
    },
    {
      id: 'fix-shelf-1',
      type: 'shelf',
      floor: 0,
      gridX: 22,
      gridZ: 23,
      rotation: 0,
      slots: [
        { skuId: 'PROD-01-01', qty: 8, reservedByCustomerQty: 0, incomingStockerQty: 0 },
      ],
      storageBins: {},
      reservedOutBySku: {},
      reservedIncomingUnits: 0,
      assignedCashierId: null,
    },
    {
      id: 'fix-bakery-1',
      type: 'bakery_case',
      floor: 0,
      gridX: 22,
      gridZ: 26,
      rotation: 0,
      slots: [
        { skuId: 'PROD-05-01', qty: 6, reservedByCustomerQty: 0, incomingStockerQty: 0 },
      ],
      storageBins: {},
      reservedOutBySku: {},
      reservedIncomingUnits: 0,
      assignedCashierId: null,
    },
    {
      id: 'fix-checkout-1',
      type: 'checkout',
      floor: 0,
      gridX: 26,
      gridZ: 27,
      rotation: 0,
      slots: [],
      storageBins: {},
      reservedOutBySku: {},
      reservedIncomingUnits: 0,
      assignedCashierId: null,
    },
    {
      id: 'fix-plant-1',
      type: 'plant',
      floor: 0,
      gridX: 21,
      gridZ: 28,
      rotation: 0,
      slots: [],
      storageBins: {},
      reservedOutBySku: {},
      reservedIncomingUnits: 0,
      assignedCashierId: null,
    },
    {
      id: 'fix-plant-2',
      type: 'plant',
      floor: 0,
      gridX: 28,
      gridZ: 28,
      rotation: 0,
      slots: [],
      storageBins: {},
      reservedOutBySku: {},
      reservedIncomingUnits: 0,
      assignedCashierId: null,
    },
  ];

  const pricesBySkuCents: Record<ProductId, number> = {};
  for (const p of PRODUCT_LIST) {
    pricesBySkuCents[p.id] = p.defaultRetailPriceCents;
  }

  return {
    version: SAVE_VERSION,
    savedAtIso: new Date().toISOString(),
    rngState: seed >>> 0,
    storeName: 'Sunlit Market',
    storeLevel: 1,
    gridWidth: topology.gridWidth,
    gridDepth: topology.gridDepth,
    cashCents: STARTING_CASH_CENTS,
    day: 1,
    minuteOfDay: OPENING_MINUTE,
    speed: 1,
    storeRating: 4.2,
    totalRevenueCents: 0,
    totalCustomersServed: 0,
    totalItemsSold: 0,
    grantsClaimed: 0,
    recoveryGrantUsedToday: false,
    operatingHourUpgrades: 0,
    activeFloor: 0,
    unlockedCategoryIds: [...STARTER_UNLOCKED_CATEGORIES],
    activeCampaign: null,
    reviews: [],
    weather: 'clear',
    cleanliness: 100,
    topology,
    player: {
      x: 24.8,
      z: 26.4,
      floor: 0,
      facingY: Math.PI,
      walkPhase: 0,
      activeTask: null,
    },
    fixtures,
    buildInventory: createEmptyBuildInventory(),
    receivingBuffer: {},
    pricesBySkuCents,
    orders: [],
    employees: [],
    customers: [],
    todayRevenueCents: 0,
    todayCogsCents: 0,
    todayWholesaleSpentCents: 0,
    todayBuildSpentCents: 0,
    todayRefundsReceivedCents: 0,
    todayRecoveryGrantCents: 0,
    todayCustomersServed: 0,
    todayCustomersAbandoned: 0,
    todayItemsSold: 0,
    todayStockoutMisses: 0,
    history: [],
    pendingDayReport: null,
    nextEntitySeq: 20,
    spawnCooldownMinutes: 4.5,
    migrationNotice: null,
  };
}

export function computeDailyRentTotalCents(state: StoreState): number {
  const tier = STORE_TIERS[state.storeLevel];
  const extraChunks = Math.max(0, (state.topology.ownedChunks?.length ?? 4) - STARTER_CHUNKS.length);
  const extraFloors = Math.max(0, (state.topology.unlockedFloors ?? 1) - 1);
  return (
    tier.dailyRentCents +
    extraChunks * CHUNK_EXTRA_RENT_CENTS +
    extraFloors * FLOOR_EXTRA_RENT_CENTS
  );
}

function clampPlayerBounds(state: StoreState, px: number, pz: number): { x: number; z: number } {
  const pFloor = state.player.floor ?? 0;
  const topo = state.topology;
  if (pFloor === 0) {
    const ent = getEntranceDoorInfo(topo);
    const doorCenter = (ent.leftX + ent.rightX + 1) / 2;
    const inDoorwayCorridor = px >= doorCenter - 1.1 && px <= doorCenter + 1.1 && pz >= ent.z - 0.5;
    if (pz > ent.edgeZ + 0.15) {
      return {
        x: Math.max(topo.minTileX - 1.5, Math.min(topo.maxTileX + 2.5, px)),
        z: Math.min(ent.edgeZ + 2.6, pz),
      };
    }
    if (inDoorwayCorridor) {
      return {
        x: px,
        z: Math.max(topo.minTileZ + PLAYER_RADIUS + 0.08, Math.min(ent.edgeZ + 2.4, pz)),
      };
    }
  }
  return {
    x: Math.max(topo.minTileX + PLAYER_RADIUS + 0.08, Math.min(topo.maxTileX + 1 - PLAYER_RADIUS - 0.08, px)),
    z: Math.max(topo.minTileZ + PLAYER_RADIUS + 0.08, Math.min(topo.maxTileZ + 1 - PLAYER_RADIUS - 0.08, pz)),
  };
}

/**
 * Pure collision-safe player locomotion sliding cleanly along fixtures AND interior/exterior walls.
 */
export function movePlayer(
  state: StoreState,
  inputX: number,
  inputZ: number,
  rawDt: number
): StoreState {
  const dt = Math.min(Math.max(rawDt, 0), 0.05);
  const mag = Math.hypot(inputX, inputZ);
  if (mag < 0.01 || dt <= 0) {
    if (state.player.walkPhase === 0) return state;
    return {
      ...state,
      player: { ...state.player, walkPhase: 0 },
    };
  }

  const pFloor = state.player.floor ?? 0;
  const clampedMag = Math.min(1, mag);
  const nx = inputX / mag;
  const nz = inputZ / mag;
  const stepDist = PLAYER_MOVE_SPEED * clampedMag * dt;
  const facingY = Math.atan2(nx, nz);

  const escaped = resolveActorCollisionEscape(
    state.topology,
    state.fixtures,
    state.player.x,
    state.player.z,
    PLAYER_RADIUS,
    pFloor
  );

  let nextX = escaped.x;
  let nextZ = escaped.z;

  const isSidewalkBypass = (cx: number, cz: number): boolean => {
    if (pFloor !== 0) return false;
    const ent = getEntranceDoorInfo(state.topology);
    const inDoorX = cx >= ent.leftX + 0.15 && cx <= ent.rightX + 0.85;
    return cz >= ent.edgeZ - 0.35 && cz <= ent.edgeZ + 2.6 && inDoorX;
  };

  const tryX = clampPlayerBounds(state, nextX + nx * stepDist, nextZ);
  if (
    !isPointBlockedByFixture(state.fixtures, tryX.x, nextZ, PLAYER_RADIUS, pFloor) &&
    (isSidewalkBypass(tryX.x, nextZ) ||
      !isPointBlockedByInteriorWall(state.topology, tryX.x, nextZ, PLAYER_RADIUS, pFloor))
  ) {
    nextX = tryX.x;
  }

  const tryZ = clampPlayerBounds(state, nextX, nextZ + nz * stepDist);
  if (
    !isPointBlockedByFixture(state.fixtures, nextX, tryZ.z, PLAYER_RADIUS, pFloor) &&
    (isSidewalkBypass(nextX, tryZ.z) ||
      !isPointBlockedByInteriorWall(state.topology, nextX, tryZ.z, PLAYER_RADIUS, pFloor))
  ) {
    nextZ = tryZ.z;
  }

  const movedDist = Math.hypot(nextX - state.player.x, nextZ - state.player.z);
  let nextState: StoreState = {
    ...state,
    player: {
      ...state.player,
      x: nextX,
      z: nextZ,
      facingY,
      walkPhase: movedDist > 0.001 ? state.player.walkPhase + movedDist * 5.2 : 0,
    },
  };

  const activeTask = nextState.player.activeTask;
  if (activeTask) {
    const target = nextState.fixtures.find((f) => f.id === activeTask.fixtureId);
    if (target) {
      const center = getFixtureCenter(target);
      const dist = Math.hypot(center.x - nextX, center.z - nextZ);
      if (dist > PLAYER_RESTOCK_CANCEL_REACH) {
        nextState = cancelPlayerActiveTask(nextState);
      }
    }
  }

  return nextState;
}

export function switchActiveFloor(
  state: StoreState,
  targetFloor: number,
  options: { movePlayerToFloor?: boolean } = {}
): StoreState {
  const unlocked = state.topology.unlockedFloors ?? 1;
  const clampedFloor = Math.max(0, Math.min(unlocked - 1, Math.floor(targetFloor)));
  if (!options.movePlayerToFloor) {
    if (state.activeFloor === clampedFloor) return state;
    return { ...state, activeFloor: clampedFloor };
  }

  const cleaned = cancelPlayerActiveTask(state);
  const safeTile = findNearestValidTile(
    cleaned.topology,
    cleaned.fixtures,
    cleaned.player.x,
    cleaned.player.z,
    undefined,
    clampedFloor
  );

  return {
    ...cleaned,
    activeFloor: clampedFloor,
    player: {
      ...cleaned.player,
      x: safeTile.x + 0.5,
      z: safeTile.z + 0.5,
      floor: clampedFloor,
      walkPhase: 0,
      activeTask: null,
    },
  };
}

export function getNearbyFixture(
  state: StoreState,
  maxDistance = PLAYER_RESTOCK_START_REACH
): PlacedFixture | null {
  const pFloor = state.player.floor ?? 0;
  let best: PlacedFixture | null = null;
  let bestDist = maxDistance;
  for (const f of state.fixtures) {
    if (f.type === 'plant') continue;
    const fFloor = f.floor ?? 0;
    const reachableOnFloor = fFloor === pFloor || (f.type === 'stairs' && fFloor + 1 === pFloor);
    if (!reachableOnFloor) continue;
    const center = getFixtureCenter(f);
    const d = Math.hypot(center.x - state.player.x, center.z - state.player.z);
    if (d < bestDist) {
      bestDist = d;
      best = f;
    }
  }
  return best;
}

export function cancelPlayerActiveTask(state: StoreState): StoreState {
  const task = state.player.activeTask;
  if (!task) return state;

  const nextFixtures = state.fixtures.map((f) => ({
    ...f,
    slots: f.slots.map((s) => ({ ...s })),
    storageBins: { ...f.storageBins },
    reservedOutBySku: { ...f.reservedOutBySku },
  }));

  if (task.kind === 'restock' && task.skuId && task.units) {
    if (task.sourceRackId) {
      const rack = nextFixtures.find((f) => f.id === task.sourceRackId);
      if (rack) {
        rack.reservedOutBySku[task.skuId] = Math.max(
          0,
          (rack.reservedOutBySku[task.skuId] ?? 0) - task.units
        );
      }
    }
    const disp = nextFixtures.find((f) => f.id === task.fixtureId);
    const slot = disp?.slots.find((s) => s.skuId === task.skuId);
    if (slot) {
      slot.incomingStockerQty = Math.max(0, slot.incomingStockerQty - task.units);
    }
  }

  let nextCustomers = state.customers;
  if (task.kind === 'checkout' && task.customerId) {
    nextCustomers = state.customers.map((c) =>
      c.id === task.customerId && c.state === 'checking_out'
        ? { ...c, state: 'queuing' as const }
        : c
    );
  }

  return {
    ...state,
    fixtures: nextFixtures,
    customers: nextCustomers,
    player: {
      ...state.player,
      activeTask: null,
    },
  };
}

export function startPlayerRestock(
  state: StoreState,
  fixtureId: string,
  preferredSkuId?: ProductId,
  options: { bypassReachCheck?: boolean } = {}
): { state: StoreState; ok: boolean; units?: number; error?: string } {
  if (state.player.activeTask) {
    return { state, ok: false, error: 'Finish or cancel your current task first.' };
  }

  const fixture = state.fixtures.find((f) => f.id === fixtureId);
  if (!fixture) return { state, ok: false, error: 'Fixture not found' };
  const def = FIXTURES[fixture.type];
  if (!def.isDisplay) return { state, ok: false, error: 'Not a display fixture' };

  if (!options.bypassReachCheck) {
    if ((fixture.floor ?? 0) !== (state.player.floor ?? 0)) {
      return { state, ok: false, error: 'Move to the same floor to restock this display.' };
    }
    const center = getFixtureCenter(fixture);
    const dist = Math.hypot(center.x - state.player.x, center.z - state.player.z);
    if (dist > PLAYER_RESTOCK_START_REACH) {
      return { state, ok: false, error: 'Walk closer to this display to restock it.' };
    }
  }

  if (fixture.slots.length === 0) {
    return { state, ok: false, error: 'Assign a product SKU to this display first.' };
  }

  const slotCap = def.slotCapacity || 10;
  const candidateSlots = preferredSkuId
    ? fixture.slots.filter((s) => s.skuId === preferredSkuId)
    : [...fixture.slots].sort((a, b) => a.qty - b.qty);

  let chosenSku: ProductId | null = null;
  let chosenRackId: string | null = null;

  for (const slot of candidateSlots) {
    if (slot.qty >= slotCap) continue;
    const racks = getCompatibleRacksForSku(state.fixtures, slot.skuId);
    for (const rack of racks) {
      const avail = (rack.storageBins[slot.skuId] ?? 0) - (rack.reservedOutBySku[slot.skuId] ?? 0);
      if (avail > 0) {
        chosenSku = slot.skuId;
        chosenRackId = rack.id;
        break;
      }
    }
    if (chosenSku) break;
  }

  if (!chosenSku || !chosenRackId) {
    const isTargetFull = preferredSkuId
      ? (fixture.slots.find((s) => s.skuId === preferredSkuId)?.qty ?? 0) >= slotCap
      : fixture.slots.every((s) => s.qty >= slotCap);
    if (isTargetFull) {
      return {
        state,
        ok: false,
        error: `Display spot is already full (${slotCap}/${slotCap}).`,
      };
    }
    const skuName = preferredSkuId ? PRODUCTS[preferredSkuId]?.shortName : 'assigned items';
    return {
      state,
      ok: false,
      error: `No ${skuName} available in backroom storage. Order stock in Store mode.`,
    };
  }

  const nextFixtures = state.fixtures.map((f) => {
    if (f.id === chosenRackId) {
      return {
        ...f,
        reservedOutBySku: {
          ...f.reservedOutBySku,
          [chosenSku!]: (f.reservedOutBySku[chosenSku!] ?? 0) + 1,
        },
      };
    }
    if (f.id === fixtureId) {
      return {
        ...f,
        slots: f.slots.map((s) =>
          s.skuId === chosenSku
            ? { ...s, incomingStockerQty: s.incomingStockerQty + 1 }
            : s
        ),
      };
    }
    return f;
  });

  const task: PlayerTimedTask = {
    id: `ptask-${state.nextEntitySeq}`,
    kind: 'restock',
    fixtureId,
    skuId: chosenSku,
    sourceRackId: chosenRackId,
    units: 1,
    elapsedMinutes: 0,
    totalMinutes: 9999,
    stepElapsedSec: 0,
    unitsStockedSoFar: 0,
  };

  return {
    ok: true,
    units: 1,
    state: {
      ...state,
      fixtures: nextFixtures,
      player: {
        ...state.player,
        activeTask: task,
      },
      nextEntitySeq: state.nextEntitySeq + 1,
    },
  };
}

export function startPlayerCheckout(
  state: StoreState,
  checkoutFixtureId?: string,
  options: { bypassReachCheck?: boolean } = {}
): { state: StoreState; ok: boolean; error?: string } {
  if (state.player.activeTask) {
    return { state, ok: false, error: 'Already completing a task.' };
  }

  const waiting = state.customers.find(
    (c) =>
      c.state === 'queuing' &&
      c.basket.length > 0 &&
      (!checkoutFixtureId || c.checkoutFixtureId === checkoutFixtureId)
  );
  if (!waiting || !waiting.checkoutFixtureId) {
    return { state, ok: false, error: 'No customer waiting at checkout.' };
  }

  const lane = state.fixtures.find((f) => f.id === waiting.checkoutFixtureId);
  if (!lane) return { state, ok: false, error: 'Checkout lane not found.' };
  if (FIXTURES[lane.type].isSelfCheckout) {
    return { state, ok: false, error: 'Self-Checkout kiosks run automatically.' };
  }

  const busyCashier = state.employees.find(
    (e) => e.targetFixtureId === lane.id && e.state === 'working' && e.targetCustomerId !== null
  );
  if (busyCashier) {
    return { state, ok: false, error: `${busyCashier.name} is already ringing up this lane.` };
  }

  if (!options.bypassReachCheck) {
    if ((lane.floor ?? 0) !== (state.player.floor ?? 0)) {
      return { state, ok: false, error: 'Move to the same floor to operate this checkout.' };
    }
    const center = getFixtureCenter(lane);
    const dist = Math.hypot(center.x - state.player.x, center.z - state.player.z);
    if (dist > PLAYER_RESTOCK_START_REACH + 0.5) {
      return { state, ok: false, error: 'Walk closer to the checkout lane to ring up.' };
    }
  }

  const totalItems = waiting.basket.reduce((s, item) => s + item.qty, 0);
  const task: PlayerTimedTask = {
    id: `ptask-${state.nextEntitySeq}`,
    kind: 'checkout',
    fixtureId: lane.id,
    customerId: waiting.id,
    elapsedMinutes: 0,
    totalMinutes: 4 + totalItems,
  };

  return {
    ok: true,
    state: {
      ...state,
      customers: state.customers.map((c) =>
        c.id === waiting.id ? { ...c, state: 'checking_out' as const } : c
      ),
      player: {
        ...state.player,
        activeTask: task,
      },
      nextEntitySeq: state.nextEntitySeq + 1,
    },
  };
}

export function setProductPriceCents(
  state: StoreState,
  skuId: ProductId,
  priceCents: number
): StoreState {
  const def = PRODUCTS[skuId];
  if (!def) return state;
  const clamped = clampPriceCents(priceCents, def.minPriceCents, def.maxPriceCents);
  return {
    ...state,
    pricesBySkuCents: {
      ...state.pricesBySkuCents,
      [skuId]: clamped,
    },
  };
}

export function stepProductPriceNickel(
  state: StoreState,
  skuId: ProductId,
  direction: 1 | -1
): StoreState {
  const def = PRODUCTS[skuId];
  if (!def) return state;
  const curr = state.pricesBySkuCents[skuId] ?? def.defaultRetailPriceCents;
  const next = direction > 0 ? nextNickelUp(curr) : prevNickelDown(curr);
  return setProductPriceCents(state, skuId, next);
}

export function resetProductPrice(state: StoreState, skuId: ProductId): StoreState {
  const def = PRODUCTS[skuId];
  if (!def) return state;
  return setProductPriceCents(state, skuId, def.defaultRetailPriceCents);
}

export function hireEmployee(
  state: StoreState,
  initialTask: EmployeeTask = 'idle'
): { state: StoreState; ok: boolean; employeeId?: string; error?: string } {
  const tier = STORE_TIERS[state.storeLevel];
  if (state.employees.length >= tier.maxEmployees) {
    return {
      state,
      ok: false,
      error: `Staff cap reached (${tier.maxEmployees}). Upgrade Store Tier in Operations to hire more.`,
    };
  }
  if (state.cashCents < EMPLOYEE_HIRE_COST_CENTS) {
    return {
      state,
      ok: false,
      error: `Need ${formatMoney(EMPLOYEE_HIRE_COST_CENTS)} hiring fee.`,
    };
  }

  const usedNames = new Set(state.employees.map((e) => e.name));
  const name =
    EMPLOYEE_ROSTER_NAMES.find((n) => !usedNames.has(n)) ?? `Associate #${state.nextEntitySeq}`;
  const id = `emp-${state.nextEntitySeq}`;
  const shirtHex = EMPLOYEE_SHIRTS[state.employees.length % EMPLOYEE_SHIRTS.length];

  const ent = getEntranceDoorInfo(state.topology);
  const spawnBaseX = ent.leftX - 2 + (state.employees.length % 3) * 0.9;
  const spawnBaseZ = ent.z - 2;
  const safeTile = findNearestValidTile(
    state.topology,
    state.fixtures,
    spawnBaseX,
    spawnBaseZ,
    'retail',
    0
  );

  const employee: Employee = {
    id,
    name,
    assignedTask: initialTask,
    resolvedTask: initialTask === 'auto' ? 'idle' : initialTask,
    dailyWageCents: EMPLOYEE_DAILY_WAGE_CENTS,
    shirtHex,
    x: safeTile.x + 0.5,
    z: safeTile.z + 0.5,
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

  return {
    ok: true,
    employeeId: id,
    state: {
      ...state,
      cashCents: state.cashCents - EMPLOYEE_HIRE_COST_CENTS,
      employees: [...state.employees, employee],
      nextEntitySeq: state.nextEntitySeq + 1,
    },
  };
}

export function assignEmployeeTask(
  state: StoreState,
  employeeId: string,
  task: EmployeeTask
): StoreState {
  const target = state.employees.find((e) => e.id === employeeId);
  if (!target || target.assignedTask === task) return state;

  const nextFixtures = state.fixtures.map((f) => ({
    ...f,
    slots: f.slots.map((s) => ({ ...s })),
    storageBins: { ...f.storageBins },
    reservedOutBySku: { ...f.reservedOutBySku },
  }));
  const nextReceiving = { ...state.receivingBuffer };
  const nextCustomers = state.customers.map((c) => ({ ...c, basket: [...c.basket] }));

  const nextEmployees = state.employees.map((e) => {
    if (e.id !== employeeId) return e;
    const cloned = { ...e, path: [...e.path] };
    if (cloned.targetCustomerId) {
      const cust = nextCustomers.find((c) => c.id === cloned.targetCustomerId);
      if (cust && cust.state === 'checking_out') cust.state = 'queuing';
    }
    releaseEmployeeReservationsAndCargo(cloned, nextFixtures, nextReceiving);
    cloned.assignedTask = task;
    cloned.resolvedTask = task === 'auto' ? 'idle' : task;
    cloned.blockedTopologyVersion = null;
    return cloned;
  });

  return {
    ...state,
    fixtures: nextFixtures,
    receivingBuffer: nextReceiving,
    customers: nextCustomers,
    employees: nextEmployees,
  };
}

export function fireEmployee(state: StoreState, employeeId: string): StoreState {
  const target = state.employees.find((e) => e.id === employeeId);
  if (!target) return state;

  const nextFixtures = state.fixtures.map((f) => ({
    ...f,
    slots: f.slots.map((s) => ({ ...s })),
    storageBins: { ...f.storageBins },
    reservedOutBySku: { ...f.reservedOutBySku },
  }));
  const nextReceiving = { ...state.receivingBuffer };
  const nextCustomers = state.customers.map((c) => ({ ...c, basket: [...c.basket] }));

  const cloned = { ...target, path: [...target.path] };
  if (cloned.targetCustomerId) {
    const cust = nextCustomers.find((c) => c.id === cloned.targetCustomerId);
    if (cust && cust.state === 'checking_out') cust.state = 'queuing';
  }
  releaseEmployeeReservationsAndCargo(cloned, nextFixtures, nextReceiving);

  return {
    ...state,
    fixtures: nextFixtures,
    receivingBuffer: nextReceiving,
    customers: nextCustomers,
    employees: state.employees.filter((e) => e.id !== employeeId),
  };
}

/**
 * Operational Store Tier upgrade (staff cap, customer cap, spawn tempo).
 * Decoupled from physical chunk land expansion (B333).
 */
export function expandStore(state: StoreState): { state: StoreState; ok: boolean; error?: string } {
  if (state.storeLevel >= 3) {
    return { state, ok: false, error: 'Store tier is already at maximum (Flagship Emporium).' };
  }
  const nextLevel = (state.storeLevel + 1) as 2 | 3;
  const nextTier = STORE_TIERS[nextLevel];
  if (state.cashCents < nextTier.upgradeCostCents) {
    return {
      state,
      ok: false,
      error: `Need ${formatMoney(nextTier.upgradeCostCents)} to upgrade to ${nextTier.name}.`,
    };
  }

  return {
    ok: true,
    state: {
      ...state,
      storeLevel: nextLevel,
      cashCents: state.cashCents - nextTier.upgradeCostCents,
      todayBuildSpentCents: state.todayBuildSpentCents + nextTier.upgradeCostCents,
    },
  };
}

/**
 * B333: Purchase an orthogonally adjacent 5x5 land chunk within the 10x10 chunk world.
 */
export function purchaseLandChunk(
  state: StoreState,
  cx: number,
  cz: number
): { state: StoreState; ok: boolean; error?: string } {
  const key = chunkKey(cx, cz);
  const buyable = getAdjacentBuyableChunks(state.topology);
  if (!buyable.some((b) => b.key === key)) {
    return {
      state,
      ok: false,
      error: 'Select an adjacent unowned 5×5 plot next to your store.',
    };
  }

  const price = computeNextChunkCostCents(state.topology.ownedChunks.length);
  if (state.cashCents < price) {
    return {
      state,
      ok: false,
      error: `Need ${formatMoney(price)} to acquire this 5×5 plot.`,
    };
  }

  const nextTopology = addChunkToTopology(state.topology, cx, cz);

  return {
    ok: true,
    state: {
      ...state,
      cashCents: state.cashCents - price,
      todayBuildSpentCents: state.todayBuildSpentCents + price,
      gridWidth: nextTopology.gridWidth,
      gridDepth: nextTopology.gridDepth,
      topology: nextTopology,
    },
  };
}

/**
 * B025: Unlock the next upper floor (2F then 3F), sharing the ground chunk footprint.
 */
export function unlockStoreFloor(
  state: StoreState
): { state: StoreState; ok: boolean; floor?: number; error?: string } {
  const currFloors = state.topology.unlockedFloors ?? 1;
  if (currFloors >= MAX_UNLOCKED_FLOORS) {
    return { state, ok: false, error: 'All 3 floors are already unlocked.' };
  }
  const nextCount = (currFloors + 1) as 2 | 3;
  const cost = FLOOR_UNLOCK_COSTS_CENTS[nextCount];
  if (state.cashCents < cost) {
    return {
      state,
      ok: false,
      error: `Need ${formatMoney(cost)} to build Floor ${nextCount}F.`,
    };
  }

  const nextTopology = addFloorToTopology(state.topology, nextCount);
  return {
    ok: true,
    floor: nextCount - 1,
    state: {
      ...state,
      cashCents: state.cashCents - cost,
      todayBuildSpentCents: state.todayBuildSpentCents + cost,
      topology: nextTopology,
    },
  };
}

/**
 * B338: Purchase an Operating Hours extension (+1h open window, up to +6h -> 06:00–24:00).
 */
export function upgradeOperatingHours(
  state: StoreState
): { state: StoreState; ok: boolean; error?: string } {
  const curr = state.operatingHourUpgrades ?? 0;
  if (curr >= MAX_OPERATING_HOUR_UPGRADES) {
    return { state, ok: false, error: 'Store is already operating at maximum 18-hour schedule.' };
  }
  const cost = OPERATING_HOUR_UPGRADE_COSTS_CENTS[curr];
  if (state.cashCents < cost) {
    return {
      state,
      ok: false,
      error: `Need ${formatMoney(cost)} to extend store hours.`,
    };
  }
  return {
    ok: true,
    state: {
      ...state,
      cashCents: state.cashCents - cost,
      todayBuildSpentCents: state.todayBuildSpentCents + cost,
      operatingHourUpgrades: curr + 1,
    },
  };
}

/**
 * B336: Unlock a progressive Product Range pack with cash.
 */
export function unlockProductPack(
  state: StoreState,
  packId: ProductUnlockPackId
): { state: StoreState; ok: boolean; error?: string } {
  const pack = PRODUCT_UNLOCK_PACKS.find((p) => p.id === packId);
  if (!pack) return { state, ok: false, error: 'Product pack not found.' };

  const current = new Set(state.unlockedCategoryIds ?? STARTER_UNLOCKED_CATEGORIES);
  const missing = pack.categoryIds.filter((id) => !current.has(id));
  if (missing.length === 0) {
    return { state, ok: false, error: `${pack.name} is already unlocked.` };
  }
  if (state.cashCents < pack.costCents) {
    return {
      state,
      ok: false,
      error: `Need ${formatMoney(pack.costCents)} to unlock ${pack.name}.`,
    };
  }

  const nextUnlocked = Array.from(new Set([...current, ...pack.categoryIds]));
  return {
    ok: true,
    state: {
      ...state,
      cashCents: state.cashCents - pack.costCents,
      todayBuildSpentCents: state.todayBuildSpentCents + pack.costCents,
      unlockedCategoryIds: nextUnlocked,
    },
  };
}

/**
 * B013: Launch a timed marketing campaign active across open store hours.
 */
export function startMarketingCampaign(
  state: StoreState,
  campaignId: MarketingCampaignId
): { state: StoreState; ok: boolean; error?: string } {
  const def = MARKETING_CAMPAIGNS[campaignId];
  if (!def) return { state, ok: false, error: 'Campaign not found.' };
  if (state.activeCampaign) {
    return {
      state,
      ok: false,
      error: `${state.activeCampaign.name} is already running.`,
    };
  }
  if (state.cashCents < def.costCents) {
    return {
      state,
      ok: false,
      error: `Need ${formatMoney(def.costCents)} to launch ${def.name}.`,
    };
  }

  const sched = getOperatingSchedule(state.operatingHourUpgrades ?? 0);
  const totalOpenMinutes = def.durationDays * sched.openHours * 60;

  return {
    ok: true,
    state: {
      ...state,
      cashCents: state.cashCents - def.costCents,
      todayBuildSpentCents: state.todayBuildSpentCents + def.costCents,
      activeCampaign: {
        id: def.id,
        name: def.name,
        startedDay: state.day,
        remainingOpenMinutes: totalOpenMinutes,
        totalOpenMinutes,
        trafficMultiplier: def.trafficMultiplier,
      },
    },
  };
}

/**
 * B008: Clean store floors back to 100%.
 */
export function cleanStoreFloor(state: StoreState): StoreState {
  if ((state.cleanliness ?? 100) >= 100) return state;
  return {
    ...state,
    cleanliness: 100,
  };
}

export function canClaimRecoveryGrant(state: StoreState): boolean {
  return (
    state.cashCents < RECOVERY_GRANT_THRESHOLD_CENTS &&
    !state.recoveryGrantUsedToday &&
    getRefundableInTransitCents(state) === 0
  );
}

export function claimRecoveryGrant(state: StoreState): { state: StoreState; ok: boolean } {
  if (!canClaimRecoveryGrant(state)) return { state, ok: false };
  return {
    ok: true,
    state: {
      ...state,
      cashCents: Math.max(0, state.cashCents) + RECOVERY_GRANT_AMOUNT_CENTS,
      todayRecoveryGrantCents: state.todayRecoveryGrantCents + RECOVERY_GRANT_AMOUNT_CENTS,
      grantsClaimed: state.grantsClaimed + 1,
      recoveryGrantUsedToday: true,
    },
  };
}

/**
 * Compatibility helper retained for clean day-reset calls; continuous 24h gameplay rolls over at midnight automatically.
 */
export function startNextDay(state: StoreState): StoreState {
  const cleaned = cancelPlayerActiveTask(state);
  const sched = getOperatingSchedule(cleaned.operatingHourUpgrades ?? 0);
  const ent = getEntranceDoorInfo(cleaned.topology);
  const nextEmployees = cleaned.employees.map((e, idx) => ({
    ...e,
    x: ent.leftX - 1.5 + (idx % 3) * 0.9,
    z: ent.z - 2,
    floor: 0,
    path: [],
    state: 'standing' as const,
    targetCustomerId: null,
    workElapsedMinutes: 0,
    workDurationMinutes: 0,
    blockedTopologyVersion: null,
  }));

  return {
    ...cleaned,
    day: cleaned.day + 1,
    minuteOfDay: sched.openMinute,
    recoveryGrantUsedToday: false,
    todayRevenueCents: 0,
    todayCogsCents: 0,
    todayWholesaleSpentCents: 0,
    todayBuildSpentCents: 0,
    todayRefundsReceivedCents: 0,
    todayRecoveryGrantCents: 0,
    todayCustomersServed: 0,
    todayCustomersAbandoned: 0,
    todayItemsSold: 0,
    todayStockoutMisses: 0,
    pendingDayReport: null,
    customers: [],
    employees: nextEmployees,
    player: {
      ...cleaned.player,
      x: ent.leftX + 0.8,
      z: ent.z - 2.6,
      floor: 0,
      facingY: Math.PI,
      walkPhase: 0,
      activeTask: null,
    },
    spawnCooldownMinutes: 4.0,
  };
}

/**
 * B338: Fast-forward seamlessly through closed hours using fixed simulation steps until store opens.
 */
export function quickForwardToOpening(state: StoreState): { state: StoreState; events: SimEvent[] } {
  const upgrades = state.operatingHourUpgrades ?? 0;
  if (isStoreOpenAtMinute(state.minuteOfDay, upgrades)) {
    return { state, events: [] };
  }

  let curr = state;
  const collectedEvents: SimEvent[] = [];
  const maxSteps = 5000; // Covers up to ~29 in-game hours at 1x/2x
  const fixedDt = FIXED_SIM_STEP_SEC;

  for (let i = 0; i < maxSteps; i++) {
    if (isStoreOpenAtMinute(curr.minuteOfDay, upgrades)) break;
    const step = stepSimulationFixed({ ...curr, speed: 2 }, fixedDt);
    curr = step.state;
    if (step.events.length > 0) {
      collectedEvents.push(...step.events);
    }
  }

  return {
    state: { ...curr, speed: state.speed },
    events: collectedEvents.slice(-8),
  };
}

/**
 * Single fixed-step simulation tick (`FIXED_SIM_STEP_SEC` = 0.1s before 1x/2x scaling).
 */
export function stepSimulationFixed(
  prevState: StoreState,
  fixedStepSec = FIXED_SIM_STEP_SEC
): { state: StoreState; events: SimEvent[] } {
  const dt = fixedStepSec * prevState.speed;
  const deltaMinutes = dt * IN_GAME_MINUTES_PER_SIM_SEC;
  if (dt <= 0) return { state: prevState, events: [] };

  const rng = new SeededRng(prevState.rngState);
  const nextSeqRef = { seq: prevState.nextEntitySeq };
  const events: SimEvent[] = [];

  const upgrades = prevState.operatingHourUpgrades ?? 0;
  const wasOpen = isStoreOpenAtMinute(prevState.minuteOfDay, upgrades);

  let cashCents = prevState.cashCents;
  let totalRevenueCents = prevState.totalRevenueCents;
  let totalCustomersServed = prevState.totalCustomersServed;
  let totalItemsSold = prevState.totalItemsSold;
  let todayRevenueCents = prevState.todayRevenueCents;
  let todayCogsCents = prevState.todayCogsCents;
  let todayWholesaleSpentCents = prevState.todayWholesaleSpentCents;
  let todayBuildSpentCents = prevState.todayBuildSpentCents;
  let todayRefundsReceivedCents = prevState.todayRefundsReceivedCents;
  let todayCustomersServed = prevState.todayCustomersServed;
  let todayCustomersAbandoned = prevState.todayCustomersAbandoned;
  let todayItemsSold = prevState.todayItemsSold;
  let todayStockoutMisses = prevState.todayStockoutMisses;
  let storeRating = prevState.storeRating;
  let cleanliness = prevState.cleanliness ?? 100;
  let reviews = [...(prevState.reviews ?? [])];

  // 1. Advance supplier orders (runs continuously across open and closed hours)
  const orderStep = stepSupplierOrders(prevState, deltaMinutes, nextSeqRef);
  events.push(...orderStep.events);

  const fixtures = orderStep.fixtures.map((f) => ({
    ...f,
    slots: f.slots.map((s) => ({ ...s })),
    storageBins: { ...f.storageBins },
    reservedOutBySku: { ...f.reservedOutBySku },
  }));
  const receivingBuffer = { ...orderStep.receivingBuffer };
  const orders = orderStep.orders;
  const employees = prevState.employees.map((e) => ({ ...e, path: [...e.path] }));
  const customers = prevState.customers.map((c) => ({
    ...c,
    path: [...c.path],
    shoppingList: c.shoppingList.map((i) => ({ ...i })),
    basket: c.basket.map((b) => ({ ...b })),
  }));
  let player = {
    ...prevState.player,
    activeTask: prevState.player.activeTask ? { ...prevState.player.activeTask } : null,
  };

  // 2. Advance active Player timed task (continuous restock or manual checkout)
  if (player.activeTask) {
    if (player.activeTask.kind === 'restock') {
      const task = player.activeTask;
      const disp = fixtures.find((f) => f.id === task.fixtureId);
      if (!disp) {
        player.activeTask = null;
      } else {
        const center = getFixtureCenter(disp);
        const dist = Math.hypot(center.x - player.x, center.z - player.z);
        if (dist > PLAYER_RESTOCK_CANCEL_REACH) {
          player.activeTask = null;
        } else {
          const skuId = task.skuId;
          const def = FIXTURES[disp.type];
          const slotCap = def.slotCapacity || 10;
          const slot = skuId ? disp.slots.find((s) => s.skuId === skuId) : disp.slots[0];
          if (!slot || slot.qty >= slotCap) {
            if (task.sourceRackId && task.skuId) {
              const r = fixtures.find((f) => f.id === task.sourceRackId);
              if (r) {
                r.reservedOutBySku[task.skuId] = Math.max(0, (r.reservedOutBySku[task.skuId] ?? 0) - 1);
              }
            }
            if (slot) {
              slot.incomingStockerQty = Math.max(0, slot.incomingStockerQty - 1);
            }
            player.activeTask = null;
          } else {
            task.stepElapsedSec = (task.stepElapsedSec ?? 0) + dt;
            while (task.stepElapsedSec >= 0.5) {
              task.stepElapsedSec -= 0.5;

              if (task.sourceRackId) {
                const r = fixtures.find((f) => f.id === task.sourceRackId);
                if (r) {
                  r.reservedOutBySku[slot.skuId] = Math.max(0, (r.reservedOutBySku[slot.skuId] ?? 0) - 1);
                }
              }
              slot.incomingStockerQty = Math.max(0, slot.incomingStockerQty - 1);

              if (slot.qty >= slotCap) {
                player.activeTask = null;
                break;
              }
              const rack = (task.sourceRackId ? fixtures.find((r) => r.id === task.sourceRackId && (r.storageBins[slot.skuId] ?? 0) > 0) : null)
                ?? getCompatibleRacksForSku(fixtures, slot.skuId).find(
                  (r) => (r.storageBins[slot.skuId] ?? 0) > 0
                );
              if (!rack) {
                player.activeTask = null;
                break;
              }
              rack.storageBins[slot.skuId] = (rack.storageBins[slot.skuId] ?? 0) - 1;
              if (rack.storageBins[slot.skuId] <= 0) delete rack.storageBins[slot.skuId];
              slot.qty += 1;
              task.unitsStockedSoFar = (task.unitsStockedSoFar ?? 0) + 1;
              events.push({
                id: nextSeqRef.seq++,
                type: 'restock',
                x: center.x,
                z: center.z,
                floor: disp.floor ?? 0,
                label: `+1 ${PRODUCTS[slot.skuId]?.shortName ?? 'item'}`,
              });
              if (slot.qty >= slotCap) {
                player.activeTask = null;
                break;
              }

              const nextRack = getCompatibleRacksForSku(fixtures, slot.skuId).find(
                (r) => ((r.storageBins[slot.skuId] ?? 0) - (r.reservedOutBySku[slot.skuId] ?? 0)) > 0
              );
              if (!nextRack) {
                player.activeTask = null;
                break;
              }
              task.sourceRackId = nextRack.id;
              nextRack.reservedOutBySku[slot.skuId] = (nextRack.reservedOutBySku[slot.skuId] ?? 0) + 1;
              slot.incomingStockerQty += 1;
            }
          }
        }
      }
    } else if (player.activeTask.kind === 'checkout' && player.activeTask.customerId) {
      player.activeTask.elapsedMinutes += deltaMinutes;
      if (player.activeTask.elapsedMinutes >= player.activeTask.totalMinutes) {
        const task = player.activeTask;
        const cust = customers.find((c) => c.id === task.customerId);
        const lane = fixtures.find((f) => f.id === task.fixtureId);
        if (cust && cust.basket.length > 0) {
          let rev = 0;
          let cogs = 0;
          let items = 0;
          for (const b of cust.basket) {
            rev += b.unitPriceCents * b.qty;
            cogs += b.unitWholesaleCents * b.qty;
            items += b.qty;
          }
          cashCents += rev;
          totalRevenueCents += rev;
          totalCustomersServed += 1;
          totalItemsSold += items;
          todayRevenueCents += rev;
          todayCogsCents += cogs;
          todayCustomersServed += 1;
          todayItemsSold += items;
          storeRating = Number(Math.min(5.0, storeRating + 0.03).toFixed(2));
          cleanliness = Math.max(0, cleanliness - CLEANLINESS_DECAY_PER_SALE);
          if (rng.next() < 0.6) {
            reviews.unshift(
              createCustomerReview(cust, 'sale_player', prevState, rng, nextSeqRef)
            );
          }
          cust.basket = [];
          cust.satisfied = true;
          cust.checkoutFixtureId = null;
          cust.state = 'leaving';
          cust.path = buildCustomerExitPath(prevState, fixtures, cust);
          const center = lane ? getFixtureCenter(lane) : { x: player.x, z: player.z };
          events.push({
            id: nextSeqRef.seq++,
            type: 'sale',
            x: center.x,
            z: center.z,
            floor: lane?.floor ?? 0,
            amountCents: rev,
            label: `+${formatMoney(rev)}`,
          });
        }
        player = { ...player, activeTask: null };
      }
    }
  }

  // 3. Advance continuous 24h store clock
  let minuteOfDay = prevState.minuteOfDay + deltaMinutes;
  let day = prevState.day;

  // Tick marketing campaign only while open
  let activeCampaign = prevState.activeCampaign ? { ...prevState.activeCampaign } : null;
  if (activeCampaign && wasOpen) {
    activeCampaign.remainingOpenMinutes = Math.max(
      0,
      activeCampaign.remainingOpenMinutes - deltaMinutes
    );
    if (activeCampaign.remainingOpenMinutes <= 0) {
      activeCampaign = null;
    }
  }

  // 4. Spawn shoppers deterministically during open last-entry window
  let spawnCooldownMinutes = prevState.spawnCooldownMinutes - deltaMinutes;
  if (spawnCooldownMinutes <= 0) {
    spawnCooldownMinutes = spawnCustomerIfReady(
      { ...prevState, minuteOfDay: minuteOfDay % MINUTES_PER_DAY, activeCampaign, cleanliness },
      fixtures,
      customers,
      rng,
      nextSeqRef,
      events
    );
  }

  // 5. Update Employees
  const empStep = stepEmployees(
    { ...prevState, minuteOfDay: minuteOfDay % MINUTES_PER_DAY, player, cleanliness },
    fixtures,
    employees,
    customers,
    receivingBuffer,
    dt,
    deltaMinutes,
    rng,
    nextSeqRef,
    events
  );
  cashCents += empStep.revenueAddedCents;
  totalRevenueCents += empStep.revenueAddedCents;
  totalCustomersServed += empStep.customersServedAdded;
  totalItemsSold += empStep.itemsSoldAdded;
  todayRevenueCents += empStep.revenueAddedCents;
  todayCogsCents += empStep.cogsAddedCents;
  todayCustomersServed += empStep.customersServedAdded;
  todayItemsSold += empStep.itemsSoldAdded;
  storeRating = Number(Math.max(1.0, Math.min(5.0, storeRating + empStep.ratingDelta)).toFixed(2));
  cleanliness = Math.max(0, Math.min(100, cleanliness + empStep.cleanlinessDelta));
  if (empStep.newReviews.length > 0) {
    reviews = [...empStep.newReviews, ...reviews];
  }

  // 6. Update Customers (includes autonomous self_checkout ring-ups)
  const custStep = stepCustomers(
    { ...prevState, minuteOfDay: minuteOfDay % MINUTES_PER_DAY, cleanliness },
    fixtures,
    customers,
    receivingBuffer,
    dt,
    deltaMinutes,
    rng,
    nextSeqRef,
    events
  );
  cashCents += custStep.revenueAddedCents;
  totalRevenueCents += custStep.revenueAddedCents;
  totalCustomersServed += custStep.customersServedAdded;
  totalItemsSold += custStep.itemsSoldAdded;
  todayRevenueCents += custStep.revenueAddedCents;
  todayCogsCents += custStep.cogsAddedCents;
  todayCustomersServed += custStep.customersServedAdded;
  todayItemsSold += custStep.itemsSoldAdded;
  todayStockoutMisses += custStep.stockoutMissesAdded;
  todayCustomersAbandoned += custStep.abandonedAdded;
  storeRating = Number(Math.max(1.0, Math.min(5.0, storeRating + custStep.ratingDelta)).toFixed(2));
  cleanliness = Math.max(0, Math.min(100, cleanliness + custStep.cleanlinessDelta));
  if (custStep.newReviews.length > 0) {
    reviews = [...custStep.newReviews, ...reviews];
  }
  reviews = reviews.slice(0, MAX_REVIEWS);

  // 7. Continuous Midnight Rollover Settlement (00:00)
  let history = prevState.history;
  let recoveryGrantUsedToday = prevState.recoveryGrantUsedToday;
  let todayRecoveryGrantCents = prevState.todayRecoveryGrantCents;
  let grantsClaimed = prevState.grantsClaimed;
  let weather = prevState.weather ?? 'clear';

  if (minuteOfDay >= MINUTES_PER_DAY) {
    minuteOfDay -= MINUTES_PER_DAY;

    let baseWagesDue = 0;
    let overtimeWagesDue = 0;
    for (const emp of employees) {
      const w = computeEmployeeDailyWageBreakdown(emp.dailyWageCents, upgrades);
      baseWagesDue += w.baseWageCents;
      overtimeWagesDue += w.overtimeWageCents;
    }

    const totalWagesDue = baseWagesDue + overtimeWagesDue;
    const totalRentDue = computeDailyRentTotalCents(prevState);

    const totalPaidWages = Math.min(cashCents, totalWagesDue);
    cashCents -= totalPaidWages;
    const basePaidCents = Math.min(totalPaidWages, baseWagesDue);
    const overtimeWagesPaidCents = totalPaidWages - basePaidCents;

    const rentPaidCents = Math.min(cashCents, totalRentDue);
    cashCents -= rentPaidCents;

    const refundableCents = orders
      .filter((o) => o.status === 'ordered' || o.status === 'processing')
      .reduce((s, o) => s + o.totalCostCents, 0);
    if (
      cashCents < RECOVERY_GRANT_THRESHOLD_CENTS &&
      !recoveryGrantUsedToday &&
      refundableCents === 0
    ) {
      cashCents += RECOVERY_GRANT_AMOUNT_CENTS;
      todayRecoveryGrantCents += RECOVERY_GRANT_AMOUNT_CENTS;
      grantsClaimed += 1;
      recoveryGrantUsedToday = true;
      events.push({
        id: nextSeqRef.seq++,
        type: 'grant',
        amountCents: RECOVERY_GRANT_AMOUNT_CENTS,
        label: `Recovery Grant +${formatMoney(RECOVERY_GRANT_AMOUNT_CENTS)}`,
      });
    }

    const grossProfitCents = todayRevenueCents - todayCogsCents;
    const netProfitCents =
      todayRevenueCents -
      todayWholesaleSpentCents -
      totalPaidWages -
      rentPaidCents +
      todayRefundsReceivedCents +
      todayRecoveryGrantCents;

    const report: DailyReport = {
      day,
      revenueCents: todayRevenueCents,
      cogsCents: todayCogsCents,
      grossProfitCents,
      wholesaleSpentCents: todayWholesaleSpentCents,
      buildSpentCents: todayBuildSpentCents,
      refundsReceivedCents: todayRefundsReceivedCents,
      wagesPaidCents: totalPaidWages,
      overtimeWagesPaidCents,
      rentPaidCents,
      recoveryGrantCents: todayRecoveryGrantCents,
      customersServed: todayCustomersServed,
      customersAbandoned: todayCustomersAbandoned,
      itemsSold: todayItemsSold,
      stockoutMisses: todayStockoutMisses,
      netProfitCents,
      endingCashCents: cashCents,
    };

    history = [report, ...prevState.history].slice(0, 30);
    events.push({
      id: nextSeqRef.seq++,
      type: 'day_end',
      amountCents: netProfitCents,
      label: `Day ${day} Settled (${netProfitCents >= 0 ? '+' : ''}${formatMoney(netProfitCents)})`,
    });

    // Advance to next day seamlessly without clearing store
    day += 1;
    recoveryGrantUsedToday = false;
    todayRevenueCents = 0;
    todayCogsCents = 0;
    todayWholesaleSpentCents = 0;
    todayBuildSpentCents = 0;
    todayRefundsReceivedCents = 0;
    todayRecoveryGrantCents = 0;
    todayCustomersServed = 0;
    todayCustomersAbandoned = 0;
    todayItemsSold = 0;
    todayStockoutMisses = 0;
    weather = WEATHER_LIST[rng.int(0, WEATHER_LIST.length - 1)] ?? 'clear';
  }

  return {
    events,
    state: {
      ...prevState,
      rngState: rng.state,
      cashCents,
      day,
      minuteOfDay,
      storeRating,
      cleanliness: Number(cleanliness.toFixed(1)),
      weather,
      activeCampaign,
      reviews,
      totalRevenueCents,
      totalCustomersServed,
      totalItemsSold,
      grantsClaimed,
      recoveryGrantUsedToday,
      player,
      fixtures,
      receivingBuffer,
      orders,
      employees,
      customers: custStep.activeCustomers,
      todayRevenueCents,
      todayCogsCents,
      todayWholesaleSpentCents,
      todayBuildSpentCents,
      todayRefundsReceivedCents,
      todayRecoveryGrantCents,
      todayCustomersServed,
      todayCustomersAbandoned,
      todayItemsSold,
      todayStockoutMisses,
      history,
      pendingDayReport: null,
      nextEntitySeq: nextSeqRef.seq,
      spawnCooldownMinutes,
    },
  };
}

export function advanceSimulationWithAccumulator(
  state: StoreState,
  rawDtSec: number,
  accumulatorRef: { value: number }
): { state: StoreState; events: SimEvent[]; stepsExecuted: number } {
  const clampedDt = Math.min(Math.max(rawDtSec, 0), MAX_FRAME_DELTA_SEC);
  accumulatorRef.value += clampedDt;
  let curr = state;
  const allEvents: SimEvent[] = [];
  let stepsExecuted = 0;

  while (accumulatorRef.value >= FIXED_SIM_STEP_SEC && stepsExecuted < 3) {
    accumulatorRef.value -= FIXED_SIM_STEP_SEC;
    const res = stepSimulationFixed(curr, FIXED_SIM_STEP_SEC);
    curr = res.state;
    if (res.events.length > 0) allEvents.push(...res.events);
    stepsExecuted++;
  }
  return { state: curr, events: allEvents, stepsExecuted };
}

export function formatClock(minuteOfDay: number): string {
  const total = Math.floor(minuteOfDay) % MINUTES_PER_DAY;
  const h24 = Math.floor(total / 60) % 24;
  const mins = total % 60;
  const suffix = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h12}:${String(mins).padStart(2, '0')} ${suffix}`;
}

export function formatHourMinute24(minuteOfDay: number): string {
  if (minuteOfDay >= MINUTES_PER_DAY) return '24:00';
  const total = Math.floor(minuteOfDay);
  const h = Math.floor(total / 60);
  const m = total % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function computeOperationsAlerts(state: StoreState): OperationsAlert[] {
  const alerts: OperationsAlert[] = [];

  const checkouts = state.fixtures.filter((f) => FIXTURES[f.type].isCheckout);
  if (checkouts.length === 0) {
    alerts.push({
      id: 'no-checkout',
      severity: 'critical',
      title: 'No Checkout Placed',
      detail: 'Place a Checkout Lane or Self-Scan Kiosk in Build Mode so shoppers can pay.',
    });
  }

  const blockedStaff = state.employees.filter((e) => e.state === 'blocked_idle');
  if (blockedStaff.length > 0) {
    alerts.push({
      id: 'blocked-staff',
      severity: 'critical',
      title: 'Staff Cannot Reach Target Room',
      detail: `${blockedStaff.map((e) => e.name).join(', ')} need an unobstructed doorway or stairs.`,
    });
  }

  if ((state.cleanliness ?? 100) < CLEANLINESS_LOW_THRESHOLD) {
    alerts.push({
      id: 'store-dirty',
      severity: 'warning',
      title: 'Store Floors Need Cleaning',
      detail: `Cleanliness is ${Math.round(state.cleanliness ?? 100)}%. Clean the floor in Operations to restore full shopper traffic.`,
    });
  }

  const emptyDisplays = state.fixtures.filter(
    (f) => FIXTURES[f.type].isDisplay && f.slots.length > 0 && getDisplayTotalUnits(f) === 0
  );
  if (emptyDisplays.length > 0) {
    alerts.push({
      id: 'empty-displays',
      severity: 'warning',
      title: `${emptyDisplays.length} Empty Display${emptyDisplays.length > 1 ? 's' : ''}`,
      detail: 'Restock on the Floor or assign a Stocker / Auto associate.',
    });
  }

  const cap = getTotalStorageCapacity(state);
  const used = getTotalStorageUsed(state);
  if (cap > 0 && used / cap >= 0.85) {
    alerts.push({
      id: 'storage-near-full',
      severity: 'warning',
      title: 'Backroom Storage Nearly Full',
      detail: `${used}/${cap} units occupied. Add racks in Build Mode or restock retail displays.`,
    });
  }

  if (state.todayStockoutMisses > 0) {
    alerts.push({
      id: 'stockout-misses',
      severity: 'info',
      title: `${state.todayStockoutMisses} Missed Sale${state.todayStockoutMisses > 1 ? 's' : ''} Today`,
      detail: 'Shoppers found an empty shelf for items on their list.',
    });
  }

  if (canClaimRecoveryGrant(state)) {
    alerts.push({
      id: 'recovery-grant',
      severity: 'warning',
      title: 'Small Business Recovery Grant Available',
      detail: `Cash is below $50.00. Claim +${formatMoney(RECOVERY_GRANT_AMOUNT_CENTS)} anytime.`,
    });
  }

  return alerts;
}
