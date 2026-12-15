import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  ArrowUpRight,
  Building2,
  ClipboardList,
  DollarSign,
  Info,
  LifeBuoy,
  Minus,
  Package,
  Plus,
  RotateCcw,
  ShoppingBag,
  Trash2,
  Truck,
  UserPlus,
  Users,
  Warehouse,
import { ShelvingCompatibilityBadge } from './ShelvingCompatibilityBadge';
import {
  CATEGORY_LIST,
  computeEmployeeLevel,
  EMPLOYEE_DAILY_WAGE_CENTS,
  EMPLOYEE_HIRE_COST_CENTS,
  PRODUCTS,
  RECOVERY_GRANT_AMOUNT_CENTS,
  STORE_TIERS,
  SUPPLIERS,
} from '../game/catalog';
import {
  canCancelOrder,
  canClaimRecoveryGrant,
  computeOperationsAlerts,
  computeOrderLeadMinutes,
  detectRooms,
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
  ProductId,
  StoreState,
  SupplierId,
} from '../game/types';
import type { ViewportLayout } from '../hooks/useViewportLayout';
import { CategoryVisualIcon, ProductVisualIcon } from './ProductIcons';

export type StoreSectionId =
  | 'overview'
  | 'warehouse'
  | 'order'
  | 'staff'
  | 'finances'
  | 'operations';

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

  const openDeliveryOrderHub = () => {
    setSelectedCategoryId(null);
    setSection('order');
  };

  const openWindow = (id: StoreSectionId) => {
    if (id === 'order' && section !== 'order') {
      setSelectedCategoryId(null);
    }
    setSection(id);
  };

  const sections: Array<{
    id: StoreSectionId;
    label: string;
    icon: React.ReactNode;
    counter?: number;
  }> = [
    { id: 'overview', label: 'Overview', icon: <ClipboardList className="w-4 h-4 shrink-0" /> },
    { id: 'warehouse', label: 'Warehouse', icon: <Warehouse className="w-4 h-4 shrink-0" /> },
    {
      id: 'order',
      label: 'Make Order',
      icon: <Truck className="w-4 h-4 shrink-0" />,
      counter: cartSummary.totalCases > 0 ? cartSummary.totalCases : undefined,
    },
    { id: 'staff', label: 'Staff', icon: <Users className="w-4 h-4 shrink-0" /> },
    { id: 'finances', label: 'Finances', icon: <DollarSign className="w-4 h-4 shrink-0" /> },
    { id: 'operations', label: 'Operations', icon: <Building2 className="w-4 h-4 shrink-0" /> },
  ];

  const todayGrossProfitCents = state.todayRevenueCents - state.todayCogsCents;
  const tier = STORE_TIERS[state.storeLevel];
  const nextTier = state.storeLevel < 3 ? STORE_TIERS[(state.storeLevel + 1) as 2 | 3] : null;
  const grantReady = canClaimRecoveryGrant(state);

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
      className={`fixed left-0 right-0 ${topOffset} ${bottomOffset} z-20 bg-[#fbf8f1] text-[#1c2430] flex ${
        layout.isPortrait ? 'flex-col' : 'flex-row'
      } overflow-hidden`}
    >
      {/* WINDOW NAVIGATION: Portrait top bar | Landscape left sidebar */}
      {layout.isPortrait ? (
        <nav
          aria-label="Store management windows"
          className="flex items-center gap-1.5 px-2.5 py-2 border-b border-[#e5ddd0] bg-[#f4eee2] overflow-x-auto shrink-0"
        >
          {sections.map((s) => {
            const active = section === s.id;
            return (
              <button
                key={s.id}
                type="button"
                data-testid={`store-tab-${s.id}`}
                onClick={() => openWindow(s.id)}
                className={`min-h-[40px] px-3 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
                  active
                    ? 'bg-[#183a34] text-[#fbf8f1]'
                    : 'bg-white text-[#334155] border border-[#e5ddd0]'
                }`}
              >
                {s.icon}
                <span>{s.label}</span>
                {s.counter !== undefined && (
                  <span
                    className={`font-mono-num text-[11px] font-bold ${
                      active ? 'text-[#e6be67]' : 'text-[#183a34]'
                    }`}
                  >
                    ({s.counter})
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      ) : (
        <aside
          aria-label="Store management windows"
          className="w-[216px] shrink-0 border-r border-[#e5ddd0] bg-[#f4eee2] p-3 flex flex-col gap-1.5 overflow-y-auto drawer-scroll"
        >
          <div className="px-2 pb-2.5 mb-1 border-b border-[#e5ddd0]">
            <div className="font-display font-bold text-lg text-[#183a34] truncate">
              {state.storeName}
            </div>
            <div className="text-[11px] text-[#556373] font-mono-num">
              {tier.name} · {state.gridWidth}×{state.gridDepth}
            </div>
          </div>

          {sections.map((s) => {
            const active = section === s.id;
            return (
              <button
                key={s.id}
                type="button"
                data-testid={`store-tab-${s.id}`}
                onClick={() => openWindow(s.id)}
                className={`ui-btn w-full min-h-[44px] px-3 rounded-xl text-sm font-semibold inline-flex items-center justify-between gap-2 cursor-pointer whitespace-nowrap shrink-0 ${
                  active
                    ? 'focus-ring-light bg-[#183a34] text-[#fbf8f1] shadow-xs'
                    : 'text-[#334155] hover:bg-[#e8decb]'
                }`}
              >
                <span className="inline-flex items-center gap-2.5">
                  {s.icon}
                  <span>{s.label}</span>
                </span>
                {s.counter !== undefined && (
                  <span
                    className={`font-mono-num text-xs font-bold ${
                      active ? 'text-[#e6be67]' : 'text-[#183a34]'
                    }`}
                  >
                    {s.counter}
                  </span>
                )}
              </button>
            );
          })}

          <div className="mt-auto pt-3 border-t border-[#e5ddd0] px-2 space-y-1.5 text-xs text-[#556373]">
            <div className="flex justify-between font-mono-num">
              <span>Warehouse</span>
              <span className="font-bold text-[#183a34]">
                {totalOccupied}/{totalCapacity}
              </span>
            </div>
            <div className="flex justify-between font-mono-num">
              <span>Rating</span>
              <span className="font-bold text-[#b45309]">{state.storeRating.toFixed(1)} ★</span>
            </div>
            <div className="flex justify-between font-mono-num">
              <span>Shoppers</span>
              <span className="font-bold text-[#1c2430]">{state.customers.length}</span>
            </div>
            <div className="flex justify-between font-mono-num">
              <span>Deliveries</span>
              <span className="font-bold text-[#183a34]">{activeOrders.length}</span>
            </div>
          </div>
        </aside>
      )}

      {/* ACTIVE WINDOW VIEWPORT */}
      <main className="flex-1 min-w-0 flex flex-col overflow-hidden">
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
                    <h1 className="font-display text-2xl font-bold text-[#1c2430]">
                      Store Overview
                    </h1>
                    <p className="text-xs text-[#556373]">
                      Live floor operations running while you manage warehouse space, orders, and staff.
                    </p>
                  </div>
                  <div className="font-mono-num text-xs text-[#556373]">
                    Rating {state.storeRating.toFixed(1)} / 5.0 · Served {state.todayCustomersServed} today
                  </div>
                </div>

                {/* KPI Strip */}
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                  {[
                    { label: 'Cash On Hand', value: formatMoney(state.cashCents), tone: 'text-[#134b3e]' },
                    { label: 'Today Revenue', value: formatMoney(state.todayRevenueCents), tone: 'text-[#1c2430]' },
                    {
                      label: 'Today Gross Profit',
                      value: formatMoney(todayGrossProfitCents),
                      tone: todayGrossProfitCents >= 0 ? 'text-[#134b3e]' : 'text-[#b91c1c]',
                    },
                    { label: 'Active Shoppers', value: String(state.customers.length), tone: 'text-[#1c2430]' },
                    { label: 'Pending Deliveries', value: String(activeOrders.length), tone: 'text-[#b45309]' },
                  ].map((kpi) => (
                    <div
                      key={kpi.label}
                      className="p-3 rounded-xl bg-white border border-[#e5ddd0]"
                    >
                      <div className="text-[11px] font-medium text-[#556373]">{kpi.label}</div>
                      <div className={`font-mono-num text-lg font-bold mt-0.5 ${kpi.tone}`}>
                        {kpi.value}
                      </div>
                    </div>
                  ))}
                </div>

                {grantReady && (
                  <div className="p-4 rounded-xl bg-[#fef3c7] border border-[#f59e0b]/50 flex flex-wrap items-center justify-between gap-3">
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
                      className="min-h-[44px] px-4 rounded-xl bg-[#b45309] hover:bg-[#92400e] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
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
                    <div className="p-4 rounded-xl bg-white border border-[#e5ddd0] space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <h2 className="font-display text-base font-bold text-[#1c2430]">
                            Warehouse Capacity
                          </h2>
                          <div className="font-mono-num text-xs text-[#556373]">
                            {totalUsed} used · {totalFree} free / {totalCapacity} max units
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setSection('warehouse')}
                            className="ui-btn focus-ring-light min-h-[40px] px-3 rounded-xl border border-[#d6ccbc] bg-[#fbf8f1] hover:bg-[#ede6d8] text-xs font-semibold text-[#1c2430] inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
                          >
                            Open Warehouse
                            <ArrowUpRight className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={openDeliveryOrderHub}
                            className="ui-btn focus-ring-light min-h-[40px] px-3 rounded-xl bg-[#183a34] hover:bg-[#132f2a] text-xs font-semibold text-[#fbf8f1] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                          >
                            <Truck className="w-3.5 h-3.5" />
                            Make Delivery Order
                          </button>
                        </div>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        {(
                          [
                            { key: 'storage' as const, label: 'Ambient Racks', bar: 'bg-[#183a34]' },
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
                            <div key={item.key} className="p-3 rounded-xl bg-[#fbf8f1] border border-[#e5ddd0] space-y-1.5">
                              <div className="flex justify-between text-xs font-semibold">
                                <span>{item.label}</span>
                                <span className="font-mono-num">
                                  {s.used + s.reservedIncoming}/{s.capacity}
                                </span>
                              </div>
                              <div className="h-2 rounded-full bg-[#e5ddd0] overflow-hidden">
                                <div className={`h-full ${item.bar}`} style={{ width: `${pct}%` }} />
                              </div>
                              <div className="text-[11px] text-[#556373] font-mono-num">
                                {s.rackCount} rack{s.rackCount === 1 ? '' : 's'} · {s.free} free · {s.reservedIncoming} incoming
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    {/* Active Deliveries Snapshot */}
                    {activeOrders.length > 0 && (
                      <div className="p-4 rounded-xl bg-white border border-[#e5ddd0] space-y-2.5">
                        <h2 className="font-display text-base font-bold text-[#1c2430]">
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
                                className="p-3 rounded-xl bg-[#fbf8f1] border border-[#e5ddd0] space-y-1.5"
                              >
                                <div className="flex items-center justify-between text-xs">
                                  <span className="font-bold text-[#1c2430]">
                                    {SUPPLIERS[ord.supplierId].name} · {ord.totalCases} cases ({ord.totalUnits} u)
                                  </span>
                                  <span className="font-mono-num font-semibold text-[#b45309] capitalize">
                                    {ord.status} · {remaining}m ETA
                                  </span>
                                </div>
                                <div className="h-1.5 rounded-full bg-[#e5ddd0] overflow-hidden">
                                  <div className="h-full bg-[#183a34]" style={{ width: `${pct}%` }} />
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="lg:col-span-5 space-y-4">
                    {/* Operations Alerts */}
                    <div className="p-4 rounded-xl bg-white border border-[#e5ddd0] space-y-2.5">
                      <h2 className="font-display text-base font-bold text-[#1c2430]">
                        Operations Alerts
                      </h2>
                      {alerts.length === 0 ? (
                        <p className="text-xs text-[#556373]">
                          All store systems nominal — checkouts staffed, shelves stocked, and pathways clear.
                        </p>
                      ) : (
                        <div className="space-y-2">
                          {alerts.map((a) => (
                            <div
                              key={a.id}
                              className={`p-3 rounded-xl border text-xs flex items-start gap-2.5 ${
                                a.severity === 'critical'
                                  ? 'bg-[#fef2f2] border-[#fecaca] text-[#991b1b]'
                                  : a.severity === 'warning'
                                  ? 'bg-[#fffbeb] border-[#fde68a] text-[#92400e]'
                                  : 'bg-[#f8fafc] border-[#e2e8f0] text-[#334155]'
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

                    {/* Store Floor Snapshot (Staff, Rooms & Inventory Pulse) */}
                    <div className="p-4 rounded-xl bg-white border border-[#e5ddd0] space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <h2 className="font-display text-base font-bold text-[#1c2430]">
                          Floor Readiness
                        </h2>
                        <span className="font-mono-num text-[11px] text-[#556373]">
                          Tier {state.storeLevel} · {tier.name}
                        </span>
                      </div>
                      <div className="grid grid-cols-2 gap-2 text-xs">
                        <div className="p-2.5 rounded-xl bg-[#fbf8f1] border border-[#e5ddd0]">
                          <div className="text-[11px] text-[#556373]">Staff Roster</div>
                          <div className="font-mono-num font-bold text-[#1c2430] mt-0.5">
                            {state.employees.length} / {tier.maxEmployees} active
                          </div>
                        </div>
                        <div className="p-2.5 rounded-xl bg-[#fbf8f1] border border-[#e5ddd0]">
                          <div className="text-[11px] text-[#556373]">Owned Stock</div>
                          <div className="font-mono-num font-bold text-[#183a34] mt-0.5">
                            {totalOwnedUnits} u · {ownedItems.length} SKUs
                          </div>
                        </div>
                        <div className="p-2.5 rounded-xl bg-[#fbf8f1] border border-[#e5ddd0]">
                          <div className="text-[11px] text-[#556373]">Unlocked Categories</div>
                          <div className="font-mono-num font-bold text-[#1c2430] mt-0.5">
                            {unlockedCategories.length} / {CATEGORY_LIST.length}
                          </div>
                        </div>
                        <div className="p-2.5 rounded-xl bg-[#fbf8f1] border border-[#e5ddd0]">
                          <div className="text-[11px] text-[#556373]">Floorplan Rooms</div>
                          <div className="font-mono-num font-bold text-[#1c2430] mt-0.5">
                            {rooms.length} zones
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
                    <h1 className="font-display text-2xl font-bold text-[#1c2430]">
                      Store Warehouse
                    </h1>
                    <p className="text-xs text-[#556373] font-mono-num">
                      {ownedItems.length} owned product{ownedItems.length === 1 ? '' : 's'} · {totalOwnedUnits} total units across store
                    </p>
                  </div>
                  <button
                    type="button"
                    data-testid="open-delivery-order-btn"
                    onClick={openDeliveryOrderHub}
                    className="ui-btn focus-ring-light min-h-[44px] px-4 rounded-xl bg-[#183a34] hover:bg-[#132f2a] text-[#fbf8f1] text-xs font-semibold inline-flex items-center gap-2 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <Truck className="w-4 h-4" />
                    Make a Delivery Order
                  </button>
                </div>

                {/* Warehouse Capacity Card: Max Space / Current Used / Free */}
                <div
                  data-testid="warehouse-capacity-card"
                  className="p-4 rounded-xl bg-white border border-[#e5ddd0] space-y-3.5"
                >
                  <div className="grid grid-cols-3 gap-2.5">
                    <div className="p-3 rounded-xl bg-[#fbf8f1] border border-[#e5ddd0]">
                      <div className="text-[11px] font-medium text-[#556373]">Max Space Available</div>
                      <div
                        data-testid="warehouse-max-capacity"
                        className="font-mono-num text-xl font-bold text-[#1c2430] mt-0.5"
                      >
                        {totalCapacity} u
                      </div>
                    </div>
                    <div className="p-3 rounded-xl bg-[#fbf8f1] border border-[#e5ddd0]">
                      <div className="text-[11px] font-medium text-[#556373]">Current Amount Used</div>
                      <div
                        data-testid="warehouse-used-amount"
                        className="font-mono-num text-xl font-bold text-[#183a34] mt-0.5"
                      >
                        {totalUsed} u
                        {totalIncoming > 0 && (
                          <span className="text-xs font-semibold text-[#b45309] ml-1.5">
                            +{totalIncoming} in transit
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="p-3 rounded-xl bg-[#fbf8f1] border border-[#e5ddd0]">
                      <div className="text-[11px] font-medium text-[#556373]">Free Space</div>
                      <div
                        data-testid="warehouse-free-space"
                        className="font-mono-num text-xl font-bold text-[#134b3e] mt-0.5"
                      >
                        {totalFree} u
                      </div>
                    </div>
                  </div>

                  {/* Overall Fill Bar */}
                  <div className="space-y-1">
                    <div className="h-2.5 rounded-full bg-[#e5ddd0] overflow-hidden flex">
                      <div className="h-full bg-[#183a34]" style={{ width: `${usedPct}%` }} />
                      {incomingPct > 0 && (
                        <div className="h-full bg-[#d4a853]" style={{ width: `${incomingPct}%` }} />
                      )}
                    </div>
                  </div>

                  {/* Rack Type Breakdown */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    {(
                      [
                        { key: 'storage' as const, label: 'Ambient Racks', accent: 'text-[#183a34]' },
                        { key: 'chilled_storage' as const, label: 'Chilled Racks', accent: 'text-[#0284c7]' },
                        { key: 'frozen_storage' as const, label: 'Frozen Racks', accent: 'text-[#1d4ed8]' },
                      ] as const
                    ).map((rack) => {
                      const s = storageSummary[rack.key];
                      return (
                        <div
                          key={rack.key}
                          className="px-3 py-2.5 rounded-xl bg-[#fbf8f1] border border-[#e5ddd0] flex items-center justify-between text-xs"
                        >
                          <div>
                            <div className="font-semibold text-[#1c2430]">{rack.label}</div>
                            <div className="font-mono-num text-[11px] text-[#556373]">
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
                              ? 'focus-ring-light bg-[#183a34] text-[#fbf8f1]'
                              : 'bg-white border border-[#e5ddd0] text-[#334155] hover:bg-[#f4eee2]'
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
                    className="p-8 rounded-xl bg-white border border-[#e5ddd0] text-center space-y-3"
                  >
                    <Package className="w-8 h-8 text-[#64748b] mx-auto" />
                    <div className="font-display font-bold text-base text-[#1c2430]">
                      {ownedItems.length === 0
                        ? 'No products in your store warehouse yet'
                        : 'No owned products in this location'}
                    </div>
                    <p className="text-xs text-[#556373] max-w-md mx-auto">
                      {ownedItems.length === 0
                        ? 'Place a wholesale delivery order to receive stock into your backroom racks.'
                        : 'Switch location filters or place a new delivery order.'}
                    </p>
                    <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                      {warehouseFilter !== 'all' && ownedItems.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setWarehouseFilter('all')}
                          className="ui-btn focus-ring-light min-h-[44px] px-4 rounded-xl bg-[#fbf8f1] border border-[#d6ccbc] hover:bg-[#ede6d8] text-[#1c2430] text-xs font-semibold inline-flex items-center gap-2 cursor-pointer whitespace-nowrap"
                        >
                          <Warehouse className="w-4 h-4" />
                          Show All Owned Stock
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={openDeliveryOrderHub}
                        className="ui-btn focus-ring-light min-h-[44px] px-4 rounded-xl bg-[#183a34] hover:bg-[#132f2a] text-[#fbf8f1] text-xs font-semibold inline-flex items-center gap-2 cursor-pointer whitespace-nowrap"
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
                            className="ui-card-interactive p-3.5 rounded-xl bg-white border border-[#e5ddd0] flex flex-col justify-between gap-3"
                          >
                            <div className="flex items-center gap-3">
                              <div
                                className="w-14 h-14 rounded-xl border border-[#e5ddd0] flex items-center justify-center shrink-0"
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
                                <div className="font-bold text-sm text-[#1c2430] truncate">
                                  {p.name}
                                </div>
                                <div className="font-mono-num text-sm font-bold text-[#183a34] mt-0.5">
                                  {item.totalOwned} owned
                                </div>
                                <div className="font-mono-num text-[11px] text-[#556373] mt-0.5">
                                  Backroom {item.storageQty} · Display {item.displayQty}
                                  {item.transitQty > 0 ? ` · Transit ${item.transitQty}` : ''}
                                </div>
                              </div>
                            </div>

                            {/* Retail Price Adjustment ($0.05) */}
                            <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#f1eadf]">
                              <div className="flex flex-col">
                                <span className="text-[11px] font-medium text-[#556373]">
                                  Shelf Price
                                </span>
                                {(atMinPrice || atMaxPrice) && (
                                  <span className="text-[10px] font-mono-num font-semibold text-[#b45309]">
                                    {atMinPrice ? 'Min cap' : 'Max cap'}
                                  </span>
                                )}
                              </div>
                              <div className="flex items-center gap-1 bg-[#fbf8f1] border border-[#e5ddd0] rounded-xl p-0.5">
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
                                  className="ui-btn focus-ring-light min-w-[36px] min-h-[36px] rounded-lg bg-white border border-[#d6ccbc] hover:bg-[#ede6d8] disabled:opacity-35 inline-flex items-center justify-center cursor-pointer"
                                >
                                  <Minus className="w-3.5 h-3.5" />
                                </button>
                                <span
                                  data-testid={`price-${p.id}`}
                                  className="font-mono-num text-xs font-bold text-[#1c2430] min-w-[56px] text-center"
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
                                  className="ui-btn focus-ring-light min-w-[36px] min-h-[36px] rounded-lg bg-white border border-[#d6ccbc] hover:bg-[#ede6d8] disabled:opacity-35 inline-flex items-center justify-center cursor-pointer"
                                >
                                  <Plus className="w-3.5 h-3.5" />
                                </button>
                                {!isDefaultPrice && (
                                  <button
                                    type="button"
                                    aria-label={`Reset price of ${p.name} to default`}
                                    onClick={() => onResetPrice(p.id)}
                                    className="ui-btn focus-ring-light min-w-[32px] min-h-[36px] rounded-lg hover:bg-[#ede6d8] text-[#556373] inline-flex items-center justify-center cursor-pointer"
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
                      <aside className="lg:col-span-4 p-4 rounded-xl bg-white border border-[#e5ddd0] space-y-3">
                        <div className="flex items-center justify-between gap-2">
                          <h2 className="font-display text-sm font-bold text-[#1c2430]">
                            Stock & Shipment Summary
                          </h2>
                          {warehouseFilter !== 'all' && (
                            <button
                              type="button"
                              onClick={() => setWarehouseFilter('all')}
                              className="text-xs font-semibold text-[#183a34] hover:underline cursor-pointer"
                            >
                              Show all ({ownedItems.length})
                            </button>
                          )}
                        </div>
                        <div className="space-y-2 text-xs">
                          <div className="p-2.5 rounded-xl bg-[#fbf8f1] border border-[#e5ddd0] flex justify-between">
                            <span className="text-[#556373]">Total Store Units</span>
                            <span className="font-mono-num font-bold text-[#183a34]">{totalOwnedUnits} u</span>
                          </div>
                          <div className="p-2.5 rounded-xl bg-[#fbf8f1] border border-[#e5ddd0] flex justify-between">
                            <span className="text-[#556373]">Active Shipments</span>
                            <span className="font-mono-num font-bold text-[#b45309]">{activeOrders.length}</span>
                          </div>
                          <div className="p-2.5 rounded-xl bg-[#fbf8f1] border border-[#e5ddd0] flex justify-between">
                            <span className="text-[#556373]">Available Backroom</span>
                            <span className="font-mono-num font-bold text-[#134b3e]">{totalFree} u</span>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={openDeliveryOrderHub}
                          className="ui-btn focus-ring-light w-full min-h-[40px] px-3 rounded-xl bg-[#183a34] hover:bg-[#132f2a] text-[#fbf8f1] text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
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
                          className="ui-btn min-h-[44px] px-3 rounded-xl bg-white border border-[#d6ccbc] hover:bg-[#f4eee2] text-xs font-semibold text-[#1c2430] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                        >
                          <ArrowLeft className="w-4 h-4" />
                          Categories
                        </button>
                        <div className="flex items-center gap-2 min-w-0">
                          {activeCategory && (
                            <div
                              className="w-9 h-9 rounded-lg border border-[#e5ddd0] flex items-center justify-center shrink-0"
                              style={{ backgroundColor: `${activeCategory.accentHex}1c` }}
                            >
                              <CategoryVisualIcon
                                categoryId={activeCategory.id}
                                accentHex={activeCategory.accentHex}
                                className="w-5 h-5"
                              />
                            </div>
                          )}
                          <h1 className="font-display text-xl sm:text-2xl font-bold text-[#1c2430] truncate">
                            {showActiveProductsOnly ? 'Active Store Products' : activeCategory?.name}
                          </h1>
                        </div>
                      </>
                    ) : (
                      <div>
                        <h1 className="font-display text-2xl font-bold text-[#1c2430]">
                          Make a Delivery Order
                        </h1>
                        <p className="text-xs text-[#556373]">
                          Select an unlocked product category or quick find active store products
                        </p>
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <div className="font-mono-num text-xs text-[#556373]">
                      Free Space <strong className="text-[#183a34]">{totalFree}</strong> / {totalCapacity} u
                    </div>
                    <button
                      type="button"
                      onClick={() => setSection('warehouse')}
                      className="ui-btn min-h-[40px] px-3 rounded-xl bg-white border border-[#d6ccbc] hover:bg-[#f4eee2] text-xs font-semibold text-[#1c2430] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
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
                        className="ui-card-interactive w-full p-4 rounded-xl bg-[#183a34] text-[#fbf8f1] border border-[#183a34] flex items-center justify-between cursor-pointer"
                      >
                        <div className="flex items-center gap-3">
                          <div className="w-10 h-10 rounded-lg bg-white/15 flex items-center justify-center">
                            <ShoppingBag className="w-5 h-5 text-[#e6be67]" />
                          </div>
                          <div className="text-left">
                            <div className="font-display font-bold text-sm">Active Store Products Quick Find</div>
                            <div className="text-xs text-[#d9e7e3] font-mono-num mt-0.5">
                              {activeStoreProducts.length} product{activeStoreProducts.length === 1 ? '' : 's'} currently on shelves
                            </div>
                          </div>
                        </div>
                        <ArrowUpRight className="w-5 h-5 text-[#e6be67]" />
                      </button>
                    </div>

                    {unlockedCategories.length === 0 ? (
                      <div className="p-8 rounded-xl bg-white border border-[#e5ddd0] text-center space-y-2">
                        <Warehouse className="w-8 h-8 text-[#64748b] mx-auto" />
                        <div className="font-display font-bold text-base text-[#1c2430]">
                          No storage racks installed
                        </div>
                        <p className="text-xs text-[#556373]">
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
                              className={`ui-card-interactive p-4 rounded-xl bg-white border text-left cursor-pointer flex flex-col items-start justify-between gap-3 min-h-[126px] ${
                                stats.cartCases > 0
                                  ? 'border-[#183a34] ring-1 ring-[#183a34]/20'
                                  : 'border-[#e5ddd0] hover:border-[#183a34]/50 hover:bg-[#fdfbf7]'
                              }`}
                            >
                              <div
                                className="w-12 h-12 rounded-xl border border-[#e5ddd0] flex items-center justify-center"
                                style={{ backgroundColor: `${cat.accentHex}1c` }}
                              >
                                <CategoryVisualIcon
                                  categoryId={cat.id}
                                  accentHex={cat.accentHex}
                                  className="w-7 h-7"
                                />
                              </div>

                              <div className="w-full min-w-0">
                                <div className="font-display font-bold text-sm text-[#1c2430] leading-snug">
                                  {cat.name}
                                </div>
                                <div className="font-mono-num text-[11px] text-[#556373] mt-1">
                                  {stats.skuCount} items
                                  {stats.ownedUnits > 0 ? ` · ${stats.ownedUnits} owned` : ''}
                                  {stats.cartCases > 0 && (
                                    <span className="font-bold text-[#183a34]">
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
                      <p className="text-xs text-[#556373]">
                        Showing {unlockedCategories.length} unlocked categories. Expand your store tier or place Chilled, Frozen, and Secure fixtures to unlock additional categories.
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
                          className={`ui-card-interactive p-3 rounded-xl bg-white border flex flex-col justify-between gap-2.5 ${
                            inCart > 0
                              ? 'border-[#183a34] ring-1 ring-[#183a34]/20'
                              : 'border-[#e5ddd0]'
                          }`}
                        >
                          {/* Visual Interpretation Stage */}
                          <div
                            className="relative h-24 rounded-xl border border-[#e5ddd0]/80 flex items-center justify-center"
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
                              <span className="absolute top-1.5 right-2 font-mono-num text-[11px] font-bold text-[#183a34]">
                                {ownedQty} owned
                              </span>
                            )}
                          </div>

                          {/* Product Name & Value Only */}
                          <div className="min-w-0">
                            <div className="font-bold text-sm text-[#1c2430] leading-tight line-clamp-2 min-h-[2.4rem]">
                              {p.name}
                            </div>
                            <div className="flex items-baseline justify-between gap-1 mt-1 font-mono-num">
                              <span className="text-base font-bold text-[#183a34]">
                                {formatMoney(caseCostCents)}
                              </span>
                              <span className="text-[11px] text-[#556373]">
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
                              className="ui-btn focus-ring-light w-full min-h-[42px] px-3 rounded-xl bg-[#183a34] hover:bg-[#132f2a] text-[#fbf8f1] text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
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
                                className="min-w-[42px] min-h-[42px] rounded-xl border border-[#d6ccbc] bg-[#fbf8f1] hover:bg-[#ede6d8] inline-flex items-center justify-center cursor-pointer"
                              >
                                <Minus className="w-4 h-4" />
                              </button>
                              <div className="flex-1 text-center font-mono-num text-xs font-bold text-[#183a34]">
                                {inCart} {inCart === 1 ? 'case' : 'cases'}
                              </div>
                              <button
                                type="button"
                                aria-label={`Add one case of ${p.name}`}
                                onClick={() => adjustOrderCart(p.id, 1)}
                                className="min-w-[42px] min-h-[42px] rounded-xl bg-[#183a34] hover:bg-[#132f2a] text-[#fbf8f1] inline-flex items-center justify-center cursor-pointer"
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
                    <h1 className="font-display text-2xl font-bold text-[#1c2430]">
                      Store Staff Roster
                    </h1>
                    <p className="text-xs text-[#556373]">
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
                    className="ui-btn focus-ring-light min-h-[44px] px-4 rounded-xl bg-[#183a34] hover:bg-[#132f2a] disabled:opacity-45 text-[#fbf8f1] text-xs font-semibold inline-flex items-center gap-2 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <UserPlus className="w-4 h-4" />
                    Hire Associate ({formatMoney(EMPLOYEE_HIRE_COST_CENTS)})
                  </button>
                </div>

                {state.employees.length === 0 ? (
                  <div className="p-6 rounded-xl bg-white border border-[#e5ddd0] text-center space-y-1">
                    <div className="font-semibold text-sm text-[#1c2430]">No staff hired yet</div>
                    <p className="text-xs text-[#556373]">
                      Employees strictly perform their assigned role: Idle, Cashier, Stocker, or Auto.
                    </p>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {state.employees.map((emp) => (
                      <div
                        key={emp.id}
                        className="p-4 rounded-xl bg-white border border-[#e5ddd0] space-y-3"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="flex items-center gap-2">
                              <div className="font-display font-bold text-base text-[#1c2430]">
                                {emp.name}
                              </div>
                              <span className="px-2 py-0.5 rounded-md bg-[#183a34] text-[#fbf8f1] text-[10px] font-bold font-mono-num">
                                Lv. {emp.level || 1}
                              </span>
                            </div>
                            <div className="text-xs text-[#556373] capitalize mt-0.5">
                              Status: {emp.state.replace(/_/g, ' ')}
                              {emp.carryingSkuId && emp.carryingQty > 0
                                ? ` · Carrying ${emp.carryingQty}× ${PRODUCTS[emp.carryingSkuId]?.shortName}`
                                : ''}
                            </div>
                          </div>
                          <span className="font-mono-num text-xs text-[#556373]">
                            {formatMoney(emp.dailyWageCents)}/day
                          </span>
                        </div>

                        {/* XP Progress */}
                        {(() => {
                          const levelInfo = computeEmployeeLevel(emp.xp || 0);
                          return (
                            <div className="space-y-1 text-xs font-mono-num">
                              <div className="flex justify-between text-[11px] text-[#556373]">
                                <span>{(emp.xp || 0).toLocaleString()} XP</span>
                                <span>{levelInfo.nextXp !== null ? `${levelInfo.progressPct}% to Lv. ${levelInfo.level + 1}` : 'Max Lv'}</span>
                              </div>
                              {levelInfo.nextXp !== null && (
                                <div className="h-1.5 rounded-full bg-[#e5ddd0] overflow-hidden">
                                  <div className="h-full bg-[#183a34]" style={{ width: `${levelInfo.progressPct}%` }} />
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
                                    ? 'focus-ring-light bg-[#183a34] text-white border-[#183a34]'
                                    : 'bg-[#fbf8f1] text-[#334155] border-[#d6ccbc] hover:bg-[#ede6d8]'
                                }`}
                              >
                                {task}
                              </button>
                            );
                          })}
                        </div>

                        {confirmFireId === emp.id ? (
                          <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#eee7da]">
                            <span className="text-xs text-[#991b1b] font-medium">
                              Dismiss {emp.name}?
                            </span>
                            <div className="flex gap-1.5">
                              <button
                                type="button"
                                onClick={() => {
                                  onFireEmployee(emp.id);
                                  setConfirmFireId(null);
                                }}
                                className="min-h-[36px] px-3 rounded-lg bg-[#b91c1c] text-white text-xs font-semibold cursor-pointer"
                              >
                                Confirm
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmFireId(null)}
                                className="min-h-[36px] px-3 rounded-lg bg-[#ede6d8] text-[#1c2430] text-xs font-semibold cursor-pointer"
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
                              className="text-xs font-medium text-[#b91c1c] hover:underline cursor-pointer"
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
                <h1 className="font-display text-2xl font-bold text-[#1c2430]">
                  Financial Ledger
                </h1>

                {/* Intraday P&L */}
                <div className="p-4 rounded-xl bg-white border border-[#e5ddd0] space-y-2.5">
                  <h2 className="font-display text-base font-bold text-[#1c2430]">
                    Day {state.day} Intraday Statement
                  </h2>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 font-mono-num">
                    <div className="p-2.5 rounded-xl bg-[#fbf8f1]">
                      <div className="text-[11px] font-sans text-[#556373]">Gross Sales</div>
                      <div className="text-sm font-bold text-[#134b3e]">
                        +{formatMoney(state.todayRevenueCents)}
                      </div>
                    </div>
                    <div className="p-2.5 rounded-xl bg-[#fbf8f1]">
                      <div className="text-[11px] font-sans text-[#556373]">COGS (Sold Goods)</div>
                      <div className="text-sm font-bold text-[#475569]">
                        -{formatMoney(state.todayCogsCents)}
                      </div>
                    </div>
                    <div className="p-2.5 rounded-xl bg-[#fbf8f1]">
                      <div className="text-[11px] font-sans text-[#556373]">Wholesale Orders</div>
                      <div className="text-sm font-bold text-[#475569]">
                        -{formatMoney(state.todayWholesaleSpentCents)}
                      </div>
                    </div>
                    <div className="p-2.5 rounded-xl bg-[#fbf8f1]">
                      <div className="text-[11px] font-sans text-[#556373]">Build CapEx / Refunds</div>
                      <div className="text-sm font-bold text-[#475569]">
                        -{formatMoney(state.todayBuildSpentCents)} / +{formatMoney(state.todayRefundsReceivedCents)}
                      </div>
                    </div>
                  </div>
                  <div className="text-xs text-[#556373] font-mono-num">
                    Est. End-of-Day Overhead: Rent {formatMoney(tier.dailyRentCents)} + Wages{' '}
                    {formatMoney(state.employees.reduce((s, e) => s + e.dailyWageCents, 0))}
                  </div>
                </div>

                {/* Historical Ledger Table */}
                <div className="p-4 rounded-xl bg-white border border-[#e5ddd0] space-y-2.5">
                  <h2 className="font-display text-base font-bold text-[#1c2430]">
                    Daily History ({state.history.length} closed day{state.history.length === 1 ? '' : 's'})
                  </h2>
                  {state.history.length === 0 ? (
                    <p className="text-xs text-[#556373]">
                      Completed daily closing ledgers will be recorded here at 8:00 PM each day.
                    </p>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs text-left font-mono-num border-collapse">
                        <thead>
                          <tr className="border-b border-[#e5ddd0] text-[#556373] font-sans">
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
                          {state.history.map((h) => (
                            <tr key={h.day}>
                              <td className="py-2 pr-3 font-bold">D{h.day}</td>
                              <td className="py-2 pr-3 text-[#134b3e]">{formatMoney(h.revenueCents)}</td>
                              <td className="py-2 pr-3">{formatMoney(h.grossProfitCents)}</td>
                              <td className="py-2 pr-3">{formatMoney(h.wholesaleSpentCents)}</td>
                              <td className="py-2 pr-3">{formatMoney(h.wagesPaidCents + h.rentPaidCents)}</td>
                              <td
                                className={`py-2 pr-3 font-bold ${
                                  h.netProfitCents >= 0 ? 'text-[#134b3e]' : 'text-[#b91c1c]'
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
                <h1 className="font-display text-2xl font-bold text-[#1c2430]">
                  Operations, Deliveries & Expansion
                </h1>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
                  {/* Active & Recent Orders */}
                  <div className="p-4 rounded-xl bg-white border border-[#e5ddd0] space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <h2 className="font-display text-base font-bold text-[#1c2430]">
                        Supplier Shipments ({activeOrders.length} active)
                      </h2>
                      <button
                        type="button"
                        onClick={openDeliveryOrderHub}
                        className="text-xs font-semibold text-[#183a34] inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                      >
                        Make Delivery Order
                        <ArrowUpRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    {state.orders.length === 0 ? (
                      <p className="text-xs text-[#556373]">
                        No delivery orders placed yet. Open Make Order to purchase wholesale stock.
                      </p>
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
                              className="p-3 rounded-xl bg-[#fbf8f1] border border-[#e5ddd0] flex flex-wrap items-center justify-between gap-2"
                            >
                              <div className="min-w-0">
                                <div className="text-xs font-bold text-[#1c2430]">
                                  {SUPPLIERS[ord.supplierId].name} · {ord.totalCases} cases ({ord.totalUnits} u) ·{' '}
                                  <span className="font-mono-num">{formatMoney(ord.totalCostCents)}</span>
                                </div>
                                <div className="text-[11px] text-[#556373] capitalize">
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
                                  className="ui-btn focus-ring-light min-h-[38px] px-3 rounded-lg border border-[#fecaca] bg-white hover:bg-[#fef2f2] text-[#b91c1c] text-xs font-semibold cursor-pointer whitespace-nowrap"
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
                  <div className="p-4 rounded-xl bg-white border border-[#e5ddd0] space-y-2.5">
                    <h2 className="font-display text-base font-bold text-[#1c2430]">
                      Floorplan Rooms ({rooms.length})
                    </h2>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                      {rooms.map((r, i) => (
                        <div
                          key={r.id}
                          className="p-2.5 rounded-xl bg-[#fbf8f1] border border-[#e5ddd0] flex justify-between gap-2"
                        >
                          <span className="font-semibold">
                            Room {i + 1} · {r.zone === 'retail' ? 'Retail Floor' : 'Storage Room'}
                          </span>
                          <span className="font-mono-num text-[#556373] shrink-0">
                            {r.tileCount}t · {r.fixtureIds.length}f
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Store Expansion */}
                <div className="p-4 rounded-xl bg-white border border-[#e5ddd0] space-y-3">
                  <h2 className="font-display text-base font-bold text-[#1c2430]">
                    Store Footprint & Expansion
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
                              ? 'bg-[#f4eee2] border-[#183a34]'
                              : 'bg-[#fbf8f1] border-[#e5ddd0]'
                          }`}
                        >
                          <div className="text-xs font-bold text-[#1c2430]">
                            Tier {lvl}: {t.name}
                          </div>
                          <div className="text-[11px] text-[#556373] font-mono-num mt-1 space-y-0.5">
                            <div>Floor: {t.gridWidth}×{t.gridDepth} tiles</div>
                            <div>Rent: {formatMoney(t.dailyRentCents)}/day</div>
                            <div>Max Staff: {t.maxEmployees} · Max Shoppers: {t.maxCustomers}</div>
                          </div>
                          <div className="mt-2 text-[11px] font-semibold text-[#183a34]">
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
                      className="ui-btn focus-ring-light min-h-[44px] px-4 rounded-xl bg-[#183a34] hover:bg-[#132f2a] disabled:opacity-45 text-[#fbf8f1] text-xs font-semibold cursor-pointer whitespace-nowrap"
                    >
                      Expand to {nextTier.name} ({nextTier.gridWidth}×{nextTier.gridDepth}) —{' '}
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
            className="ui-anim-sheet shrink-0 border-t border-[#d6ccbc] bg-[#f4eee2] px-3 sm:px-5 py-2.5"
          >
            <div className="max-w-6xl mx-auto flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex items-center gap-3 min-w-0">
                <Truck className="w-4 h-4 text-[#183a34] shrink-0" />
                <div className="font-mono-num text-xs text-[#1c2430]">
                  <span className="font-bold">
                    {cartSummary.totalCases} {cartSummary.totalCases === 1 ? 'case' : 'cases'}
                  </span>{' '}
                  ({cartSummary.totalUnits} u) ·{' '}
                  <span className="font-bold text-[#183a34]">
                    {formatMoney(cartSummary.totalCostCents)}
                  </span>
                  {cartSummary.groups.length > 1 && (
                    <span className="text-[#556373]">
                      {' '}
                      · {cartSummary.groups.length} dispatches
                    </span>
                  )}
                  {cartSummary.totalCostCents > state.cashCents && (
                    <span className="text-[#b91c1c] font-sans font-semibold ml-2">
                      Insufficient cash
                    </span>
                  )}
                  {cartSummary.totalUnits > totalFree && (
                    <span className="text-[#b91c1c] font-sans font-semibold ml-2">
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
                  className="ui-btn min-h-[42px] px-3 rounded-xl bg-white border border-[#d6ccbc] hover:bg-[#ede6d8] text-xs font-semibold text-[#334155] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Clear
                </button>
                <button
                  type="button"
                  data-testid="submit-supplier-order"
                  disabled={cartSummary.totalCostCents > state.cashCents}
                  onClick={handleSubmitDeliveryOrder}
                  className="ui-btn focus-ring-light min-h-[42px] px-4 rounded-xl bg-[#183a34] hover:bg-[#132f2a] disabled:opacity-45 text-[#fbf8f1] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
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
