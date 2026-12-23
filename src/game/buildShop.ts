import { DOOR_COST_CENTS, FIXTURES, PLAYER_RADIUS, WALL_COST_CENTS } from './catalog';
import { depositStockToCompatibleRacks, prepareFixtureRemovalOrMove } from './inventory';
import {
  canPlaceFixture,
  detectRooms,
  edgeKey,
  getEdgeType,
  getFloorTopology,
  resolveActorCollisionEscape,
  syncFloorZeroMirror,
  syncTileZonesFromRooms,
  validateEdgeEdit,
  type EdgeSpec,
} from './rooms';
import { formatMoney } from './rng';
import type {
  FixtureType,
  PlacedFixture,
  RotationQuarter,
  StoreState,
} from './types';

export interface BuildCart {
  fixtures: Partial<Record<FixtureType, number>>;
  walls: number;
  doors: number;
}

export function computeBuildCartTotalCents(cart: BuildCart): number {
  let total = (cart.walls || 0) * WALL_COST_CENTS + (cart.doors || 0) * DOOR_COST_CENTS;
  for (const [type, qty] of Object.entries(cart.fixtures)) {
    if (!qty || qty <= 0) continue;
    const def = FIXTURES[type as FixtureType];
    if (def) total += def.costCents * qty;
  }
  return total;
}

/**
 * Purchases Utilities & Foundations from the Build Shop cart into Build / Foundation inventories.
 * Deducts cash ONCE; subsequent placement from inventory costs $0.
 */
export function checkoutBuildCart(
  state: StoreState,
  cart: BuildCart
): { state: StoreState; ok: boolean; spentCents: number; error?: string } {
  const totalCents = computeBuildCartTotalCents(cart);
  if (totalCents <= 0) {
    return { state, ok: false, spentCents: 0, error: 'Your Build Shop cart is empty.' };
  }
  if (state.cashCents < totalCents) {
    return {
      state,
      ok: false,
      spentCents: 0,
      error: `Need ${formatMoney(totalCents)} to purchase cart (have ${formatMoney(state.cashCents)}).`,
    };
  }

  const nextFixturesInv = { ...state.buildInventory.fixtures };
  for (const [type, qty] of Object.entries(cart.fixtures)) {
    if (!qty || qty <= 0) continue;
    const ft = type as FixtureType;
    nextFixturesInv[ft] = (nextFixturesInv[ft] ?? 0) + Math.floor(qty);
  }

  return {
    ok: true,
    spentCents: totalCents,
    state: {
      ...state,
      cashCents: state.cashCents - totalCents,
      todayBuildSpentCents: state.todayBuildSpentCents + totalCents,
      buildInventory: {
        fixtures: nextFixturesInv,
        walls: state.buildInventory.walls + Math.floor(cart.walls || 0),
        doors: state.buildInventory.doors + Math.floor(cart.doors || 0),
      },
    },
  };
}

/**
 * Places an owned fixture from Build Inventory onto the floorplan (never charges cash again).
 */
export function placeFixtureFromInventory(
  state: StoreState,
  type: FixtureType,
  gridX: number,
  gridZ: number,
  rotation: RotationQuarter,
  floor = state.activeFloor ?? 0
): { state: StoreState; ok: boolean; fixtureId?: string; error?: string } {
  const owned = state.buildInventory.fixtures[type] ?? 0;
  if (owned <= 0) {
    return {
      state,
      ok: false,
      error: `No ${FIXTURES[type].name} in Build Inventory. Purchase one in the Build Shop first.`,
    };
  }

  const check = canPlaceFixture(state, type, gridX, gridZ, rotation, undefined, floor);
  if (!check.valid) {
    return { state, ok: false, error: check.reason };
  }

  const id = `fix-${type}-${state.nextEntitySeq}`;
  const placed: PlacedFixture = {
    id,
    type,
    floor,
    gridX,
    gridZ,
    rotation,
    slots: [],
    storageBins: {},
    reservedOutBySku: {},
    reservedIncomingUnits: 0,
    assignedCashierId: null,
  };

  const nextFixtures = [...state.fixtures, placed];
  const playerFloor = state.player.floor ?? 0;
  const safePlayer = resolveActorCollisionEscape(
    state.topology,
    nextFixtures,
    state.player.x,
    state.player.z,
    PLAYER_RADIUS,
    playerFloor
  );

  return {
    ok: true,
    fixtureId: id,
    state: {
      ...state,
      player:
        safePlayer.x !== state.player.x || safePlayer.z !== state.player.z
          ? { ...state.player, x: safePlayer.x, z: safePlayer.z, walkPhase: 0 }
          : state.player,
      fixtures: nextFixtures,
      buildInventory: {
        ...state.buildInventory,
        fixtures: {
          ...state.buildInventory.fixtures,
          [type]: owned - 1,
        },
      },
      topology: {
        ...state.topology,
        topologyVersion: state.topology.topologyVersion + 1,
      },
      nextEntitySeq: state.nextEntitySeq + 1,
    },
  };
}

/**
 * Rotates an already-installed fixture 90° clockwise in place, validating clearance.
 */
export function rotateInstalledFixture(
  state: StoreState,
  fixtureId: string
): { state: StoreState; ok: boolean; error?: string } {
  const target = state.fixtures.find((f) => f.id === fixtureId);
  if (!target) return { state, ok: false, error: 'Fixture not found' };

  const targetFloor = target.floor ?? 0;
  const nextRotation = ((target.rotation + 1) % 4) as RotationQuarter;
  const check = canPlaceFixture(
    state,
    target.type,
    target.gridX,
    target.gridZ,
    nextRotation,
    target.id,
    targetFloor
  );
  if (!check.valid) {
    return { state, ok: false, error: check.reason ?? 'Cannot rotate fixture here' };
  }

  const nextFixtures = state.fixtures.map((f) =>
    f.id === fixtureId ? { ...f, rotation: nextRotation } : f
  );
  const safePlayer = resolveActorCollisionEscape(
    state.topology,
    nextFixtures,
    state.player.x,
    state.player.z,
    PLAYER_RADIUS,
    state.player.floor ?? 0
  );

  return {
    ok: true,
    state: {
      ...state,
      player:
        safePlayer.x !== state.player.x || safePlayer.z !== state.player.z
          ? { ...state.player, x: safePlayer.x, z: safePlayer.z, walkPhase: 0 }
          : state.player,
      fixtures: nextFixtures,
      topology: {
        ...state.topology,
        topologyVersion: state.topology.topologyVersion + 1,
      },
    },
  };
}

function cleanupActorsReferencingFixture(
  state: StoreState,
  fixtureId: string,
  fixtures: PlacedFixture[]
): {
  employees: StoreState['employees'];
  customers: StoreState['customers'];
  player: StoreState['player'];
  receivingBuffer: StoreState['receivingBuffer'];
} {
  const receivingBuffer = { ...state.receivingBuffer };

  // Cancel active player timed task if targeting removed/moved fixture
  let player = state.player;
  if (player.activeTask && (player.activeTask.fixtureId === fixtureId || player.activeTask.sourceRackId === fixtureId)) {
    const task = player.activeTask;
    if (task.kind === 'restock' && task.sourceRackId && task.skuId && task.units) {
      const rack = fixtures.find((f) => f.id === task.sourceRackId);
      if (rack) {
        rack.reservedOutBySku[task.skuId] = Math.max(
          0,
          (rack.reservedOutBySku[task.skuId] ?? 0) - task.units
        );
      }
    }
    player = { ...player, activeTask: null };
  }

  // Safely abort employee tasks referencing this fixture and return any carried units
  const employees = state.employees.map((e) => {
    if (e.targetFixtureId !== fixtureId && e.sourceRackId !== fixtureId) return e;
    if (e.carryingSkuId && e.carryingQty > 0) {
      const overflow = depositStockToCompatibleRacks(fixtures, e.carryingSkuId, e.carryingQty);
      if (overflow > 0) {
        receivingBuffer[e.carryingSkuId] = (receivingBuffer[e.carryingSkuId] ?? 0) + overflow;
      }
    }
    if (e.sourceRackId && e.carryingSkuId && e.state === 'fetching_stock') {
      const rack = fixtures.find((f) => f.id === e.sourceRackId);
      if (rack) {
        rack.reservedOutBySku[e.carryingSkuId] = Math.max(
          0,
          (rack.reservedOutBySku[e.carryingSkuId] ?? 0) - e.carryingQty
        );
      }
    }
    return {
      ...e,
      state: 'standing' as const,
      path: [],
      carryingSkuId: null,
      carryingQty: 0,
      sourceRackId: null,
      targetFixtureId: null,
      targetCustomerId: null,
      workElapsedMinutes: 0,
      workDurationMinutes: 0,
    };
  });

  // Customers targeting removed display advance/leave; customers queued at removed checkout re-queue or leave safely
  const customers = state.customers.map((c) => {
    if (c.targetFixtureId !== fixtureId && c.checkoutFixtureId !== fixtureId) return c;
    return {
      ...c,
      targetFixtureId: c.targetFixtureId === fixtureId ? null : c.targetFixtureId,
      checkoutFixtureId: c.checkoutFixtureId === fixtureId ? null : c.checkoutFixtureId,
      path: [],
      state: c.basket.length > 0 && c.checkoutFixtureId !== fixtureId ? ('queuing' as const) : ('leaving' as const),
    };
  });

  return { employees, customers, player, receivingBuffer };
}

/**
 * Moves an installed fixture back into Build Inventory ($0 cost, $0 refund).
 * Safely returns display/rack stock and migrates incoming reservations (blocking if insufficient capacity).
 */
export function moveFixtureToInventory(
  state: StoreState,
  fixtureId: string
): { state: StoreState; ok: boolean; error?: string } {
  const target = state.fixtures.find((f) => f.id === fixtureId);
  if (!target) return { state, ok: false, error: 'Fixture not found' };

  const prep = prepareFixtureRemovalOrMove(state, fixtureId);
  if (!prep.ok) return { state, ok: false, error: prep.error };

  const actors = cleanupActorsReferencingFixture(state, fixtureId, prep.fixtures);

  return {
    ok: true,
    state: {
      ...state,
      fixtures: prep.fixtures,
      orders: prep.orders,
      employees: actors.employees,
      customers: actors.customers,
      player: actors.player,
      receivingBuffer: actors.receivingBuffer,
      buildInventory: {
        ...state.buildInventory,
        fixtures: {
          ...state.buildInventory.fixtures,
          [target.type]: (state.buildInventory.fixtures[target.type] ?? 0) + 1,
        },
      },
      topology: {
        ...state.topology,
        topologyVersion: state.topology.topologyVersion + 1,
      },
    },
  };
}

/**
 * Sells an installed fixture, paying `sellRefundCents` ONCE after safely migrating stock/reservations.
 */
export function sellInstalledFixture(
  state: StoreState,
  fixtureId: string
): { state: StoreState; ok: boolean; refundCents: number; warning?: string; error?: string } {
  const target = state.fixtures.find((f) => f.id === fixtureId);
  if (!target) return { state, ok: false, refundCents: 0, error: 'Fixture not found' };

  const prep = prepareFixtureRemovalOrMove(state, fixtureId);
  if (!prep.ok) return { state, ok: false, refundCents: 0, error: prep.error };

  const refundCents = FIXTURES[target.type].sellRefundCents;
  const actors = cleanupActorsReferencingFixture(state, fixtureId, prep.fixtures);

  const remainingCheckouts = prep.fixtures.filter((f) => FIXTURES[f.type].isCheckout).length;
  const warning =
    FIXTURES[target.type].isCheckout && remainingCheckouts === 0
      ? 'No Checkout Lane or Self-Scan placed — shoppers cannot check out until you place one.'
      : undefined;

  return {
    ok: true,
    refundCents,
    warning,
    state: {
      ...state,
      cashCents: state.cashCents + refundCents,
      todayRefundsReceivedCents: state.todayRefundsReceivedCents + refundCents,
      fixtures: prep.fixtures,
      orders: prep.orders,
      employees: actors.employees,
      customers: actors.customers,
      player: actors.player,
      receivingBuffer: actors.receivingBuffer,
      topology: {
        ...state.topology,
        topologyVersion: state.topology.topologyVersion + 1,
      },
    },
  };
}

export interface FoundationEdgeChange {
  edge: EdgeSpec;
  nextType: 'open' | 'wall' | 'door';
}

export function computeFoundationDelta(
  state: StoreState,
  changes: FoundationEdgeChange[],
  floor = state.activeFloor ?? 0
): { wallsDelta: number; doorsDelta: number } {
  let wallsDelta = 0;
  let doorsDelta = 0;
  for (const ch of changes) {
    const edgeFloor = ch.edge.floor ?? floor;
    const curr = getEdgeType(state.topology, ch.edge, edgeFloor);
    if (curr === ch.nextType) continue;
    if (curr === 'wall') wallsDelta -= 1;
    if (curr === 'door') doorsDelta -= 1;
    if (ch.nextType === 'wall') wallsDelta += 1;
    if (ch.nextType === 'door') doorsDelta += 1;
  }
  return { wallsDelta, doorsDelta };
}

/**
 * Applies a batch of interior wall/door additions or removals atomically.
 * Consumes from Foundation Inventory on build; returns +1 wall/+1 door to Foundation Inventory on removal.
 */
export function applyFoundationChanges(
  state: StoreState,
  changes: FoundationEdgeChange[],
  floor = state.activeFloor ?? 0
): { state: StoreState; ok: boolean; error?: string } {
  if (changes.length === 0) return { state, ok: true };

  const { wallsDelta, doorsDelta } = computeFoundationDelta(state, changes, floor);
  if (wallsDelta > state.buildInventory.walls) {
    return {
      state,
      ok: false,
      error: `Need ${wallsDelta} Wall segment(s) in Foundation Inventory (own ${state.buildInventory.walls}).`,
    };
  }
  if (doorsDelta > state.buildInventory.doors) {
    return {
      state,
      ok: false,
      error: `Need ${doorsDelta} Interior Door(s) in Foundation Inventory (own ${state.buildInventory.doors}).`,
    };
  }

  const fd = getFloorTopology(state.topology, floor);
  const nextFd = {
    horizontalEdges: { ...fd.horizontalEdges },
    verticalEdges: { ...fd.verticalEdges },
    tileZones: { ...fd.tileZones },
  };
  let simTopo = syncFloorZeroMirror({
    ...state.topology,
    floors: {
      ...state.topology.floors,
      [floor]: nextFd,
    },
  });

  for (const ch of changes) {
    const edgeFloor = ch.edge.floor ?? floor;
    const curr = getEdgeType(simTopo, ch.edge, edgeFloor);
    if (curr === ch.nextType) continue;
    const valid = validateEdgeEdit(simTopo, state.fixtures, ch.edge, ch.nextType, edgeFloor);
    if (!valid.valid) {
      return { state, ok: false, error: valid.reason };
    }
    const targetFd = getFloorTopology(simTopo, edgeFloor);
    if (ch.edge.orientation === 'h') {
      targetFd.horizontalEdges[edgeKey(ch.edge.x, ch.edge.z)] = ch.nextType;
    } else {
      targetFd.verticalEdges[edgeKey(ch.edge.x, ch.edge.z)] = ch.nextType;
    }
  }

  const recomputedRooms = detectRooms(simTopo, state.fixtures, floor);
  simTopo = syncTileZonesFromRooms(simTopo, recomputedRooms, floor);
  simTopo.topologyVersion = state.topology.topologyVersion + 1;

  const safePlayer = resolveActorCollisionEscape(
    simTopo,
    state.fixtures,
    state.player.x,
    state.player.z,
    PLAYER_RADIUS,
    state.player.floor ?? 0
  );

  return {
    ok: true,
    state: {
      ...state,
      player:
        safePlayer.x !== state.player.x || safePlayer.z !== state.player.z
          ? { ...state.player, x: safePlayer.x, z: safePlayer.z, walkPhase: 0 }
          : state.player,
      topology: simTopo,
      buildInventory: {
        ...state.buildInventory,
        walls: state.buildInventory.walls - wallsDelta,
        doors: state.buildInventory.doors - doorsDelta,
      },
    },
  };
}
