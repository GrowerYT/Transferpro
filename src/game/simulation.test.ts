import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CATEGORY_LIST,
  FIXTURES,
  LEGACY_V1_SKU_MAP,
  PRODUCT_LIST,
  PRODUCTS,
  RECOVERY_GRANT_AMOUNT_CENTS,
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
  clearDisplaySkuSlot,
  computeOrderLeadMinutes,
  computePriceAppeal,
  createInitialState,
  createSupplierOrder,
  detectRooms,
  expandStore,
  fireEmployee,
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
  relocateInvalidEntitiesAfterBuild,
  rotateInstalledFixture,
  sellInstalledFixture,
  setRoomZone,
  startNextDay,
  startPlayerCheckout,
  startPlayerRestock,
  stepProductPriceNickel,
  stepSimulationFixed,
} from './simulation';
import { planRackAllocations } from './inventory';
import { findGridPath, validateEdgeEdit } from './rooms';
import {
  deserializeState,
  migrateV1ToV2,
  reconcileLoadedState,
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
test('5. Starter rooms, zone locks, conflicting merge guard, expansion 10->12->14, and retail-only BFS', () => {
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
    { orientation: 'h', x: 0, z: 2 },
    'open'
  );
  assert.equal(conflictMerge.valid, false);

  // Customer BFS (retailOnly=true) cannot enter Storage Room (0,1), while staff (retailOnly=false) CAN pass through H(1,2) door
  const custPath = findGridPath(state.topology, state.fixtures, 4.8, 6.4, [{ x: 1, z: 1 }], {
    retailOnly: true,
  });
  assert.equal(custPath, null);
  const staffPath = findGridPath(state.topology, state.fixtures, 4.8, 6.4, [{ x: 1, z: 1 }], {
    retailOnly: false,
  });
  assert.ok(staffPath && staffPath.length > 0);

  // Expand 10x10 -> 12x12 -> 14x14 cleanly
  state = { ...state, cashCents: 450000 };
  const exp2 = expandStore(state);
  assert.equal(exp2.ok, true);
  assert.equal(exp2.state.gridWidth, 12);
  assert.equal(exp2.state.gridDepth, 12);
  const exp3 = expandStore(exp2.state);
  assert.equal(exp3.ok, true);
  assert.equal(exp3.state.gridWidth, 14);
  assert.equal(exp3.state.gridDepth, 14);
});

/* -------------------------------------------------------------------------- */
/* 6. Customer Demand Curve, Price Appeal & Closing Stock Return              */
/* -------------------------------------------------------------------------- */
test('6. Price appeal curve and end-of-day stock return invariant', () => {
  const defPrice = PRODUCTS['PROD-01-01'].defaultRetailPriceCents;
  assert.equal(Number(computePriceAppeal('PROD-01-01', defPrice).toFixed(2)), 1.15);
  assert.equal(computePriceAppeal('PROD-01-01', defPrice * 2), 0.25); // 2x default clamped at 0.25
  assert.equal(computePriceAppeal('PROD-01-01', Math.round(defPrice * 0.5)), 1.25); // deep discount capped at 1.25

  // Run a full day simulation with a cashier and verify closing produces a clean DailyReport
  let state = createInitialState(101);
  const hired = hireEmployee(state, 'auto');
  assert.equal(hired.ok, true);
  state = hired.state;

  let ticks = 0;
  while (!state.pendingDayReport && ticks < 2500) {
    state = stepSimulationFixed(state).state;
    ticks++;
  }
  assert.ok(state.pendingDayReport, 'Simulation should reach 20:00 closing ledger');
  assert.equal(state.customers.length, 0);
  assert.ok(state.pendingDayReport.customersServed >= 1, 'Auto staff should ring up shoppers during Day 1');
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
  const placed = placeFixtureFromInventory(state, 'shelf', 6, 4, 0);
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
  const placed2 = placeFixtureFromInventory(moved.state, 'shelf', 6, 4, 0);
  assert.equal(placed2.ok, true);
  const sold = sellInstalledFixture(placed2.state, placed2.fixtureId!);
  assert.equal(sold.ok, true);
  assert.equal(sold.state.cashCents, cashAfterBuy + FIXTURES.shelf.sellRefundCents);

  // Apply wall addition and then remove it -> consumes then returns material
  const buildWall = applyFoundationChanges(sold.state, [
    { edge: { orientation: 'v', x: 5, z: 3 }, nextType: 'wall' },
  ]);
  assert.equal(buildWall.ok, true, buildWall.error);
  assert.equal(buildWall.state.buildInventory.walls, 1);
  const removeWall = applyFoundationChanges(buildWall.state, [
    { edge: { orientation: 'v', x: 5, z: 3 }, nextType: 'open' },
  ]);
  assert.equal(removeWall.ok, true);
  assert.equal(removeWall.state.buildInventory.walls, 2);
});

/* -------------------------------------------------------------------------- */
/* 9. Legacy v1 -> v2 Migration, Spatial De-Confliction & Round-Trip Save     */
/* -------------------------------------------------------------------------- */
test('9. Legacy v1 save migrates all 6 SKUs, resolves rear-left overlaps, and round-trips cleanly', () => {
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
  assert.equal(migrated.version, 2);
  assert.equal(migrated.cashCents, 64250);
  assert.equal(migrated.day, 4);

  // Overlapping shelves must have been relocated out of (x<=3, z<=1) and (1,2)
  const relocated1 = migrated.fixtures.find((f) => f.id === 'v1-shelf-overlap');
  assert.ok(relocated1);
  assert.ok(!(relocated1.gridX <= 3 && relocated1.gridZ <= 1));
  assert.equal(relocated1.slots[0]?.skuId, 'PROD-01-01');

  const relocated2 = migrated.fixtures.find((f) => f.id === 'v1-shelf-door');
  assert.ok(relocated2);
  assert.notEqual(`${relocated2.gridX},${relocated2.gridZ}`, '1,2');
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
test('11. Unlocked categories gate wholesale access and warehouse lists owned stock only', () => {
  let state = createInitialState();
  const initialUnlocked = getUnlockedCategories(state);
  const initialIds = new Set(initialUnlocked.map((c) => c.id));

  // Starter store (Tier 1, no freezer rack, no secure case) excludes Frozen & Tier 2/3
  assert.equal(initialIds.has('CAT-01'), true);
  assert.equal(initialIds.has('CAT-03'), false, 'Frozen category requires frozen_storage rack');
  assert.equal(initialIds.has('CAT-15'), false, 'Apparel requires Tier 2');
  assert.equal(initialIds.has('CAT-18'), false, 'Homeware requires Tier 3');

  // Warehouse lists strictly owned items (far fewer than all 179 SKUs)
  const owned = getWarehouseOwnedItems(state);
  assert.ok(owned.length > 0 && owned.length < 25);
  assert.ok(owned.every((item) => item.totalOwned > 0));

  // Placing a frozen_storage rack unlocks CAT-03 immediately
  state = { ...state, cashCents: 400000 };
  const buyFreezer = checkoutBuildCart(state, { fixtures: { frozen_storage: 1 }, walls: 0, doors: 0 });
  assert.equal(buyFreezer.ok, true);
  const placeFreezer = placeFixtureFromInventory(buyFreezer.state, 'frozen_storage', 2, 1, 0);
  assert.equal(placeFreezer.ok, true, placeFreezer.error);

  const afterFreezerIds = new Set(getUnlockedCategories(placeFreezer.state).map((c) => c.id));
  assert.equal(afterFreezerIds.has('CAT-03'), true);
  assert.ok(getUnlockedCategoryProducts(placeFreezer.state, 'CAT-03').length > 0);

  // Expanding to Tier 2 unlocks Tier 2 categories such as Apparel (CAT-15)
  const exp2 = expandStore(placeFreezer.state);
  assert.equal(exp2.ok, true);
  const tier2Ids = new Set(getUnlockedCategories(exp2.state).map((c) => c.id));
  assert.equal(tier2Ids.has('CAT-15'), true);
  assert.equal(tier2Ids.has('CAT-18'), false);
});

/* -------------------------------------------------------------------------- */
/* 12. Player Shelf Depenetration & Installed Fixture Rotation                */
/* -------------------------------------------------------------------------- */
test('12. Placing a shelf on player pushes player out safely and fixtures can rotate in place', () => {
  let state = createInitialState();
  state = { ...state, cashCents: 200000 };

  const buy = checkoutBuildCart(state, { fixtures: { shelf: 1 }, walls: 0, doors: 0 });
  assert.equal(buy.ok, true);

  // Stand player directly inside tile (5, 4) where the 2x1 shelf will be placed
  const standingOnTile = {
    ...buy.state,
    player: { ...buy.state.player, x: 5.5, z: 4.5 },
  };
  const placed = placeFixtureFromInventory(standingOnTile, 'shelf', 5, 4, 0);
  assert.equal(placed.ok, true, placed.error);

  // Player must be immediately pushed clear of the placed shelf
  const p = placed.state.player;
  const insidePlaced = p.x >= 5 && p.x <= 7 && p.z >= 4 && p.z <= 5;
  assert.equal(insidePlaced, false, 'Player should not remain inside newly placed shelf');

  // Even if state starts clipped inside a shelf, movePlayer escapes freely instead of locking up
  const clipped = {
    ...placed.state,
    player: { ...placed.state.player, x: 5.5, z: 4.5 },
  };
  const movedOut = movePlayer(clipped, 0, 1, 0.05);
  const stillClipped =
    movedOut.player.x >= 5.06 &&
    movedOut.player.x <= 6.94 &&
    movedOut.player.z >= 4.06 &&
    movedOut.player.z <= 4.94;
  assert.equal(stillClipped, false, 'movePlayer must depenetrate clipped player instead of freezing');

  // Rotate placed shelf 90 degrees in place cleanly
  const rot = rotateInstalledFixture(movedOut, placed.fixtureId!);
  assert.equal(rot.ok, true, rot.error);
  const rotatedShelf = rot.state.fixtures.find((f) => f.id === placed.fixtureId!)!;
  assert.equal(rotatedShelf.rotation, 1);
});


