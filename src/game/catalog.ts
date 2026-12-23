import type {
  CategoryId,
  FixtureDef,
  FixtureType,
  MarketingCampaignDef,
  MarketingCampaignId,
  ProductUnlockPackDef,
  ShopperProfile,
  WeatherKind,
} from './types';

export * from './products';

export const FIXTURES: Record<FixtureType, FixtureDef> = {
  shelf: {
    type: 'shelf',
    name: 'Gondola Shelf',
    shortName: 'Shelf',
    costCents: 12000,
    sellRefundCents: 7500,
    width: 2,
    depth: 1,
    capacity: 40,
    maxSlots: 4,
    slotCapacity: 10,
    isDisplay: true,
    isCheckout: false,
    isStorage: false,
    requiredZone: 'retail',
    decorAppeal: 0,
    description: 'Multi-tier ambient retail shelving holding up to 40 units across 4 SKUs (10 per spot).',
  },
  cooler: {
    type: 'cooler',
    name: 'Beverage Cooler',
    shortName: 'Cooler',
    costCents: 22000,
    sellRefundCents: 14000,
    width: 2,
    depth: 1,
    capacity: 40,
    maxSlots: 4,
    slotCapacity: 10,
    isDisplay: true,
    isCheckout: false,
    isStorage: false,
    requiredZone: 'retail',
    decorAppeal: 1,
    description: 'Chilled glass display holding up to 40 units across 4 SKUs (10 per spot).',
  },
  bakery_case: {
    type: 'bakery_case',
    name: 'Bakery Display',
    shortName: 'Bakery',
    costCents: 18000,
    sellRefundCents: 11000,
    width: 2,
    depth: 1,
    capacity: 40,
    maxSlots: 4,
    slotCapacity: 10,
    isDisplay: true,
    isCheckout: false,
    isStorage: false,
    requiredZone: 'retail',
    decorAppeal: 2,
    description: 'Timber pastry counter holding up to 40 units across 4 SKUs (10 per spot).',
  },
  freezer: {
    type: 'freezer',
    name: 'Freezer Display',
    shortName: 'Freezer',
    costCents: 26000,
    sellRefundCents: 13000,
    width: 2,
    depth: 1,
    capacity: 40,
    maxSlots: 4,
    slotCapacity: 10,
    isDisplay: true,
    isCheckout: false,
    isStorage: false,
    requiredZone: 'retail',
    decorAppeal: 1,
    description: 'Sub-zero glass display holding up to 40 units across 4 SKUs (10 per spot).',
  },
  secure_cabinet: {
    type: 'secure_cabinet',
    name: 'Secure Display Cabinet',
    shortName: 'Secure Case',
    costCents: 32000,
    sellRefundCents: 16000,
    width: 2,
    depth: 1,
    capacity: 40,
    maxSlots: 4,
    slotCapacity: 10,
    isDisplay: true,
    isCheckout: false,
    isStorage: false,
    requiredZone: 'retail',
    decorAppeal: 3,
    description: 'Illuminated locked glass showcase holding up to 40 units across 4 SKUs (10 per spot).',
  },
  checkout: {
    type: 'checkout',
    name: 'Checkout Lane',
    shortName: 'Checkout',
    costCents: 26000,
    sellRefundCents: 16000,
    width: 2,
    depth: 1,
    capacity: 0,
    maxSlots: 0,
    slotCapacity: 0,
    isDisplay: false,
    isCheckout: true,
    isSelfCheckout: false,
    isStorage: false,
    requiredZone: 'retail',
    decorAppeal: 0,
    description: 'Shoppers queue here to pay. Ring up manually or staff with an associate.',
  },
  self_checkout: {
    type: 'self_checkout',
    name: 'Self-Checkout Kiosk',
    shortName: 'Self-Scan',
    costCents: 42000,
    sellRefundCents: 25000,
    width: 1,
    depth: 1,
    capacity: 0,
    maxSlots: 0,
    slotCapacity: 0,
    isDisplay: false,
    isCheckout: true,
    isSelfCheckout: true,
    isStorage: false,
    requiredZone: 'retail',
    decorAppeal: 1,
    description: 'Compact automated terminal where shoppers scan and pay without a cashier.',
  },
  stairs: {
    type: 'stairs',
    name: 'Staircase',
    shortName: 'Stairs',
    costCents: 35000,
    sellRefundCents: 20000,
    width: 1,
    depth: 2,
    capacity: 0,
    maxSlots: 0,
    slotCapacity: 0,
    isDisplay: false,
    isCheckout: false,
    isStairs: true,
    isStorage: false,
    requiredZone: 'any',
    decorAppeal: 0,
    description: 'Connects the current floor to the level directly above for staff and shoppers.',
  },
  storage: {
    type: 'storage',
    name: 'Ambient Storage Rack',
    shortName: 'Ambient Rack',
    costCents: 9000,
    sellRefundCents: 5500,
    width: 2,
    depth: 1,
    capacity: 80,
    maxSlots: 0,
    slotCapacity: 0,
    isDisplay: false,
    isCheckout: false,
    isStorage: true,
    storageRackClass: 'ambient',
    requiredZone: 'storage',
    decorAppeal: 0,
    description: 'Adds +80 backroom capacity for ambient, bakery, beverage, and secure inventory.',
  },
  chilled_storage: {
    type: 'chilled_storage',
    name: 'Chilled Storage Rack',
    shortName: 'Chilled Rack',
    costCents: 16000,
    sellRefundCents: 8000,
    width: 2,
    depth: 1,
    capacity: 80,
    maxSlots: 0,
    slotCapacity: 0,
    isDisplay: false,
    isCheckout: false,
    isStorage: true,
    storageRackClass: 'chilled',
    requiredZone: 'storage',
    decorAppeal: 0,
    description: 'Adds +80 cold-room capacity for fresh produce, dairy, chilled meat, deli, and drinks.',
  },
  frozen_storage: {
    type: 'frozen_storage',
    name: 'Frozen Storage Rack',
    shortName: 'Frozen Rack',
    costCents: 19000,
    sellRefundCents: 9500,
    width: 2,
    depth: 1,
    capacity: 80,
    maxSlots: 0,
    slotCapacity: 0,
    isDisplay: false,
    isCheckout: false,
    isStorage: true,
    storageRackClass: 'frozen',
    requiredZone: 'storage',
    decorAppeal: 0,
    description: 'Adds +80 deep-freeze capacity strictly for frozen foods and frozen seafood.',
  },
  plant: {
    type: 'plant',
    name: 'Potted Ficus',
    shortName: 'Plant',
    costCents: 5500,
    sellRefundCents: 3500,
    width: 1,
    depth: 1,
    capacity: 0,
    maxSlots: 0,
    slotCapacity: 0,
    isDisplay: false,
    isCheckout: false,
    isStorage: false,
    requiredZone: 'any',
    decorAppeal: 4,
    description: 'Elevates store ambiance (+4 decor appeal).',
  },
};

export const FIXTURE_LIST: FixtureDef[] = Object.values(FIXTURES);

export interface StoreTierDef {
  level: 1 | 2 | 3;
  name: string;
  gridWidth: number;
  gridDepth: number;
  upgradeCostCents: number;
  dailyRentCents: number;
  maxEmployees: number;
  maxCustomers: number;
  baseSpawnIntervalMinutes: number;
}

export const STORE_TIERS: Record<1 | 2 | 3, StoreTierDef> = {
  1: {
    level: 1,
    name: 'Corner Market',
    gridWidth: 10,
    gridDepth: 10,
    upgradeCostCents: 0,
    dailyRentCents: 4500,
    maxEmployees: 3,
    maxCustomers: 8,
    baseSpawnIntervalMinutes: 22,
  },
  2: {
    level: 2,
    name: 'Neighborhood Grocer',
    gridWidth: 12,
    gridDepth: 12,
    upgradeCostCents: 110000,
    dailyRentCents: 8500,
    maxEmployees: 5,
    maxCustomers: 12,
    baseSpawnIntervalMinutes: 17,
  },
  3: {
    level: 3,
    name: 'Flagship Emporium',
    gridWidth: 14,
    gridDepth: 14,
    upgradeCostCents: 240000,
    dailyRentCents: 14000,
    maxEmployees: 8,
    maxCustomers: 16,
    baseSpawnIntervalMinutes: 13,
  },
};

export const EMPLOYEE_ROSTER_NAMES = [
  'Maya Lin',
  'Devon Brooks',
  'Sora Patel',
  'Toby Vance',
  'Elena Ruiz',
  'Kofi Mensah',
  'Hana Sato',
  'Liam Byrne',
];

export const STARTING_CASH_CENTS = 85000; // $850.00
export const EMPLOYEE_HIRE_COST_CENTS = 12000; // $120.00
export const EMPLOYEE_DAILY_WAGE_CENTS = 4000; // $40.00
export const RECOVERY_GRANT_THRESHOLD_CENTS = 5000; // $50.00
export const RECOVERY_GRANT_AMOUNT_CENTS = 35000; // $350.00
export const WALL_COST_CENTS = 2000; // $20.00
export const DOOR_COST_CENTS = 9000; // $90.00

export const WORLD_CHUNKS = 10;
export const CHUNK_SIZE = 5;
export const WORLD_TILES = WORLD_CHUNKS * CHUNK_SIZE; // 50x50
export const STARTER_CHUNKS = ['4,4', '4,5', '5,4', '5,5'];
export const BASE_CHUNK_COST_CENTS = 40000; // $400
export const CHUNK_COST_MULTIPLIER = 1.5;
export const CHUNK_EXTRA_RENT_CENTS = 600; // +$6/day per chunk beyond starter 4

export const FLOOR_HEIGHT = 3.2;
export const MAX_UNLOCKED_FLOORS = 3;
export const FLOOR_UNLOCK_COSTS_CENTS: Record<2 | 3, number> = {
  2: 160000, // $1,600 for 2F
  3: 320000, // $3,200 for 3F
};
export const FLOOR_EXTRA_RENT_CENTS = 3500; // +$35/day per upper floor

export function computeNextChunkCostCents(ownedChunkCount: number): number {
  const extraOwned = Math.max(0, ownedChunkCount - STARTER_CHUNKS.length);
  const raw = BASE_CHUNK_COST_CENTS * Math.pow(CHUNK_COST_MULTIPLIER, extraOwned);
  return Math.round(raw / 5000) * 5000;
}

export const MINUTES_PER_DAY = 1440;
export const OPENING_MINUTE = 600; // Default 10:00
export const LAST_ENTRY_MINUTE = 1290; // Default 21:30
export const CLOSING_MINUTE = 1320; // Default 22:00
export const MAX_OPERATING_HOUR_UPGRADES = 6;
export const OPERATING_HOUR_UPGRADE_COSTS_CENTS = [
  45000,
  60000,
  75000,
  95000,
  120000,
  150000,
];

export interface OperatingSchedule {
  upgrades: number;
  openMinute: number;
  closeMinute: number;
  lastEntryMinute: number;
  openHours: number;
  overtimeHours: number;
}

export function getOperatingSchedule(upgrades: number): OperatingSchedule {
  const clamped = Math.max(0, Math.min(MAX_OPERATING_HOUR_UPGRADES, Math.floor(upgrades)));
  const eveningExtensions = Math.min(2, clamped);
  const morningExtensions = Math.max(0, clamped - 2);
  const openMinute = OPENING_MINUTE - morningExtensions * 60;
  const closeMinute = CLOSING_MINUTE + eveningExtensions * 60;
  const lastEntryMinute = closeMinute - 30;
  const openHours = 12 + clamped;
  return {
    upgrades: clamped,
    openMinute,
    closeMinute,
    lastEntryMinute,
    openHours,
    overtimeHours: clamped,
  };
}

export function isStoreOpenAtMinute(minuteOfDay: number, upgrades: number): boolean {
  const sched = getOperatingSchedule(upgrades);
  return minuteOfDay >= sched.openMinute && minuteOfDay < sched.closeMinute;
}

export function isLastEntryOpenAtMinute(minuteOfDay: number, upgrades: number): boolean {
  const sched = getOperatingSchedule(upgrades);
  return minuteOfDay >= sched.openMinute && minuteOfDay < sched.lastEntryMinute;
}

export function computeEmployeeDailyWageBreakdown(
  dailyWageCents: number,
  operatingHourUpgrades: number
): {
  baseWageCents: number;
  overtimeWageCents: number;
  totalWageCents: number;
  overtimeHours: number;
} {
  const overtimeHours = Math.max(0, getOperatingSchedule(operatingHourUpgrades).overtimeHours);
  const overtimeWageCents =
    overtimeHours > 0 ? Math.round((dailyWageCents / 12) * 2 * overtimeHours) : 0;
  return {
    baseWageCents: dailyWageCents,
    overtimeWageCents,
    totalWageCents: dailyWageCents + overtimeWageCents,
    overtimeHours,
  };
}

export const STARTER_UNLOCKED_CATEGORIES: CategoryId[] = [
  'CAT-01', // Sweets & Snacks
  'CAT-02', // Non-alcoholic Beverages
  'CAT-05', // Breakfast & Bakery
  'CAT-07', // Pantry & Dry Goods
  'CAT-08', // Household & Cleaning Supplies
];

export const PRODUCT_UNLOCK_PACKS: ProductUnlockPackDef[] = [
  {
    id: 'range_fresh_market',
    name: 'Fresh Produce, Dairy & Deli',
    description: 'Unlock Fresh Produce, Dairy, Meat & Seafood, and Deli (pairs with chilled racks & coolers).',
    costCents: 16000,
    categoryIds: ['CAT-04', 'CAT-06', 'CAT-10', 'CAT-11'],
  },
  {
    id: 'range_daily_living',
    name: 'Personal, Pet & Baby Care',
    description: 'Unlock Health & Personal Care, Pet Supplies, and Baby Essentials for repeat baskets.',
    costCents: 20000,
    categoryIds: ['CAT-12', 'CAT-13', 'CAT-14'],
  },
  {
    id: 'range_frozen_vault',
    name: 'Frozen Foods Department',
    description: 'Unlock Frozen Foods (requires a Frozen Storage Rack and Freezer Display).',
    costCents: 24000,
    categoryIds: ['CAT-03'],
  },
  {
    id: 'range_retail_department',
    name: 'Apparel, Toys, Sports & Home',
    description: 'Unlock Clothing, Toys & Games, Sports & Outdoor, and Home & Kitchen merchandise.',
    costCents: 34000,
    categoryIds: ['CAT-15', 'CAT-16', 'CAT-17', 'CAT-18'],
  },
  {
    id: 'range_tech_luxury',
    name: 'Electronics, Appliances & Luxury',
    description: 'Unlock Tech Accessories, Smart Appliances, and high-margin Luxury Showcase goods.',
    costCents: 48000,
    categoryIds: ['CAT-09', 'CAT-19', 'CAT-20'],
  },
];

export const MARKETING_CAMPAIGNS: Record<MarketingCampaignId, MarketingCampaignDef> = {
  flyers: {
    id: 'flyers',
    name: 'Neighborhood Flyers',
    description: 'Boosts foot traffic by +25% for 1 full operating day.',
    costCents: 8000,
    durationDays: 1,
    trafficMultiplier: 1.25,
    regularWeightBonus: 5,
    premiumWeightBonus: 0,
  },
  local_radio: {
    id: 'local_radio',
    name: 'Local Radio Spot',
    description: 'Boosts foot traffic by +45% for 2 operating days and attracts regular shoppers.',
    costCents: 22000,
    durationDays: 2,
    trafficMultiplier: 1.45,
    regularWeightBonus: 12,
    premiumWeightBonus: 4,
  },
  digital_blitz: {
    id: 'digital_blitz',
    name: 'Citywide Digital Blitz',
    description: 'Boosts foot traffic by +70% for 3 operating days and draws premium buyers.',
    costCents: 45000,
    durationDays: 3,
    trafficMultiplier: 1.7,
    regularWeightBonus: 15,
    premiumWeightBonus: 12,
  },
};

export const MARKETING_CAMPAIGN_LIST: MarketingCampaignDef[] = Object.values(MARKETING_CAMPAIGNS);

export const WEATHER_LIST: WeatherKind[] = ['clear', 'overcast', 'rain'];
export const MAX_REVIEWS = 30;
export const CLEANLINESS_DECAY_PER_SALE = 1.4;
export const CLEANLINESS_LOW_THRESHOLD = 45;

export const FIXED_SIM_STEP_SEC = 0.1;
export const MAX_FRAME_DELTA_SEC = 0.25;
export const IN_GAME_MINUTES_PER_SIM_SEC = 3.5;

export const MAX_DECOR_APPEAL = 24;
export const DISPLAY_MAX_CAPACITY = 40;
export const DISPLAY_MAX_SLOTS = 4;
export const DISPLAY_SLOT_CAPACITY = 10;
export const STORAGE_RACK_CAPACITY = 80;
export const STOCKER_MAX_CARRY = 5;
export const AUTO_LOW_STOCK_THRESHOLD = 0.35;

export const PLAYER_RADIUS = 0.34;
export const PLAYER_RESTOCK_START_REACH = 2.2;
export const PLAYER_RESTOCK_CANCEL_REACH = 2.6;

export interface ShopperProfileConfig {
  id: ShopperProfile;
  label: string;
  spawnWeight: number;
  minBudgetCents: number;
  maxBudgetCents: number;
  minSkus: number;
  maxSkus: number;
  maxQtyPerSku: number;
  browseMinMinutes: number;
  browseMaxMinutes: number;
  queuePatienceMinutes: number;
  priceSensitivityMultiplier: number;
  preferredCategories: CategoryId[];
}

export const SHOPPER_PROFILES: Record<ShopperProfile, ShopperProfileConfig> = {
  quick_stop: {
    id: 'quick_stop',
    label: 'Quick-Stop',
    spawnWeight: 30,
    minBudgetCents: 2500,
    maxBudgetCents: 6500,
    minSkus: 1,
    maxSkus: 2,
    maxQtyPerSku: 1,
    browseMinMinutes: 5,
    browseMaxMinutes: 7,
    queuePatienceMinutes: 35,
    priceSensitivityMultiplier: 0.95,
    preferredCategories: ['CAT-01', 'CAT-02', 'CAT-05', 'CAT-11'],
  },
  regular: {
    id: 'regular',
    label: 'Regular',
    spawnWeight: 40,
    minBudgetCents: 4500,
    maxBudgetCents: 13000,
    minSkus: 1,
    maxSkus: 3,
    maxQtyPerSku: 2,
    browseMinMinutes: 7,
    browseMaxMinutes: 10,
    queuePatienceMinutes: 55,
    priceSensitivityMultiplier: 1.0,
    preferredCategories: ['CAT-01', 'CAT-02', 'CAT-03', 'CAT-04', 'CAT-05', 'CAT-06', 'CAT-07', 'CAT-08', 'CAT-10', 'CAT-11', 'CAT-12'],
  },
  budget: {
    id: 'budget',
    label: 'Budget',
    spawnWeight: 20,
    minBudgetCents: 2500,
    maxBudgetCents: 8000,
    minSkus: 1,
    maxSkus: 3,
    maxQtyPerSku: 2,
    browseMinMinutes: 8,
    browseMaxMinutes: 11,
    queuePatienceMinutes: 65,
    priceSensitivityMultiplier: 1.25,
    preferredCategories: ['CAT-04', 'CAT-05', 'CAT-06', 'CAT-07', 'CAT-08', 'CAT-13', 'CAT-14'],
  },
  premium: {
    id: 'premium',
    label: 'Premium',
    spawnWeight: 10,
    minBudgetCents: 12000,
    maxBudgetCents: 42000,
    minSkus: 1,
    maxSkus: 3,
    maxQtyPerSku: 2,
    browseMinMinutes: 9,
    browseMaxMinutes: 12,
    queuePatienceMinutes: 40,
    priceSensitivityMultiplier: 0.75,
    preferredCategories: ['CAT-09', 'CAT-10', 'CAT-15', 'CAT-16', 'CAT-17', 'CAT-18', 'CAT-19', 'CAT-20'],
  },
};

export const SHOPPER_PROFILE_LIST: ShopperProfileConfig[] = Object.values(SHOPPER_PROFILES);

export function createEmptyBuildInventory(): {
  fixtures: Record<FixtureType, number>;
  walls: number;
  doors: number;
} {
  return {
    fixtures: {
      shelf: 0,
      cooler: 0,
      bakery_case: 0,
      freezer: 0,
      secure_cabinet: 0,
      checkout: 0,
      self_checkout: 0,
      stairs: 0,
      storage: 0,
      chilled_storage: 0,
      frozen_storage: 0,
      plant: 0,
    },
    walls: 0,
    doors: 0,
  };
}

export const EMPLOYEE_LEVEL_THRESHOLDS = [
  0, // Lv 1
  1000, // Lv 2
  3500, // Lv 3
  7500, // Lv 4
  13000, // Lv 5
  20000, // Lv 6
  30000, // Lv 7
  45750, // Lv 8
  75000, // Lv 9
  100000, // Lv 10
];

export function computeEmployeeLevel(xp: number): {
  level: number;
  nextXp: number | null;
  progressPct: number;
} {
  let lvl = 1;
  for (let i = 1; i < EMPLOYEE_LEVEL_THRESHOLDS.length; i++) {
    if (xp >= EMPLOYEE_LEVEL_THRESHOLDS[i]) {
      lvl = i + 1;
    } else {
      break;
    }
  }
  if (lvl >= 10) return { level: 10, nextXp: null, progressPct: 100 };
  const currentThreshold = EMPLOYEE_LEVEL_THRESHOLDS[lvl - 1];
  const nextThreshold = EMPLOYEE_LEVEL_THRESHOLDS[lvl];
  const span = nextThreshold - currentThreshold;
  const currentInTier = xp - currentThreshold;
  const progressPct = Math.min(100, Math.max(0, Math.round((currentInTier / span) * 100)));
  return { level: lvl, nextXp: nextThreshold, progressPct };
}

