import type { CategoryId, FixtureDef, FixtureType, ShopperProfile } from './types';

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
    isStorage: false,
    requiredZone: 'retail',
    decorAppeal: 0,
    description: 'Shoppers queue here to pay. Ring up manually or staff with an associate.',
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

export const OPENING_MINUTE = 480; // 08:00
export const LAST_ENTRY_MINUTE = 1170; // 19:30
export const CLOSING_MINUTE = 1200; // 20:00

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

