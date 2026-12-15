import {
  AUTO_LOW_STOCK_THRESHOLD,
  computeEmployeeLevel,
  FIXTURES,
  PLAYER_RADIUS,
  PRODUCTS,
  STOCKER_MAX_CARRY,
} from './catalog';
import {
  depositStockToCompatibleRacks,
  getCompatibleRacksForSku,
  getDisplayBalancedSlotTarget,
  getDisplayRemainingCapacity,
  getDisplayTotalUnits,
  getRackAvailableSkuUnits,
} from './inventory';
import {
  findGridPath,
  findNearestValidTile,
  getEdgeBetween,
  getEntranceCoords,
  getFixtureAccessTiles,
  getFixtureBackTiles,
  getFixtureCenter,
  getTileZone,
  resolveActorCollisionEscape,
} from './rooms';
import type {
  Customer,
  Employee,
  PlacedFixture,
  ProductId,
  SimEvent,
  StoreState,
} from './types';

function moveEmployeeAlongPath(
  emp: Employee,
  topology: StoreState['topology'],
  speed: number,
  dt: number,
  nextSeqRef: { seq: number },
  events: SimEvent[]
): boolean {
  let stepRemaining = speed * dt;
  while (stepRemaining > 0 && emp.path.length > 0) {
    const prevTileX = Math.floor(emp.x);
    const prevTileZ = Math.floor(emp.z);
    const wp = emp.path[0];
    const tx = wp.x + 0.5;
    const tz = wp.z + 0.5;
    const dx = tx - emp.x;
    const dz = tz - emp.z;
    const dist = Math.hypot(dx, dz);
    if (dist > 0.001) {
      emp.facingY = Math.atan2(dx, dz);
    }
    if (dist <= stepRemaining || dist < 0.06) {
      emp.x = tx;
      emp.z = tz;
      emp.walkPhase += dist * 5.0;
      stepRemaining -= dist;
      emp.path.shift();
      // Emit door cue when crossing an interior door edge
      if (Math.abs(wp.x - prevTileX) + Math.abs(wp.z - prevTileZ) === 1) {
        const edge = getEdgeBetween(topology, prevTileX, prevTileZ, wp.x, wp.z);
        if (edge === 'door') {
          events.push({ id: nextSeqRef.seq++, type: 'door_open', x: tx, z: tz });
        }
      }
    } else {
      const ratio = stepRemaining / dist;
      emp.x += dx * ratio;
      emp.z += dz * ratio;
      emp.walkPhase += stepRemaining * 5.0;
      stepRemaining = 0;
    }
  }
  return emp.path.length === 0;
}

export function releaseEmployeeReservationsAndCargo(
  emp: Employee,
  fixtures: PlacedFixture[],
  receivingBuffer: Record<ProductId, number>
): void {
  // Release any checkout lane assignment
  for (const f of fixtures) {
    if (f.assignedCashierId === emp.id) f.assignedCashierId = null;
  }

  // Release reserved incoming display capacity if stocker was mid-trip
  if (emp.targetFixtureId && emp.carryingSkuId && emp.carryingQty > 0) {
    const dest = fixtures.find((f) => f.id === emp.targetFixtureId);
    const slot = dest?.slots.find((s) => s.skuId === emp.carryingSkuId);
    if (slot) {
      slot.incomingStockerQty = Math.max(0, slot.incomingStockerQty - emp.carryingQty);
    }
  }

  // If employee was still walking to rack to fetch, release source rack reservedOut
  if (emp.state === 'fetching_stock' && emp.sourceRackId && emp.carryingSkuId && emp.carryingQty > 0) {
    const rack = fixtures.find((f) => f.id === emp.sourceRackId);
    if (rack) {
      rack.reservedOutBySku[emp.carryingSkuId] = Math.max(
        0,
        (rack.reservedOutBySku[emp.carryingSkuId] ?? 0) - emp.carryingQty
      );
    }
  } else if (
    (emp.state === 'delivering_stock' || emp.state === 'shelving') &&
    emp.carryingSkuId &&
    emp.carryingQty > 0
  ) {
    // Physically carried units return safely to compatible storage rack (or receiving buffer)
    const overflow = depositStockToCompatibleRacks(fixtures, emp.carryingSkuId, emp.carryingQty);
    if (overflow > 0) {
      receivingBuffer[emp.carryingSkuId] = (receivingBuffer[emp.carryingSkuId] ?? 0) + overflow;
    }
  }

  emp.carryingSkuId = null;
  emp.carryingQty = 0;
  emp.sourceRackId = null;
  emp.targetFixtureId = null;
  emp.targetCustomerId = null;
  emp.workElapsedMinutes = 0;
  emp.workDurationMinutes = 0;
  emp.path = [];
  emp.state = 'standing';
}

interface StockingCandidate {
  display: PlacedFixture;
  skuId: ProductId;
  sourceRack: PlacedFixture;
  units: number;
  fillRatio: number;
  pathToRack: Array<{ x: number; z: number }>;
}

function findBestStockingTrip(
  state: StoreState,
  fixtures: PlacedFixture[],
  emp: Employee,
  onlyLowDisplays: boolean
): { candidate: StockingCandidate | null; blockedByTopology: boolean } {
  let best: StockingCandidate | null = null;
  let sawUnreachableWithStock = false;

  for (const disp of fixtures) {
    const def = FIXTURES[disp.type];
    if (!def.isDisplay || disp.slots.length === 0) continue;
    if (getTileZone(state.topology, disp.gridX, disp.gridZ) !== 'retail') continue;

    const totalDisplayUnits = getDisplayTotalUnits(disp);
    const totalFillRatio = totalDisplayUnits / def.capacity;
    const remainingCap = getDisplayRemainingCapacity(disp);
    if (remainingCap <= 0) continue;

    const slotTarget = def.slotCapacity || 10;

    for (const slot of disp.slots) {
      const effectiveQty = slot.qty + slot.incomingStockerQty;
      const slotFillRatio = effectiveQty / slotTarget;
      if (best && slotFillRatio >= best.fillRatio) continue;
      if (onlyLowDisplays && totalFillRatio > AUTO_LOW_STOCK_THRESHOLD && slotFillRatio > AUTO_LOW_STOCK_THRESHOLD) {
        continue;
      }
      const need = Math.min(Math.max(0, slotTarget - effectiveQty), STOCKER_MAX_CARRY);
      if (need <= 0) continue;

      const compatibleRacks = getCompatibleRacksForSku(fixtures, slot.skuId);
      for (const rack of compatibleRacks) {
        const avail = getRackAvailableSkuUnits(rack, slot.skuId);
        if (avail <= 0) continue;

        // Check reachability to rack AND from rack to display
        const rackAccess = getFixtureAccessTiles(state.topology, fixtures, rack);
        const dispAccess = getFixtureAccessTiles(state.topology, fixtures, disp, 'retail');
        if (rackAccess.length === 0 || dispAccess.length === 0) {
          sawUnreachableWithStock = true;
          continue;
        }
        const pathToRack = findGridPath(state.topology, fixtures, emp.x, emp.z, rackAccess);
        if (!pathToRack) {
          sawUnreachableWithStock = true;
          continue;
        }
        const rackStart = pathToRack[pathToRack.length - 1] ?? { x: Math.floor(emp.x), z: Math.floor(emp.z) };
        const pathToDisp = findGridPath(state.topology, fixtures, rackStart.x, rackStart.z, dispAccess);
        if (!pathToDisp) {
          sawUnreachableWithStock = true;
          continue;
        }

        const take = Math.min(need, avail, STOCKER_MAX_CARRY);
        if (!best || slotFillRatio < best.fillRatio) {
          best = {
            display: disp,
            skuId: slot.skuId,
            sourceRack: rack,
            units: take,
            fillRatio: slotFillRatio,
            pathToRack,
          };
        }
        break;
      }
    }
  }

  return { candidate: best, blockedByTopology: !best && sawUnreachableWithStock };
}

function findUnclaimedCheckoutLane(
  state: StoreState,
  fixtures: PlacedFixture[],
  customers: Customer[],
  emp: Employee,
  requireWaitingQueue: boolean
): { lane: PlacedFixture; path: Array<{ x: number; z: number }> } | null {
  const lanes = fixtures.filter(
    (f) =>
      f.type === 'checkout' &&
      getTileZone(state.topology, f.gridX, f.gridZ) === 'retail' &&
      (!f.assignedCashierId || f.assignedCashierId === emp.id)
  );
  if (lanes.length === 0) return null;

  let bestLane: PlacedFixture | null = null;
  let bestPath: Array<{ x: number; z: number }> | null = null;
  let bestQueue = -1;

  for (const lane of lanes) {
    // Do not steal a lane currently being operated by a player manual checkout task
    if (
      state.player.activeTask &&
      state.player.activeTask.kind === 'checkout' &&
      state.player.activeTask.fixtureId === lane.id
    ) {
      continue;
    }
    const queueCount = customers.filter(
      (c) => c.checkoutFixtureId === lane.id && c.state === 'queuing' && c.basket.length > 0
    ).length;
    if (requireWaitingQueue && queueCount <= 0) continue;

    // Prefer rear/side cashier standing tile, falling back to any access tile
    const backTiles = getFixtureBackTiles(lane.type, lane.gridX, lane.gridZ, lane.rotation);
    const accessTiles = getFixtureAccessTiles(state.topology, fixtures, lane, 'retail');
    const postTiles = backTiles.filter((bt) =>
      accessTiles.some((at) => at.x === bt.x && at.z === bt.z)
    );
    const path = findGridPath(
      state.topology,
      fixtures,
      emp.x,
      emp.z,
      postTiles.length > 0 ? postTiles : accessTiles
    );
    if (!path) continue;

    if (queueCount > bestQueue) {
      bestQueue = queueCount;
      bestLane = lane;
      bestPath = path;
    }
  }

  return bestLane && bestPath ? { lane: bestLane, path: bestPath } : null;
}

export function stepEmployees(
  state: StoreState,
  fixtures: PlacedFixture[],
  employees: Employee[],
  customers: Customer[],
  receivingBuffer: Record<ProductId, number>,
  dt: number,
  deltaMinutes: number,
  nextSeqRef: { seq: number },
  events: SimEvent[]
): {
  revenueAddedCents: number;
  cogsAddedCents: number;
  customersServedAdded: number;
  itemsSoldAdded: number;
  ratingDelta: number;
} {
  let revenueAddedCents = 0;
  let cogsAddedCents = 0;
  let customersServedAdded = 0;
  let itemsSoldAdded = 0;
  let ratingDelta = 0;

  const moveSpeed = 2.65;
  const entrance = getEntranceCoords(state.gridWidth, state.gridDepth);

  for (const emp of employees) {
    // 1. IDLE role strictly performs zero tasks
    if (emp.assignedTask === 'idle') {
      emp.resolvedTask = 'idle';
      if (emp.carryingSkuId || emp.targetFixtureId) {
        releaseEmployeeReservationsAndCargo(emp, fixtures, receivingBuffer);
      }
      emp.state = 'standing';
      emp.walkPhase = 0;
      continue;
    }

    // 2. Continue any committed in-progress stocking or checkout work (anti-thrashing)
    if (
      emp.state === 'fetching_stock' ||
      emp.state === 'delivering_stock' ||
      emp.state === 'shelving'
    ) {
      stepCommittedStocking(emp, state, fixtures, receivingBuffer, moveSpeed, dt, deltaMinutes, nextSeqRef, events);
      continue;
    }

    if (emp.state === 'working' && emp.targetCustomerId) {
      const res = stepCommittedCheckout(emp, state, fixtures, customers, deltaMinutes, entrance, nextSeqRef, events);
      revenueAddedCents += res.revenueCents;
      cogsAddedCents += res.cogsCents;
      customersServedAdded += res.served;
      itemsSoldAdded += res.items;
      ratingDelta += res.ratingDelta;
      continue;
    }

    // 3. Evaluate role / Auto priority scheduler
    if (emp.assignedTask === 'cashier') {
      emp.resolvedTask = 'cashier';
      runCashierBranch(emp, state, fixtures, customers, moveSpeed, dt, deltaMinutes, nextSeqRef, events);
      continue;
    }

    if (emp.assignedTask === 'stocker') {
      emp.resolvedTask = 'stocker';
      runStockerBranch(emp, state, fixtures, receivingBuffer, false, nextSeqRef, events);
      continue;
    }

    if (emp.assignedTask === 'auto') {
      // Priority 1: Unclaimed checkout lane with queued shoppers
      const urgentLane = findUnclaimedCheckoutLane(state, fixtures, customers, emp, true);
      if (urgentLane) {
        // Release any previous lane if switching
        for (const f of fixtures) {
          if (f.assignedCashierId === emp.id && f.id !== urgentLane.lane.id) {
            f.assignedCashierId = null;
          }
        }
        emp.resolvedTask = 'cashier';
        emp.blockedTopologyVersion = null;
        urgentLane.lane.assignedCashierId = emp.id;
        emp.targetFixtureId = urgentLane.lane.id;
        emp.path = urgentLane.path;
        emp.state = 'walking_to_post';
        runCashierBranch(emp, state, fixtures, customers, moveSpeed, dt, deltaMinutes, nextSeqRef, events);
        continue;
      }

      // Release idle checkout claim if Auto has no queue so stocking can proceed
      for (const f of fixtures) {
        if (f.assignedCashierId === emp.id) f.assignedCashierId = null;
      }
      emp.targetFixtureId = null;

      // Priority 2: Low display (<= 35% full) with compatible storage stock
      const startedStock = runStockerBranch(emp, state, fixtures, receivingBuffer, true, nextSeqRef, events);
      if (startedStock) {
        emp.resolvedTask = 'stocker';
        continue;
      }

      // Priority 3: Tidy overflow receivingBuffer into compatible racks if any
      const tidied = tidyReceivingBufferUnit(fixtures, receivingBuffer);
      if (tidied) {
        emp.resolvedTask = 'stocker';
        continue;
      }

      // Priority 4: Idle cleanly out of doorways
      emp.resolvedTask = 'idle';
      if (emp.state !== 'blocked_idle') {
        emp.state = 'standing';
        emp.walkPhase = 0;
      }
    }
  }

  return {
    revenueAddedCents,
    cogsAddedCents,
    customersServedAdded,
    itemsSoldAdded,
    ratingDelta,
  };
}

function tidyReceivingBufferUnit(
  fixtures: PlacedFixture[],
  receivingBuffer: Record<ProductId, number>
): boolean {
  for (const [skuId, qty] of Object.entries(receivingBuffer)) {
    if (qty <= 0) continue;
    const leftover = depositStockToCompatibleRacks(fixtures, skuId, qty);
    if (leftover < qty) {
      if (leftover <= 0) delete receivingBuffer[skuId];
      else receivingBuffer[skuId] = leftover;
      return true;
    }
  }
  return false;
}

function runCashierBranch(
  emp: Employee,
  state: StoreState,
  fixtures: PlacedFixture[],
  customers: Customer[],
  moveSpeed: number,
  dt: number,
  _deltaMinutes: number,
  nextSeqRef: { seq: number },
  events: SimEvent[]
): void {
  let lane = fixtures.find(
    (f) => f.id === emp.targetFixtureId && f.type === 'checkout' && (!f.assignedCashierId || f.assignedCashierId === emp.id)
  );
  if (!lane) {
    const found = findUnclaimedCheckoutLane(state, fixtures, customers, emp, false);
    if (!found) {
      emp.state = 'standing';
      emp.walkPhase = 0;
      return;
    }
    lane = found.lane;
    lane.assignedCashierId = emp.id;
    emp.targetFixtureId = lane.id;
    emp.path = found.path;
    emp.state = 'walking_to_post';
  }

  if (emp.state === 'walking_to_post' && emp.path.length > 0) {
    const arrived = moveEmployeeAlongPath(emp, state.topology, moveSpeed, dt, nextSeqRef, events);
    if (!arrived) return;
  }

  // Stand at post and look for first queued customer at this lane
  emp.state = 'working';
  emp.walkPhase = 0;
  const center = getFixtureCenter(lane);
  emp.facingY = Math.atan2(center.x - emp.x, center.z - emp.z);

  // Do not collide with active player manual ring-up on this lane
  if (
    state.player.activeTask &&
    state.player.activeTask.kind === 'checkout' &&
    state.player.activeTask.fixtureId === lane.id
  ) {
    return;
  }

  const queued = customers.find(
    (c) => c.checkoutFixtureId === lane!.id && c.state === 'queuing' && c.basket.length > 0
  );
  if (queued) {
    const totalItems = queued.basket.reduce((s, item) => s + item.qty, 0);
    queued.state = 'checking_out';
    emp.targetCustomerId = queued.id;
    emp.workElapsedMinutes = 0;
    const speedScale = 1 / (1 + 0.035 * ((emp.level || 1) - 1));
    emp.workDurationMinutes = (5 + 1.5 * totalItems) * speedScale;
  }
}

function awardEmployeeXp(
  emp: Employee,
  addedXp: number,
  events: SimEvent[],
  nextSeqRef: { seq: number }
) {
  const oldLevel = emp.level || 1;
  const newXp = (emp.xp || 0) + addedXp;
  const res = computeEmployeeLevel(newXp);
  emp.xp = newXp;
  emp.level = res.level;
  if (res.level > oldLevel) {
    events.push({
      id: nextSeqRef.seq++,
      type: 'grant',
      label: `${emp.name} reached Level ${res.level}!`,
    });
  }
}

function stepCommittedCheckout(
  emp: Employee,
  state: StoreState,
  fixtures: PlacedFixture[],
  customers: Customer[],
  deltaMinutes: number,
  entrance: { x: number; z: number },
  nextSeqRef: { seq: number },
  events: SimEvent[]
): { revenueCents: number; cogsCents: number; served: number; items: number; ratingDelta: number } {
  const customer = customers.find((c) => c.id === emp.targetCustomerId);
  const lane = fixtures.find((f) => f.id === emp.targetFixtureId);
  if (!customer || !lane || customer.basket.length === 0) {
    emp.targetCustomerId = null;
    emp.workElapsedMinutes = 0;
    emp.workDurationMinutes = 0;
    emp.state = 'standing';
    return { revenueCents: 0, cogsCents: 0, served: 0, items: 0, ratingDelta: 0 };
  }

  emp.walkPhase = 0;
  emp.workElapsedMinutes += deltaMinutes;
  if (emp.workElapsedMinutes < emp.workDurationMinutes) {
    return { revenueCents: 0, cogsCents: 0, served: 0, items: 0, ratingDelta: 0 };
  }

  // Complete sale atomically
  let revenueCents = 0;
  let cogsCents = 0;
  let items = 0;
  for (const b of customer.basket) {
    revenueCents += b.unitPriceCents * b.qty;
    cogsCents += b.unitWholesaleCents * b.qty;
    items += b.qty;
  }

  customer.basket = [];
  customer.satisfied = true;
  customer.checkoutFixtureId = null;
  customer.state = 'leaving';
  const exitPath =
    findGridPath(state.topology, fixtures, customer.x, customer.z, [entrance], {
      retailOnly: true,
    }) ?? [entrance];
  exitPath.push({ x: entrance.x, z: state.gridDepth + 2 });
  customer.path = exitPath;

  const center = getFixtureCenter(lane);
  events.push({
    id: nextSeqRef.seq++,
    type: 'sale',
    x: center.x,
    z: center.z,
    amountCents: revenueCents,
    label: `+$${(revenueCents / 100).toFixed(2)}`,
  });

  emp.targetCustomerId = null;
  emp.workElapsedMinutes = 0;
  emp.workDurationMinutes = 0;
  if (emp.assignedTask === 'auto') {
    emp.state = 'standing';
  }

  awardEmployeeXp(emp, 120 + 25 * items, events, nextSeqRef);

  return { revenueCents, cogsCents, served: 1, items, ratingDelta: 0.03 };
}

function runStockerBranch(
  emp: Employee,
  state: StoreState,
  fixtures: PlacedFixture[],
  _receivingBuffer: Record<ProductId, number>,
  onlyLowDisplays: boolean,
  nextSeqRef: { seq: number },
  events: SimEvent[]
): boolean {
  // Topology-version blocked cache so unreachable rooms don't spam BFS every tick
  if (
    emp.state === 'blocked_idle' &&
    emp.blockedTopologyVersion === state.topology.topologyVersion
  ) {
    emp.walkPhase = 0;
    return false;
  }

  const { candidate, blockedByTopology } = findBestStockingTrip(
    state,
    fixtures,
    emp,
    onlyLowDisplays
  );

  if (!candidate) {
    if (blockedByTopology) {
      emp.state = 'blocked_idle';
      emp.blockedTopologyVersion = state.topology.topologyVersion;
      emp.walkPhase = 0;
      events.push({
        id: nextSeqRef.seq++,
        type: 'blocked_staff',
        x: emp.x,
        z: emp.z,
        label: `${emp.name} cannot reach Storage Room — check doorways`,
      });
    } else {
      emp.state = 'standing';
      emp.blockedTopologyVersion = null;
      emp.walkPhase = 0;
    }
    return false;
  }

  // Reserve atomically on BOTH source rack (reservedOut) and target display slot (incomingStockerQty)
  const slot = candidate.display.slots.find((s) => s.skuId === candidate.skuId);
  if (!slot) return false;

  candidate.sourceRack.reservedOutBySku[candidate.skuId] =
    (candidate.sourceRack.reservedOutBySku[candidate.skuId] ?? 0) + candidate.units;
  slot.incomingStockerQty += candidate.units;

  emp.blockedTopologyVersion = null;
  emp.sourceRackId = candidate.sourceRack.id;
  emp.targetFixtureId = candidate.display.id;
  emp.carryingSkuId = candidate.skuId;
  emp.carryingQty = candidate.units;
  emp.path = candidate.pathToRack;
  emp.state = 'fetching_stock';
  return true;
}

function stepCommittedStocking(
  emp: Employee,
  state: StoreState,
  fixtures: PlacedFixture[],
  receivingBuffer: Record<ProductId, number>,
  moveSpeed: number,
  dt: number,
  deltaMinutes: number,
  nextSeqRef: { seq: number },
  events: SimEvent[]
): void {
  if (emp.state === 'fetching_stock') {
    const arrived = moveEmployeeAlongPath(emp, state.topology, moveSpeed, dt, nextSeqRef, events);
    if (!arrived) return;

    const rack = fixtures.find((f) => f.id === emp.sourceRackId);
    const disp = fixtures.find((f) => f.id === emp.targetFixtureId);
    const skuId = emp.carryingSkuId;
    if (!rack || !disp || !skuId || emp.carryingQty <= 0) {
      releaseEmployeeReservationsAndCargo(emp, fixtures, receivingBuffer);
      return;
    }

    // Move units from rack stock into employee hands
    const availableInRack = rack.storageBins[skuId] ?? 0;
    const picked = Math.min(emp.carryingQty, availableInRack);
    const shortfall = emp.carryingQty - picked;

    rack.reservedOutBySku[skuId] = Math.max(0, (rack.reservedOutBySku[skuId] ?? 0) - emp.carryingQty);
    rack.storageBins[skuId] = availableInRack - picked;
    if (rack.storageBins[skuId] <= 0) delete rack.storageBins[skuId];

    const slot = disp.slots.find((s) => s.skuId === skuId);
    if (shortfall > 0 && slot) {
      slot.incomingStockerQty = Math.max(0, slot.incomingStockerQty - shortfall);
    }

    if (picked <= 0) {
      releaseEmployeeReservationsAndCargo(emp, fixtures, receivingBuffer);
      return;
    }

    emp.carryingQty = picked;
    const dispAccess = getFixtureAccessTiles(state.topology, fixtures, disp, 'retail');
    const path = findGridPath(state.topology, fixtures, emp.x, emp.z, dispAccess);
    if (!path) {
      // Return picked stock immediately if door was blocked
      releaseEmployeeReservationsAndCargo(emp, fixtures, receivingBuffer);
      emp.state = 'blocked_idle';
      emp.blockedTopologyVersion = state.topology.topologyVersion;
      return;
    }

    emp.path = path;
    emp.state = 'delivering_stock';
    return;
  }

  if (emp.state === 'delivering_stock') {
    const arrived = moveEmployeeAlongPath(emp, state.topology, moveSpeed, dt, nextSeqRef, events);
    if (!arrived) return;

    const disp = fixtures.find((f) => f.id === emp.targetFixtureId);
    if (!disp || !emp.carryingSkuId) {
      releaseEmployeeReservationsAndCargo(emp, fixtures, receivingBuffer);
      return;
    }
    const center = getFixtureCenter(disp);
    emp.facingY = Math.atan2(center.x - emp.x, center.z - emp.z);
    emp.state = 'shelving';
    emp.walkPhase = 0;
    emp.workElapsedMinutes = 0;
    const speedScale = 1 / (1 + 0.035 * ((emp.level || 1) - 1));
    emp.workDurationMinutes = (2 + 0.5 * emp.carryingQty) * speedScale * 0.667;
    return;
  }

  if (emp.state === 'shelving') {
    emp.walkPhase = 0;
    emp.workElapsedMinutes += deltaMinutes;
    if (emp.workElapsedMinutes < emp.workDurationMinutes) return;

    const disp = fixtures.find((f) => f.id === emp.targetFixtureId);
    const skuId = emp.carryingSkuId;
    const slot = disp?.slots.find((s) => s.skuId === skuId);

    if (disp && skuId && slot) {
      slot.incomingStockerQty = Math.max(0, slot.incomingStockerQty - emp.carryingQty);
      const room = Math.max(0, FIXTURES[disp.type].capacity - getDisplayTotalUnits(disp));
      const added = Math.min(room, emp.carryingQty);
      slot.qty += added;
      const leftover = emp.carryingQty - added;
      if (leftover > 0) {
        const overflow = depositStockToCompatibleRacks(fixtures, skuId, leftover);
        if (overflow > 0) {
          receivingBuffer[skuId] = (receivingBuffer[skuId] ?? 0) + overflow;
        }
      }
      if (added > 0) {
        const center = getFixtureCenter(disp);
        events.push({
          id: nextSeqRef.seq++,
          type: 'restock',
          x: center.x,
          z: center.z,
          label: `+${added} ${PRODUCTS[skuId].shortName}`,
        });
      }
    } else if (skuId && emp.carryingQty > 0) {
      const overflow = depositStockToCompatibleRacks(fixtures, skuId, emp.carryingQty);
      if (overflow > 0) {
        receivingBuffer[skuId] = (receivingBuffer[skuId] ?? 0) + overflow;
      }
    }

    awardEmployeeXp(emp, 100 + 20 * emp.carryingQty, events, nextSeqRef);

    emp.carryingSkuId = null;
    emp.carryingQty = 0;
    emp.sourceRackId = null;
    emp.targetFixtureId = null;
    emp.workElapsedMinutes = 0;
    emp.workDurationMinutes = 0;
    emp.state = 'standing';
  }
}

export function relocateInvalidEntitiesAfterBuild(state: StoreState): StoreState {
  const customers = state.customers.map((c) => {
    const tx = Math.floor(c.x);
    const tz = Math.floor(c.z);
    const inBounds = tx >= 0 && tz >= 0 && tx < state.gridWidth && tz < state.gridDepth;
    if (!inBounds) return c;
    if (getTileZone(state.topology, tx, tz) !== 'retail') {
      const safe = findNearestValidTile(state.topology, state.fixtures, c.x, c.z, 'retail');
      return { ...c, x: safe.x + 0.5, z: safe.z + 0.5, path: [] };
    }
    return c;
  });

  const employees = state.employees.map((e) => ({
    ...e,
    blockedTopologyVersion: null,
  }));

  const escapedPlayerPos = resolveActorCollisionEscape(
    state.topology,
    state.fixtures,
    state.player.x,
    state.player.z,
    PLAYER_RADIUS
  );
  const playerMoved =
    escapedPlayerPos.x !== state.player.x || escapedPlayerPos.z !== state.player.z;

  return {
    ...state,
    player: playerMoved
      ? {
          ...state.player,
          x: escapedPlayerPos.x,
          z: escapedPlayerPos.z,
          walkPhase: 0,
        }
      : state.player,
    customers,
    employees,
  };
}
