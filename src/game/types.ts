export type GameModeState = 'title' | 'playing' | 'paused';

export type WorkspaceMode = 'floor' | 'build' | 'store';

export type CategoryId =
  | 'CAT-01'
  | 'CAT-02'
  | 'CAT-03'
  | 'CAT-04'
  | 'CAT-05'
  | 'CAT-06'
  | 'CAT-07'
  | 'CAT-08'
  | 'CAT-09'
  | 'CAT-10'
  | 'CAT-11'
  | 'CAT-12'
  | 'CAT-13'
  | 'CAT-14'
  | 'CAT-15'
  | 'CAT-16'
  | 'CAT-17'
  | 'CAT-18'
  | 'CAT-19'
  | 'CAT-20';

export type SupplierId = 'SUP-01' | 'SUP-02' | 'SUP-03' | 'SUP-04';

export type StorageClass =
  | 'ambient'
  | 'ambient_cool'
  | 'bakery'
  | 'fresh'
  | 'chilled'
  | 'frozen'
  | 'secure';

export type StorageRackType = 'storage' | 'chilled_storage' | 'frozen_storage';

export type DisplayFixtureType =
  | 'shelf'
  | 'cooler'
  | 'bakery_case'
  | 'freezer'
  | 'secure_cabinet';

export type FixtureType =
  | DisplayFixtureType
  | StorageRackType
  | 'checkout'
  | 'self_checkout'
  | 'stairs'
  | 'plant';

export type ProductId = string;

export type PackagingArchetypeId =
  | 1 // snack_pouch
  | 2 // tall_bottle
  | 3 // can_pack
  | 4 // dry_box
  | 5 // bakery_loaf
  | 6 // produce_crate
  | 7 // dairy_carton
  | 8 // meat_tray
  | 9 // deli_clamshell
  | 10 // frozen_tub
  | 11 // care_bottle
  | 12 // pet_bag
  | 13 // retail_box
  | 14; // luxury_case

export type RoomZone = 'retail' | 'storage';

export type EdgeType = 'open' | 'wall' | 'door' | 'exterior_wall' | 'entrance_door';

export type RotationQuarter = 0 | 1 | 2 | 3;

export type EmployeeTask = 'idle' | 'cashier' | 'stocker' | 'auto';

export type ShopperProfile = 'quick_stop' | 'regular' | 'budget' | 'premium';

export type GraphicsQuality = 'low' | 'medium' | 'high';

export type WeatherKind = 'clear' | 'overcast' | 'rain';

export type MarketingCampaignId = 'flyers' | 'local_radio' | 'digital_blitz';

export type ProductUnlockPackId =
  | 'range_fresh_market'
  | 'range_daily_living'
  | 'range_frozen_vault'
  | 'range_retail_department'
  | 'range_tech_luxury';

export interface MarketingCampaignDef {
  id: MarketingCampaignId;
  name: string;
  description: string;
  costCents: number;
  durationDays: number;
  trafficMultiplier: number;
  regularWeightBonus: number;
  premiumWeightBonus: number;
}

export interface ActiveMarketingCampaign {
  id: MarketingCampaignId;
  name: string;
  startedDay: number;
  remainingOpenMinutes: number;
  totalOpenMinutes: number;
  trafficMultiplier: number;
}

export interface CustomerReview {
  id: string;
  day: number;
  minuteOfDay: number;
  rating: 1 | 2 | 3 | 4 | 5;
  profile: ShopperProfile;
  sentimentTag: string;
  comment: string;
}

export interface ProductUnlockPackDef {
  id: ProductUnlockPackId;
  name: string;
  description: string;
  costCents: number;
  categoryIds: CategoryId[];
}

export interface AudioSettings {
  muted: boolean;
  master: number; // 0..100
  ambience: number; // 0..100
  effects: number; // 0..100
}

export interface UserSettings {
  graphicsQuality: GraphicsQuality;
  graphicsOverridden: boolean;
  wallsVisible: boolean;
  dockCollapsed?: boolean;
  buildPaletteCollapsed?: boolean;
  warehouseCapacityExpanded?: boolean;
  floorInspectorCollapsed?: boolean;
  audio: AudioSettings;
}

export interface CategoryDef {
  id: CategoryId;
  name: string;
  shortName: string;
  defaultSupplierId: SupplierId;
  accentHex: string;
}

export interface SupplierDef {
  id: SupplierId;
  name: string;
  shortName: string;
  baseLeadMinutes: number;
  extraCaseMinutes: number;
  description: string;
}

export interface ProductDef {
  id: ProductId;
  categoryId: CategoryId;
  name: string;
  shortName: string;
  supplierId: SupplierId;
  storageClass: StorageClass;
  storageClassLabel: string;
  displayFamilyLabel: string;
  compatibleRackTypes: StorageRackType[];
  compatibleDisplayTypes: DisplayFixtureType[];
  primaryDisplayType: DisplayFixtureType;
  wholesaleCostCents: number;
  defaultRetailPriceCents: number;
  minPriceCents: number;
  maxPriceCents: number;
  caseSize: number;
  demandMultiplier: number;
  packagingArchetypeId: PackagingArchetypeId;
  accentHex: string;
  secondaryHex: string;
}

export interface FixtureDef {
  type: FixtureType;
  name: string;
  shortName: string;
  costCents: number;
  sellRefundCents: number;
  width: number;
  depth: number;
  capacity: number; // 40 for displays (4 x 10), 80 for storage racks, 0 for checkout/plant/stairs
  maxSlots: number; // 4 for displays, 0 otherwise
  slotCapacity: number; // 10 per slot for displays
  isDisplay: boolean;
  isCheckout: boolean;
  isSelfCheckout?: boolean;
  isStairs?: boolean;
  isStorage: boolean;
  storageRackClass?: 'ambient' | 'chilled' | 'frozen';
  requiredZone: RoomZone | 'any';
  decorAppeal: number;
  description: string;
}

export interface DisplaySlot {
  skuId: ProductId;
  qty: number;
  reservedByCustomerQty: number;
  incomingStockerQty: number;
}

export interface PlacedFixture {
  id: string;
  type: FixtureType;
  floor: number; // 0 = 1F, 1 = 2F, 2 = 3F
  gridX: number;
  gridZ: number;
  rotation: RotationQuarter;
  /** Up to 4 SKU slots for display fixtures (shared 40-unit cap). */
  slots: DisplaySlot[];
  /** Per-SKU stocked units for storage racks (80-unit cap). */
  storageBins: Record<ProductId, number>;
  /** Units reserved on this storage rack for active outgoing stocker/player trips. */
  reservedOutBySku: Record<ProductId, number>;
  /** Units reserved on this storage rack for incoming supplier deliveries. */
  reservedIncomingUnits: number;
  /** Assigned cashier employee id if this is a staffed checkout lane. */
  assignedCashierId: string | null;
}

export interface GridPoint {
  x: number;
  z: number;
  floor?: number;
}

export interface RoomInfo {
  id: string;
  floor: number;
  zone: RoomZone;
  cells: GridPoint[];
  tileCount: number;
  isEntranceRoom: boolean;
  fixtureIds: string[];
  centerX: number;
  centerZ: number;
}

export interface TopologyFloorData {
  /** Horizontal edges keyed by "x,z" where x in [0..49], z in [0..50]. */
  horizontalEdges: Record<string, EdgeType>;
  /** Vertical edges keyed by "x,z" where x in [0..50], z in [0..49]. */
  verticalEdges: Record<string, EdgeType>;
  /** Zone persisted per tile key "x,z". */
  tileZones: Record<string, RoomZone>;
}

export interface StoreTopology {
  gridWidth: number;
  gridDepth: number;
  /** Owned 5x5 chunk keys "cx,cz" within 10x10 world [0..9, 0..9]. */
  ownedChunks: string[];
  minTileX: number;
  maxTileX: number;
  minTileZ: number;
  maxTileZ: number;
  unlockedFloors: 1 | 2 | 3;
  floors: Record<number, TopologyFloorData>;
  /** Floor 0 mirrors for ergonomic direct access and backward compatibility. */
  horizontalEdges: Record<string, EdgeType>;
  verticalEdges: Record<string, EdgeType>;
  tileZones: Record<string, RoomZone>;
  /** Incremented whenever walls, doors, zones, chunks, floors, or dimensions change. */
  topologyVersion: number;
}

export interface BuildInventory {
  fixtures: Record<FixtureType, number>;
  walls: number;
  doors: number;
}

export type SupplierOrderStatus =
  | 'ordered'
  | 'processing'
  | 'dispatched'
  | 'delivered'
  | 'cancelled';

export interface SupplierOrderLine {
  skuId: ProductId;
  cases: number;
  units: number;
  unitWholesaleCents: number;
  lineCostCents: number;
}

export interface RackAllocation {
  rackId: string;
  skuId: ProductId;
  units: number;
}

export interface SupplierOrder {
  id: string;
  supplierId: SupplierId;
  lines: SupplierOrderLine[];
  totalCases: number;
  totalUnits: number;
  totalCostCents: number;
  totalTransitMinutes: number;
  elapsedMinutes: number;
  status: SupplierOrderStatus;
  orderedDay: number;
  orderedMinuteOfDay: number;
  deliveryApplied: boolean;
  rackAllocations: RackAllocation[];
}

export interface PlayerTimedTask {
  id: string;
  kind: 'restock' | 'checkout';
  fixtureId: string;
  skuId?: ProductId;
  sourceRackId?: string;
  units?: number;
  customerId?: string;
  elapsedMinutes: number;
  totalMinutes: number;
  stepElapsedSec?: number;
  unitsStockedSoFar?: number;
}

export interface PlayerState {
  x: number;
  z: number;
  floor: number;
  facingY: number;
  walkPhase: number;
  activeTask: PlayerTimedTask | null;
}

export type EmployeeStateKind =
  | 'standing'
  | 'walking_to_post'
  | 'working'
  | 'fetching_stock'
  | 'delivering_stock'
  | 'shelving'
  | 'blocked_idle';

export interface Employee {
  id: string;
  name: string;
  assignedTask: EmployeeTask;
  resolvedTask: 'idle' | 'cashier' | 'stocker';
  dailyWageCents: number;
  shirtHex: string;
  x: number;
  z: number;
  floor: number;
  facingY: number;
  state: EmployeeStateKind;
  path: GridPoint[];
  carryingSkuId: ProductId | null;
  carryingQty: number;
  sourceRackId: string | null;
  targetFixtureId: string | null;
  targetCustomerId: string | null;
  workElapsedMinutes: number;
  workDurationMinutes: number;
  walkPhase: number;
  blockedTopologyVersion: number | null;
  level: number;
  xp: number;
}

export interface CustomerShoppingItem {
  skuId: ProductId;
  fixtureId: string;
  desiredQty: number;
}

export interface CustomerBasketItem {
  skuId: ProductId;
  qty: number;
  unitPriceCents: number;
  unitWholesaleCents: number;
  originFixtureId: string;
}

export interface Customer {
  id: string;
  profile: ShopperProfile;
  budgetCents: number;
  remainingBudgetCents: number;
  shirtHex: string;
  pantsHex: string;
  skinHex: string;
  x: number;
  z: number;
  floor: number;
  facingY: number;
  state: 'entering' | 'browsing' | 'picking' | 'queuing' | 'checking_out' | 'leaving';
  path: GridPoint[];
  shoppingList: CustomerShoppingItem[];
  currentListIndex: number;
  targetFixtureId: string | null;
  checkoutFixtureId: string | null;
  basket: CustomerBasketItem[];
  actionElapsedMinutes: number;
  actionDurationMinutes: number;
  queueWaitMinutes: number;
  maxQueuePatienceMinutes: number;
  walkPhase: number;
  satisfied: boolean;
}

export interface DailyReport {
  day: number;
  revenueCents: number;
  cogsCents: number;
  grossProfitCents: number;
  wholesaleSpentCents: number;
  buildSpentCents: number;
  refundsReceivedCents: number;
  wagesPaidCents: number;
  overtimeWagesPaidCents: number;
  rentPaidCents: number;
  recoveryGrantCents: number;
  customersServed: number;
  customersAbandoned: number;
  itemsSold: number;
  stockoutMisses: number;
  netProfitCents: number;
  endingCashCents: number;
}

export interface SimEvent {
  id: number;
  type:
    | 'sale'
    | 'restock'
    | 'build'
    | 'grant'
    | 'day_end'
    | 'customer_left'
    | 'delivery'
    | 'door_open'
    | 'customer_enter'
    | 'blocked_staff'
    | 'upgrade'
    | 'marketing'
    | 'clean';
  x?: number;
  z?: number;
  floor?: number;
  amountCents?: number;
  label?: string;
}

export interface OperationsAlert {
  id: string;
  severity: 'info' | 'warning' | 'critical';
  title: string;
  detail: string;
}

export interface StoreState {
  version: number;
  savedAtIso: string;
  rngState: number;
  storeName: string;
  storeLevel: 1 | 2 | 3;
  gridWidth: number;
  gridDepth: number;
  cashCents: number;
  day: number;
  minuteOfDay: number; // 0..1439 continuous 24h clock
  speed: 1 | 2;
  storeRating: number; // 1.0 to 5.0
  totalRevenueCents: number;
  totalCustomersServed: number;
  totalItemsSold: number;
  grantsClaimed: number;
  recoveryGrantUsedToday: boolean;
  operatingHourUpgrades: number; // 0..6
  activeFloor: number; // 0 | 1 | 2
  unlockedCategoryIds: CategoryId[];
  activeCampaign: ActiveMarketingCampaign | null;
  reviews: CustomerReview[];
  weather: WeatherKind;
  cleanliness: number; // 0..100
  topology: StoreTopology;
  player: PlayerState;
  fixtures: PlacedFixture[];
  buildInventory: BuildInventory;
  /** Overflow receiving buffer ONLY used as last-resort safeguard if carried stock has no rack space. */
  receivingBuffer: Record<ProductId, number>;
  pricesBySkuCents: Record<ProductId, number>;
  orders: SupplierOrder[];
  employees: Employee[];
  customers: Customer[];
  todayRevenueCents: number;
  todayCogsCents: number;
  todayWholesaleSpentCents: number;
  todayBuildSpentCents: number;
  todayRefundsReceivedCents: number;
  todayRecoveryGrantCents: number;
  todayCustomersServed: number;
  todayCustomersAbandoned: number;
  todayItemsSold: number;
  todayStockoutMisses: number;
  history: DailyReport[];
  pendingDayReport: DailyReport | null;
  nextEntitySeq: number;
  spawnCooldownMinutes: number;
  migrationNotice: string | null;
}

export interface PlacementValidation {
  valid: boolean;
  reason?: string;
}
