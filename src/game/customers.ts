import {
  CLEANLINESS_DECAY_PER_SALE,
  CLEANLINESS_LOW_THRESHOLD,
  FIXTURES,
  MARKETING_CAMPAIGNS,
  MAX_DECOR_APPEAL,
  PRODUCTS,
  SHOPPER_PROFILES,
  SHOPPER_PROFILE_LIST,
  STORE_TIERS,
  isLastEntryOpenAtMinute,
  isStoreOpenAtMinute,
} from './catalog';
import { depositStockToCompatibleRacks, getDisplayTotalUnits } from './inventory';
import {
  findGridPath,
  getEntranceCoords,
  getEntranceDoorInfo,
  getFixtureAccessTiles,
  getFixtureCenter,
  getTileZone,
} from './rooms';
import { formatMoney, SeededRng } from './rng';
import type {
  Customer,
  CustomerBasketItem,
  CustomerReview,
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
  if (minuteOfDay < 600) return 0.85; // 06:00 - 10:00
  if (minuteOfDay < 870) return 1.15; // 10:00 - 14:30
  if (minuteOfDay < 990) return 0.95; // 14:30 - 16:30
  if (minuteOfDay < 1290) return 1.2; // 16:30 - 21:30
  return 0.8; // 21:30 - 24:00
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
  const diversityBoost = Math.min(0.3, (stockedSkus.size / 12) * 0.3);
  const decorBoost = (computeDecorAppeal(state.fixtures) / MAX_DECOR_APPEAL) * 0.18;
  const todMult = getTimeOfDayTrafficMultiplier(state.minuteOfDay);
  const marketingMult = state.activeCampaign?.trafficMultiplier ?? 1.0;
  const weatherMult = state.weather === 'rain' ? 0.94 : state.weather === 'overcast' ? 0.98 : 1.0;
  const cleanMult = (state.cleanliness ?? 100) < CLEANLINESS_LOW_THRESHOLD ? 0.85 : 1.0;

  const frequencyMultiplier =
    (1 + diversityBoost + decorBoost) * todMult * marketingMult * weatherMult * cleanMult;
  return Math.max(4.0, tier.baseSpawnIntervalMinutes / frequencyMultiplier);
}

export function createCustomerReview(
  customer: Customer,
  outcome: 'sale_cashier' | 'sale_self_checkout' | 'sale_player' | 'abandoned_queue' | 'stockout',
  state: StoreState,
  rng: SeededRng,
  nextSeqRef: { seq: number }
): CustomerReview {
  let score = 4.2;
  let tag = 'Good Experience';
  let comment = 'Found everything I needed cleanly.';

  const dirty = (state.cleanliness ?? 100) < CLEANLINESS_LOW_THRESHOLD;

  if (outcome === 'abandoned_queue') {
    score = dirty ? 1.4 : 1.8;
    tag = 'Long Lines';
    comment = dirty
      ? 'Checkout lines stalled out and the aisles needed sweeping.'
      : 'Waited too long at checkout and had to leave empty-handed.';
  } else if (outcome === 'stockout') {
    score = 2.4;
    tag = 'Empty Shelves';
    comment = 'Came in for specific items, but the shelf was out of stock.';
  } else {
    if (outcome === 'sale_self_checkout') {
      score += 0.25;
      tag = 'Quick Self-Scan';
      comment = 'Self-checkout kiosk made paying super fast.';
    } else if (outcome === 'sale_player') {
      score += 0.3;
      tag = 'Friendly Service';
      comment = 'Prompt, friendly service right at the register.';
    } else if (customer.queueWaitMinutes > 25) {
      score -= 0.8;
      tag = 'Busy Lanes';
      comment = 'Good selection, though checkout took a little patience.';
    } else if (computeDecorAppeal(state.fixtures) >= 12) {
      score += 0.35;
      tag = 'Inviting Layout';
      comment = 'Bright, well-arranged aisles and solid value.';
    }

    if (dirty) {
      score -= 1.0;
      tag = 'Needs Cleaning';
      comment = 'Great products, though the floors could use a quick sweep.';
    }
  }

  const jitter = (rng.next() - 0.5) * 0.4;
  const rating = Math.max(1, Math.min(5, Math.round(score + jitter))) as 1 | 2 | 3 | 4 | 5;

  return {
    id: `rev-${nextSeqRef.seq++}`,
    day: state.day,
    minuteOfDay: Math.floor(state.minuteOfDay),
    rating,
    profile: customer.profile,
    sentimentTag: tag,
    comment,
  };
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

    if (remaining > 0) {
      remaining = depositStockToCompatibleRacks(fixtures, item.skuId, remaining);
    }

    if (remaining > 0) {
      receivingBuffer[item.skuId] = (receivingBuffer[item.skuId] ?? 0) + remaining;
    }
  }
}

function moveAlongPath(
  actor: {
    x: number;
    z: number;
    floor: number;
    facingY: number;
    walkPhase: number;
    path: Array<{ x: number; z: number; floor?: number }>;
  },
  speed: number,
  dt: number
): boolean {
  let stepRemaining = speed * dt;
  while (stepRemaining > 0 && actor.path.length > 0) {
    const wp = actor.path[0];
    const wpFloor = wp.floor ?? actor.floor;
    const tx = wp.x + 0.5;
    const tz = wp.z + 0.5;

    if (wpFloor !== actor.floor) {
      actor.floor = wpFloor;
      actor.x = tx;
      actor.z = tz;
      actor.path.shift();
      continue;
    }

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
  if (
    !isLastEntryOpenAtMinute(state.minuteOfDay, state.operatingHourUpgrades ?? 0) ||
    customers.length >= tier.maxCustomers
  ) {
    return computeSpawnIntervalMinutes(state);
  }

  const entrance = getEntranceCoords(state.topology);
  const entInfo = getEntranceDoorInfo(state.topology);

  const candidateOffers: Array<{
    fixtureId: string;
    skuId: ProductId;
    priceCents: number;
    pathLength: number;
  }> = [];

  for (const f of fixtures) {
    if (!FIXTURES[f.type].isDisplay) continue;
    const fFloor = f.floor ?? 0;
    if (getTileZone(state.topology, f.gridX, f.gridZ, fFloor) !== 'retail') continue;
    const stockedSlots = f.slots.filter((s) => s.qty > 0);
    if (stockedSlots.length === 0) continue;
    const accessTiles = getFixtureAccessTiles(state.topology, fixtures, f, 'retail', fFloor);
    if (accessTiles.length === 0) continue;
    const path = findGridPath(state.topology, fixtures, entrance.x, entrance.z, accessTiles, {
      retailOnly: true,
      startFloor: 0,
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

  const activeCamp = state.activeCampaign ? MARKETING_CAMPAIGNS[state.activeCampaign.id] : null;
  const profileCfg =
    rng.pickWeighted(
      SHOPPER_PROFILE_LIST.map((p) => {
        let bonus = 0;
        if (activeCamp) {
          if (p.id === 'regular') bonus = activeCamp.regularWeightBonus;
          if (p.id === 'premium') bonus = activeCamp.premiumWeightBonus;
        }
        return { item: p, weight: p.spawnWeight + bonus };
      })
    ) ?? SHOPPER_PROFILES.regular;

  const budgetCents =
    Math.round(rng.range(profileCfg.minBudgetCents, profileCfg.maxBudgetCents) / 50) * 50;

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
    z: entInfo.edgeZ + 2.2,
    floor: 0,
    facingY: Math.PI,
    state: 'entering',
    path: [{ x: entrance.x, z: entrance.z, floor: 0 }],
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
    z: entInfo.edgeZ,
    floor: 0,
  });

  return computeSpawnIntervalMinutes(state);
}

export function buildCustomerExitPath(
  state: StoreState,
  fixtures: PlacedFixture[],
  c: Customer
): Array<{ x: number; z: number; floor?: number }> {
  const entrance = getEntranceCoords(state.topology);
  const entInfo = getEntranceDoorInfo(state.topology);
  const exitPath =
    findGridPath(state.topology, fixtures, c.x, c.z, [entrance], {
      retailOnly: true,
      startFloor: c.floor ?? 0,
    }) ?? [{ x: entrance.x, z: entrance.z, floor: 0 }];
  exitPath.push({ x: entrance.x, z: entInfo.edgeZ + 2, floor: 0 });
  return exitPath;
}

function sendCustomerToNextItemOrCheckout(
  c: Customer,
  state: StoreState,
  fixtures: PlacedFixture[],
  allCustomers: Customer[],
  receivingBuffer: Record<ProductId, number>
): void {
  const isOpen = isStoreOpenAtMinute(state.minuteOfDay, state.operatingHourUpgrades ?? 0);

  if (isOpen) {
    while (c.currentListIndex < c.shoppingList.length) {
      const item = c.shoppingList[c.currentListIndex];
      const fix = fixtures.find((f) => f.id === item.fixtureId);
      const fFloor = fix ? fix.floor ?? 0 : 0;
      if (fix && FIXTURES[fix.type].isDisplay && getTileZone(state.topology, fix.gridX, fix.gridZ, fFloor) === 'retail') {
        const access = getFixtureAccessTiles(state.topology, fixtures, fix, 'retail', fFloor);
        const path = findGridPath(state.topology, fixtures, c.x, c.z, access, {
          retailOnly: true,
          startFloor: c.floor ?? 0,
        });
        if (path) {
          c.targetFixtureId = fix.id;
          c.path = path;
          c.state = 'browsing';
          return;
        }
      }
      c.currentListIndex++;
    }
  }

  // Done shopping (or closing time with items already in basket): go to Checkout or Self-Checkout
  if (c.basket.length > 0) {
    const checkouts = fixtures.filter((f) => {
      if (!FIXTURES[f.type].isCheckout) return false;
      return getTileZone(state.topology, f.gridX, f.gridZ, f.floor ?? 0) === 'retail';
    });
    let bestLane: PlacedFixture | null = null;
    let bestPath: Array<{ x: number; z: number; floor?: number }> | null = null;
    let bestScore = Infinity;

    for (const lane of checkouts) {
      const access = getFixtureAccessTiles(state.topology, fixtures, lane, 'retail', lane.floor ?? 0);
      const path = findGridPath(state.topology, fixtures, c.x, c.z, access, {
        retailOnly: true,
        startFloor: c.floor ?? 0,
      });
      if (!path) continue;
      const qLen = allCustomers.filter(
        (other) =>
          other.id !== c.id &&
          other.checkoutFixtureId === lane.id &&
          (other.state === 'queuing' || other.state === 'checking_out')
      ).length;
      const staffedBonus = FIXTURES[lane.type].isSelfCheckout
        ? -0.2
        : lane.assignedCashierId
        ? -0.35
        : 0;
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

    returnCustomerBasketSafely(c.basket, fixtures, receivingBuffer);
    c.basket = [];
  }

  c.path = buildCustomerExitPath(state, fixtures, c);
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
  revenueAddedCents: number;
  cogsAddedCents: number;
  customersServedAdded: number;
  itemsSoldAdded: number;
  stockoutMissesAdded: number;
  abandonedAdded: number;
  ratingDelta: number;
  cleanlinessDelta: number;
  newReviews: CustomerReview[];
} {
  const activeCustomers: Customer[] = [];
  const custSpeed = 2.05;
  let revenueAddedCents = 0;
  let cogsAddedCents = 0;
  let customersServedAdded = 0;
  let itemsSoldAdded = 0;
  let stockoutMissesAdded = 0;
  let abandonedAdded = 0;
  let ratingDelta = 0;
  let cleanlinessDelta = 0;
  const newReviews: CustomerReview[] = [];

  const isOpen = isStoreOpenAtMinute(state.minuteOfDay, state.operatingHourUpgrades ?? 0);

  for (const c of customers) {
    // At closing time, browsers transition immediately toward checkout or exit
    if (!isOpen && (c.state === 'entering' || c.state === 'browsing' || c.state === 'picking')) {
      c.currentListIndex = c.shoppingList.length;
      sendCustomerToNextItemOrCheckout(c, state, fixtures, customers, receivingBuffer);
    }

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

          if (
            unitPriceCents <= c.remainingBudgetCents &&
            rng.next() <= Math.min(0.98, effectiveAppeal + 0.15)
          ) {
            const affordableQty = Math.floor(c.remainingBudgetCents / Math.max(1, unitPriceCents));
            const pickedQty = Math.min(slot.qty, listItem.desiredQty, affordableQty);
            if (pickedQty > 0) {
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
          stockoutMissesAdded += 1;
          ratingDelta -= 0.03;
          if (rng.next() < 0.45) {
            newReviews.push(createCustomerReview(c, 'stockout', state, rng, nextSeqRef));
          }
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

          // Self-checkout kiosks ring up shoppers automatically when kiosk is free
          if (FIXTURES[lane.type].isSelfCheckout) {
            const busySelf = customers.some(
              (other) =>
                other.id !== c.id &&
                other.checkoutFixtureId === lane.id &&
                other.state === 'checking_out'
            );
            if (!busySelf && c.basket.length > 0) {
              const totalItems = c.basket.reduce((s, item) => s + item.qty, 0);
              c.state = 'checking_out';
              c.actionElapsedMinutes = 0;
              c.actionDurationMinutes = (4 + 1.5 * totalItems) * 1.25;
              activeCustomers.push(c);
              continue;
            }
          }
        }

        c.queueWaitMinutes += deltaMinutes;
        if (c.queueWaitMinutes >= c.maxQueuePatienceMinutes || !lane) {
          returnCustomerBasketSafely(c.basket, fixtures, receivingBuffer);
          c.basket = [];
          abandonedAdded += 1;
          ratingDelta -= 0.06;
          newReviews.push(createCustomerReview(c, 'abandoned_queue', state, rng, nextSeqRef));
          events.push({
            id: nextSeqRef.seq++,
            type: 'customer_left',
            x: c.x,
            z: c.z,
            floor: c.floor,
            label: 'Shopper left checkout queue',
          });
          c.path = buildCustomerExitPath(state, fixtures, c);
          c.checkoutFixtureId = null;
          c.state = 'leaving';
        }
      }
      activeCustomers.push(c);
      continue;
    }

    if (c.state === 'checking_out') {
      c.walkPhase = 0;
      const lane = fixtures.find((f) => f.id === c.checkoutFixtureId);
      if (lane && FIXTURES[lane.type].isSelfCheckout && c.basket.length > 0) {
        c.actionElapsedMinutes += deltaMinutes;
        if (c.actionElapsedMinutes >= c.actionDurationMinutes) {
          let rev = 0;
          let cogs = 0;
          let items = 0;
          for (const b of c.basket) {
            rev += b.unitPriceCents * b.qty;
            cogs += b.unitWholesaleCents * b.qty;
            items += b.qty;
          }
          revenueAddedCents += rev;
          cogsAddedCents += cogs;
          customersServedAdded += 1;
          itemsSoldAdded += items;
          ratingDelta += 0.03;
          cleanlinessDelta -= CLEANLINESS_DECAY_PER_SALE;
          if (rng.next() < 0.55) {
            newReviews.push(createCustomerReview(c, 'sale_self_checkout', state, rng, nextSeqRef));
          }
          c.basket = [];
          c.satisfied = true;
          c.checkoutFixtureId = null;
          c.state = 'leaving';
          c.path = buildCustomerExitPath(state, fixtures, c);
          const center = getFixtureCenter(lane);
          events.push({
            id: nextSeqRef.seq++,
            type: 'sale',
            x: center.x,
            z: center.z,
            floor: lane.floor ?? 0,
            amountCents: rev,
            label: `+${formatMoney(rev)} (Self)`,
          });
        }
      }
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

  return {
    activeCustomers,
    revenueAddedCents,
    cogsAddedCents,
    customersServedAdded,
    itemsSoldAdded,
    stockoutMissesAdded,
    abandonedAdded,
    ratingDelta,
    cleanlinessDelta,
    newReviews,
  };
}
