import {
  FIXTURES,
  LAST_ENTRY_MINUTE,
  MAX_DECOR_APPEAL,
  PRODUCTS,
  SHOPPER_PROFILES,
  SHOPPER_PROFILE_LIST,
  STORE_TIERS,
} from './catalog';
import { depositStockToCompatibleRacks, getDisplayTotalUnits } from './inventory';
import {
  findGridPath,
  getEntranceCoords,
  getFixtureAccessTiles,
  getFixtureCenter,
  getTileZone,
} from './rooms';
import { SeededRng } from './rng';
import type {
  Customer,
  CustomerBasketItem,
  CustomerShoppingItem,
  PlacedFixture,
  ProductId,
  SimEvent,
  StoreState,
} from './types';

const CUSTOMER_SHIRTS = ['#2563eb', '#dc2626', '#0d9488', '#7c3aed', '#ea580c', '#4f46e5', '#be185d'];
const CUSTOMER_PANTS = ['#1e293b', '#334155', '#475569', '#3f3f46'];
const CUSTOMER_SKINS = ['#f3d2b3', '#e0ac69', '#c68642', '#8d5524', '#f8dcc4'];

/**
 * Canonical Price Appeal formula:
 * clamp(1.15 - 0.9 * (currentPrice / defaultRetailPrice - 1), 0.25, 1.25)
 */
export function computePriceAppeal(skuId: ProductId, currentPriceCents: number): number {
  const def = PRODUCTS[skuId];
  if (!def || def.defaultRetailPriceCents <= 0) return 1.0;
  const ratio = currentPriceCents / def.defaultRetailPriceCents;
  const raw = 1.15 - 0.9 * (ratio - 1);
  return Math.max(0.25, Math.min(1.25, raw));
}

export function getTimeOfDayTrafficMultiplier(minuteOfDay: number): number {
  if (minuteOfDay < 600) return 0.85; // 08:00 - 10:00
  if (minuteOfDay < 870) return 1.15; // 10:00 - 14:30
  if (minuteOfDay < 990) return 0.95; // 14:30 - 16:30
  return 1.20; // 16:30 - 19:30
}

export function computeDecorAppeal(fixtures: PlacedFixture[]): number {
  let raw = 0;
  for (const f of fixtures) {
    raw += FIXTURES[f.type].decorAppeal;
  }
  return Math.min(MAX_DECOR_APPEAL, raw);
}

export function computeSpawnIntervalMinutes(state: StoreState): number {
  const tier = STORE_TIERS[state.storeLevel];
  const stockedSkus = new Set<ProductId>();
  for (const f of state.fixtures) {
    if (!FIXTURES[f.type].isDisplay) continue;
    for (const s of f.slots) {
      if (s.qty > 0) stockedSkus.add(s.skuId);
    }
  }
  // Up to +30% frequency from stocked SKU diversity (saturates smoothly around 12+ SKUs)
  const diversityBoost = Math.min(0.30, (stockedSkus.size / 12) * 0.30);
  // Up to +18% frequency from capped decor appeal (+24)
  const decorBoost = (computeDecorAppeal(state.fixtures) / MAX_DECOR_APPEAL) * 0.18;
  const todMult = getTimeOfDayTrafficMultiplier(state.minuteOfDay);

  const frequencyMultiplier = (1 + diversityBoost + decorBoost) * todMult;
  return Math.max(5.5, tier.baseSpawnIntervalMinutes / frequencyMultiplier);
}

/**
 * Safely returns every unpurchased basket item back to its origin display (if capacity remains)
 * or compatible storage rack (falling back to receivingBuffer only if racks are completely full).
 */
export function returnCustomerBasketSafely(
  basket: CustomerBasketItem[],
  fixtures: PlacedFixture[],
  receivingBuffer: Record<ProductId, number>
): void {
  for (const item of basket) {
    let remaining = item.qty;
    if (remaining <= 0) continue;

    // 1. Try returning to origin display slot if it still holds this SKU and has room
    const origin = fixtures.find((f) => f.id === item.originFixtureId);
    if (origin && FIXTURES[origin.type].isDisplay) {
      const slot = origin.slots.find((s) => s.skuId === item.skuId);
      const room = Math.max(0, FIXTURES[origin.type].capacity - getDisplayTotalUnits(origin));
      if (slot && room > 0) {
        const put = Math.min(room, remaining);
        slot.qty += put;
        remaining -= put;
      }
    }

    // 2. Deposit remainder into compatible backroom storage racks
    if (remaining > 0) {
      remaining = depositStockToCompatibleRacks(fixtures, item.skuId, remaining);
    }

    // 3. Last-resort safeguard buffer so zero stock ever vanishes
    if (remaining > 0) {
      receivingBuffer[item.skuId] = (receivingBuffer[item.skuId] ?? 0) + remaining;
    }
  }
}

function moveAlongPath(
  actor: { x: number; z: number; facingY: number; walkPhase: number; path: Array<{ x: number; z: number }> },
  speed: number,
  dt: number
): boolean {
  let stepRemaining = speed * dt;
  while (stepRemaining > 0 && actor.path.length > 0) {
    const wp = actor.path[0];
    const tx = wp.x + 0.5;
    const tz = wp.z + 0.5;
    const dx = tx - actor.x;
    const dz = tz - actor.z;
    const dist = Math.hypot(dx, dz);
    if (dist > 0.001) {
      actor.facingY = Math.atan2(dx, dz);
    }
    if (dist <= stepRemaining || dist < 0.06) {
      actor.x = tx;
      actor.z = tz;
      actor.walkPhase += dist * 5.0;
      stepRemaining -= dist;
      actor.path.shift();
    } else {
      const ratio = stepRemaining / dist;
      actor.x += dx * ratio;
      actor.z += dz * ratio;
      actor.walkPhase += stepRemaining * 5.0;
      stepRemaining = 0;
    }
  }
  return actor.path.length === 0;
}

export function spawnCustomerIfReady(
  state: StoreState,
  fixtures: PlacedFixture[],
  customers: Customer[],
  rng: SeededRng,
  nextSeqRef: { seq: number },
  events: SimEvent[]
): number {
  const tier = STORE_TIERS[state.storeLevel];
  if (state.minuteOfDay >= LAST_ENTRY_MINUTE || customers.length >= tier.maxCustomers) {
    return computeSpawnIntervalMinutes(state);
  }

  const entrance = getEntranceCoords(state.gridWidth, state.gridDepth);
  // Find stocked display slots inside reachable Retail Floor rooms
  const candidateOffers: Array<{
    fixtureId: string;
    skuId: ProductId;
    priceCents: number;
    pathLength: number;
  }> = [];

  for (const f of fixtures) {
    if (!FIXTURES[f.type].isDisplay) continue;
    if (getTileZone(state.topology, f.gridX, f.gridZ) !== 'retail') continue;
    const stockedSlots = f.slots.filter((s) => s.qty > 0);
    if (stockedSlots.length === 0) continue;
    const accessTiles = getFixtureAccessTiles(state.topology, fixtures, f, 'retail');
    if (accessTiles.length === 0) continue;
    const path = findGridPath(state.topology, fixtures, entrance.x, entrance.z, accessTiles, {
      retailOnly: true,
    });
    if (!path) continue;
    for (const s of stockedSlots) {
      const priceCents =
        state.pricesBySkuCents[s.skuId] ?? PRODUCTS[s.skuId].defaultRetailPriceCents;
      candidateOffers.push({
        fixtureId: f.id,
        skuId: s.skuId,
        priceCents,
        pathLength: path.length,
      });
    }
  }

  if (candidateOffers.length === 0) {
    return Math.min(12, computeSpawnIntervalMinutes(state));
  }

  // Pick shopper profile using weighted PRNG
  const profileCfg =
    rng.pickWeighted(SHOPPER_PROFILE_LIST.map((p) => ({ item: p, weight: p.spawnWeight }))) ??
    SHOPPER_PROFILES.regular;

  const budgetCents =
    Math.round(rng.range(profileCfg.minBudgetCents, profileCfg.maxBudgetCents) / 50) * 50;

  // Build 1-3 SKU shopping list using demandMultiplier * priceAppeal * profileAffinity within budget
  const desiredSkuCount = rng.int(profileCfg.minSkus, profileCfg.maxSkus);
  const shoppingList: CustomerShoppingItem[] = [];
  let projectedBudget = budgetCents;
  const chosenSkus = new Set<ProductId>();

  for (let i = 0; i < desiredSkuCount; i++) {
    const affordable = candidateOffers.filter(
      (o) => !chosenSkus.has(o.skuId) && o.priceCents <= projectedBudget
    );
    if (affordable.length === 0) break;

    const weighted = affordable.map((o) => {
      const prod = PRODUCTS[o.skuId];
      const baseAppeal = computePriceAppeal(o.skuId, o.priceCents);
      const adjustedAppeal = Math.max(
        0.15,
        1 + (baseAppeal - 1) * profileCfg.priceSensitivityMultiplier
      );
      const affinity = profileCfg.preferredCategories.includes(prod.categoryId) ? 1.45 : 0.85;
      return {
        item: o,
        weight: prod.demandMultiplier * adjustedAppeal * affinity,
      };
    });

    const picked = rng.pickWeighted(weighted);
    if (!picked) break;
    chosenSkus.add(picked.skuId);

    const appeal = computePriceAppeal(picked.skuId, picked.priceCents);
    const maxAffordableQty = Math.floor(projectedBudget / Math.max(1, picked.priceCents));
    const wantQty =
      profileCfg.maxQtyPerSku >= 2 && maxAffordableQty >= 2 && appeal >= 0.92 && rng.next() < 0.52
        ? 2
        : 1;
    projectedBudget -= wantQty * picked.priceCents;

    shoppingList.push({
      skuId: picked.skuId,
      fixtureId: picked.fixtureId,
      desiredQty: wantQty,
    });
  }

  if (shoppingList.length === 0) {
    return computeSpawnIntervalMinutes(state);
  }

  const seq = nextSeqRef.seq++;
  const sideOffset = seq % 2 === 0 ? -3.0 : 3.0;
  const customer: Customer = {
    id: `cust-${seq}`,
    profile: profileCfg.id,
    budgetCents,
    remainingBudgetCents: budgetCents,
    shirtHex: CUSTOMER_SHIRTS[seq % CUSTOMER_SHIRTS.length],
    pantsHex: CUSTOMER_PANTS[seq % CUSTOMER_PANTS.length],
    skinHex: CUSTOMER_SKINS[seq % CUSTOMER_SKINS.length],
    x: entrance.x + sideOffset,
    z: state.gridDepth + 2.2,
    facingY: Math.PI,
    state: 'entering',
    path: [{ x: entrance.x, z: state.gridDepth - 1 }],
    shoppingList,
    currentListIndex: 0,
    targetFixtureId: shoppingList[0].fixtureId,
    checkoutFixtureId: null,
    basket: [],
    actionElapsedMinutes: 0,
    actionDurationMinutes: 0,
    queueWaitMinutes: 0,
    maxQueuePatienceMinutes: profileCfg.queuePatienceMinutes,
    walkPhase: 0,
    satisfied: false,
  };

  customers.push(customer);
  events.push({
    id: nextSeqRef.seq++,
    type: 'customer_enter',
    x: entrance.x,
    z: state.gridDepth,
  });

  return computeSpawnIntervalMinutes(state);
}

function sendCustomerToNextItemOrCheckout(
  c: Customer,
  state: StoreState,
  fixtures: PlacedFixture[],
  allCustomers: Customer[],
  receivingBuffer: Record<ProductId, number>
): void {
  // Try advancing to next reachable shopping list item
  while (c.currentListIndex < c.shoppingList.length) {
    const item = c.shoppingList[c.currentListIndex];
    const fix = fixtures.find((f) => f.id === item.fixtureId);
    if (fix && FIXTURES[fix.type].isDisplay && getTileZone(state.topology, fix.gridX, fix.gridZ) === 'retail') {
      const access = getFixtureAccessTiles(state.topology, fixtures, fix, 'retail');
      const path = findGridPath(state.topology, fixtures, c.x, c.z, access, { retailOnly: true });
      if (path) {
        c.targetFixtureId = fix.id;
        c.path = path;
        c.state = 'browsing';
        return;
      }
    }
    c.currentListIndex++;
  }

  // Done shopping: proceed to shortest reachable Checkout Lane if basket has items
  if (c.basket.length > 0) {
    const checkouts = fixtures.filter(
      (f) => f.type === 'checkout' && getTileZone(state.topology, f.gridX, f.gridZ) === 'retail'
    );
    let bestLane: PlacedFixture | null = null;
    let bestPath: Array<{ x: number; z: number }> | null = null;
    let bestScore = Infinity;

    for (const lane of checkouts) {
      const access = getFixtureAccessTiles(state.topology, fixtures, lane, 'retail');
      const path = findGridPath(state.topology, fixtures, c.x, c.z, access, { retailOnly: true });
      if (!path) continue;
      const qLen = allCustomers.filter(
        (other) =>
          other.id !== c.id &&
          other.checkoutFixtureId === lane.id &&
          (other.state === 'queuing' || other.state === 'checking_out')
      ).length;
      const staffedBonus = lane.assignedCashierId ? -0.35 : 0;
      const score = qLen + staffedBonus + path.length * 0.02;
      if (score < bestScore) {
        bestScore = score;
        bestLane = lane;
        bestPath = path;
      }
    }

    if (bestLane && bestPath) {
      c.checkoutFixtureId = bestLane.id;
      c.targetFixtureId = bestLane.id;
      c.path = bestPath;
      c.queueWaitMinutes = 0;
      c.state = 'queuing';
      return;
    }

    // No reachable checkout lane -> return basket items safely and leave
    returnCustomerBasketSafely(c.basket, fixtures, receivingBuffer);
    c.basket = [];
  }

  // Walk cleanly out through the front entrance
  const entrance = getEntranceCoords(state.gridWidth, state.gridDepth);
  const exitPath =
    findGridPath(state.topology, fixtures, c.x, c.z, [entrance], { retailOnly: true }) ?? [entrance];
  exitPath.push({ x: entrance.x, z: state.gridDepth + 2 });
  c.path = exitPath;
  c.checkoutFixtureId = null;
  c.targetFixtureId = null;
  c.state = 'leaving';
}

export function stepCustomers(
  state: StoreState,
  fixtures: PlacedFixture[],
  customers: Customer[],
  receivingBuffer: Record<ProductId, number>,
  dt: number,
  deltaMinutes: number,
  rng: SeededRng,
  nextSeqRef: { seq: number },
  events: SimEvent[]
): {
  activeCustomers: Customer[];
  stockoutMissesAdded: number;
  abandonedAdded: number;
  ratingDelta: number;
} {
  const activeCustomers: Customer[] = [];
  const custSpeed = 2.05;
  let stockoutMissesAdded = 0;
  let abandonedAdded = 0;
  let ratingDelta = 0;

  for (const c of customers) {
    if (c.state === 'entering') {
      const arrived = moveAlongPath(c, custSpeed, dt);
      if (arrived) {
        sendCustomerToNextItemOrCheckout(c, state, fixtures, customers, receivingBuffer);
      }
      activeCustomers.push(c);
      continue;
    }

    if (c.state === 'browsing') {
      const arrived = moveAlongPath(c, custSpeed, dt);
      if (arrived) {
        const profile = SHOPPER_PROFILES[c.profile];
        const target = fixtures.find((f) => f.id === c.targetFixtureId);
        if (target) {
          const center = getFixtureCenter(target);
          c.facingY = Math.atan2(center.x - c.x, center.z - c.z);
        }
        c.state = 'picking';
        c.walkPhase = 0;
        c.actionElapsedMinutes = 0;
        c.actionDurationMinutes = rng.range(profile.browseMinMinutes, profile.browseMaxMinutes);
      }
      activeCustomers.push(c);
      continue;
    }

    if (c.state === 'picking') {
      c.walkPhase = 0;
      c.actionElapsedMinutes += deltaMinutes;
      if (c.actionElapsedMinutes >= c.actionDurationMinutes) {
        const listItem = c.shoppingList[c.currentListIndex];
        const target = listItem ? fixtures.find((f) => f.id === listItem.fixtureId) : undefined;
        const slot = target?.slots.find((s) => s.skuId === listItem.skuId);

        if (listItem && target && slot && slot.qty > 0) {
          const prod = PRODUCTS[listItem.skuId];
          const unitPriceCents =
            state.pricesBySkuCents[listItem.skuId] ?? prod.defaultRetailPriceCents;
          const appeal = computePriceAppeal(listItem.skuId, unitPriceCents);
          const profile = SHOPPER_PROFILES[c.profile];
          const effectiveAppeal = Math.max(
            0.15,
            Math.min(1.0, appeal * (1 / profile.priceSensitivityMultiplier))
          );

          if (unitPriceCents <= c.remainingBudgetCents && rng.next() <= Math.min(0.98, effectiveAppeal + 0.15)) {
            const affordableQty = Math.floor(c.remainingBudgetCents / Math.max(1, unitPriceCents));
            const pickedQty = Math.min(slot.qty, listItem.desiredQty, affordableQty);
            if (pickedQty > 0) {
              // Atomic pick decrement so simultaneous shoppers never oversell final unit
              slot.qty -= pickedQty;
              c.remainingBudgetCents -= pickedQty * unitPriceCents;
              c.basket.push({
                skuId: listItem.skuId,
                qty: pickedQty,
                unitPriceCents,
                unitWholesaleCents: prod.wholesaleCostCents,
                originFixtureId: target.id,
              });
            }
          } else {
            ratingDelta -= 0.02;
          }
        } else {
          // Display ran out of stock before customer completed pick
          stockoutMissesAdded += 1;
          ratingDelta -= 0.03;
        }

        c.currentListIndex += 1;
        sendCustomerToNextItemOrCheckout(c, state, fixtures, customers, receivingBuffer);
      }
      activeCustomers.push(c);
      continue;
    }

    if (c.state === 'queuing') {
      const arrived = moveAlongPath(c, custSpeed, dt);
      if (arrived) {
        c.walkPhase = 0;
        const lane = fixtures.find((f) => f.id === c.checkoutFixtureId);
        if (lane) {
          const center = getFixtureCenter(lane);
          c.facingY = Math.atan2(center.x - c.x, center.z - c.z);
        }
        c.queueWaitMinutes += deltaMinutes;
        if (c.queueWaitMinutes >= c.maxQueuePatienceMinutes || !lane) {
          // Abandon queue cleanly & return basket items safely
          returnCustomerBasketSafely(c.basket, fixtures, receivingBuffer);
          c.basket = [];
          abandonedAdded += 1;
          ratingDelta -= 0.06;
          events.push({
            id: nextSeqRef.seq++,
            type: 'customer_left',
            x: c.x,
            z: c.z,
            label: 'Shopper left checkout queue',
          });
          const entrance = getEntranceCoords(state.gridWidth, state.gridDepth);
          const exitPath =
            findGridPath(state.topology, fixtures, c.x, c.z, [entrance], { retailOnly: true }) ?? [
              entrance,
            ];
          exitPath.push({ x: entrance.x, z: state.gridDepth + 2 });
          c.path = exitPath;
          c.checkoutFixtureId = null;
          c.state = 'leaving';
        }
      }
      activeCustomers.push(c);
      continue;
    }

    if (c.state === 'checking_out') {
      // Held in place while Player or Cashier completes timed ring-up
      c.walkPhase = 0;
      activeCustomers.push(c);
      continue;
    }

    if (c.state === 'leaving') {
      const arrived = moveAlongPath(c, custSpeed * 1.12, dt);
      if (!arrived) {
        activeCustomers.push(c);
      }
    }
  }

  return { activeCustomers, stockoutMissesAdded, abandonedAdded, ratingDelta };
}
