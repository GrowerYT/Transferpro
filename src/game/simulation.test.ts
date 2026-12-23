import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CATEGORY_LIST,
  CHUNK_EXTRA_RENT_CENTS,
  computeEmployeeDailyWageBreakdown,
  computeNextChunkCostCents,
  EMPLOYEE_DAILY_WAGE_CENTS,
  FIXTURES,
  FLOOR_EXTRA_RENT_CENTS,
  FLOOR_UNLOCK_COSTS_CENTS,
  getOperatingSchedule,
  isStoreOpenAtMinute,
  LEGACY_V1_SKU_MAP,
  MAX_REVIEWS,
  PRODUCT_LIST,
  PRODUCTS,
  RECOVERY_GRANT_AMOUNT_CENTS,
  STARTER_CHUNKS,
  STORE_TIERS,
  SUPPLIER_LIST,
  validateCatalogue,
} from './catalog';
import {
  advanceSimulationWithAccumulator,
  applyFoundationChanges,
  assignDisplaySkuSlot,
  assignEmployeeTask,
  canClaimRecoveryGrant,
  cancelPlayerActiveTask,
  cancelSupplierOrder,
  checkoutBuildCart,
  claimRecoveryGrant,
  cleanStoreFloor,
  clearDisplaySkuSlot,
  computeDailyRentTotalCents,
  computeOrderLeadMinutes,
  computePriceAppeal,
  createInitialState,
  createSupplierOrder,
  detectRooms,
  expandStore,
  fireEmployee,
  getAdjacentBuyableChunks,
  getDisplayTotalUnits,
  getRackUsedUnits,
  getUnlockedCategories,
  getUnlockedCategoryProducts,
  getWarehouseOwnedItems,
  hireEmployee,
  moveFixtureToInventory,
  movePlayer,
  orderSingleSku,
  placeFixtureFromInventory,
  purchaseLandChunk,
  relocateInvalidEntitiesAfterBuild,
  rotateInstalledFixture,
  sellInstalledFixture,
  setRoomZone,
  startMarketingCampaign,
  startNextDay,
  startPlayerCheckout,
  startPlayerRestock,
  stepProductPriceNickel,
  stepSimulationFixed,
  switchActiveFloor,
  unlockProductPack,
  unlockStoreFloor,
  upgradeOperatingHours,
  quickForwardToOpening,
} from './simulation';
import { computeSpawnIntervalMinutes } from './customers';
import { planRackAllocations } from './inventory';
import { findGridPath, validateEdgeEdit } from './rooms';
import {
  deserializeState,
  loadUserSettings,
  migrateV1ToV2,
  reconcileLoadedState,
  saveUserSettings,
  serializeState,
} from './migration';
import { SeededRng } from './rng';
import type { StoreState } from './types';

/* -------------------------------------------------------------------------- */
/* 1. Catalogue & Economy Validator                                           */
/* -------------------------------------------------------------------------- */
test('1. Catalogue contains exactly 179 canonical SKUs across 20 categories and 4 suppliers', () => {
  validateCatalogue();
  assert.equal(PRODUCT_LIST.length, 179);
  assert.equal(CATEGORY_LIST.length, 20);
  assert.equal(SUPPLIER_LIST.length, 4);

  const ids = new Set(PRODUCT_LIST.map((p) => p.id));
  assert.equal(ids.size, 179);

  // PROD-10-10 Frozen Dessert strictly frozen / SUP-03 / frozen_storage / freezer
  const p1010 = PRODUCTS['PROD-10-10'];
  assert.ok(p1010);
  assert.equal(p1010.storageClass, 'frozen');
  assert.equal(p1010.supplierId, 'SUP-03');
  assert.deepEqual(p1010.compatibleRackTypes, ['frozen_storage']);
  assert.deepEqual(p1010.compatibleDisplayTypes, ['freezer']);

  // CAT-02 Ambient-first preference ['storage', 'chilled_storage']
  const water = PRODUCTS['PROD-02-01'];
  assert.deepEqual(water.compatibleRackTypes, ['storage', 'chilled_storage']);
  const state = createInitialState();
  const plan = planRackAllocations(state.fixtures, [{ skuId: 'PROD-02-01', units: 12 }]);
  assert.ok(plan);
  const targetRack = state.fixtures.find((f) => f.id === plan[0].rackId)!;
  assert.equal(targetRack.type, 'storage', 'CAT-02 should allocate to Ambient rack first when free');
});

/* -------------------------------------------------------------------------- */
/* 2. Fixed-Step Determinism, Seeded PRNG & Clamping                          */
/* -------------------------------------------------------------------------- */
test('2. Seeded simulation determinism, dt clamping, and player task cancellation', () => {
  const rngA = new SeededRng(424242);
  const rngB = new SeededRng(424242);
  for (let i = 0; i < 20; i++) {
    assert.equal(rngA.next(), rngB.next());
  }

  let sA = createInitialState(777);
  let sB = createInitialState(777);
  for (let i = 0; i < 40; i++) {
    sA = stepSimulationFixed(sA).state;
    sB = stepSimulationFixed(sB).state;
  }
  assert.equal(sA.minuteOfDay, sB.minuteOfDay);
  assert.equal(sA.rngState, sB.rngState);
  assert.equal(sA.customers.length, sB.customers.length);

  // Clamp massive rawDt (> 0.25s) to at most 2-3 fixed steps
  const acc = { value: 0 };
  const clamped = advanceSimulationWithAccumulator(createInitialState(777), 10.0, acc);
  assert.ok(clamped.stepsExecuted <= 3, `Expected <=3 fixed steps, got ${clamped.stepsExecuted}`);

  // Active player restock cancels cleanly on Floor -> Store handoff
  const s = createInitialState();
  const started = startPlayerRestock(s, 'fix-shelf-1', 'PROD-01-01', { bypassReachCheck: true });
  assert.equal(started.ok, true);
  assert.ok(started.state.player.activeTask);
  const rackBefore = started.state.fixtures.find((f) => f.id === 'fix-storage-ambient-1')!;
  assert.ok((rackBefore.reservedOutBySku['PROD-01-01'] ?? 0) > 0);

  const cancelled = cancelPlayerActiveTask(started.state);
  assert.equal(cancelled.player.activeTask, null);
  const rackAfter = cancelled.fixtures.find((f) => f.id === 'fix-storage-ambient-1')!;
  assert.equal(rackAfter.reservedOutBySku['PROD-01-01'] ?? 0, 0);
});

/* -------------------------------------------------------------------------- */
/* 3. Inventory Capacity & Multi-Slot Display Invariants                      */
/* -------------------------------------------------------------------------- */
test('3. Display 30-cap/4-slot, duplicate rejection, and non-empty slot clear return', () => {
  let state = createInitialState();
  // Shelf already has PROD-01-01 (qty 8)
  const dup = assignDisplaySkuSlot(state, 'fix-shelf-1', 'PROD-01-01');
  assert.equal(dup.ok, false);

  // Assign 3 more compatible ambient SKUs to reach 4 slots
  for (const sku of ['PROD-01-02', 'PROD-01-03', 'PROD-01-04']) {
    const res = assignDisplaySkuSlot(state, 'fix-shelf-1', sku);
    assert.equal(res.ok, true, res.error);
    state = res.state;
  }
  // 5th slot must be rejected
  const fifth = assignDisplaySkuSlot(state, 'fix-shelf-1', 'PROD-01-05');
  assert.equal(fifth.ok, false);

  // Incompatible frozen SKU on ambient shelf must be rejected
  const wrongClass = assignDisplaySkuSlot(createInitialState(), 'fix-shelf-1', 'PROD-10-10');
  assert.equal(wrongClass.ok, false);

  // Clearing non-empty slot returns stock cleanly to compatible storage rack
  const beforeAmbientUsed = getRackUsedUnits(
    state.fixtures.find((f) => f.id === 'fix-storage-ambient-1')!
  );
  const cleared = clearDisplaySkuSlot(state, 'fix-shelf-1', 'PROD-01-01');
  assert.equal(cleared.ok, true);
  const afterAmbientUsed = getRackUsedUnits(
    cleared.state.fixtures.find((f) => f.id === 'fix-storage-ambient-1')!
  );
  assert.equal(afterAmbientUsed, beforeAmbientUsed + 8);
});

/* -------------------------------------------------------------------------- */
/* 4. 4-Supplier Pipeline, Cancellation & Idempotent Overnight Delivery       */
/* -------------------------------------------------------------------------- */
test('4. Supplier order ETA formula, reservation, cancel rules, and idempotent delivery', () => {
  assert.equal(computeOrderLeadMinutes('SUP-01', 1), 35);
  assert.equal(computeOrderLeadMinutes('SUP-01', 4), 35 + 3 * 4);
  assert.equal(computeOrderLeadMinutes('SUP-03', 2), 30 + 4);

  let state = createInitialState();
  const startCash = state.cashCents;

  // Frozen order must fail without a frozen_storage rack
  const noFreezerRack = orderSingleSku(state, 'PROD-10-10', 1);
  assert.equal(noFreezerRack.ok, false);

  // Valid SUP-01 order reserves capacity and deducts cash
  const ordRes = orderSingleSku(state, 'PROD-01-01', 1);
  assert.equal(ordRes.ok, true, ordRes.error);
  assert.ok(ordRes.order);
  state = ordRes.state;
  const ambientRack = state.fixtures.find((f) => f.id === 'fix-storage-ambient-1')!;
  assert.equal(ambientRack.reservedIncomingUnits, ordRes.order.totalUnits);

  // Pre-dispatch cancel refunds 100% and releases reservation
  const cancelled = cancelSupplierOrder(state, ordRes.order.id);
  assert.equal(cancelled.ok, true);
  assert.equal(cancelled.state.cashCents, startCash);
  const rackAfterCancel = cancelled.state.fixtures.find((f) => f.id === 'fix-storage-ambient-1')!;
  assert.equal(rackAfterCancel.reservedIncomingUnits, 0);

  // Re-order and advance past dispatch (>= 40% elapsed) -> cancel must be blocked
  const ord2 = orderSingleSku(cancelled.state, 'PROD-01-01', 1);
  assert.equal(ord2.ok, true);
  let s2 = ord2.state;
  const targetOrderId = ord2.order!.id;
  // Advance ~20 in-game minutes (1 tick at 1x = 0.35m => 60 ticks = 21m > 40% of 35m)
  for (let i = 0; i < 60; i++) {
    s2 = stepSimulationFixed(s2).state;
  }
  const lateCancel = cancelSupplierOrder(s2, targetOrderId);
  assert.equal(lateCancel.ok, false);

  // Advance to delivery and verify idempotent single delivery
  const preUnits =
    s2.fixtures.find((f) => f.id === 'fix-storage-ambient-1')!.storageBins['PROD-01-01'] ?? 0;
  for (let i = 0; i < 60; i++) {
    s2 = stepSimulationFixed(s2).state;
  }
  const deliveredOrder = s2.orders.find((o) => o.id === targetOrderId)!;
  assert.equal(deliveredOrder.status, 'delivered');
  assert.equal(deliveredOrder.deliveryApplied, true);
  const postUnits =
    s2.fixtures.find((f) => f.id === 'fix-storage-ambient-1')!.storageBins['PROD-01-01'] ?? 0;
  assert.equal(postUnits, preUnits + ord2.order!.totalUnits);
});

/* -------------------------------------------------------------------------- */
/* 5. Grid-Edge Topology, Room Detection, Expansion & Pathing                 */
/* -------------------------------------------------------------------------- */
test('5. Starter rooms, zone locks, conflicting merge guard, decoupled tier upgrade, and retail-only BFS', () => {
  let state = createInitialState();
  const rooms = detectRooms(state.topology, state.fixtures);
  assert.equal(rooms.length, 2, 'Starter layout must detect 2 enclosed rooms (Storage + Retail)');
  const storageRoom = rooms.find((r) => r.zone === 'storage')!;
  const retailRoom = rooms.find((r) => r.zone === 'retail')!;
  assert.equal(storageRoom.tileCount, 8); // 4x2 rear-left room
  assert.equal(retailRoom.isEntranceRoom, true);

  // Entrance room cannot be converted to Storage
  const badZone = setRoomZone(state, retailRoom.id, 'storage');
  assert.equal(badZone.ok, false);

  // Removing wall between Retail Floor and Storage Room directly must be rejected (conflicting zones)
  const conflictMerge = validateEdgeEdit(
    state.topology,
    state.fixtures,
    { orientation: 'h', x: 20, z: 22 },
    'open'
  );
  assert.equal(conflictMerge.valid, false);

  // Customer BFS (retailOnly=true) cannot enter Storage Room (21,21), while staff (retailOnly=false) CAN pass through H(21,22) door
  const custPath = findGridPath(state.topology, state.fixtures, 24.8, 26.4, [{ x: 21, z: 21 }], {
    retailOnly: true,
  });
  assert.equal(custPath, null);
  const staffPath = findGridPath(state.topology, state.fixtures, 24.8, 26.4, [{ x: 21, z: 21 }], {
    retailOnly: false,
  });
  assert.ok(staffPath && staffPath.length > 0);

  // Store tier upgrades (1 -> 2 -> 3) keep chunk dimensions decoupled until land plots are bought
  state = { ...state, cashCents: 450000 };
  const exp2 = expandStore(state);
  assert.equal(exp2.ok, true);
  assert.equal(exp2.state.storeLevel, 2);
  assert.equal(exp2.state.gridWidth, 10);
  assert.equal(exp2.state.gridDepth, 10);
  const exp3 = expandStore(exp2.state);
  assert.equal(exp3.ok, true);
  assert.equal(exp3.state.storeLevel, 3);
});

/* -------------------------------------------------------------------------- */
/* 6. Customer Demand Curve, Price Appeal & Midnight Rollover                 */
/* -------------------------------------------------------------------------- */
test('6. Price appeal curve and continuous 24h midnight settlement invariant', () => {
  const defPrice = PRODUCTS['PROD-01-01'].defaultRetailPriceCents;
  assert.equal(Number(computePriceAppeal('PROD-01-01', defPrice).toFixed(2)), 1.15);
  assert.equal(computePriceAppeal('PROD-01-01', defPrice * 2), 0.25); // 2x default clamped at 0.25
  assert.equal(computePriceAppeal('PROD-01-01', Math.round(defPrice * 0.5)), 1.25); // deep discount capped at 1.25

  // Run a full day simulation with a cashier and verify midnight rollover produces DailyReport without blocking modal
  let state = createInitialState(101);
  const hired = hireEmployee(state, 'auto');
  assert.equal(hired.ok, true);
  state = hired.state;

  let ticks = 0;
  while (state.day === 1 && ticks < 3000) {
    state = stepSimulationFixed(state).state;
    ticks++;
  }
  assert.equal(state.day, 2, 'Simulation should roll over cleanly at midnight');
  assert.equal(state.pendingDayReport, null);
  assert.equal(state.history.length, 1);
  assert.equal(state.customers.length, 0);
  assert.ok(state.history[0].customersServed >= 1, 'Auto staff should ring up shoppers during Day 1');
});

/* -------------------------------------------------------------------------- */
/* 7. Employee AI: Idle Inaction, Stocker Delivery & Blocked Recovery         */
/* -------------------------------------------------------------------------- */
test('7. Idle staff stay inactive; Stocker moves backroom stock to depleted display', () => {
  let state = createInitialState(505);
  // Deplete shelf stock to 1 unit so Stocker has immediate work
  state = {
    ...state,
    fixtures: state.fixtures.map((f) =>
      f.id === 'fix-shelf-1'
        ? { ...f, slots: [{ ...f.slots[0], qty: 1 }] }
        : f
    ),
  };

  // Idle employee must NOT restock
  const idleHire = hireEmployee(state, 'idle');
  let sIdle = idleHire.state;
  for (let i = 0; i < 120; i++) {
    sIdle = stepSimulationFixed(sIdle).state;
  }
  assert.equal(sIdle.employees[0].state, 'standing');

  // Reassign to Stocker -> must physically fetch from Ambient rack and shelve on fix-shelf-1
  let sStock = assignEmployeeTask(state, idleHire.employeeId!, 'stocker');
  // Re-hire cleanly on untouched depleted state
  const stHire = hireEmployee(state, 'stocker');
  sStock = stHire.state;
  const initialShelfQty = getDisplayTotalUnits(sStock.fixtures.find((f) => f.id === 'fix-shelf-1')!);
  let restocked = false;
  for (let i = 0; i < 200; i++) {
    const step = stepSimulationFixed(sStock);
    sStock = step.state;
    if (step.events.some((e) => e.type === 'restock')) {
      restocked = true;
      break;
    }
  }
  assert.equal(restocked, true, 'Stocker should complete a physical restock trip');
  const finalShelfQty = getDisplayTotalUnits(sStock.fixtures.find((f) => f.id === 'fix-shelf-1')!);
  assert.ok(finalShelfQty > initialShelfQty);

  // Firing mid-shift cleanly releases employee without corrupting stock
  const fired = fireEmployee(sStock, stHire.employeeId!);
  assert.equal(fired.employees.length, 0);
});

/* -------------------------------------------------------------------------- */
/* 8. Build Shop Lifecycle, Zero Double-Charge, Walls & Sell Refund           */
/* -------------------------------------------------------------------------- */
test('8. Build Shop cart checkout, $0 inventory placement, move-to-inventory, and single-refund sell', () => {
  let state = createInitialState();
  const initialCash = state.cashCents;

  const buy = checkoutBuildCart(state, {
    fixtures: { shelf: 1 },
    walls: 2,
    doors: 1,
  });
  assert.equal(buy.ok, true);
  state = buy.state;
  const expectedCost = FIXTURES.shelf.costCents + 2 * 2000 + 9000;
  assert.equal(state.cashCents, initialCash - expectedCost);
  assert.equal(state.buildInventory.fixtures.shelf, 1);
  assert.equal(state.buildInventory.walls, 2);
  assert.equal(state.buildInventory.doors, 1);

  // Place from inventory costs $0
  const cashAfterBuy = state.cashCents;
  const placed = placeFixtureFromInventory(state, 'shelf', 26, 24, 0);
  assert.equal(placed.ok, true, placed.error);
  state = placed.state;
  assert.equal(state.cashCents, cashAfterBuy);
  assert.equal(state.buildInventory.fixtures.shelf, 0);

  // Move back to inventory costs $0 and pays $0 refund
  const moved = moveFixtureToInventory(state, placed.fixtureId!);
  assert.equal(moved.ok, true);
  assert.equal(moved.state.cashCents, cashAfterBuy);
  assert.equal(moved.state.buildInventory.fixtures.shelf, 1);

  // Place again and sell -> pays exact sellRefundCents once
  const placed2 = placeFixtureFromInventory(moved.state, 'shelf', 26, 24, 0);
  assert.equal(placed2.ok, true);
  const sold = sellInstalledFixture(placed2.state, placed2.fixtureId!);
  assert.equal(sold.ok, true);
  assert.equal(sold.state.cashCents, cashAfterBuy + FIXTURES.shelf.sellRefundCents);

  // Apply wall addition and then remove it -> consumes then returns material
  const buildWall = applyFoundationChanges(sold.state, [
    { edge: { orientation: 'v', x: 25, z: 23 }, nextType: 'wall' },
  ]);
  assert.equal(buildWall.ok, true, buildWall.error);
  assert.equal(buildWall.state.buildInventory.walls, 1);
  const removeWall = applyFoundationChanges(buildWall.state, [
    { edge: { orientation: 'v', x: 25, z: 23 }, nextType: 'open' },
  ]);
  assert.equal(removeWall.ok, true);
  assert.equal(removeWall.state.buildInventory.walls, 2);
});

/* -------------------------------------------------------------------------- */
/* 9. Legacy v1 -> v3 Migration, Spatial De-Confliction & Round-Trip Save     */
/* -------------------------------------------------------------------------- */
test('9. Legacy v1 save migrates all 6 SKUs, lifts into v3 chunks, resolves overlaps, and round-trips', () => {
  assert.equal(Object.keys(LEGACY_V1_SKU_MAP).length, 6);

  const syntheticV1 = {
    version: 1,
    storeName: 'Legacy Corner Shop',
    storeLevel: 1,
    gridWidth: 10,
    gridDepth: 10,
    cash: 642.5,
    day: 4,
    minuteOfDay: 720,
    speed: 2,
    storeRating: 4.5,
    totalRevenue: 1500,
    totalCustomersServed: 42,
    totalItemsSold: 98,
    fixtures: [
      { id: 'v1-shelf-overlap', type: 'shelf', gridX: 1, gridZ: 1, rotation: 0, productId: 'snacks', stock: 10 },
      { id: 'v1-shelf-door', type: 'shelf', gridX: 1, gridZ: 2, rotation: 0, productId: 'homeware', stock: 5 },
      { id: 'v1-cooler', type: 'cooler', gridX: 6, gridZ: 2, rotation: 0, productId: 'drinks', stock: 9 },
      { id: 'v1-bakery', type: 'bakery_case', gridX: 2, gridZ: 6, rotation: 0, productId: 'bakery', stock: 7 },
      { id: 'v1-checkout', type: 'checkout', gridX: 6, gridZ: 7, rotation: 0, productId: null, stock: 0 },
      { id: 'v1-storage', type: 'storage', gridX: 0, gridZ: 0, rotation: 0, productId: null, stock: 0 },
    ],
    storageStock: {
      snacks: 12,
      drinks: 10,
      bakery: 6,
      produce: 8,
      homeware: 4,
      electronics: 3,
    },
    prices: {
      snacks: 2.5,
      drinks: 2.0,
    },
    employees: [
      { id: 'emp-1', name: 'Maya', assignedTask: 'cashier', dailyWage: 40, x: 4, z: 5 },
    ],
  };

  const migrated = migrateV1ToV2(syntheticV1);
  assert.equal(migrated.version, 3);
  assert.equal(migrated.cashCents, 64250);
  assert.equal(migrated.day, 4);
  assert.deepEqual(migrated.topology.ownedChunks, ['4,4', '4,5', '5,4', '5,5']);

  // Overlapping shelves must have been relocated out of (x<=23, z<=21) and (21,22)
  const relocated1 = migrated.fixtures.find((f) => f.id === 'v1-shelf-overlap');
  assert.ok(relocated1);
  assert.ok(!(relocated1.gridX <= 23 && relocated1.gridZ <= 21));
  assert.equal(relocated1.slots[0]?.skuId, 'PROD-01-01');

  const relocated2 = migrated.fixtures.find((f) => f.id === 'v1-shelf-door');
  assert.ok(relocated2);
  assert.notEqual(`${relocated2.gridX},${relocated2.gridZ}`, '21,22');
  assert.equal(relocated2.slots[0]?.skuId, 'PROD-18-01');

  // Idempotent re-migration
  const migratedAgain = migrateV1ToV2(migrated);
  assert.equal(migratedAgain.cashCents, migrated.cashCents);
  assert.equal(migratedAgain.fixtures.length, migrated.fixtures.length);

  // Round-trip serialization + reconciliation
  const json = serializeState(migrated);
  const reloaded = deserializeState(json);
  assert.ok(reloaded);
  assert.equal(reloaded.cashCents, 64250);
  assert.equal(reloaded.storeName, 'Legacy Corner Shop');

  // Reconcile resets stale reservations strictly from active orders
  const corruptedReserve: StoreState = {
    ...reloaded,
    fixtures: reloaded.fixtures.map((f) =>
      f.type === 'storage' ? { ...f, reservedIncomingUnits: 999 } : f
    ),
  };
  const fixed = reconcileLoadedState(corruptedReserve);
  const fixedRack = fixed.fixtures.find((f) => f.type === 'storage')!;
  assert.equal(fixedRack.reservedIncomingUnits, 0);
});

/* -------------------------------------------------------------------------- */
/* 10. Nickel Pricing Boundaries, Recovery Grant Anti-Exploit & Next Day      */
/* -------------------------------------------------------------------------- */
test('10. $0.05 nickel pricing clamps cleanly and Recovery Grant enforces anti-exploit guard', () => {
  let state = createInitialState();
  const sku = 'PROD-01-01';
  const def = PRODUCTS[sku];

  // Step up and down by exact 5-cent increments
  const up1 = stepProductPriceNickel(state, sku, 1);
  assert.equal(up1.pricesBySkuCents[sku], def.defaultRetailPriceCents + 5);
  const down1 = stepProductPriceNickel(up1, sku, -1);
  assert.equal(down1.pricesBySkuCents[sku], def.defaultRetailPriceCents);

  // Recovery Grant eligible when cash < $50 and 0 refundable orders
  const broke: StoreState = { ...state, cashCents: 2000 };
  assert.equal(canClaimRecoveryGrant(broke), true);
  const claimed = claimRecoveryGrant(broke);
  assert.equal(claimed.ok, true);
  assert.equal(claimed.state.cashCents, 2000 + RECOVERY_GRANT_AMOUNT_CENTS);
  assert.equal(canClaimRecoveryGrant(claimed.state), false);

  // Anti-exploit: if player has a pre-dispatch refundable order and cash < $50, grant is blocked
  const withCash = { ...state, cashCents: 2000 };
  const cheapOrder = createSupplierOrder(
    { ...state, cashCents: 1800 + PRODUCTS['PROD-01-01'].wholesaleCostCents * PRODUCTS['PROD-01-01'].caseSize },
    'SUP-01',
    [{ skuId: 'PROD-01-01', cases: 1 }]
  );
  assert.equal(cheapOrder.ok, true);
  assert.ok(cheapOrder.state.cashCents < 5000);
  assert.equal(
    canClaimRecoveryGrant(cheapOrder.state),
    false,
    'Recovery grant must be blocked while pre-dispatch refundable orders exist'
  );

  // Player movement collision & relocation sanity check
  const movedPlayer = movePlayer(withCash, 0, -1, 0.05);
  assert.ok(movedPlayer.player.z < withCash.player.z);
  const relocated = relocateInvalidEntitiesAfterBuild(movedPlayer);
  assert.ok(Number.isFinite(relocated.player.x));

  // Manual checkout rejects when nobody waiting
  const noCust = startPlayerCheckout(state, 'fix-checkout-1', { bypassReachCheck: true });
  assert.equal(noCust.ok, false);

  // Next day resets daily counters cleanly
  const nextDay = startNextDay({ ...state, todayRevenueCents: 5000, recoveryGrantUsedToday: true });
  assert.equal(nextDay.day, 2);
  assert.equal(nextDay.todayRevenueCents, 0);
  assert.equal(nextDay.recoveryGrantUsedToday, false);
});

/* -------------------------------------------------------------------------- */
/* 11. Unlocked Categories & Owned-Only Warehouse Filtering                   */
/* -------------------------------------------------------------------------- */
test('11. Progressive category packs & racks gate wholesale access and warehouse lists owned stock only', () => {
  let state = createInitialState();
  const initialUnlocked = getUnlockedCategories(state);
  const initialIds = new Set(initialUnlocked.map((c) => c.id));

  // Starter store includes starter categories, excludes locked packs (Frozen, Apparel, Homeware)
  assert.equal(initialIds.has('CAT-01'), true);
  assert.equal(initialIds.has('CAT-03'), false, 'Frozen category requires pack unlock + frozen_storage rack');
  assert.equal(initialIds.has('CAT-15'), false, 'Apparel requires retail department pack');
  assert.equal(initialIds.has('CAT-18'), false, 'Homeware requires retail department pack');

  // Warehouse lists strictly owned items (far fewer than all 179 SKUs)
  const owned = getWarehouseOwnedItems(state);
  assert.ok(owned.length > 0 && owned.length < 25);
  assert.ok(owned.every((item) => item.totalOwned > 0));

  // Unlocking Frozen pack + placing a frozen_storage rack unlocks CAT-03
  state = { ...state, cashCents: 400000 };
  const unlockFrozen = unlockProductPack(state, 'range_frozen_vault');
  assert.equal(unlockFrozen.ok, true);
  // Still needs frozen_storage rack to order/show CAT-03
  assert.equal(new Set(getUnlockedCategories(unlockFrozen.state).map((c) => c.id)).has('CAT-03'), false);

  const buyFreezer = checkoutBuildCart(unlockFrozen.state, {
    fixtures: { frozen_storage: 1 },
    walls: 0,
    doors: 0,
  });
  assert.equal(buyFreezer.ok, true);
  const placeFreezer = placeFixtureFromInventory(buyFreezer.state, 'frozen_storage', 22, 21, 0);
  assert.equal(placeFreezer.ok, true, placeFreezer.error);

  const afterFreezerIds = new Set(getUnlockedCategories(placeFreezer.state).map((c) => c.id));
  assert.equal(afterFreezerIds.has('CAT-03'), true);
  assert.ok(getUnlockedCategoryProducts(placeFreezer.state, 'CAT-03').length > 0);

  // Purchasing Apparel/Homeware pack unlocks CAT-15 & CAT-18
  const unlockDept = unlockProductPack(placeFreezer.state, 'range_retail_department');
  assert.equal(unlockDept.ok, true);
  const deptIds = new Set(getUnlockedCategories(unlockDept.state).map((c) => c.id));
  assert.equal(deptIds.has('CAT-15'), true);
  assert.equal(deptIds.has('CAT-18'), true);
});

/* -------------------------------------------------------------------------- */
/* 12. Player Shelf Depenetration & Installed Fixture Rotation                */
/* -------------------------------------------------------------------------- */
test('12. Placing a shelf on player pushes player out safely and fixtures can rotate in place', () => {
  let state = createInitialState();
  state = { ...state, cashCents: 200000 };

  const buy = checkoutBuildCart(state, { fixtures: { shelf: 1 }, walls: 0, doors: 0 });
  assert.equal(buy.ok, true);

  // Stand player directly inside tile (25, 24) where the 2x1 shelf will be placed
  const standingOnTile = {
    ...buy.state,
    player: { ...buy.state.player, x: 25.5, z: 24.5 },
  };
  const placed = placeFixtureFromInventory(standingOnTile, 'shelf', 25, 24, 0);
  assert.equal(placed.ok, true, placed.error);

  // Player must be immediately pushed clear of the placed shelf
  const p = placed.state.player;
  const insidePlaced = p.x >= 25 && p.x <= 27 && p.z >= 24 && p.z <= 25;
  assert.equal(insidePlaced, false, 'Player should not remain inside newly placed shelf');

  // Even if state starts clipped inside a shelf, movePlayer escapes freely instead of locking up
  const clipped = {
    ...placed.state,
    player: { ...placed.state.player, x: 25.5, z: 24.5 },
  };
  const movedOut = movePlayer(clipped, 0, 1, 0.05);
  const stillClipped =
    movedOut.player.x >= 25.06 &&
    movedOut.player.x <= 26.94 &&
    movedOut.player.z >= 24.06 &&
    movedOut.player.z <= 24.94;
  assert.equal(stillClipped, false, 'movePlayer must depenetrate clipped player instead of freezing');

  // Rotate placed shelf 90 degrees in place cleanly
  const rot = rotateInstalledFixture(movedOut, placed.fixtureId!);
  assert.equal(rot.ok, true, rot.error);
  const rotatedShelf = rot.state.fixtures.find((f) => f.id === placed.fixtureId!)!;
  assert.equal(rotatedShelf.rotation, 1);
});

/* -------------------------------------------------------------------------- */
/* 13. Shelving Compatibility Metadata (B337) & Wall Setting Persistence      */
/* -------------------------------------------------------------------------- */
test('13. All 179 SKUs define valid primary/+N display compatibility and loadUserSettings persists wallsVisible', () => {
  for (const p of PRODUCT_LIST) {
    assert.ok(p.primaryDisplayType, `Missing primaryDisplayType for ${p.id}`);
    assert.ok(p.compatibleDisplayTypes.includes(p.primaryDisplayType));
  }
  assert.equal(PRODUCTS['PROD-02-01'].primaryDisplayType, 'cooler');
  assert.equal(PRODUCTS['PROD-02-01'].compatibleDisplayTypes.length - 1, 1);
  assert.equal(PRODUCTS['PROD-01-01'].primaryDisplayType, 'shelf');
  assert.equal(PRODUCTS['PROD-01-01'].compatibleDisplayTypes.length - 1, 0);

  const prevWindow = (globalThis as { window?: unknown }).window;
  const memStore = new Map<string, string>();
  (globalThis as { window?: unknown }).window = {
    localStorage: {
      getItem: (k: string) => memStore.get(k) ?? null,
      setItem: (k: string, v: string) => {
        memStore.set(k, v);
      },
    },
  };
  try {
    const defSettings = {
      graphicsQuality: 'medium' as const,
      graphicsOverridden: false,
      wallsVisible: true,
      audio: { muted: false, master: 80, ambience: 38, effects: 78 },
    };
    assert.equal(loadUserSettings(defSettings).wallsVisible, true);
    saveUserSettings({ ...defSettings, wallsVisible: false });
    assert.equal(loadUserSettings(defSettings).wallsVisible, false);
  } finally {
    (globalThis as { window?: unknown }).window = prevWindow;
  }
});

/* -------------------------------------------------------------------------- */
/* 14. Continuous 24h Clock, Operating Hours, Overtime & Quick Forward (B338) */
/* -------------------------------------------------------------------------- */
test('14. B338: 24h operating schedule, exact overtime wages, midnight rollover & quickForwardToOpening', () => {
  assert.deepEqual(getOperatingSchedule(0), {
    upgrades: 0,
    openMinute: 600,
    closeMinute: 1320,
    lastEntryMinute: 1290,
    openHours: 12,
    overtimeHours: 0,
  });
  assert.deepEqual(getOperatingSchedule(3), {
    upgrades: 3,
    openMinute: 540,
    closeMinute: 1440,
    lastEntryMinute: 1410,
    openHours: 15,
    overtimeHours: 3,
  });
  assert.deepEqual(getOperatingSchedule(6), {
    upgrades: 6,
    openMinute: 360,
    closeMinute: 1440,
    lastEntryMinute: 1410,
    openHours: 18,
    overtimeHours: 6,
  });

  // Exact overtime formula: round((4000 / 12) * 2 * overtimeHours)
  const ot2 = computeEmployeeDailyWageBreakdown(EMPLOYEE_DAILY_WAGE_CENTS, 2);
  assert.equal(ot2.baseWageCents, 4000);
  assert.equal(ot2.overtimeWageCents, Math.round((4000 / 12) * 2 * 2));
  assert.equal(ot2.totalWageCents, 4000 + ot2.overtimeWageCents);

  // Upgrade operating hours + hire 1 employee + cross midnight (23:59 -> 00:00)
  let state = { ...createInitialState(901), cashCents: 300000 };
  state = hireEmployee(state, 'idle').state;
  const up1 = upgradeOperatingHours(state);
  assert.equal(up1.ok, true);
  const up2 = upgradeOperatingHours(up1.state);
  assert.equal(up2.ok, true);

  let preMidnight: StoreState = { ...up2.state, minuteOfDay: 1439.9 };
  const rolled = stepSimulationFixed(preMidnight);
  preMidnight = rolled.state;
  assert.equal(preMidnight.day, 2);
  assert.ok(preMidnight.minuteOfDay >= 0 && preMidnight.minuteOfDay < 5);
  assert.equal(preMidnight.pendingDayReport, null);
  assert.ok(rolled.events.some((e) => e.type === 'day_end'));
  assert.equal(preMidnight.history.length, 1);
  assert.equal(preMidnight.history[0].overtimeWagesPaidCents, ot2.overtimeWageCents);
  assert.equal(
    preMidnight.history[0].wagesPaidCents,
    EMPLOYEE_DAILY_WAGE_CENTS + ot2.overtimeWageCents
  );

  // Quick forward skips through closed hours until openMinute
  assert.equal(isStoreOpenAtMinute(preMidnight.minuteOfDay, preMidnight.operatingHourUpgrades), false);
  const fast = quickForwardToOpening(preMidnight);
  assert.equal(
    isStoreOpenAtMinute(fast.state.minuteOfDay, fast.state.operatingHourUpgrades),
    true
  );
  assert.ok(fast.state.minuteOfDay >= 600);
});

/* -------------------------------------------------------------------------- */
/* 15. Modular 10x10 Chunk World & Land Expansion (B333)                      */
/* -------------------------------------------------------------------------- */
test('15. B333: Starter 2x2 chunks at center, orthogonal adjacency, exponential pricing & extra rent', () => {
  let state = { ...createInitialState(), cashCents: 400000 };
  assert.deepEqual(state.topology.ownedChunks, STARTER_CHUNKS);
  assert.equal(state.topology.minTileX, 20);
  assert.equal(state.topology.maxTileX, 29);

  // Reject non-adjacent and diagonal chunks
  const nonAdj = purchaseLandChunk(state, 0, 0);
  assert.equal(nonAdj.ok, false);
  const diagonal = purchaseLandChunk(state, 6, 6);
  assert.equal(diagonal.ok, false);

  const buyable = getAdjacentBuyableChunks(state.topology);
  assert.ok(buyable.some((b) => b.key === '6,4'));
  assert.equal(computeNextChunkCostCents(4), 40000);
  assert.equal(computeNextChunkCostCents(5), 60000);

  const baseRent = computeDailyRentTotalCents(state);
  assert.equal(baseRent, STORE_TIERS[1].dailyRentCents);

  const bought = purchaseLandChunk(state, 6, 4);
  assert.equal(bought.ok, true, bought.error);
  state = bought.state;
  assert.equal(state.topology.ownedChunks.length, 5);
  assert.equal(state.topology.maxTileX, 34);
  assert.equal(state.gridWidth, 15);
  assert.equal(computeDailyRentTotalCents(state), baseRent + CHUNK_EXTRA_RENT_CENTS);
});

/* -------------------------------------------------------------------------- */
/* 16. Multi-Floor Unlocking, Stairs Headroom & Multi-Floor BFS (B025)        */
/* -------------------------------------------------------------------------- */
test('16. B025: Floor unlocking, stairs headroom guard, floor switching & multi-floor BFS', () => {
  let state = { ...createInitialState(), cashCents: 600000 };
  const f2 = unlockStoreFloor(state);
  assert.equal(f2.ok, true);
  state = f2.state;
  assert.equal(state.topology.unlockedFloors, 2);
  assert.equal(
    computeDailyRentTotalCents(state),
    STORE_TIERS[1].dailyRentCents + FLOOR_EXTRA_RENT_CENTS
  );

  // Buy stairs + shelf for 2F
  const cart = checkoutBuildCart(state, {
    fixtures: { stairs: 1, shelf: 1 },
    walls: 0,
    doors: 0,
  });
  assert.equal(cart.ok, true);
  state = cart.state;

  // Placing shelf on 2F (27,24) then trying to place stairs below at (27,24) must fail headroom check
  const upperShelf = placeFixtureFromInventory(state, 'shelf', 27, 24, 0, 1);
  assert.equal(upperShelf.ok, true, upperShelf.error);
  const blockedStairs = placeFixtureFromInventory(upperShelf.state, 'stairs', 27, 24, 0, 0);
  assert.equal(blockedStairs.ok, false);

  // Place stairs at clear spot (24,23) on 1F -> links 1F <-> 2F
  const okStairs = placeFixtureFromInventory(upperShelf.state, 'stairs', 24, 23, 0, 0);
  assert.equal(okStairs.ok, true, okStairs.error);
  state = okStairs.state;

  // Multi-floor BFS from 1F entrance (24,29) to 2F tile (27,25) crosses stairs to floor 1
  const path = findGridPath(state.topology, state.fixtures, 24.5, 28.5, [{ x: 27, z: 25, floor: 1 }], {
    retailOnly: true,
    startFloor: 0,
  });
  assert.ok(path && path.length > 0, 'BFS should route from 1F to 2F via stairs');
  assert.equal(path[path.length - 1].floor, 1);

  // switchActiveFloor moves player safely to 2F
  const switched = switchActiveFloor(state, 1, { movePlayerToFloor: true });
  assert.equal(switched.activeFloor, 1);
  assert.equal(switched.player.floor, 1);
  assert.ok(FLOOR_UNLOCK_COSTS_CENTS[3] > FLOOR_UNLOCK_COSTS_CENTS[2]);
});

/* -------------------------------------------------------------------------- */
/* 17. Self-Checkout Kiosks (B068) & Product Pack Enforcement (B336)          */
/* -------------------------------------------------------------------------- */
test('17. B068 & B336: Self-checkout scans autonomously without cashier; locked packs block orders', () => {
  let state = { ...createInitialState(333), cashCents: 300000 };

  // Locked pack SKU cannot be ordered until unlocked
  const blockedOrder = createSupplierOrder(state, 'SUP-04', [{ skuId: 'PROD-15-01', cases: 1 }]);
  assert.equal(blockedOrder.ok, false);
  const unlockedDept = unlockProductPack(state, 'range_retail_department');
  assert.equal(unlockedDept.ok, true);
  const allowedOrder = createSupplierOrder(unlockedDept.state, 'SUP-04', [
    { skuId: 'PROD-15-01', cases: 1 },
  ]);
  assert.equal(allowedOrder.ok, true, allowedOrder.error);

  // Buy & place a Self-Checkout kiosk on retail floor (28, 25)
  const buySelf = checkoutBuildCart(state, { fixtures: { self_checkout: 1 }, walls: 0, doors: 0 });
  assert.equal(buySelf.ok, true);
  const placedSelf = placeFixtureFromInventory(buySelf.state, 'self_checkout', 28, 25, 0, 0);
  assert.equal(placedSelf.ok, true, placedSelf.error);
  state = placedSelf.state;
  const selfId = placedSelf.fixtureId!;

  // Hire cashier -> must NOT claim self_checkout or serve customer there
  const hired = hireEmployee(state, 'cashier');
  assert.equal(hired.ok, true);
  state = hired.state;

  // Place a shopper directly in front of self_checkout ready to pay
  const startCash = state.cashCents;
  const testCust = {
    id: 'cust-self-1',
    profile: 'quick_stop' as const,
    budgetCents: 5000,
    remainingBudgetCents: 4000,
    shirtHex: '#2563eb',
    pantsHex: '#1e293b',
    skinHex: '#e0ac69',
    x: 28.5,
    z: 26.5,
    floor: 0,
    facingY: Math.PI,
    state: 'queuing' as const,
    path: [],
    shoppingList: [],
    currentListIndex: 0,
    targetFixtureId: selfId,
    checkoutFixtureId: selfId,
    basket: [
      {
        skuId: 'PROD-01-01',
        qty: 2,
        unitPriceCents: 250,
        unitWholesaleCents: 120,
        originFixtureId: 'fix-shelf-1',
      },
    ],
    actionElapsedMinutes: 0,
    actionDurationMinutes: 0,
    queueWaitMinutes: 0,
    maxQueuePatienceMinutes: 40,
    walkPhase: 0,
    satisfied: false,
  };

  let simState: StoreState = { ...state, customers: [testCust] };
  assert.equal(startPlayerCheckout(simState, selfId, { bypassReachCheck: true }).ok, false);

  let selfSaleRecorded = false;
  for (let i = 0; i < 60; i++) {
    const res = stepSimulationFixed(simState);
    simState = res.state;
    if (res.events.some((e) => e.type === 'sale')) {
      selfSaleRecorded = true;
      break;
    }
  }
  assert.equal(selfSaleRecorded, true, 'Self-checkout should complete sale autonomously');
  assert.equal(simState.cashCents, startCash + 500);
  const selfFix = simState.fixtures.find((f) => f.id === selfId)!;
  assert.equal(selfFix.assignedCashierId, null);
});

/* -------------------------------------------------------------------------- */
/* 18. Marketing (B013), Customer Reviews (B012) & Environment (B008)         */
/* -------------------------------------------------------------------------- */
test('18. B013, B012 & B008: Marketing accelerates spawn & ticks when open, reviews cap at 30, cleanliness resets', () => {
  let state = { ...createInitialState(444), cashCents: 300000 };
  const baseSpawnInterval = computeSpawnIntervalMinutes(state);

  const camp = startMarketingCampaign(state, 'flyers');
  assert.equal(camp.ok, true);
  state = camp.state;
  const boostedSpawnInterval = computeSpawnIntervalMinutes(state);
  assert.ok(boostedSpawnInterval < baseSpawnInterval, 'Active campaign should tighten spawn interval');

  // Campaign ticks down during open hours, pauses during closed hours
  const remBefore = state.activeCampaign!.remainingOpenMinutes;
  const openStep = stepSimulationFixed(state).state;
  assert.ok(openStep.activeCampaign!.remainingOpenMinutes < remBefore);

  const closedState: StoreState = { ...openStep, minuteOfDay: 1380 }; // 23:00 closed
  const closedRem = closedState.activeCampaign!.remainingOpenMinutes;
  const closedStep = stepSimulationFixed(closedState).state;
  assert.equal(closedStep.activeCampaign!.remainingOpenMinutes, closedRem);

  // Dirty floor lowers cleanliness penalty on spawn interval & cleans back to 100
  const dirtyState: StoreState = { ...closedStep, cleanliness: 30 };
  const dirtyInterval = computeSpawnIntervalMinutes(dirtyState);
  const cleanState = cleanStoreFloor(dirtyState);
  assert.equal(cleanState.cleanliness, 100);
  assert.ok(computeSpawnIntervalMinutes(cleanState) < dirtyInterval);

  // Reviews cap strictly at MAX_REVIEWS (30) even if 35 exist
  const manyReviews = Array.from({ length: 35 }, (_, idx) => ({
    id: `rev-${idx}`,
    day: 1,
    minuteOfDay: 700,
    rating: 5 as const,
    profile: 'regular' as const,
    sentimentTag: 'Great',
    comment: 'Nice shop',
  }));
  const capped = reconcileLoadedState({ ...cleanState, reviews: manyReviews });
  assert.equal(capped.reviews.length, MAX_REVIEWS);
});

/* -------------------------------------------------------------------------- */
/* 19. Legacy v2 -> v3 Idempotent Chunk Uplift Migration                      */
/* -------------------------------------------------------------------------- */
test('19. Legacy v2 12x12 save lifts (+20,+20) into 3x3 v3 chunks cleanly and idempotently', () => {
  const legacyV2 = {
    version: 2 as const,
    storeName: 'Pre-Chunk Grocer',
    storeLevel: 2 as const,
    gridWidth: 12,
    gridDepth: 12,
    cashCents: 195000,
    day: 7,
    minuteOfDay: 750,
    topology: {
      gridWidth: 12,
      gridDepth: 12,
      horizontalEdges: { '1,2': 'door' as const, '0,2': 'wall' as const },
      verticalEdges: { '4,0': 'wall' as const, '4,1': 'wall' as const },
      tileZones: { '0,0': 'storage' as const, '5,5': 'retail' as const },
      topologyVersion: 4,
    },
    player: { x: 5.5, z: 6.5, facingY: 0, walkPhase: 0, activeTask: null },
    fixtures: [
      {
        id: 'v2-rack',
        type: 'storage' as const,
        gridX: 0,
        gridZ: 0,
        rotation: 0 as const,
        slots: [],
        storageBins: { 'PROD-01-01': 10 },
        reservedOutBySku: {},
        reservedIncomingUnits: 0,
        assignedCashierId: null,
      },
      {
        id: 'v2-shelf',
        type: 'shelf' as const,
        gridX: 6,
        gridZ: 4,
        rotation: 0 as const,
        slots: [{ skuId: 'PROD-15-01', qty: 4, reservedByCustomerQty: 0, incomingStockerQty: 0 }],
        storageBins: {},
        reservedOutBySku: {},
        reservedIncomingUnits: 0,
        assignedCashierId: null,
      },
    ],
    employees: [
      {
        id: 'emp-v2',
        name: 'Maya',
        assignedTask: 'cashier' as const,
        dailyWageCents: 4000,
        x: 4.5,
        z: 7.5,
      },
    ],
  };

  const upgraded = reconcileLoadedState(legacyV2 as unknown as Partial<StoreState>);
  assert.equal(upgraded.version, 3);
  assert.equal(upgraded.cashCents, 195000);
  // 12x12 spans 3x3 chunks starting at (4,4) -> 9 chunks (15x15 tiles)
  assert.equal(upgraded.topology.ownedChunks.length, 9);
  assert.equal(upgraded.topology.minTileX, 20);
  assert.equal(upgraded.topology.maxTileX, 34);
  assert.equal(upgraded.player.x, 25.5);
  assert.equal(upgraded.player.z, 26.5);
  assert.equal(upgraded.fixtures.find((f) => f.id === 'v2-shelf')!.gridX, 26);
  assert.equal(upgraded.employees[0].x, 24.5);
  assert.ok(upgraded.unlockedCategoryIds.includes('CAT-15'), 'Existing v2 stocked category must stay unlocked');

  // Re-running reconcile on v3 must NOT double-offset (+20)
  const twice = reconcileLoadedState(upgraded);
  assert.equal(twice.player.x, 25.5);
  assert.equal(twice.fixtures.find((f) => f.id === 'v2-shelf')!.gridX, 26);
  assert.equal(twice.topology.ownedChunks.length, 9);

  // Legacy v2 save paused at closing (day 2 settled in history + pendingDayReport) must advance to day 3 without duplicating day 2
  const v2PostClose = reconcileLoadedState({
    ...legacyV2,
    day: 2,
    minuteOfDay: 1200,
    history: [
      {
        day: 2,
        revenueCents: 1000,
        cogsCents: 500,
        grossProfitCents: 500,
        wholesaleSpentCents: 0,
        buildSpentCents: 0,
        refundsReceivedCents: 0,
        wagesPaidCents: 0,
        overtimeWagesPaidCents: 0,
        rentPaidCents: 4500,
        recoveryGrantCents: 0,
        customersServed: 3,
        customersAbandoned: 0,
        itemsSold: 5,
        stockoutMisses: 0,
        netProfitCents: -3500,
        endingCashCents: 80000,
      },
    ],
    pendingDayReport: {
      day: 2,
      revenueCents: 1000,
      cogsCents: 500,
      grossProfitCents: 500,
      wholesaleSpentCents: 0,
      buildSpentCents: 0,
      refundsReceivedCents: 0,
      wagesPaidCents: 0,
      overtimeWagesPaidCents: 0,
      rentPaidCents: 4500,
      recoveryGrantCents: 0,
      customersServed: 3,
      customersAbandoned: 0,
      itemsSold: 5,
      stockoutMisses: 0,
      netProfitCents: -3500,
      endingCashCents: 80000,
    },
  } as unknown as Partial<StoreState>);
  assert.equal(v2PostClose.day, 3);
  assert.equal(v2PostClose.history.length, 1);
});



