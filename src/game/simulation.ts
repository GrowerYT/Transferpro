import {
  CLOSING_MINUTE,
  createEmptyBuildInventory,
  EMPLOYEE_DAILY_WAGE_CENTS,
  EMPLOYEE_HIRE_COST_CENTS,
  EMPLOYEE_ROSTER_NAMES,
  FIXED_SIM_STEP_SEC,
  FIXTURES,
  IN_GAME_MINUTES_PER_SIM_SEC,
  MAX_FRAME_DELTA_SEC,
  OPENING_MINUTE,
  PLAYER_RADIUS,
  PLAYER_RESTOCK_CANCEL_REACH,
  PLAYER_RESTOCK_START_REACH,
  PRODUCT_LIST,
  PRODUCTS,
  RECOVERY_GRANT_AMOUNT_CENTS,
  RECOVERY_GRANT_THRESHOLD_CENTS,
  STARTING_CASH_CENTS,
  STOCKER_MAX_CARRY,
  STORE_TIERS,
} from './catalog';
import {
  computePriceAppeal,
  returnCustomerBasketSafely,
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
  getDisplayRemainingCapacity,
  getDisplayTotalUnits,
  getRackAvailableSkuUnits,
  getTotalStorageCapacity,
  getTotalStorageUsed,
} from './inventory';
import { getRefundableInTransitCents, stepSupplierOrders } from './orders';
import {
  createStarterTopology,
  detectRooms,
  expandTopology,
  findGridPath,
  getEntranceCoords,
  getFixtureCenter,
  getFixtureDimensions,
  isPointBlockedByFixture,
  isPointBlockedByInteriorWall,
  resolveActorCollisionEscape,
  syncTileZonesFromRooms,
} from './rooms';
import { clampPriceCents, formatMoney, nextNickelUp, prevNickelDown, SeededRng } from './rng';
import type {
  DailyReport,
  Employee,
  EmployeeTask,
  OperationsAlert,
  PlacedFixture,
  PlayerTimedTask,
  ProductId,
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
  detectRooms,
  getEntranceCoords,
  getFixtureCells,
  getFixtureCenter,
  getFixtureDimensions,
  getFixtureFrontTiles,
  getRoomAtTile,
  getTileZone,
  setRoomZone,
  validateEdgeEdit,
  type EdgeSpec,
} from './rooms';
export { computePriceAppeal } from './customers';
export { relocateInvalidEntitiesAfterBuild } from './employees';

export const SAVE_VERSION = 2;
const EMPLOYEE_SHIRTS = ['#0f766e', '#047857', '#1d4ed8', '#0e7490'];
export const PLAYER_MOVE_SPEED = 4.2;

export function createInitialState(seed = 20261214): StoreState {
  const tier = STORE_TIERS[1];
  const topology = createStarterTopology(tier.gridWidth, tier.gridDepth);

  // Verified Starter 10x10 Layout Geometry (zero blocked doors)
  const fixtures: PlacedFixture[] = [
    {
      id: 'fix-storage-ambient-1',
      type: 'storage',
      gridX: 0,
      gridZ: 0,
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
      gridX: 2,
      gridZ: 0,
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
      gridX: 6,
      gridZ: 2,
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
      gridX: 2,
      gridZ: 3,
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
      gridX: 2,
      gridZ: 6,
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
      gridX: 6,
      gridZ: 7,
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
      gridX: 1,
      gridZ: 8,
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
      gridX: 8,
      gridZ: 8,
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
    gridWidth: tier.gridWidth,
    gridDepth: tier.gridDepth,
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
    topology,
    player: {
      x: 4.8,
      z: 6.4,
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



function clampPlayerBounds(state: StoreState, px: number, pz: number): { x: number; z: number } {
  const doorCenter = Math.floor(state.gridWidth / 2);
  const inDoorwayCorridor = px >= doorCenter - 1.1 && px <= doorCenter + 1.1;
  const maxZ = inDoorwayCorridor ? state.gridDepth + 2.4 : state.gridDepth - PLAYER_RADIUS - 0.08;
  const minX = PLAYER_RADIUS + 0.08;
  const maxX = state.gridWidth - PLAYER_RADIUS - 0.08;
  const minZ = PLAYER_RADIUS + 0.08;
  if (pz > state.gridDepth + 0.15) {
    return {
      x: Math.max(-1.5, Math.min(state.gridWidth + 1.5, px)),
      z: Math.min(state.gridDepth + 2.6, pz),
    };
  }
  return {
    x: Math.max(minX, Math.min(maxX, px)),
    z: Math.max(minZ, Math.min(maxZ, pz)),
  };
}

/**
 * Pure collision-safe player locomotion sliding cleanly along fixtures AND interior walls
 * while walking smoothly through interior doors and the front entrance.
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
    PLAYER_RADIUS
  );

  let nextX = escaped.x;
  let nextZ = escaped.z;

  const tryX = clampPlayerBounds(state, nextX + nx * stepDist, nextZ);
  if (
    !isPointBlockedByFixture(state.fixtures, tryX.x, nextZ, PLAYER_RADIUS) &&
    !isPointBlockedByInteriorWall(state.topology, tryX.x, nextZ, PLAYER_RADIUS)
  ) {
    nextX = tryX.x;
  }

  const tryZ = clampPlayerBounds(state, nextX, nextZ + nz * stepDist);
  if (
    !isPointBlockedByFixture(state.fixtures, nextX, tryZ.z, PLAYER_RADIUS) &&
    !isPointBlockedByInteriorWall(state.topology, nextX, tryZ.z, PLAYER_RADIUS)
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

  // Hysteresis reach check: cancel active player manual task if walking beyond 2.6 tiles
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

export function getNearbyFixture(
  state: StoreState,
  maxDistance = PLAYER_RESTOCK_START_REACH
): PlacedFixture | null {
  let best: PlacedFixture | null = null;
  let bestDist = maxDistance;
  for (const f of state.fixtures) {
    if (f.type === 'plant') continue;
    const center = getFixtureCenter(f);
    const d = Math.hypot(center.x - state.player.x, center.z - state.player.z);
    if (d < bestDist) {
      bestDist = d;
      best = f;
    }
  }
  return best;
}

/**
 * Cancels any active hands-on player timed task (restock or manual checkout),
 * cleanly releasing reserved backroom units, display incoming reservations, or held customer.
 */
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

/**
 * Starts a timed manual player restock (6m + 1m/unit, up to 4 units).
 * Atomically reserves source rack units and display incoming headroom.
 */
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

  // Pick requested slot or lowest-stock slot with compatible backroom stock that isn't full
  const candidateSlots = preferredSkuId
    ? fixture.slots.filter((s) => s.skuId === preferredSkuId)
    : [...fixture.slots].sort((a, b) => a.qty - b.qty);

  let chosenSku: ProductId | null = null;
  let chosenRackId: string | null = null;

  for (const slot of candidateSlots) {
    if (slot.qty >= slotCap) continue;
    const racks = getCompatibleRacksForSku(state.fixtures, slot.skuId);
    for (const rack of racks) {
      const avail = getRackAvailableSkuUnits(rack, slot.skuId);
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
    totalMinutes: 9999, // continuous until interrupted, filled, or out of stock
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

/**
 * Starts a timed manual player checkout ring-up (4m + 1m/item).
 * Prevents collision with an assigned Cashier currently ringing up on the same lane.
 */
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

  // Check if an employee is actively mid-ring-up on this lane
  const busyCashier = state.employees.find(
    (e) => e.targetFixtureId === lane.id && e.state === 'working' && e.targetCustomerId !== null
  );
  if (busyCashier) {
    return { state, ok: false, error: `${busyCashier.name} is already ringing up this lane.` };
  }

  if (!options.bypassReachCheck) {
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
    totalMinutes: 4 + totalItems, // 4m base + 1m per item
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
      error: `Staff cap reached (${tier.maxEmployees}). Expand store in Operations to hire more.`,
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

  // Spawn neatly in open Retail Floor space near the backroom doorway
  const spawnX = 1.5 + (state.employees.length % 3) * 0.9;
  const spawnZ = 2.5;

  const employee: Employee = {
    id,
    name,
    assignedTask: initialTask,
    resolvedTask: initialTask === 'auto' ? 'idle' : initialTask,
    dailyWageCents: EMPLOYEE_DAILY_WAGE_CENTS,
    shirtHex,
    x: spawnX,
    z: spawnZ,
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
    // Release customer if mid-checkout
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

export function expandStore(state: StoreState): { state: StoreState; ok: boolean; error?: string } {
  if (state.storeLevel >= 3) {
    return { state, ok: false, error: 'Store is already at maximum size (14×14).' };
  }
  const nextLevel = (state.storeLevel + 1) as 2 | 3;
  const nextTier = STORE_TIERS[nextLevel];
  if (state.cashCents < nextTier.upgradeCostCents) {
    return {
      state,
      ok: false,
      error: `Need ${formatMoney(nextTier.upgradeCostCents)} to expand to ${nextTier.name}.`,
    };
  }

  const expandedTopo = expandTopology(state.topology, nextTier.gridWidth, nextTier.gridDepth);
  const rooms = detectRooms(expandedTopo, state.fixtures);
  const syncedTopo = syncTileZonesFromRooms(expandedTopo, rooms);

  return {
    ok: true,
    state: {
      ...state,
      storeLevel: nextLevel,
      gridWidth: nextTier.gridWidth,
      gridDepth: nextTier.gridDepth,
      cashCents: state.cashCents - nextTier.upgradeCostCents,
      todayBuildSpentCents: state.todayBuildSpentCents + nextTier.upgradeCostCents,
      topology: syncedTopo,
    },
  };
}

/**
 * Recovery Grant anti-exploit invariant:
 * Eligible strictly when cash < $50, not used today, AND zero refundable pre-dispatch orders.
 */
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

export function startNextDay(state: StoreState): StoreState {
  const cleaned = cancelPlayerActiveTask(state);
  const nextEmployees = cleaned.employees.map((e, idx) => ({
    ...e,
    x: 1.5 + (idx % 3) * 0.9,
    z: 2.5,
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
    minuteOfDay: OPENING_MINUTE,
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
      x: 4.8,
      z: 6.4,
      facingY: Math.PI,
      walkPhase: 0,
      activeTask: null,
    },
    spawnCooldownMinutes: 4.0,
  };
}

/**
 * Single fixed-step simulation tick (`FIXED_SIM_STEP_SEC` = 0.1s before 1x/2x scaling).
 */
export function stepSimulationFixed(
  prevState: StoreState,
  fixedStepSec = FIXED_SIM_STEP_SEC
): { state: StoreState; events: SimEvent[] } {
  if (prevState.pendingDayReport) {
    return { state: prevState, events: [] };
  }

  const dt = fixedStepSec * prevState.speed;
  const deltaMinutes = dt * IN_GAME_MINUTES_PER_SIM_SEC;
  if (dt <= 0) return { state: prevState, events: [] };

  const rng = new SeededRng(prevState.rngState);
  const nextSeqRef = { seq: prevState.nextEntitySeq };
  const events: SimEvent[] = [];

  let cashCents = prevState.cashCents;
  let totalRevenueCents = prevState.totalRevenueCents;
  let totalCustomersServed = prevState.totalCustomersServed;
  let totalItemsSold = prevState.totalItemsSold;
  let todayRevenueCents = prevState.todayRevenueCents;
  let todayCogsCents = prevState.todayCogsCents;
  let todayCustomersServed = prevState.todayCustomersServed;
  let todayCustomersAbandoned = prevState.todayCustomersAbandoned;
  let todayItemsSold = prevState.todayItemsSold;
  let todayStockoutMisses = prevState.todayStockoutMisses;
  let storeRating = prevState.storeRating;

  // 1. Advance supplier orders (idempotent delivery into compatible racks)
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

              // Unreserve the unit being fulfilled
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
                label: `+1 ${PRODUCTS[slot.skuId]?.shortName ?? 'item'}`,
              });
              if (slot.qty >= slotCap) {
                player.activeTask = null;
                break;
              }

              // Check if another unit is available in storage to reserve for the next 0.5s cycle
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
          cust.basket = [];
          cust.satisfied = true;
          cust.checkoutFixtureId = null;
          cust.state = 'leaving';
          const entrance = getEntranceCoords(prevState.gridWidth, prevState.gridDepth);
          const exitPath =
            findGridPath(prevState.topology, fixtures, cust.x, cust.z, [entrance], {
              retailOnly: true,
            }) ?? [entrance];
          exitPath.push({ x: entrance.x, z: prevState.gridDepth + 2 });
          cust.path = exitPath;
          const center = lane ? getFixtureCenter(lane) : { x: player.x, z: player.z };
          events.push({
            id: nextSeqRef.seq++,
            type: 'sale',
            x: center.x,
            z: center.z,
            amountCents: rev,
            label: `+${formatMoney(rev)}`,
          });
        }
      }
      player = { ...player, activeTask: null };
    }
  }

  // 3. Advance store clock
  const minuteOfDay = prevState.minuteOfDay + deltaMinutes;

  // 4. Spawn shoppers deterministically
  let spawnCooldownMinutes = prevState.spawnCooldownMinutes - deltaMinutes;
  if (spawnCooldownMinutes <= 0) {
    spawnCooldownMinutes = spawnCustomerIfReady(
      { ...prevState, minuteOfDay },
      fixtures,
      customers,
      rng,
      nextSeqRef,
      events
    );
  }

  // 5. Update Employees
  const empStep = stepEmployees(
    { ...prevState, minuteOfDay, player },
    fixtures,
    employees,
    customers,
    receivingBuffer,
    dt,
    deltaMinutes,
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

  // 6. Update Customers
  const custStep = stepCustomers(
    { ...prevState, minuteOfDay },
    fixtures,
    customers,
    receivingBuffer,
    dt,
    deltaMinutes,
    rng,
    nextSeqRef,
    events
  );
  todayStockoutMisses += custStep.stockoutMissesAdded;
  todayCustomersAbandoned += custStep.abandonedAdded;
  storeRating = Number(Math.max(1.0, Math.min(5.0, storeRating + custStep.ratingDelta)).toFixed(2));

  // 7. End-of-Day Closing & Settlement at 20:00 (1200m)
  let pendingDayReport: DailyReport | null = null;
  let history = prevState.history;
  let recoveryGrantUsedToday = prevState.recoveryGrantUsedToday;
  let todayRecoveryGrantCents = prevState.todayRecoveryGrantCents;
  let grantsClaimed = prevState.grantsClaimed;

  if (minuteOfDay >= CLOSING_MINUTE) {
    // Return every remaining unpurchased customer basket cleanly
    for (const c of custStep.activeCustomers) {
      if (c.basket.length > 0) {
        returnCustomerBasketSafely(c.basket, fixtures, receivingBuffer);
        c.basket = [];
      }
    }
    // Return any carried employee stock & release reservations cleanly
    for (const e of employees) {
      releaseEmployeeReservationsAndCargo(e, fixtures, receivingBuffer);
    }

    const tier = STORE_TIERS[prevState.storeLevel];
    const totalWagesDue = employees.reduce((sum, e) => sum + e.dailyWageCents, 0);
    const totalRentDue = tier.dailyRentCents;

    // Deduct wages + rent, flooring cash at $0.00 so store can never enter unrecoverable debt
    const wagesPaidCents = Math.min(cashCents, totalWagesDue);
    cashCents -= wagesPaidCents;
    const rentPaidCents = Math.min(cashCents, totalRentDue);
    cashCents -= rentPaidCents;

    // Check Recovery Grant eligibility (anti-exploit: requires 0 refundable pre-dispatch orders)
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
      prevState.todayWholesaleSpentCents -
      wagesPaidCents -
      rentPaidCents +
      prevState.todayRefundsReceivedCents +
      todayRecoveryGrantCents;

    const report: DailyReport = {
      day: prevState.day,
      revenueCents: todayRevenueCents,
      cogsCents: todayCogsCents,
      grossProfitCents,
      wholesaleSpentCents: prevState.todayWholesaleSpentCents,
      buildSpentCents: prevState.todayBuildSpentCents,
      refundsReceivedCents: prevState.todayRefundsReceivedCents,
      wagesPaidCents,
      rentPaidCents,
      recoveryGrantCents: todayRecoveryGrantCents,
      customersServed: todayCustomersServed,
      customersAbandoned: todayCustomersAbandoned,
      itemsSold: todayItemsSold,
      stockoutMisses: todayStockoutMisses,
      netProfitCents,
      endingCashCents: cashCents,
    };

    pendingDayReport = report;
    history = [report, ...prevState.history].slice(0, 30);
    events.push({
      id: nextSeqRef.seq++,
      type: 'day_end',
      amountCents: netProfitCents,
      label: `Day ${prevState.day} Complete`,
    });
  }

  return {
    events,
    state: {
      ...prevState,
      rngState: rng.state,
      cashCents,
      minuteOfDay: Math.min(CLOSING_MINUTE, minuteOfDay),
      storeRating,
      totalRevenueCents,
      totalCustomersServed,
      totalItemsSold,
      grantsClaimed,
      recoveryGrantUsedToday,
      player: pendingDayReport ? { ...player, activeTask: null } : player,
      fixtures,
      receivingBuffer,
      orders,
      employees,
      customers: pendingDayReport ? [] : custStep.activeCustomers,
      todayRevenueCents,
      todayCogsCents,
      todayRecoveryGrantCents,
      todayCustomersServed,
      todayCustomersAbandoned,
      todayItemsSold,
      todayStockoutMisses,
      history,
      pendingDayReport,
      nextEntitySeq: nextSeqRef.seq,
      spawnCooldownMinutes,
    },
  };
}

/**
 * Fixed-step accumulator wrapper clamping raw frame delta to <= 0.25s (max 3 fixed steps/frame).
 */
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
    if (curr.pendingDayReport) {
      accumulatorRef.value = 0;
      break;
    }
  }
  return { state: curr, events: allEvents, stepsExecuted };
}

export function formatClock(minuteOfDay: number): string {
  const total = Math.floor(minuteOfDay);
  const h24 = Math.floor(total / 60) % 24;
  const mins = total % 60;
  const suffix = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h12}:${String(mins).padStart(2, '0')} ${suffix}`;
}

export function computeOperationsAlerts(state: StoreState): OperationsAlert[] {
  const alerts: OperationsAlert[] = [];

  const checkouts = state.fixtures.filter((f) => f.type === 'checkout');
  if (checkouts.length === 0) {
    alerts.push({
      id: 'no-checkout',
      severity: 'critical',
      title: 'No Checkout Lane Placed',
      detail: 'Place a Checkout Lane in Build Mode so shoppers can complete purchases.',
    });
  }

  const blockedStaff = state.employees.filter((e) => e.state === 'blocked_idle');
  if (blockedStaff.length > 0) {
    alerts.push({
      id: 'blocked-staff',
      severity: 'critical',
      title: 'Staff Cannot Reach Storage Room',
      detail: `${blockedStaff.map((e) => e.name).join(', ')} need an unobstructed interior doorway between Storage and Retail Floor.`,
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
