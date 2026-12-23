import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  ArrowUpRight,
  Building2,
  ClipboardList,
  Clock,
  Cloud,
  CloudRain,
  DollarSign,
  Info,
  Layers,
  LifeBuoy,
  MapPin,
  Megaphone,
  MessageSquareQuote,
  Minus,
  Package,
  Plus,
  RotateCcw,
  ShoppingBag,
  SkipForward,
  Sparkles,
  Star,
  Sun,
  Tag,
  Trash2,
  Truck,
  UserPlus,
  Users,
  Warehouse,
} from 'lucide-react';
import { ShelvingCompatibilityBadge } from './ShelvingCompatibilityBadge';
import {
  CATEGORIES,
  CATEGORY_LIST,
  CLEANLINESS_LOW_THRESHOLD,
  computeEmployeeDailyWageBreakdown,
  computeEmployeeLevel,
  computeNextChunkCostCents,
  EMPLOYEE_DAILY_WAGE_CENTS,
  EMPLOYEE_HIRE_COST_CENTS,
  FLOOR_EXTRA_RENT_CENTS,
  FLOOR_UNLOCK_COSTS_CENTS,
  getOperatingSchedule,
  isStoreOpenAtMinute,
  MARKETING_CAMPAIGN_LIST,
  MAX_OPERATING_HOUR_UPGRADES,
  MAX_UNLOCKED_FLOORS,
  OPERATING_HOUR_UPGRADE_COSTS_CENTS,
  PRODUCT_UNLOCK_PACKS,
  PRODUCTS,
  RECOVERY_GRANT_AMOUNT_CENTS,
  SHOPPER_PROFILES,
  STORE_TIERS,
  SUPPLIERS,
  WORLD_CHUNKS,
} from '../game/catalog';
import { chunkKey, getAdjacentBuyableChunks, getOwnedChunkSet } from '../game/rooms';
import {
  canCancelOrder,
  canClaimRecoveryGrant,
  computeDailyRentTotalCents,
  computeOperationsAlerts,
  computeOrderLeadMinutes,
  detectRooms,
  formatClock,
  formatHourMinute24,
  getActiveStoreProducts,
  getInTransitUnitsForSku,
  getStorageSummaryByRackType,
  getTotalDisplayStockForSku,
  getTotalStockedStorageForSku,
  getTotalStorageCapacity,
  getTotalStorageReservedIncoming,
  getTotalStorageUsed,
  getUnlockedCategories,
  getUnlockedCategoryProducts,
  getWarehouseOwnedItems,
} from '../game/simulation';
import { formatMoney } from '../game/rng';
import type {
  CategoryId,
  EmployeeTask,
  MarketingCampaignId,
  ProductId,
  ProductUnlockPackId,
  StoreState,
  SupplierId,
} from '../game/types';
import type { ViewportLayout } from '../hooks/useViewportLayout';
import { CategoryVisualIcon, ProductVisualIcon } from './ProductIcons';
import { EmptyStateArt } from './EditorialIcons';

export type StoreSectionId =
  | 'overview'
  | 'warehouse'
  | 'order'
  | 'staff'
  | 'finances'
  | 'operations';

type StoreHubId = 'overview' | 'stock' | 'team' | 'expand';

function hubForSection(s: StoreSectionId): StoreHubId {
  if (s === 'warehouse' || s === 'order') return 'stock';
  if (s === 'staff' || s === 'finances') return 'team';
  if (s === 'operations') return 'expand';
  return 'overview';
}

type WarehouseViewFilter = 'all' | 'backroom' | 'display' | 'transit';

interface StoreManagementViewProps {
  state: StoreState;
  layout: ViewportLayout;
  initialSection?: StoreSectionId;
  onStepPrice: (skuId: ProductId, dir: 1 | -1) => void;
  onResetPrice: (skuId: ProductId) => void;
  onPlaceSupplierOrder: (
    supplierId: SupplierId,
    items: Array<{ skuId: ProductId; cases: number }>
  ) => boolean;
  onCancelOrder: (orderId: string) => void;
  onHireEmployee: () => void;
  onAssignEmployeeTask: (employeeId: string, task: EmployeeTask) => void;
  onFireEmployee: (employeeId: string) => void;
  onExpandStore: () => void;
  onPurchaseLandChunk: (cx: number, cz: number) => void;
  onUnlockStoreFloor: () => void;
  onUpgradeOperatingHours: () => void;
  onUnlockProductPack: (packId: ProductUnlockPackId) => void;
  onStartMarketingCampaign: (campaignId: MarketingCampaignId) => void;
  onCleanStore: () => void;
  onQuickForward: () => void;
  onClaimGrant: () => void;
}

export const StoreManagementView: React.FC<StoreManagementViewProps> = ({
  state,
  layout,
  initialSection = 'overview',
  onStepPrice,
  onResetPrice,
  onPlaceSupplierOrder,
  onCancelOrder,
  onHireEmployee,
  onAssignEmployeeTask,
  onFireEmployee,
  onExpandStore,
  onPurchaseLandChunk,
  onUnlockStoreFloor,
  onUpgradeOperatingHours,
  onUnlockProductPack,
  onStartMarketingCampaign,
  onCleanStore,
  onQuickForward,
  onClaimGrant,
}) => {
  const [section, setSection] = useState<StoreSectionId>(initialSection);
  const [selectedCategoryId, setSelectedCategoryId] = useState<CategoryId | null>(null);
  const [showActiveProductsOnly, setShowActiveProductsOnly] = useState(false);
  const [warehouseFilter, setWarehouseFilter] = useState<WarehouseViewFilter>('all');
  const [orderCart, setOrderCart] = useState<Record<ProductId, number>>({});
  const [confirmFireId, setConfirmFireId] = useState<string | null>(null);

  useEffect(() => {
    setSection(initialSection);
    if (initialSection !== 'order') setShowActiveProductsOnly(false);
  }, [initialSection]);

  const holdTimerRef = useRef<number | null>(null);

  const startPriceHold = (skuId: ProductId, dir: 1 | -1) => {
    onStepPrice(skuId, dir);
    if (holdTimerRef.current) window.clearInterval(holdTimerRef.current);
    holdTimerRef.current = window.setInterval(() => {
      onStepPrice(skuId, dir);
    }, 110);
  };

  const stopPriceHold = () => {
    if (holdTimerRef.current) {
      window.clearInterval(holdTimerRef.current);
      holdTimerRef.current = null;
    }
  };

  useEffect(() => stopPriceHold, []);

  const alerts = useMemo(() => computeOperationsAlerts(state), [state]);
  const storageSummary = useMemo(() => getStorageSummaryByRackType(state), [state]);
  const totalCapacity = useMemo(() => getTotalStorageCapacity(state), [state]);
  const totalUsed = useMemo(() => getTotalStorageUsed(state), [state]);
  const totalIncoming = useMemo(() => getTotalStorageReservedIncoming(state), [state]);
  const totalOccupied = totalUsed + totalIncoming;
  const totalFree = Math.max(0, totalCapacity - totalOccupied);

  const rooms = useMemo(
    () => detectRooms(state.topology, state.fixtures),
    [state.topology, state.fixtures]
  );

  const activeOrders = useMemo(
    () => state.orders.filter((o) => o.status !== 'delivered' && o.status !== 'cancelled'),
    [state.orders]
  );

  // Owned inventory strictly for Store Warehouse Management
  const ownedItems = useMemo(() => getWarehouseOwnedItems(state), [state]);

  const filteredOwnedItems = useMemo(() => {
    switch (warehouseFilter) {
      case 'backroom':
        return ownedItems.filter((i) => i.storageQty > 0);
      case 'display':
        return ownedItems.filter((i) => i.displayQty > 0);
      case 'transit':
        return ownedItems.filter((i) => i.transitQty > 0);
      default:
        return ownedItems;
    }
  }, [ownedItems, warehouseFilter]);

  const totalOwnedUnits = useMemo(
    () => ownedItems.reduce((sum, i) => sum + i.totalOwned, 0),
    [ownedItems]
  );

  // Unlocked Categories & Products strictly for Make a Delivery Order
  const unlockedCategories = useMemo(() => getUnlockedCategories(state), [state]);

  const activeCategory = useMemo(
    () => unlockedCategories.find((c) => c.id === selectedCategoryId) ?? null,
    [unlockedCategories, selectedCategoryId]
  );

  useEffect(() => {
    if (selectedCategoryId && !unlockedCategories.some((c) => c.id === selectedCategoryId)) {
      setSelectedCategoryId(null);
    }
  }, [selectedCategoryId, unlockedCategories]);

  const categoryProducts = useMemo(() => {
    if (!activeCategory) return [];
    return getUnlockedCategoryProducts(state, activeCategory.id);
  }, [state, activeCategory]);

  const activeStoreProducts = useMemo(() => getActiveStoreProducts(state), [state]);

  // Precompute per-category counts for the Category Hub cards
  const categoryStats = useMemo(() => {
    const map = new Map<
      CategoryId,
      { skuCount: number; ownedUnits: number; cartCases: number }
    >();
    for (const cat of unlockedCategories) {
      const products = getUnlockedCategoryProducts(state, cat.id);
      let ownedUnits = 0;
      let cartCases = 0;
      for (const p of products) {
        ownedUnits +=
          getTotalStockedStorageForSku(state, p.id) +
          getTotalDisplayStockForSku(state, p.id) +
          getInTransitUnitsForSku(state, p.id);
        cartCases += orderCart[p.id] ?? 0;
      }
      map.set(cat.id, { skuCount: products.length, ownedUnits, cartCases });
    }
    return map;
  }, [unlockedCategories, state, orderCart]);

  // Cart grouped by supplier (since createSupplierOrder dispatches per supplier)
  const cartSummary = useMemo(() => {
    const bySupplier = new Map<
      SupplierId,
      {
        supplierId: SupplierId;
        items: Array<{ skuId: ProductId; cases: number; units: number; costCents: number }>;
        cases: number;
        units: number;
        costCents: number;
        etaMinutes: number;
      }
    >();

    let totalCases = 0;
    let totalUnits = 0;
    let totalCostCents = 0;

    for (const [skuId, cases] of Object.entries(orderCart)) {
      if (!cases || cases <= 0) continue;
      const prod = PRODUCTS[skuId];
      if (!prod) continue;
      const units = cases * prod.caseSize;
      const costCents = units * prod.wholesaleCostCents;
      totalCases += cases;
      totalUnits += units;
      totalCostCents += costCents;

      let group = bySupplier.get(prod.supplierId);
      if (!group) {
        group = {
          supplierId: prod.supplierId,
          items: [],
          cases: 0,
          units: 0,
          costCents: 0,
          etaMinutes: 0,
        };
        bySupplier.set(prod.supplierId, group);
      }
      group.items.push({ skuId, cases, units, costCents });
      group.cases += cases;
      group.units += units;
      group.costCents += costCents;
    }

    for (const group of bySupplier.values()) {
      group.etaMinutes = computeOrderLeadMinutes(group.supplierId, group.cases);
    }

    return {
      groups: Array.from(bySupplier.values()),
      totalCases,
      totalUnits,
      totalCostCents,
    };
  }, [orderCart]);

  const adjustOrderCart = (skuId: ProductId, delta: number) => {
    setOrderCart((prev) => {
      const next = Math.max(0, (prev[skuId] ?? 0) + delta);
      const copy = { ...prev };
      if (next <= 0) delete copy[skuId];
      else copy[skuId] = next;
      return copy;
    });
  };

  const handleSubmitDeliveryOrder = () => {
    if (cartSummary.groups.length === 0) return;
    const succeededSkuIds = new Set<ProductId>();
    for (const group of cartSummary.groups) {
      const ok = onPlaceSupplierOrder(
        group.supplierId,
        group.items.map((i) => ({ skuId: i.skuId, cases: i.cases }))
      );
      if (ok) {
        for (const item of group.items) succeededSkuIds.add(item.skuId);
      }
    }
    if (succeededSkuIds.size > 0) {
      setOrderCart((prev) => {
        const next = { ...prev };
        for (const skuId of succeededSkuIds) delete next[skuId];
        return next;
      });
    }
  };

  const activeHub = hubForSection(section);

  const openDeliveryOrderHub = () => {
    setSelectedCategoryId(null);
    setSection('order');
  };

  const openHub = (hub: StoreHubId) => {
    if (hub === 'overview') setSection('overview');
    else if (hub === 'stock') {
      setSelectedCategoryId(null);
      setSection(section === 'order' ? 'order' : 'warehouse');
    } else if (hub === 'team') {
      setSection(section === 'finances' ? 'finances' : 'staff');
    } else {
      setSection('operations');
    }
  };

  const hubs: Array<{
    id: StoreHubId;
    label: string;
    testId: string;
    icon: React.ReactNode;
    counter?: number;
  }> = [
    {
      id: 'overview',
      label: 'Overview',
      testId: 'store-tab-overview',
      icon: <ClipboardList className="w-4 h-4 shrink-0" />,
    },
    {
      id: 'stock',
      label: 'Stock',
      testId: 'store-hub-stock',
      icon: <Warehouse className="w-4 h-4 shrink-0" />,
      counter: cartSummary.totalCases > 0 ? cartSummary.totalCases : undefined,
    },
    {
      id: 'team',
      label: 'Team',
      testId: 'store-hub-team',
      icon: <Users className="w-4 h-4 shrink-0" />,
    },
    {
      id: 'expand',
      label: 'Expand',
      testId: 'store-tab-operations',
      icon: <Building2 className="w-4 h-4 shrink-0" />,
    },
  ];

  const todayGrossProfitCents = state.todayRevenueCents - state.todayCogsCents;
  const tier = STORE_TIERS[state.storeLevel];
  const nextTier = state.storeLevel < 3 ? STORE_TIERS[(state.storeLevel + 1) as 2 | 3] : null;
  const grantReady = canClaimRecoveryGrant(state);

  const operatingUpgrades = state.operatingHourUpgrades ?? 0;
  const schedule = getOperatingSchedule(operatingUpgrades);
  const isStoreOpen = isStoreOpenAtMinute(state.minuteOfDay, operatingUpgrades);
  const nextHourUpgradeCost =
    operatingUpgrades < MAX_OPERATING_HOUR_UPGRADES
      ? OPERATING_HOUR_UPGRADE_COSTS_CENTS[operatingUpgrades]
      : null;

  const ownedChunkSet = useMemo(() => getOwnedChunkSet(state.topology), [state.topology]);
  const buyableChunks = useMemo(() => getAdjacentBuyableChunks(state.topology), [state.topology]);
  const buyableChunkSet = useMemo(() => new Set(buyableChunks.map((c) => c.key)), [buyableChunks]);
  const nextChunkCostCents = computeNextChunkCostCents(ownedChunkSet.size);

  const unlockedFloors = state.topology.unlockedFloors ?? 1;
  const nextFloorCostCents =
    unlockedFloors < MAX_UNLOCKED_FLOORS
      ? FLOOR_UNLOCK_COSTS_CENTS[(unlockedFloors + 1) as 2 | 3]
      : null;

  const dailyRentCents = computeDailyRentTotalCents(state);
  const wageBreakdown = useMemo(() => {
    let baseCents = 0;
    let overtimeCents = 0;
    for (const e of state.employees) {
      const b = computeEmployeeDailyWageBreakdown(e.dailyWageCents, operatingUpgrades);
      baseCents += b.baseWageCents;
      overtimeCents += b.overtimeWageCents;
    }
    return { baseCents, overtimeCents, totalCents: baseCents + overtimeCents };
  }, [state.employees, operatingUpgrades]);

  const cleanliness = Math.round(state.cleanliness ?? 100);
  const weather = state.weather ?? 'clear';
  const reviews = state.reviews ?? [];

  const topOffset = layout.isCompactHeight ? 'top-[52px]' : 'top-[58px]';
  const bottomOffset = layout.isPortrait ? 'bottom-[64px]' : 'bottom-0';

  const usedPct =
    totalCapacity > 0 ? Math.min(100, Math.round((totalUsed / totalCapacity) * 100)) : 0;
  const incomingPct =
    totalCapacity > 0
      ? Math.min(100 - usedPct, Math.round((totalIncoming / totalCapacity) * 100))
      : 0;

  return (
    <section
      data-testid="store-management-view"
      aria-label="Store Management Panel"
      className={`fixed left-0 right-0 ${topOffset} ${bottomOffset} z-20 bg-[#F6F2EA] text-[#1A1F24] flex ${
        layout.isPortrait ? 'flex-col' : 'flex-row'
      } overflow-hidden`}
    >
      {/* 4-HUB NAVIGATION: Portrait top bar | Landscape left sidebar */}
      {layout.isPortrait ? (
        <nav
          aria-label="Store management hubs"
          className="flex items-center gap-1 px-2.5 py-2 border-b border-[#E4DDD0] bg-[#EFECE4] overflow-x-auto shrink-0"
        >
          {hubs.map((h) => {
            const active = activeHub === h.id;
            return (
              <button
                key={h.id}
                type="button"
                data-testid={h.testId}
                onClick={() => openHub(h.id)}
                className={`min-h-[38px] flex-1 px-3 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
                  active
                    ? 'bg-[#183C34] text-[#FDFBF6]'
                    : 'bg-[#FDFBF6] text-[#596066] border border-[#D8D0C2]'
                }`}
              >
                {h.icon}
                <span>{h.label}</span>
                {h.counter !== undefined && (
                  <span
                    className={`font-mono-num text-[11px] font-bold ${
                      active ? 'text-[#C4963D]' : 'text-[#183C34]'
                    }`}
                  >
                    ({h.counter})
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      ) : (
        <aside
          aria-label="Store management hubs"
          className="w-[210px] shrink-0 border-r border-[#E4DDD0] bg-[#EFECE4] p-3 flex flex-col gap-1 overflow-y-auto drawer-scroll"
        >
          <div className="px-2.5 pb-3 mb-2 border-b border-[#D8D0C2]">
            <div className="text-[10px] font-semibold uppercase tracking-widest text-[#C4963D]">
              Store Ledger
            </div>
            <div className="font-display font-bold text-lg text-[#183C34] truncate leading-tight mt-0.5">
              {state.storeName}
            </div>
            <div className="text-[11px] text-[#596066] font-mono-num mt-0.5">
              {tier.name} · {state.gridWidth}×{state.gridDepth}
            </div>
          </div>

          {hubs.map((h) => {
            const active = activeHub === h.id;
            return (
              <button
                key={h.id}
                type="button"
                data-testid={h.testId}
                onClick={() => openHub(h.id)}
                className={`ui-btn w-full min-h-[42px] px-3 rounded-lg text-sm font-semibold inline-flex items-center justify-between gap-2 cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
                  active
                    ? 'focus-ring-light bg-[#183C34] text-[#FDFBF6]'
                    : 'text-[#596066] hover:bg-[#E4DDD0]/70 hover:text-[#1A1F24]'
                }`}
              >
                <span className="inline-flex items-center gap-2.5">
                  {h.icon}
                  <span>{h.label}</span>
                </span>
                {h.counter !== undefined && (
                  <span
                    className={`font-mono-num text-xs font-bold ${
                      active ? 'text-[#C4963D]' : 'text-[#183C34]'
                    }`}
                  >
                    {h.counter}
                  </span>
                )}
              </button>
            );
          })}

          <div className="mt-auto pt-3 border-t border-[#D8D0C2] px-2.5 space-y-1.5 text-xs text-[#596066]">
            <div className="flex justify-between font-mono-num">
              <span>Warehouse</span>
              <span className="font-bold text-[#183C34]">
                {totalOccupied}/{totalCapacity}
              </span>
            </div>
            <div className="flex justify-between font-mono-num">
              <span>Rating</span>
              <span className="font-bold text-[#B45309]">{state.storeRating.toFixed(1)}</span>
            </div>
            <div className="flex justify-between font-mono-num">
              <span>Shoppers</span>
              <span className="font-bold text-[#1A1F24]">{state.customers.length}</span>
            </div>
            <div className="flex justify-between font-mono-num">
              <span>Deliveries</span>
              <span className="font-bold text-[#183C34]">{activeOrders.length}</span>
            </div>
          </div>
        </aside>
      )}

      {/* ACTIVE HUB VIEWPORT */}
      <main className="flex-1 min-w-0 flex flex-col overflow-hidden">
        {/* Contextual Sub-Tab Strip for Stock & Team Hubs */}
        {(activeHub === 'stock' || activeHub === 'team') && (
          <div className="shrink-0 px-3 sm:px-5 pt-2.5 bg-[#F6F2EA] border-b border-[#E4DDD0]">
            <div className="max-w-6xl mx-auto flex items-center gap-5">
              {activeHub === 'stock' ? (
                <div className="relative inline-flex items-center gap-1" role="tablist" aria-label="Stock sections">
                  {(
                    [
                      {
                        id: 'warehouse' as const,
                        label: 'Warehouse & Pricing',
                        icon: <Warehouse className="w-3.5 h-3.5" />,
                      },
                      {
                        id: 'order' as const,
                        label: 'Order Wholesale',
                        icon: <Truck className="w-3.5 h-3.5" />,
                        count: cartSummary.totalCases > 0 ? cartSummary.totalCases : undefined,
                      },
                    ]
                  ).map((sub) => {
                    const active = section === sub.id;
                    return (
                      <button
                        key={sub.id}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        data-testid={`store-tab-${sub.id}`}
                        onClick={() => {
                          if (sub.id === 'order' && section !== 'order') {
                            setSelectedCategoryId(null);
                          }
                          setSection(sub.id);
                        }}
                        className={`relative pb-2.5 pt-1 px-3 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap ${
                          active
                            ? 'text-[#183C34]'
                            : 'text-[#596066] hover:text-[#1A1F24]'
                        }`}
                      >
                        {sub.icon}
                        <span>{sub.label}</span>
                        {sub.count !== undefined && (
                          <span className="font-mono-num text-[11px] font-bold text-[#C4963D]">
                            ({sub.count})
                          </span>
                        )}
                        <span
                          aria-hidden="true"
                          className={`absolute left-0 right-0 bottom-0 h-[2px] bg-[#C4963D] origin-left transition-transform duration-200 ${
                            active ? 'scale-x-100' : 'scale-x-0'
                          }`}
                        />
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div className="relative inline-flex items-center gap-1" role="tablist" aria-label="Team sections">
                  {(
                    [
                      {
                        id: 'staff' as const,
                        label: 'Associates',
                        icon: <Users className="w-3.5 h-3.5" />,
                      },
                      {
                        id: 'finances' as const,
                        label: 'Financial Ledger',
                        icon: <DollarSign className="w-3.5 h-3.5" />,
                      },
                    ]
                  ).map((sub) => {
                    const active = section === sub.id;
                    return (
                      <button
                        key={sub.id}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        data-testid={`store-tab-${sub.id}`}
                        onClick={() => setSection(sub.id)}
                        className={`relative pb-2.5 pt-1 px-3 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap ${
                          active
                            ? 'text-[#183C34]'
                            : 'text-[#596066] hover:text-[#1A1F24]'
                        }`}
                      >
                        {sub.icon}
                        <span>{sub.label}</span>
                        <span
                          aria-hidden="true"
                          className={`absolute left-0 right-0 bottom-0 h-[2px] bg-[#C4963D] origin-left transition-transform duration-200 ${
                            active ? 'scale-x-100' : 'scale-x-0'
                          }`}
                        />
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        <div className="flex-1 min-h-0 overflow-y-auto drawer-scroll p-3 sm:p-5">
          <div
            key={`${section}-${activeCategory?.id ?? 'hub'}`}
            className="ui-anim-fade-up max-w-6xl mx-auto space-y-4"
          >
            {/* ==================== WINDOW 1: OVERVIEW ==================== */}
            {section === 'overview' && (
              <>
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <div>
                    <h1 className="font-display text-2xl font-bold text-[#1A1F24]">
                      Store Overview
                    </h1>
                    <p className="text-xs text-[#596066]">
                      Live floor operations running while you manage warehouse space, orders, and staff.
                    </p>
                  </div>
                  <div className="font-mono-num text-xs text-[#596066]">
                    Rating {state.storeRating.toFixed(1)} / 5.0 · Served {state.todayCustomersServed} today
                  </div>
                </div>

                {/* KPI Strip */}
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                  {[
                    { label: 'Cash On Hand', value: formatMoney(state.cashCents), tone: 'text-[#1E6B52]' },
                    { label: 'Today Revenue', value: formatMoney(state.todayRevenueCents), tone: 'text-[#1A1F24]' },
                    {
                      label: 'Today Gross Profit',
                      value: formatMoney(todayGrossProfitCents),
                      tone: todayGrossProfitCents >= 0 ? 'text-[#1E6B52]' : 'text-[#B42318]',
                    },
                    { label: 'Active Shoppers', value: String(state.customers.length), tone: 'text-[#1A1F24]' },
                    { label: 'Pending Deliveries', value: String(activeOrders.length), tone: 'text-[#B45309]' },
                  ].map((kpi) => (
                    <div
                      key={kpi.label}
                      className="p-3 rounded-xl bg-[#FDFBF6] border border-[#E4DDD0]"
                    >
                      <div className="text-[11px] font-medium text-[#596066]">{kpi.label}</div>
                      <div className={`font-mono-num text-lg font-bold mt-0.5 ${kpi.tone}`}>
                        {kpi.value}
                      </div>
                    </div>
                  ))}
                </div>

                {grantReady && (
                  <div className="p-4 rounded-xl bg-[#F6EEE0] border border-[#f59e0b]/50 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <div className="text-sm font-bold text-[#92400e]">
                        Small Business Recovery Grant Ready
                      </div>
                      <p className="text-xs text-[#78350f]">
                        Cash is below $50.00 with no refundable pre-dispatch orders. Claim +{formatMoney(RECOVERY_GRANT_AMOUNT_CENTS)} to keep operating.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={onClaimGrant}
                      className="min-h-[44px] px-4 rounded-xl bg-[#B45309] hover:bg-[#92400e] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <LifeBuoy className="w-4 h-4" />
                      Claim +{formatMoney(RECOVERY_GRANT_AMOUNT_CENTS)}
                    </button>
                  </div>
                )}

                {/* Multi-Column Desktop Split: Capacity & Deliveries (7 cols) | Alerts & Floor Mix (5 cols) */}
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
                  <div className="lg:col-span-7 space-y-4">
                    {/* Warehouse Quick Snapshot */}
                    <div className="p-4 rounded-xl bg-[#FDFBF6] border border-[#E4DDD0] space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <h2 className="font-display text-base font-bold text-[#1A1F24]">
                            Warehouse Capacity
                          </h2>
                          <div className="font-mono-num text-xs text-[#596066]">
                            {totalUsed} used · {totalFree} free / {totalCapacity} max units
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setSection('warehouse')}
                            className="ui-btn focus-ring-light min-h-[40px] px-3 rounded-xl border border-[#D8D0C2] bg-[#F6F2EA] hover:bg-[#ECE5D7] text-xs font-semibold text-[#1A1F24] inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
                          >
                            Open Warehouse
                            <ArrowUpRight className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={openDeliveryOrderHub}
                            className="ui-btn focus-ring-light min-h-[40px] px-3 rounded-xl bg-[#183C34] hover:bg-[#122E28] text-xs font-semibold text-[#F6F2EA] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                          >
                            <Truck className="w-3.5 h-3.5" />
                            Make Delivery Order
                          </button>
                        </div>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        {(
                          [
                            { key: 'storage' as const, label: 'Ambient Racks', bar: 'bg-[#183C34]' },
                            { key: 'chilled_storage' as const, label: 'Chilled Racks', bar: 'bg-[#0284c7]' },
                            { key: 'frozen_storage' as const, label: 'Frozen Racks', bar: 'bg-[#1d4ed8]' },
                          ] as const
                        ).map((item) => {
                          const s = storageSummary[item.key];
                          const pct =
                            s.capacity > 0
                              ? Math.min(100, Math.round(((s.used + s.reservedIncoming) / s.capacity) * 100))
                              : 0;
                          return (
                            <div key={item.key} className="p-3 rounded-xl bg-[#F6F2EA] border border-[#E4DDD0] space-y-1.5">
                              <div className="flex justify-between text-xs font-semibold">
                                <span>{item.label}</span>
                                <span className="font-mono-num">
                                  {s.used + s.reservedIncoming}/{s.capacity}
                                </span>
                              </div>
                              <div className="h-2 rounded-full bg-[#E4DDD0] overflow-hidden">
                                <div className={`h-full w-full origin-left ${item.bar}`} style={{ transform: `scaleX(${pct / 100})` }} />
                              </div>
                              <div className="text-[11px] text-[#596066] font-mono-num">
                                {s.rackCount} rack{s.rackCount === 1 ? '' : 's'} · {s.free} free · {s.reservedIncoming} incoming
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    {/* Active Deliveries Snapshot */}
                    {activeOrders.length > 0 && (
                      <div className="p-4 rounded-xl bg-[#FDFBF6] border border-[#E4DDD0] space-y-2.5">
                        <h2 className="font-display text-base font-bold text-[#1A1F24]">
                          Inbound Supplier Deliveries
                        </h2>
                        <div className="space-y-2">
                          {activeOrders.map((ord) => {
                            const remaining = Math.max(
                              0,
                              Math.ceil(ord.totalTransitMinutes - ord.elapsedMinutes)
                            );
                            const pct = Math.min(
                              100,
                              Math.round((ord.elapsedMinutes / Math.max(1, ord.totalTransitMinutes)) * 100)
                            );
                            return (
                              <div
                                key={ord.id}
                                className="p-3 rounded-xl bg-[#F6F2EA] border border-[#E4DDD0] space-y-1.5"
                              >
                                <div className="flex items-center justify-between text-xs">
                                  <span className="font-bold text-[#1A1F24]">
                                    {SUPPLIERS[ord.supplierId].name} · {ord.totalCases} cases ({ord.totalUnits} u)
                                  </span>
                                  <span className="font-mono-num font-semibold text-[#B45309] capitalize">
                                    {ord.status} · {remaining}m ETA
                                  </span>
                                </div>
                                <div className="h-1.5 rounded-full bg-[#E4DDD0] overflow-hidden">
                                  <div className="h-full w-full origin-left bg-[#183C34]" style={{ transform: `scaleX(${pct / 100})` }} />
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {/* B012: Customer Reviews */}
                    <div
                      data-testid="overview-reviews-card"
                      className="p-4 rounded-xl bg-[#FDFBF6] border border-[#E4DDD0] space-y-2.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <h2 className="font-display text-base font-bold text-[#1A1F24] inline-flex items-center gap-2">
                          <MessageSquareQuote className="w-4 h-4 text-[#183C34]" />
                          Customer Reviews
                        </h2>
                        <span className="font-mono-num text-xs font-bold text-[#B45309]">
                          {state.storeRating.toFixed(1)} ★ ({reviews.length})
                        </span>
                      </div>
                      {reviews.length === 0 ? (
                        <div className="py-4 text-center space-y-2">
                          <EmptyStateArt variant="reviews" className="w-14 h-11 mx-auto" />
                          <p className="text-xs text-[#596066]">
                            No shopper reviews recorded yet. Serve customers at checkout to gather feedback.
                          </p>
                        </div>
                      ) : (
                        <div className="space-y-2 max-h-72 overflow-y-auto drawer-scroll pr-1">
                          {reviews.slice(0, 12).map((rev) => (
                            <div
                              key={rev.id}
                              className="p-2.5 rounded-xl bg-[#F6F2EA] border border-[#E4DDD0] space-y-1"
                            >
                              <div className="flex items-center justify-between gap-2 text-xs">
                                <div className="flex items-center gap-1.5">
                                  <span className="inline-flex items-center gap-0.5 text-[#C4963D]">
                                    {Array.from({ length: rev.rating }).map((_, idx) => (
                                      <Star key={idx} className="w-3 h-3 fill-[#C4963D]" />
                                    ))}
                                  </span>
                                  <span className="font-bold text-[#1A1F24]">
                                    {SHOPPER_PROFILES[rev.profile]?.label ?? rev.profile}
                                  </span>
                                  <span className="text-[11px] font-medium text-[#596066]">
                                    · {rev.sentimentTag}
                                  </span>
                                </div>
                                <span className="font-mono-num text-[11px] text-[#596066] shrink-0">
                                  D{rev.day} {formatClock(rev.minuteOfDay)}
                                </span>
                              </div>
                              <p className="text-xs text-[#3C434A]">{rev.comment}</p>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="lg:col-span-5 space-y-4">
                    {/* Operations Alerts */}
                    <div className="p-4 rounded-xl bg-[#FDFBF6] border border-[#E4DDD0] space-y-2.5">
                      <h2 className="font-display text-base font-bold text-[#1A1F24]">
                        Operations Alerts
                      </h2>
                      {alerts.length === 0 ? (
                        <p className="text-xs text-[#596066]">
                          All store systems nominal — checkouts staffed, shelves stocked, and pathways clear.
                        </p>
                      ) : (
                        <div className="space-y-2">
                          {alerts.map((a) => (
                            <div
                              key={a.id}
                              className={`p-3 rounded-xl border text-xs flex items-start gap-2.5 ${
                                a.severity === 'critical'
                                  ? 'bg-[#FBECEB] border-[#E9BDB9] text-[#8C1D18]'
                                  : a.severity === 'warning'
                                  ? 'bg-[#FBF6EC] border-[#E2CFA8] text-[#92400e]'
                                  : 'bg-[#F6F2EA] border-[#E4DDD0] text-[#3C434A]'
                              }`}
                            >
                              {a.severity === 'critical' ? (
                                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                              ) : a.severity === 'warning' ? (
                                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                              ) : (
                                <Info className="w-4 h-4 shrink-0 mt-0.5" />
                              )}
                              <div>
                                <div className="font-bold">{a.title}</div>
                                <div className="opacity-90">{a.detail}</div>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* B008 & B013: Atmosphere, Cleanliness & Active Campaign */}
                    <div
                      data-testid="overview-atmosphere-card"
                      className="p-4 rounded-xl bg-[#FDFBF6] border border-[#E4DDD0] space-y-3"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <h2 className="font-display text-base font-bold text-[#1A1F24]">
                          Atmosphere & Upkeep
                        </h2>
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#596066] capitalize">
                          {weather === 'rain' ? (
                            <CloudRain className="w-4 h-4 text-[#2563eb]" />
                          ) : weather === 'overcast' ? (
                            <Cloud className="w-4 h-4 text-[#596066]" />
                          ) : (
                            <Sun className="w-4 h-4 text-[#C4963D]" />
                          )}
                          {weather}
                        </span>
                      </div>

                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between text-xs">
                          <span className="text-[#596066]">Floor Cleanliness</span>
                          <span
                            className={`font-mono-num font-bold ${
                              cleanliness < CLEANLINESS_LOW_THRESHOLD
                                ? 'text-[#B45309]'
                                : 'text-[#1E6B52]'
                            }`}
                          >
                            {cleanliness}%
                          </span>
                        </div>
                        <div className="h-2 rounded-full bg-[#E4DDD0] overflow-hidden">
                          <div
                            className={`h-full w-full origin-left transition-transform duration-300 ${
                              cleanliness < CLEANLINESS_LOW_THRESHOLD
                                ? 'bg-[#C4963D]'
                                : 'bg-[#183C34]'
                            }`}
                            style={{ transform: `scaleX(${cleanliness / 100})` }}
                          />
                        </div>
                        <button
                          type="button"
                          data-testid="clean-floor-btn"
                          disabled={cleanliness >= 100}
                          onClick={onCleanStore}
                          className="ui-btn focus-ring-light w-full min-h-[38px] rounded-xl bg-[#F6F2EA] border border-[#D8D0C2] hover:bg-[#ECE5D7] disabled:opacity-45 text-[#1A1F24] text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <Sparkles className="w-3.5 h-3.5 text-[#183C34]" />
                          {cleanliness >= 100 ? 'Floors Spotless (100%)' : 'Sweep & Mop Floors'}
                        </button>
                      </div>

                      {state.activeCampaign && (
                        <div className="p-2.5 rounded-xl bg-[#EFECE4] border border-[#D8D0C2] text-xs space-y-1">
                          <div className="flex items-center justify-between font-bold text-[#183C34]">
                            <span className="inline-flex items-center gap-1.5">
                              <Megaphone className="w-3.5 h-3.5" />
                              {state.activeCampaign.name}
                            </span>
                            <span className="font-mono-num">
                              +{Math.round((state.activeCampaign.trafficMultiplier - 1) * 100)}%
                            </span>
                          </div>
                          <div className="font-mono-num text-[11px] text-[#596066]">
                            {Math.max(1, Math.ceil(state.activeCampaign.remainingOpenMinutes / 60))}h open time remaining
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Store Floor Snapshot (Staff, Rooms & Inventory Pulse) */}
                    <div className="p-4 rounded-xl bg-[#FDFBF6] border border-[#E4DDD0] space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <h2 className="font-display text-base font-bold text-[#1A1F24]">
                          Floor Readiness
                        </h2>
                        <span className="font-mono-num text-[11px] text-[#596066]">
                          Tier {state.storeLevel} · {unlockedFloors}F
                        </span>
                      </div>
                      <div className="grid grid-cols-2 gap-2 text-xs">
                        <div className="p-2.5 rounded-xl bg-[#F6F2EA] border border-[#E4DDD0]">
                          <div className="text-[11px] text-[#596066]">Staff Roster</div>
                          <div className="font-mono-num font-bold text-[#1A1F24] mt-0.5">
                            {state.employees.length} / {tier.maxEmployees} active
                          </div>
                        </div>
                        <div className="p-2.5 rounded-xl bg-[#F6F2EA] border border-[#E4DDD0]">
                          <div className="text-[11px] text-[#596066]">Owned Stock</div>
                          <div className="font-mono-num font-bold text-[#183C34] mt-0.5">
                            {totalOwnedUnits} u · {ownedItems.length} SKUs
                          </div>
                        </div>
                        <div className="p-2.5 rounded-xl bg-[#F6F2EA] border border-[#E4DDD0]">
                          <div className="text-[11px] text-[#596066]">Unlocked Categories</div>
                          <div className="font-mono-num font-bold text-[#1A1F24] mt-0.5">
                            {unlockedCategories.length} / {CATEGORY_LIST.length}
                          </div>
                        </div>
                        <div className="p-2.5 rounded-xl bg-[#F6F2EA] border border-[#E4DDD0]">
                          <div className="text-[11px] text-[#596066]">Owned Land</div>
                          <div className="font-mono-num font-bold text-[#1A1F24] mt-0.5">
                            {ownedChunkSet.size} plots · {rooms.length} rooms
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </>
            )}

            {/* ==================== WINDOW 2: WAREHOUSE MANAGEMENT ==================== */}
            {section === 'warehouse' && (
              <>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h1 className="font-display text-2xl font-bold text-[#1A1F24]">
                      Store Warehouse
                    </h1>
                    <p className="text-xs text-[#596066] font-mono-num">
                      {ownedItems.length} owned product{ownedItems.length === 1 ? '' : 's'} · {totalOwnedUnits} total units across store
                    </p>
                  </div>
                  <button
                    type="button"
                    data-testid="open-delivery-order-btn"
                    onClick={openDeliveryOrderHub}
                    className="ui-btn focus-ring-light min-h-[44px] px-4 rounded-xl bg-[#183C34] hover:bg-[#122E28] text-[#F6F2EA] text-xs font-semibold inline-flex items-center gap-2 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <Truck className="w-4 h-4" />
                    Make a Delivery Order
                  </button>
                </div>

                {/* Warehouse Capacity Card: Max Space / Current Used / Free */}
                <div
                  data-testid="warehouse-capacity-card"
                  className="p-4 rounded-xl bg-[#FDFBF6] border border-[#E4DDD0] space-y-3.5"
                >
                  <div className="grid grid-cols-3 gap-2.5">
                    <div className="p-3 rounded-xl bg-[#F6F2EA] border border-[#E4DDD0]">
                      <div className="text-[11px] font-medium text-[#596066]">Max Space Available</div>
                      <div
                        data-testid="warehouse-max-capacity"
                        className="font-mono-num text-xl font-bold text-[#1A1F24] mt-0.5"
                      >
                        {totalCapacity} u
                      </div>
                    </div>
                    <div className="p-3 rounded-xl bg-[#F6F2EA] border border-[#E4DDD0]">
                      <div className="text-[11px] font-medium text-[#596066]">Current Amount Used</div>
                      <div
                        data-testid="warehouse-used-amount"
                        className="font-mono-num text-xl font-bold text-[#183C34] mt-0.5"
                      >
                        {totalUsed} u
                        {totalIncoming > 0 && (
                          <span className="text-xs font-semibold text-[#B45309] ml-1.5">
                            +{totalIncoming} in transit
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="p-3 rounded-xl bg-[#F6F2EA] border border-[#E4DDD0]">
                      <div className="text-[11px] font-medium text-[#596066]">Free Space</div>
                      <div
                        data-testid="warehouse-free-space"
                        className="font-mono-num text-xl font-bold text-[#1E6B52] mt-0.5"
                      >
                        {totalFree} u
                      </div>
                    </div>
                  </div>

                  {/* Overall Fill Bar */}
                  <div className="space-y-1">
                    <div className="h-2.5 rounded-full bg-[#E4DDD0] overflow-hidden relative">
                      {incomingPct > 0 && (
                        <div
                          className="h-full w-full origin-left bg-[#C4963D] absolute inset-y-0 left-0"
                          style={{ transform: `scaleX(${Math.min(1, (usedPct + incomingPct) / 100)})` }}
                        />
                      )}
                      <div
                        className="h-full w-full origin-left bg-[#183C34] relative z-10"
                        style={{ transform: `scaleX(${usedPct / 100})` }}
                      />
                    </div>
                  </div>

                  {/* Rack Type Breakdown */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    {(
                      [
                        { key: 'storage' as const, label: 'Ambient Racks', accent: 'text-[#183C34]' },
                        { key: 'chilled_storage' as const, label: 'Chilled Racks', accent: 'text-[#0284c7]' },
                        { key: 'frozen_storage' as const, label: 'Frozen Racks', accent: 'text-[#1d4ed8]' },
                      ] as const
                    ).map((rack) => {
                      const s = storageSummary[rack.key];
                      return (
                        <div
                          key={rack.key}
                          className="px-3 py-2.5 rounded-xl bg-[#F6F2EA] border border-[#E4DDD0] flex items-center justify-between text-xs"
                        >
                          <div>
                            <div className="font-semibold text-[#1A1F24]">{rack.label}</div>
                            <div className="font-mono-num text-[11px] text-[#596066]">
                              {s.rackCount} rack{s.rackCount === 1 ? '' : 's'}
                              {s.reservedIncoming > 0 ? ` · +${s.reservedIncoming} incoming` : ''}
                            </div>
                          </div>
                          <div className={`font-mono-num font-bold text-right ${rack.accent}`}>
                            {s.capacity > 0 ? `${s.used}/${s.capacity}` : 'None'}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Location Sub-tabs for Owned Stock */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 overflow-x-auto">
                    {(
                      [
                        { id: 'all', label: `All Owned (${ownedItems.length})` },
                        { id: 'backroom', label: 'In Backroom' },
                        { id: 'display', label: 'On Display' },
                        { id: 'transit', label: 'In Transit' },
                      ] as Array<{ id: WarehouseViewFilter; label: string }>
                    ).map((tab) => {
                      const active = warehouseFilter === tab.id;
                      return (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => setWarehouseFilter(tab.id)}
                          className={`ui-btn min-h-[40px] px-3 rounded-xl text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0 ${
                            active
                              ? 'focus-ring-light bg-[#183C34] text-[#F6F2EA]'
                              : 'bg-[#FDFBF6] border border-[#E4DDD0] text-[#3C434A] hover:bg-[#EFECE4]'
                          }`}
                        >
                          {tab.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Owned Inventory Grid */}
                {filteredOwnedItems.length === 0 ? (
                  <div
                    data-testid="warehouse-empty-state"
                    className="p-8 rounded-xl bg-[#FDFBF6] border border-[#E4DDD0] text-center space-y-3"
                  >
                    <EmptyStateArt variant="warehouse" className="w-14 h-11 mx-auto" />
                    <div className="font-display font-bold text-base text-[#1A1F24]">
                      {ownedItems.length === 0
                        ? 'No products in your store warehouse yet'
                        : 'No owned products in this location'}
                    </div>
                    <p className="text-xs text-[#596066] max-w-md mx-auto">
                      {ownedItems.length === 0
                        ? 'Place a wholesale delivery order to receive stock into your backroom racks.'
                        : 'Switch location filters or place a new delivery order.'}
                    </p>
                    <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                      {warehouseFilter !== 'all' && ownedItems.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setWarehouseFilter('all')}
                          className="ui-btn focus-ring-light min-h-[44px] px-4 rounded-xl bg-[#F6F2EA] border border-[#D8D0C2] hover:bg-[#ECE5D7] text-[#1A1F24] text-xs font-semibold inline-flex items-center gap-2 cursor-pointer whitespace-nowrap"
                        >
                          <Warehouse className="w-4 h-4" />
                          Show All Owned Stock
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={openDeliveryOrderHub}
                        className="ui-btn focus-ring-light min-h-[44px] px-4 rounded-xl bg-[#183C34] hover:bg-[#122E28] text-[#F6F2EA] text-xs font-semibold inline-flex items-center gap-2 cursor-pointer whitespace-nowrap"
                      >
                        <Truck className="w-4 h-4" />
                        Make a Delivery Order
                      </button>
                    </div>
                  </div>
                ) : (
                  <div
                    className={
                      filteredOwnedItems.length <= 2
                        ? 'grid grid-cols-1 lg:grid-cols-12 gap-4 items-start'
                        : ''
                    }
                  >
                    <div
                      data-testid="warehouse-owned-grid"
                      className={
                        filteredOwnedItems.length <= 2
                          ? 'lg:col-span-8 grid grid-cols-1 sm:grid-cols-2 gap-3'
                          : 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3'
                      }
                    >
                      {filteredOwnedItems.map((item) => {
                        const p = item.product;
                        const retailCents =
                          state.pricesBySkuCents[p.id] ?? p.defaultRetailPriceCents;
                        const isDefaultPrice = retailCents === p.defaultRetailPriceCents;
                        const atMinPrice = retailCents <= p.minPriceCents;
                        const atMaxPrice = retailCents >= p.maxPriceCents;

                        return (
                          <div
                            key={p.id}
                            data-testid={`warehouse-item-${p.id}`}
                            className="ui-card-interactive p-3.5 rounded-xl bg-[#FDFBF6] border border-[#E4DDD0] flex flex-col justify-between gap-3"
                          >
                            <div className="flex items-center gap-3">
                              <div
                                className="w-14 h-14 rounded-xl border border-[#E4DDD0] flex items-center justify-center shrink-0"
                                style={{ backgroundColor: `${p.secondaryHex}24` }}
                              >
                                <ProductVisualIcon
                                  archetypeId={p.packagingArchetypeId}
                                  accentHex={p.accentHex}
                                  secondaryHex={p.secondaryHex}
                                  size={44}
                                />
                              </div>
                              <div className="min-w-0 flex-1">
                                <div className="font-bold text-sm text-[#1A1F24] truncate">
                                  {p.name}
                                </div>
                                <div className="flex items-center gap-1.5 mt-0.5 flex-wrap">
                                  <span className="font-mono-num text-sm font-bold text-[#183C34]">
                                    {item.totalOwned} owned
                                  </span>
                                  <ShelvingCompatibilityBadge product={p} size="sm" />
                                </div>
                                <div className="font-mono-num text-[11px] text-[#596066] mt-0.5">
                                  Backroom {item.storageQty} · Display {item.displayQty}
                                  {item.transitQty > 0 ? ` · Transit ${item.transitQty}` : ''}
                                </div>
                              </div>
                            </div>

                            {/* Retail Price Adjustment ($0.05) */}
                            <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#f1eadf]">
                              <div className="flex flex-col">
                                <span className="text-[11px] font-medium text-[#596066]">
                                  Shelf Price
                                </span>
                                {(atMinPrice || atMaxPrice) && (
                                  <span className="text-[10px] font-mono-num font-semibold text-[#B45309]">
                                    {atMinPrice ? 'Min cap' : 'Max cap'}
                                  </span>
                                )}
                              </div>
                              <div className="flex items-center gap-1 bg-[#F6F2EA] border border-[#E4DDD0] rounded-xl p-0.5">
                                <button
                                  type="button"
                                  aria-label={`Decrease price of ${p.name} by 5 cents`}
                                  disabled={atMinPrice}
                                  onMouseDown={() => startPriceHold(p.id, -1)}
                                  onMouseUp={stopPriceHold}
                                  onMouseLeave={stopPriceHold}
                                  onTouchStart={(e) => {
                                    e.preventDefault();
                                    startPriceHold(p.id, -1);
                                  }}
                                  onTouchEnd={stopPriceHold}
                                  className="ui-btn focus-ring-light min-w-[36px] min-h-[36px] rounded-lg bg-[#FDFBF6] border border-[#D8D0C2] hover:bg-[#ECE5D7] disabled:opacity-35 inline-flex items-center justify-center cursor-pointer"
                                >
                                  <Minus className="w-3.5 h-3.5" />
                                </button>
                                <span
                                  data-testid={`price-${p.id}`}
                                  className="font-mono-num text-xs font-bold text-[#1A1F24] min-w-[56px] text-center"
                                >
                                  {formatMoney(retailCents)}
                                </span>
                                <button
                                  type="button"
                                  aria-label={`Increase price of ${p.name} by 5 cents`}
                                  disabled={atMaxPrice}
                                  onMouseDown={() => startPriceHold(p.id, 1)}
                                  onMouseUp={stopPriceHold}
                                  onMouseLeave={stopPriceHold}
                                  onTouchStart={(e) => {
                                    e.preventDefault();
                                    startPriceHold(p.id, 1);
                                  }}
                                  onTouchEnd={stopPriceHold}
                                  className="ui-btn focus-ring-light min-w-[36px] min-h-[36px] rounded-lg bg-[#FDFBF6] border border-[#D8D0C2] hover:bg-[#ECE5D7] disabled:opacity-35 inline-flex items-center justify-center cursor-pointer"
                                >
                                  <Plus className="w-3.5 h-3.5" />
                                </button>
                                {!isDefaultPrice && (
                                  <button
                                    type="button"
                                    aria-label={`Reset price of ${p.name} to default`}
                                    onClick={() => onResetPrice(p.id)}
                                    className="ui-btn focus-ring-light min-w-[32px] min-h-[36px] rounded-lg hover:bg-[#ECE5D7] text-[#596066] inline-flex items-center justify-center cursor-pointer"
                                    title={`Reset to ${formatMoney(p.defaultRetailPriceCents)}`}
                                  >
                                    <RotateCcw className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    {filteredOwnedItems.length <= 2 && (
                      <aside className="lg:col-span-4 p-4 rounded-xl bg-[#FDFBF6] border border-[#E4DDD0] space-y-3">
                        <div className="flex items-center justify-between gap-2">
                          <h2 className="font-display text-sm font-bold text-[#1A1F24]">
                            Stock & Shipment Summary
                          </h2>
                          {warehouseFilter !== 'all' && (
                            <button
                              type="button"
                              onClick={() => setWarehouseFilter('all')}
                              className="text-xs font-semibold text-[#183C34] hover:underline cursor-pointer"
                            >
                              Show all ({ownedItems.length})
                            </button>
                          )}
                        </div>
                        <div className="space-y-2 text-xs">
                          <div className="p-2.5 rounded-xl bg-[#F6F2EA] border border-[#E4DDD0] flex justify-between">
                            <span className="text-[#596066]">Total Store Units</span>
                            <span className="font-mono-num font-bold text-[#183C34]">{totalOwnedUnits} u</span>
                          </div>
                          <div className="p-2.5 rounded-xl bg-[#F6F2EA] border border-[#E4DDD0] flex justify-between">
                            <span className="text-[#596066]">Active Shipments</span>
                            <span className="font-mono-num font-bold text-[#B45309]">{activeOrders.length}</span>
                          </div>
                          <div className="p-2.5 rounded-xl bg-[#F6F2EA] border border-[#E4DDD0] flex justify-between">
                            <span className="text-[#596066]">Available Backroom</span>
                            <span className="font-mono-num font-bold text-[#1E6B52]">{totalFree} u</span>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={openDeliveryOrderHub}
                          className="ui-btn focus-ring-light w-full min-h-[40px] px-3 rounded-xl bg-[#183C34] hover:bg-[#122E28] text-[#F6F2EA] text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <Truck className="w-3.5 h-3.5" />
                          Order More Stock
                        </button>
                      </aside>
                    )}
                  </div>
                )}
              </>
            )}

            {/* ==================== WINDOW 3: MAKE A DELIVERY ORDER ==================== */}
            {section === 'order' && (
              <>
                {/* Top Header Strip */}
                <div className="flex flex-wrap items-center justify-between gap-2.5">
                  <div className="flex items-center gap-2.5 min-w-0">
                    {activeCategory || showActiveProductsOnly ? (
                      <>
                        <button
                          type="button"
                          data-testid="order-back-categories"
                          onClick={() => {
                            setSelectedCategoryId(null);
                            setShowActiveProductsOnly(false);
                          }}
                          className="ui-btn min-h-[44px] px-3 rounded-xl bg-[#FDFBF6] border border-[#D8D0C2] hover:bg-[#EFECE4] text-xs font-semibold text-[#1A1F24] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                        >
                          <ArrowLeft className="w-4 h-4" />
                          Categories
                        </button>
                        <div className="flex items-center gap-2 min-w-0">
                          {activeCategory && (
                            <div
                              className="w-9 h-9 rounded-lg border border-[#E4DDD0] flex items-center justify-center shrink-0"
                              style={{ backgroundColor: `${activeCategory.accentHex}1c` }}
                            >
                              <CategoryVisualIcon
                                categoryId={activeCategory.id}
                                accentHex={activeCategory.accentHex}
                                className="w-5 h-5"
                              />
                            </div>
                          )}
                          <h1 className="font-display text-xl sm:text-2xl font-bold text-[#1A1F24] truncate">
                            {showActiveProductsOnly ? 'Active Store Products' : activeCategory?.name}
                          </h1>
                        </div>
                      </>
                    ) : (
                      <div>
                        <h1 className="font-display text-2xl font-bold text-[#1A1F24]">
                          Make a Delivery Order
                        </h1>
                        <p className="text-xs text-[#596066]">
                          Select an unlocked product category or quick find active store products
                        </p>
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <div className="font-mono-num text-xs text-[#596066]">
                      Free Space <strong className="text-[#183C34]">{totalFree}</strong> / {totalCapacity} u
                    </div>
                    <button
                      type="button"
                      onClick={() => setSection('warehouse')}
                      className="ui-btn min-h-[40px] px-3 rounded-xl bg-[#FDFBF6] border border-[#D8D0C2] hover:bg-[#EFECE4] text-xs font-semibold text-[#1A1F24] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <Warehouse className="w-3.5 h-3.5" />
                      Warehouse
                    </button>
                  </div>
                </div>

                {/* STAGE 1: UNLOCKED CATEGORIES HUB */}
                {!activeCategory && !showActiveProductsOnly && (
                  <>
                    <div className="mb-4">
                      <button
                        type="button"
                        data-testid="order-active-products-card"
                        onClick={() => setShowActiveProductsOnly(true)}
                        className="ui-card-interactive w-full p-4 rounded-xl bg-[#183C34] text-[#F6F2EA] border border-[#183C34] flex items-center justify-between cursor-pointer"
                      >
                        <div className="flex items-center gap-3">
                          <div className="w-10 h-10 rounded-lg bg-white/15 flex items-center justify-center">
                            <ShoppingBag className="w-5 h-5 text-[#C4963D]" />
                          </div>
                          <div className="text-left">
                            <div className="font-display font-bold text-sm">Active Store Products Quick Find</div>
                            <div className="text-xs text-[#d9e7e3] font-mono-num mt-0.5">
                              {activeStoreProducts.length} product{activeStoreProducts.length === 1 ? '' : 's'} currently on shelves
                            </div>
                          </div>
                        </div>
                        <ArrowUpRight className="w-5 h-5 text-[#C4963D]" />
                      </button>
                    </div>

                    {unlockedCategories.length === 0 ? (
                      <div className="p-8 rounded-xl bg-[#FDFBF6] border border-[#E4DDD0] text-center space-y-2">
                        <EmptyStateArt variant="cart" className="w-14 h-11 mx-auto" />
                        <div className="font-display font-bold text-base text-[#1A1F24]">
                          No storage racks installed
                        </div>
                        <p className="text-xs text-[#596066]">
                          Place at least one Storage Rack in Build Mode to unlock delivery categories.
                        </p>
                      </div>
                    ) : (
                      <div
                        data-testid="order-category-grid"
                        className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3"
                      >
                        {unlockedCategories.map((cat) => {
                          const stats = categoryStats.get(cat.id) ?? {
                            skuCount: 0,
                            ownedUnits: 0,
                            cartCases: 0,
                          };
                          return (
                            <button
                              key={cat.id}
                              type="button"
                              data-testid={`order-category-${cat.id}`}
                              onClick={() => setSelectedCategoryId(cat.id)}
                              className={`ui-card-interactive p-4 rounded-xl bg-[#FDFBF6] border text-left cursor-pointer flex flex-col items-start justify-between gap-3 min-h-[126px] ${
                                stats.cartCases > 0
                                  ? 'border-[#183C34] ring-1 ring-[#183C34]/20'
                                  : 'border-[#E4DDD0] hover:border-[#183C34]/50 hover:bg-[#fdfbf7]'
                              }`}
                            >
                              <div
                                className="w-12 h-12 rounded-xl border border-[#E4DDD0] flex items-center justify-center"
                                style={{ backgroundColor: `${cat.accentHex}1c` }}
                              >
                                <CategoryVisualIcon
                                  categoryId={cat.id}
                                  accentHex={cat.accentHex}
                                  className="w-7 h-7"
                                />
                              </div>

                              <div className="w-full min-w-0">
                                <div className="font-display font-bold text-sm text-[#1A1F24] leading-snug">
                                  {cat.name}
                                </div>
                                <div className="font-mono-num text-[11px] text-[#596066] mt-1">
                                  {stats.skuCount} items
                                  {stats.ownedUnits > 0 ? ` · ${stats.ownedUnits} owned` : ''}
                                  {stats.cartCases > 0 && (
                                    <span className="font-bold text-[#183C34]">
                                      {' '}
                                      · {stats.cartCases} in cart
                                    </span>
                                  )}
                                </div>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    )}

                    {unlockedCategories.length < CATEGORY_LIST.length && (
                      <p className="text-xs text-[#596066]">
                        Showing {unlockedCategories.length} unlocked categories. Unlock Product Ranges in Expand or place Chilled, Frozen, and Secure racks & displays to order more categories.
                      </p>
                    )}
                  </>
                )}

                {/* STAGE 2: MINIMAL-TEXT VISUAL PRODUCT CARDS */}
                {(activeCategory || showActiveProductsOnly) && (
                  <div
                    data-testid="order-product-grid"
                    className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3"
                  >
                    {(showActiveProductsOnly ? activeStoreProducts : categoryProducts).map((p) => {
                      const inCart = orderCart[p.id] ?? 0;
                      const ownedQty =
                        getTotalStockedStorageForSku(state, p.id) +
                        getTotalDisplayStockForSku(state, p.id) +
                        getInTransitUnitsForSku(state, p.id);
                      const caseCostCents = p.caseSize * p.wholesaleCostCents;

                      return (
                        <div
                          key={p.id}
                          data-testid={`order-product-${p.id}`}
                          className={`ui-card-interactive p-3 rounded-xl bg-[#FDFBF6] border flex flex-col justify-between gap-2.5 ${
                            inCart > 0
                              ? 'border-[#183C34] ring-1 ring-[#183C34]/20'
                              : 'border-[#E4DDD0]'
                          }`}
                        >
                          {/* Visual Interpretation Stage */}
                          <div
                            className="relative h-24 rounded-xl border border-[#E4DDD0]/80 flex items-center justify-center"
                            style={{ backgroundColor: `${p.secondaryHex}26` }}
                          >
                            <ProductVisualIcon
                              archetypeId={p.packagingArchetypeId}
                              accentHex={p.accentHex}
                              secondaryHex={p.secondaryHex}
                              size={58}
                            />
                            <div className="absolute top-1.5 left-2">
                              <ShelvingCompatibilityBadge product={p} size="sm" />
                            </div>
                            {ownedQty > 0 && (
                              <span className="absolute top-1.5 right-2 font-mono-num text-[11px] font-bold text-[#183C34]">
                                {ownedQty} owned
                              </span>
                            )}
                          </div>

                          {/* Product Name & Value Only */}
                          <div className="min-w-0">
                            <div className="font-bold text-sm text-[#1A1F24] leading-tight line-clamp-2 min-h-[2.4rem]">
                              {p.name}
                            </div>
                            <div className="flex items-baseline justify-between gap-1 mt-1 font-mono-num">
                              <span className="text-base font-bold text-[#183C34]">
                                {formatMoney(caseCostCents)}
                              </span>
                              <span className="text-[11px] text-[#596066]">
                                {p.caseSize}u · {formatMoney(p.wholesaleCostCents)}/ea
                              </span>
                            </div>
                          </div>

                          {/* Case Quantity Control */}
                          {inCart === 0 ? (
                            <button
                              type="button"
                              data-testid={`add-case-${p.id}`}
                              onClick={() => adjustOrderCart(p.id, 1)}
                              className="ui-btn focus-ring-light w-full min-h-[42px] px-3 rounded-xl bg-[#183C34] hover:bg-[#122E28] text-[#F6F2EA] text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
                            >
                              <Plus className="w-3.5 h-3.5" />
                              Add Case
                            </button>
                          ) : (
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                aria-label={`Remove one case of ${p.name}`}
                                onClick={() => adjustOrderCart(p.id, -1)}
                                className="min-w-[42px] min-h-[42px] rounded-xl border border-[#D8D0C2] bg-[#F6F2EA] hover:bg-[#ECE5D7] inline-flex items-center justify-center cursor-pointer"
                              >
                                <Minus className="w-4 h-4" />
                              </button>
                              <div className="flex-1 text-center font-mono-num text-xs font-bold text-[#183C34]">
                                {inCart} {inCart === 1 ? 'case' : 'cases'}
                              </div>
                              <button
                                type="button"
                                aria-label={`Add one case of ${p.name}`}
                                onClick={() => adjustOrderCart(p.id, 1)}
                                className="min-w-[42px] min-h-[42px] rounded-xl bg-[#183C34] hover:bg-[#122E28] text-[#F6F2EA] inline-flex items-center justify-center cursor-pointer"
                              >
                                <Plus className="w-4 h-4" />
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </>
            )}

            {/* ==================== WINDOW 4: STAFF ==================== */}
            {section === 'staff' && (
              <>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h1 className="font-display text-2xl font-bold text-[#1A1F24]">
                      Store Staff Roster
                    </h1>
                    <p className="text-xs text-[#596066]">
                      {state.employees.length} / {tier.maxEmployees} associates · Hiring fee {formatMoney(EMPLOYEE_HIRE_COST_CENTS)} · Daily wage {formatMoney(EMPLOYEE_DAILY_WAGE_CENTS)}/day
                    </p>
                  </div>
                  <button
                    type="button"
                    data-testid="hire-employee-btn"
                    disabled={
                      state.employees.length >= tier.maxEmployees ||
                      state.cashCents < EMPLOYEE_HIRE_COST_CENTS
                    }
                    onClick={onHireEmployee}
                    className="ui-btn focus-ring-light min-h-[44px] px-4 rounded-xl bg-[#183C34] hover:bg-[#122E28] disabled:opacity-45 text-[#F6F2EA] text-xs font-semibold inline-flex items-center gap-2 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <UserPlus className="w-4 h-4" />
                    Hire Associate ({formatMoney(EMPLOYEE_HIRE_COST_CENTS)})
                  </button>
                </div>

                {state.employees.length === 0 ? (
                  <div className="p-6 rounded-xl bg-[#FDFBF6] border border-[#E4DDD0] text-center space-y-1">
                    <div className="font-semibold text-sm text-[#1A1F24]">No staff hired yet</div>
                    <p className="text-xs text-[#596066]">
                      Employees strictly perform their assigned role: Idle, Cashier, Stocker, or Auto.
                    </p>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {state.employees.map((emp) => (
                      <div
                        key={emp.id}
                        className="p-4 rounded-xl bg-[#FDFBF6] border border-[#E4DDD0] space-y-3"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="flex items-center gap-2">
                              <div className="font-display font-bold text-base text-[#1A1F24]">
                                {emp.name}
                              </div>
                              <span className="px-2 py-0.5 rounded-md bg-[#183C34] text-[#F6F2EA] text-[10px] font-bold font-mono-num">
                                Lv. {emp.level || 1}
                              </span>
                            </div>
                            <div className="text-xs text-[#596066] capitalize mt-0.5">
                              Status: {emp.state.replace(/_/g, ' ')}
                              {emp.carryingSkuId && emp.carryingQty > 0
                                ? ` · Carrying ${emp.carryingQty}× ${PRODUCTS[emp.carryingSkuId]?.shortName}`
                                : ''}
                            </div>
                          </div>
                          <span className="font-mono-num text-xs text-[#596066]">
                            {formatMoney(emp.dailyWageCents)}/day
                          </span>
                        </div>

                        {/* XP Progress */}
                        {(() => {
                          const levelInfo = computeEmployeeLevel(emp.xp || 0);
                          return (
                            <div className="space-y-1 text-xs font-mono-num">
                              <div className="flex justify-between text-[11px] text-[#596066]">
                                <span>{(emp.xp || 0).toLocaleString()} XP</span>
                                <span>{levelInfo.nextXp !== null ? `${levelInfo.progressPct}% to Lv. ${levelInfo.level + 1}` : 'Max Lv'}</span>
                              </div>
                              {levelInfo.nextXp !== null && (
                                <div className="h-1.5 rounded-full bg-[#E4DDD0] overflow-hidden">
                                  <div className="h-full w-full origin-left bg-[#183C34]" style={{ transform: `scaleX(${levelInfo.progressPct / 100})` }} />
                                </div>
                              )}
                            </div>
                          );
                        })()}

                        <div className="grid grid-cols-4 gap-1.5">
                          {(['idle', 'cashier', 'stocker', 'auto'] as EmployeeTask[]).map((task) => {
                            const active = emp.assignedTask === task;
                            return (
                              <button
                                key={task}
                                type="button"
                                onClick={() => onAssignEmployeeTask(emp.id, task)}
                                className={`ui-btn min-h-[40px] rounded-lg text-xs font-semibold capitalize cursor-pointer border ${
                                  active
                                    ? 'focus-ring-light bg-[#183C34] text-white border-[#183C34]'
                                    : 'bg-[#F6F2EA] text-[#3C434A] border-[#D8D0C2] hover:bg-[#ECE5D7]'
                                }`}
                              >
                                {task}
                              </button>
                            );
                          })}
                        </div>

                        {confirmFireId === emp.id ? (
                          <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#eee7da]">
                            <span className="text-xs text-[#8C1D18] font-medium">
                              Dismiss {emp.name}?
                            </span>
                            <div className="flex gap-1.5">
                              <button
                                type="button"
                                onClick={() => {
                                  onFireEmployee(emp.id);
                                  setConfirmFireId(null);
                                }}
                                className="min-h-[36px] px-3 rounded-lg bg-[#B42318] text-white text-xs font-semibold cursor-pointer"
                              >
                                Confirm
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmFireId(null)}
                                className="min-h-[36px] px-3 rounded-lg bg-[#ECE5D7] text-[#1A1F24] text-xs font-semibold cursor-pointer"
                              >
                                Cancel
                              </button>
                            </div>
                          </div>
                        ) : (
                          <div className="pt-1 text-right">
                            <button
                              type="button"
                              onClick={() => setConfirmFireId(emp.id)}
                              className="text-xs font-medium text-[#B42318] hover:underline cursor-pointer"
                            >
                              Dismiss Associate
                            </button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}

            {/* ==================== WINDOW 5: FINANCES ==================== */}
            {section === 'finances' && (
              <>
                <h1 className="font-display text-2xl font-bold text-[#1A1F24]">
                  Financial Ledger
                </h1>

                {/* Intraday P&L */}
                <div className="p-4 rounded-xl bg-[#FDFBF6] border border-[#E4DDD0] space-y-2.5">
                  <h2 className="font-display text-base font-bold text-[#1A1F24]">
                    Day {state.day} Intraday Statement
                  </h2>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 font-mono-num">
                    <div className="p-2.5 rounded-xl bg-[#F6F2EA]">
                      <div className="text-[11px] font-sans text-[#596066]">Gross Sales</div>
                      <div className="text-sm font-bold text-[#1E6B52]">
                        +{formatMoney(state.todayRevenueCents)}
                      </div>
                    </div>
                    <div className="p-2.5 rounded-xl bg-[#F6F2EA]">
                      <div className="text-[11px] font-sans text-[#596066]">COGS (Sold Goods)</div>
                      <div className="text-sm font-bold text-[#596066]">
                        -{formatMoney(state.todayCogsCents)}
                      </div>
                    </div>
                    <div className="p-2.5 rounded-xl bg-[#F6F2EA]">
                      <div className="text-[11px] font-sans text-[#596066]">Wholesale Orders</div>
                      <div className="text-sm font-bold text-[#596066]">
                        -{formatMoney(state.todayWholesaleSpentCents)}
                      </div>
                    </div>
                    <div className="p-2.5 rounded-xl bg-[#F6F2EA]">
                      <div className="text-[11px] font-sans text-[#596066]">Build CapEx / Refunds</div>
                      <div className="text-sm font-bold text-[#596066]">
                        -{formatMoney(state.todayBuildSpentCents)} / +{formatMoney(state.todayRefundsReceivedCents)}
                      </div>
                    </div>
                  </div>
                  <div className="text-xs text-[#596066] font-mono-num">
                    Est. Midnight Overhead: Rent {formatMoney(dailyRentCents)} + Base Wages{' '}
                    {formatMoney(wageBreakdown.baseCents)}
                    {wageBreakdown.overtimeCents > 0
                      ? ` + Overtime (${schedule.overtimeHours}h) ${formatMoney(wageBreakdown.overtimeCents)}`
                      : ''}
                  </div>
                </div>

                {/* Historical Ledger Table */}
                <div className="p-4 rounded-xl bg-[#FDFBF6] border border-[#E4DDD0] space-y-2.5">
                  <h2 className="font-display text-base font-bold text-[#1A1F24]">
                    Daily History ({state.history.length} closed day{state.history.length === 1 ? '' : 's'})
                  </h2>
                  {state.history.length === 0 ? (
                    <p className="text-xs text-[#596066]">
                      Completed daily closing ledgers will be recorded automatically at midnight (00:00) each day.
                    </p>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs text-left font-mono-num border-collapse">
                        <thead>
                          <tr className="border-b border-[#E4DDD0] text-[#596066] font-sans">
                            <th className="py-2 pr-3">Day</th>
                            <th className="py-2 pr-3">Revenue</th>
                            <th className="py-2 pr-3">Gross Profit</th>
                            <th className="py-2 pr-3">Wholesale</th>
                            <th className="py-2 pr-3">Wages+Rent</th>
                            <th className="py-2 pr-3">Net</th>
                            <th className="py-2 pr-3">Ending Cash</th>
                            <th className="py-2">Served/Left</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#f1eadf]">
                          {state.history.map((h, idx) => (
                            <tr key={`${h.day}-${idx}`}>
                              <td className="py-2 pr-3 font-bold">D{h.day}</td>
                              <td className="py-2 pr-3 text-[#1E6B52]">{formatMoney(h.revenueCents)}</td>
                              <td className="py-2 pr-3">{formatMoney(h.grossProfitCents)}</td>
                              <td className="py-2 pr-3">{formatMoney(h.wholesaleSpentCents)}</td>
                              <td className="py-2 pr-3">
                                {formatMoney(h.wagesPaidCents + h.rentPaidCents)}
                                {(h.overtimeWagesPaidCents ?? 0) > 0 && (
                                  <span className="text-[10px] text-[#B45309] ml-1">
                                    (+{formatMoney(h.overtimeWagesPaidCents)} OT)
                                  </span>
                                )}
                              </td>
                              <td
                                className={`py-2 pr-3 font-bold ${
                                  h.netProfitCents >= 0 ? 'text-[#1E6B52]' : 'text-[#B42318]'
                                }`}
                              >
                                {h.netProfitCents >= 0 ? '+' : ''}
                                {formatMoney(h.netProfitCents)}
                              </td>
                              <td className="py-2 pr-3">{formatMoney(h.endingCashCents)}</td>
                              <td className="py-2">
                                {h.customersServed}/{h.customersAbandoned}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </>
            )}

            {/* ==================== WINDOW 6: OPERATIONS ==================== */}
            {section === 'operations' && (
              <>
                <h1 className="font-display text-2xl font-bold text-[#1A1F24]">
                  Expand & Operations
                </h1>

                {/* B333 & B025: Land Chunks Map + Multi-Floor & Operating Hours */}
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
                  {/* B333: 10x10 Chunk Expansion Map */}
                  <div
                    data-testid="land-expansion-card"
                    className="lg:col-span-6 p-4 rounded-xl bg-[#FDFBF6] border border-[#E4DDD0] space-y-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h2 className="font-display text-base font-bold text-[#1A1F24] inline-flex items-center gap-1.5">
                          <MapPin className="w-4 h-4 text-[#183C34]" />
                          5×5 Land Plots
                        </h2>
                        <p className="text-xs text-[#596066]">
                          {ownedChunkSet.size} / 100 plots owned ({state.gridWidth}×{state.gridDepth} bounds) · Next adjacent plot: {formatMoney(nextChunkCostCents)}
                        </p>
                      </div>
                    </div>

                    <div
                      className="grid gap-1 max-w-[340px]"
                      style={{ gridTemplateColumns: `repeat(${WORLD_CHUNKS}, minmax(0, 1fr))` }}
                    >
                      {Array.from({ length: WORLD_CHUNKS }).map((_, cz) =>
                        Array.from({ length: WORLD_CHUNKS }).map((__, cx) => {
                          const key = chunkKey(cx, cz);
                          const owned = ownedChunkSet.has(key);
                          const buyable = buyableChunkSet.has(key);
                          const affordable = state.cashCents >= nextChunkCostCents;
                          return (
                            <button
                              key={key}
                              type="button"
                              data-testid={`chunk-${cx}-${cz}`}
                              disabled={!buyable || !affordable}
                              onClick={() => buyable && onPurchaseLandChunk(cx, cz)}
                              title={
                                owned
                                  ? `Owned 5×5 plot (${cx},${cz})`
                                  : buyable
                                  ? `Buy 5×5 plot (${cx},${cz}) for ${formatMoney(nextChunkCostCents)}`
                                  : `Plot (${cx},${cz}) — expand adjacent plots first`
                              }
                              className={`aspect-square rounded-md border text-[9px] font-mono-num font-bold flex items-center justify-center transition-colors ${
                                owned
                                  ? 'bg-[#183C34] border-[#183C34] text-[#F6F2EA] cursor-default'
                                  : buyable
                                  ? affordable
                                    ? 'bg-[#F6EEE0] border-[#C4963D] text-[#92400e] hover:bg-[#E2CFA8] cursor-pointer'
                                    : 'bg-[#F6EEE0]/50 border-[#C4963D]/40 text-[#92400e]/60 cursor-not-allowed'
                                  : 'bg-[#F6F2EA] border-[#E4DDD0] text-[#D8D0C2] cursor-default'
                              }`}
                            >
                              {owned ? '■' : buyable ? '+' : ''}
                            </button>
                          );
                        })
                      )}
                    </div>
                    <div className="text-[11px] text-[#596066]">
                      Tap any highlighted <span className="font-bold text-[#B45309]">+</span> plot next to your store to expand ground space (adds +$6.00/day rent per extra plot).
                    </div>
                  </div>

                  {/* Right Column: Multi-Floor (B025) + Operating Hours (B338) */}
                  <div className="lg:col-span-6 space-y-4">
                    {/* B025: Multi-Floor Expansion */}
                    <div
                      data-testid="floor-expansion-card"
                      className="p-4 rounded-xl bg-[#FDFBF6] border border-[#E4DDD0] space-y-3"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <h2 className="font-display text-base font-bold text-[#1A1F24] inline-flex items-center gap-1.5">
                          <Layers className="w-4 h-4 text-[#183C34]" />
                          Upper Floors
                        </h2>
                        <span className="font-mono-num text-xs font-bold text-[#183C34]">
                          {unlockedFloors} / {MAX_UNLOCKED_FLOORS} floors
                        </span>
                      </div>
                      <div className="grid grid-cols-3 gap-2 text-xs">
                        {([1, 2, 3] as const).map((fNum) => {
                          const unlocked = unlockedFloors >= fNum;
                          return (
                            <div
                              key={fNum}
                              className={`p-2.5 rounded-xl border ${
                                unlocked
                                  ? 'bg-[#EFECE4] border-[#183C34]'
                                  : 'bg-[#F6F2EA] border-[#E4DDD0]'
                              }`}
                            >
                              <div className="font-mono-num font-bold text-[#1A1F24]">{fNum}F</div>
                              <div className="text-[11px] text-[#596066]">
                                {unlocked
                                  ? 'Unlocked'
                                  : formatMoney(FLOOR_UNLOCK_COSTS_CENTS[fNum as 2 | 3])}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                      {nextFloorCostCents !== null ? (
                        <button
                          type="button"
                          data-testid="unlock-floor-btn"
                          disabled={state.cashCents < nextFloorCostCents}
                          onClick={onUnlockStoreFloor}
                          className="ui-btn focus-ring-light w-full min-h-[42px] px-4 rounded-xl bg-[#183C34] hover:bg-[#122E28] disabled:opacity-45 text-[#F6F2EA] text-xs font-semibold cursor-pointer"
                        >
                          Build {unlockedFloors + 1}F Upper Floor — {formatMoney(nextFloorCostCents)}
                        </button>
                      ) : (
                        <p className="text-xs text-[#1E6B52] font-medium">
                          All 3 floors unlocked. Place a Staircase in Build Mode to connect levels.
                        </p>
                      )}
                      <p className="text-[11px] text-[#596066]">
                        Upper floors mirror your ground plot footprint (+{formatMoney(FLOOR_EXTRA_RENT_CENTS)}/day rent per upper floor).
                      </p>
                    </div>

                    {/* B338: Operating Hours & Schedule */}
                    <div
                      data-testid="operating-hours-card"
                      className="p-4 rounded-xl bg-[#FDFBF6] border border-[#E4DDD0] space-y-3"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <h2 className="font-display text-base font-bold text-[#1A1F24] inline-flex items-center gap-1.5">
                          <Clock className="w-4 h-4 text-[#183C34]" />
                          Operating Hours
                        </h2>
                        <span
                          className={`text-xs font-bold uppercase ${
                            isStoreOpen ? 'text-[#1E6B52]' : 'text-[#B45309]'
                          }`}
                        >
                          {isStoreOpen ? 'Open Now' : 'Closed'}
                        </span>
                      </div>
                      <div className="grid grid-cols-3 gap-2 text-xs font-mono-num">
                        <div className="p-2.5 rounded-xl bg-[#F6F2EA] border border-[#E4DDD0]">
                          <div className="text-[10px] font-sans text-[#596066]">Schedule</div>
                          <div className="font-bold text-[#1A1F24]">
                            {formatHourMinute24(schedule.openMinute)}–{formatHourMinute24(schedule.closeMinute)}
                          </div>
                        </div>
                        <div className="p-2.5 rounded-xl bg-[#F6F2EA] border border-[#E4DDD0]">
                          <div className="text-[10px] font-sans text-[#596066]">Daily Open</div>
                          <div className="font-bold text-[#183C34]">{schedule.openHours} hrs</div>
                        </div>
                        <div className="p-2.5 rounded-xl bg-[#F6F2EA] border border-[#E4DDD0]">
                          <div className="text-[10px] font-sans text-[#596066]">Staff Overtime</div>
                          <div className="font-bold text-[#B45309]">
                            {schedule.overtimeHours > 0 ? `+${schedule.overtimeHours}h (2×)` : 'None'}
                          </div>
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {nextHourUpgradeCost !== null && (
                          <button
                            type="button"
                            data-testid="upgrade-hours-btn"
                            disabled={state.cashCents < nextHourUpgradeCost}
                            onClick={onUpgradeOperatingHours}
                            className="ui-btn focus-ring-light flex-1 min-h-[42px] px-4 rounded-xl bg-[#183C34] hover:bg-[#122E28] disabled:opacity-45 text-[#F6F2EA] text-xs font-semibold cursor-pointer whitespace-nowrap"
                          >
                            Extend +1 Hour ({operatingUpgrades}/{MAX_OPERATING_HOUR_UPGRADES}) — {formatMoney(nextHourUpgradeCost)}
                          </button>
                        )}
                        {!isStoreOpen && (
                          <button
                            type="button"
                            onClick={onQuickForward}
                            className="ui-btn min-h-[42px] px-3.5 rounded-xl bg-[#F6EEE0] border border-[#C4963D]/50 hover:bg-[#E2CFA8] text-[#92400e] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                          >
                            <SkipForward className="w-3.5 h-3.5" />
                            Fast-Forward to Open
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                </div>

                {/* B336: Progressive Product Ranges */}
                <div
                  data-testid="product-ranges-card"
                  className="p-4 rounded-xl bg-[#FDFBF6] border border-[#E4DDD0] space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="font-display text-base font-bold text-[#1A1F24] inline-flex items-center gap-1.5">
                      <Tag className="w-4 h-4 text-[#183C34]" />
                      Product Range Licenses
                    </h2>
                    <span className="font-mono-num text-xs text-[#596066]">
                      {unlockedCategories.length} / {CATEGORY_LIST.length} categories orderable
                    </span>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                    {PRODUCT_UNLOCK_PACKS.map((pack) => {
                      const unlocked = pack.categoryIds.every((cid) =>
                        (state.unlockedCategoryIds ?? []).includes(cid)
                      );
                      const affordable = state.cashCents >= pack.costCents;
                      return (
                        <div
                          key={pack.id}
                          className={`p-3 rounded-xl border flex flex-col justify-between gap-2.5 ${
                            unlocked
                              ? 'bg-[#EFECE4] border-[#183C34]/40'
                              : 'bg-[#F6F2EA] border-[#E4DDD0]'
                          }`}
                        >
                          <div className="space-y-1">
                            <div className="text-xs font-bold text-[#1A1F24]">{pack.name}</div>
                            <p className="text-[11px] text-[#596066]">{pack.description}</p>
                            <div className="text-[10px] font-medium text-[#183C34]">
                              {pack.categoryIds.map((cid) => CATEGORIES[cid]?.shortName ?? cid).join(' · ')}
                            </div>
                          </div>
                          {unlocked ? (
                            <div className="text-xs font-bold text-[#1E6B52]">Unlocked ✓</div>
                          ) : (
                            <button
                              type="button"
                              data-testid={`unlock-pack-${pack.id}`}
                              disabled={!affordable}
                              onClick={() => onUnlockProductPack(pack.id)}
                              className="ui-btn focus-ring-light w-full min-h-[38px] px-3 rounded-xl bg-[#183C34] hover:bg-[#122E28] disabled:opacity-45 text-[#F6F2EA] text-xs font-semibold cursor-pointer"
                            >
                              Unlock — {formatMoney(pack.costCents)}
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* B013: Marketing Campaigns */}
                <div
                  data-testid="marketing-campaigns-card"
                  className="p-4 rounded-xl bg-[#FDFBF6] border border-[#E4DDD0] space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="font-display text-base font-bold text-[#1A1F24] inline-flex items-center gap-1.5">
                      <Megaphone className="w-4 h-4 text-[#183C34]" />
                      Marketing Campaigns
                    </h2>
                    {state.activeCampaign && (
                      <span className="font-mono-num text-xs font-bold text-[#B45309]">
                        Active: {state.activeCampaign.name} ({Math.max(1, Math.ceil(state.activeCampaign.remainingOpenMinutes / 60))}h left)
                      </span>
                    )}
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    {MARKETING_CAMPAIGN_LIST.map((camp) => {
                      const isActive = state.activeCampaign?.id === camp.id;
                      const busy = Boolean(state.activeCampaign);
                      const affordable = state.cashCents >= camp.costCents;
                      return (
                        <div
                          key={camp.id}
                          className={`p-3 rounded-xl border flex flex-col justify-between gap-2.5 ${
                            isActive
                              ? 'bg-[#EFECE4] border-[#183C34]'
                              : 'bg-[#F6F2EA] border-[#E4DDD0]'
                          }`}
                        >
                          <div className="space-y-1">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-bold text-[#1A1F24]">{camp.name}</span>
                              <span className="font-mono-num text-[11px] font-bold text-[#1E6B52]">
                                +{Math.round((camp.trafficMultiplier - 1) * 100)}%
                              </span>
                            </div>
                            <p className="text-[11px] text-[#596066]">{camp.description}</p>
                          </div>
                          <button
                            type="button"
                            data-testid={`launch-campaign-${camp.id}`}
                            disabled={busy || !affordable}
                            onClick={() => onStartMarketingCampaign(camp.id)}
                            className="ui-btn focus-ring-light w-full min-h-[38px] px-3 rounded-xl bg-[#183C34] hover:bg-[#122E28] disabled:opacity-45 text-[#F6F2EA] text-xs font-semibold cursor-pointer"
                          >
                            {isActive
                              ? 'Running Now'
                              : busy
                              ? 'Campaign Active'
                              : `Launch — ${formatMoney(camp.costCents)}`}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
                  {/* Active & Recent Orders */}
                  <div className="p-4 rounded-xl bg-[#FDFBF6] border border-[#E4DDD0] space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <h2 className="font-display text-base font-bold text-[#1A1F24]">
                        Supplier Shipments ({activeOrders.length} active)
                      </h2>
                      <button
                        type="button"
                        onClick={openDeliveryOrderHub}
                        className="text-xs font-semibold text-[#183C34] inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                      >
                        Make Delivery Order
                        <ArrowUpRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    {state.orders.length === 0 ? (
                      <div className="py-4 text-center space-y-2">
                        <EmptyStateArt variant="cart" className="w-12 h-10 mx-auto" />
                        <p className="text-xs text-[#596066]">
                          No delivery orders placed yet. Open Order Wholesale to purchase stock.
                        </p>
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {state.orders.map((ord) => {
                          const remaining = Math.max(
                            0,
                            Math.ceil(ord.totalTransitMinutes - ord.elapsedMinutes)
                          );
                          const cancellable = canCancelOrder(ord);
                          return (
                            <div
                              key={ord.id}
                              className="p-3 rounded-xl bg-[#F6F2EA] border border-[#E4DDD0] flex flex-wrap items-center justify-between gap-2"
                            >
                              <div className="min-w-0">
                                <div className="text-xs font-bold text-[#1A1F24]">
                                  {SUPPLIERS[ord.supplierId].name} · {ord.totalCases} cases ({ord.totalUnits} u) ·{' '}
                                  <span className="font-mono-num">{formatMoney(ord.totalCostCents)}</span>
                                </div>
                                <div className="text-[11px] text-[#596066] capitalize">
                                  Status: <strong>{ord.status}</strong>
                                  {ord.status !== 'delivered' && ord.status !== 'cancelled'
                                    ? ` · ETA ${remaining}m`
                                    : ''}
                                </div>
                              </div>

                              {cancellable && (
                                <button
                                  type="button"
                                  onClick={() => onCancelOrder(ord.id)}
                                  className="ui-btn focus-ring-light min-h-[38px] px-3 rounded-lg border border-[#E9BDB9] bg-[#FDFBF6] hover:bg-[#FBECEB] text-[#B42318] text-xs font-semibold cursor-pointer whitespace-nowrap"
                                >
                                  Cancel (100% Refund)
                                </button>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Rooms Summary */}
                  <div className="p-4 rounded-xl bg-[#FDFBF6] border border-[#E4DDD0] space-y-2.5">
                    <h2 className="font-display text-base font-bold text-[#1A1F24]">
                      Floorplan Rooms ({rooms.length})
                    </h2>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                      {rooms.map((r, i) => (
                        <div
                          key={r.id}
                          className="p-2.5 rounded-xl bg-[#F6F2EA] border border-[#E4DDD0] flex justify-between gap-2"
                        >
                          <span className="font-semibold">
                            Room {i + 1} · {r.zone === 'retail' ? 'Retail Floor' : 'Storage Room'}
                          </span>
                          <span className="font-mono-num text-[#596066] shrink-0">
                            {r.tileCount}t · {r.fixtureIds.length}f
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Operational Store Tier (Staff Cap & Shopper Tempo) */}
                <div className="p-4 rounded-xl bg-[#FDFBF6] border border-[#E4DDD0] space-y-3">
                  <h2 className="font-display text-base font-bold text-[#1A1F24]">
                    Store Operating Tier
                  </h2>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    {([1, 2, 3] as const).map((lvl) => {
                      const t = STORE_TIERS[lvl];
                      const current = state.storeLevel === lvl;
                      const unlocked = state.storeLevel >= lvl;
                      return (
                        <div
                          key={lvl}
                          className={`p-3 rounded-xl border ${
                            current
                              ? 'bg-[#EFECE4] border-[#183C34]'
                              : 'bg-[#F6F2EA] border-[#E4DDD0]'
                          }`}
                        >
                          <div className="text-xs font-bold text-[#1A1F24]">
                            Tier {lvl}: {t.name}
                          </div>
                          <div className="text-[11px] text-[#596066] font-mono-num mt-1 space-y-0.5">
                            <div>Base Rent: {formatMoney(t.dailyRentCents)}/day</div>
                            <div>Max Staff: {t.maxEmployees} · Max Shoppers: {t.maxCustomers}</div>
                          </div>
                          <div className="mt-2 text-[11px] font-semibold text-[#183C34]">
                            {current
                              ? 'Current Tier'
                              : unlocked
                              ? 'Completed'
                              : `Upgrade: ${formatMoney(t.upgradeCostCents)}`}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {nextTier && (
                    <button
                      type="button"
                      disabled={state.cashCents < nextTier.upgradeCostCents}
                      onClick={onExpandStore}
                      className="ui-btn focus-ring-light min-h-[44px] px-4 rounded-xl bg-[#183C34] hover:bg-[#122E28] disabled:opacity-45 text-[#F6F2EA] text-xs font-semibold cursor-pointer whitespace-nowrap"
                    >
                      Upgrade to {nextTier.name} (Staff {nextTier.maxEmployees} · Shoppers {nextTier.maxCustomers}) —{' '}
                      {formatMoney(nextTier.upgradeCostCents)}
                    </button>
                  )}
                </div>
              </>
            )}
          </div>
        </div>

        {/* DOCKED DELIVERY ORDER CHECKOUT BAR (ONLY IN MAKE ORDER WINDOW WHEN CART NON-EMPTY) */}
        {section === 'order' && cartSummary.totalCases > 0 && (
          <div
            data-testid="order-cart-bar"
            className="ui-anim-sheet shrink-0 border-t border-[#D8D0C2] bg-[#EFECE4] px-3 sm:px-5 py-2.5"
          >
            <div className="max-w-6xl mx-auto flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex items-center gap-3 min-w-0">
                <Truck className="w-4 h-4 text-[#183C34] shrink-0" />
                <div className="font-mono-num text-xs text-[#1A1F24]">
                  <span className="font-bold">
                    {cartSummary.totalCases} {cartSummary.totalCases === 1 ? 'case' : 'cases'}
                  </span>{' '}
                  ({cartSummary.totalUnits} u) ·{' '}
                  <span className="font-bold text-[#183C34]">
                    {formatMoney(cartSummary.totalCostCents)}
                  </span>
                  {cartSummary.groups.length > 1 && (
                    <span className="text-[#596066]">
                      {' '}
                      · {cartSummary.groups.length} dispatches
                    </span>
                  )}
                  {cartSummary.totalCostCents > state.cashCents && (
                    <span className="text-[#B42318] font-sans font-semibold ml-2">
                      Insufficient cash
                    </span>
                  )}
                  {cartSummary.totalUnits > totalFree && (
                    <span className="text-[#B42318] font-sans font-semibold ml-2">
                      Exceeds free warehouse space
                    </span>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setOrderCart({})}
                  aria-label="Clear delivery order cart"
                  className="ui-btn min-h-[42px] px-3 rounded-xl bg-[#FDFBF6] border border-[#D8D0C2] hover:bg-[#ECE5D7] text-xs font-semibold text-[#3C434A] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Clear
                </button>
                <button
                  type="button"
                  data-testid="submit-supplier-order"
                  disabled={cartSummary.totalCostCents > state.cashCents}
                  onClick={handleSubmitDeliveryOrder}
                  className="ui-btn focus-ring-light min-h-[42px] px-4 rounded-xl bg-[#183C34] hover:bg-[#122E28] disabled:opacity-45 text-[#F6F2EA] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <ShoppingBag className="w-4 h-4" />
                  Place Delivery Order
                </button>
              </div>
            </div>
          </div>
        )}
      </main>
    </section>
  );
};
