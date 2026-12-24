import React, { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  Boxes,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  PackagePlus,
  Plus,
  ShoppingCart,
  Truck,
  UserCheck,
  X,
} from 'lucide-react';
import { computeEmployeeLevel, FIXTURES, PRODUCT_LIST, PRODUCTS } from '../game/catalog';
import {
  getAssignedSpotCountForSku,
  getDisplayTotalUnits,
  getRackAvailableSkuUnits,
  getRackFreeCapacity,
  getRackUsedUnits,
  getTotalAvailableStorageForSku,
} from '../game/simulation';
import { formatMoney } from '../game/rng';
import type {
  EmployeeTask,
  ProductId,
  StoreState,
} from '../game/types';
import type { ViewportLayout } from '../hooks/useViewportLayout';
import type { ProjectedAnchor, SelectedFloorTarget } from '../scene/RetailSceneEngine';
import { ProductVisualIcon } from './ProductIcons';
import { ShelvingCompatibilityBadge } from './ShelvingCompatibilityBadge';

/* -------------------------------------------------------------------------- */
/* World-Anchored Floor Indicators (Imperative 60Hz DOM Updates, Zero Rerender) */
/* -------------------------------------------------------------------------- */

export interface FloorAnchorsHandle {
  updateAnchors: (anchors: ProjectedAnchor[]) => void;
}

interface FloorAnchorsLayerProps {
  onClickAnchorFixture: (fixtureId: string) => void;
}

const MAX_ANCHOR_SLOTS = 6;

export const FloorAnchorsLayer = forwardRef<FloorAnchorsHandle, FloorAnchorsLayerProps>(
  function FloorAnchorsLayer({ onClickAnchorFixture }, ref) {
    const slotRefs = useRef<Array<HTMLButtonElement | null>>([]);
    const labelRefs = useRef<Array<HTMLSpanElement | null>>([]);
    const barWrapRefs = useRef<Array<HTMLSpanElement | null>>([]);
    const barFillRefs = useRef<Array<HTMLSpanElement | null>>([]);
    const targetIdsRef = useRef<Array<string | undefined>>([]);

    useImperativeHandle(ref, () => ({
      updateAnchors(anchors: ProjectedAnchor[]) {
        for (let i = 0; i < MAX_ANCHOR_SLOTS; i++) {
          const el = slotRefs.current[i];
          if (!el) continue;
          const a = anchors[i];
          if (!a || !a.visible) {
            el.style.opacity = '0';
            el.style.pointerEvents = 'none';
            targetIdsRef.current[i] = undefined;
            continue;
          }
          el.style.opacity = '1';
          el.style.transform = `translate3d(${Math.round(a.x)}px, ${Math.round(a.y)}px, 0) translate(-50%, -100%)`;
          el.style.pointerEvents = a.targetFixtureId ? 'auto' : 'none';
          el.dataset.kind = a.kind;
          targetIdsRef.current[i] = a.targetFixtureId;

          if (a.kind === 'task') {
            el.style.backgroundColor = '#183C34';
            el.style.color = '#FDFBF6';
            el.style.borderColor = '#C4963D';
          } else if (a.kind === 'checkout') {
            el.style.backgroundColor = '#B45309';
            el.style.color = '#FDFBF6';
            el.style.borderColor = '#F3DFB4';
          } else if (a.kind === 'empty') {
            el.style.backgroundColor = '#FDFBF6';
            el.style.color = '#92400E';
            el.style.borderColor = '#C4963D';
          } else {
            el.style.backgroundColor = '#FDFBF6';
            el.style.color = '#183C34';
            el.style.borderColor = '#183C34';
          }

          const lbl = labelRefs.current[i];
          if (lbl && lbl.textContent !== a.label) {
            lbl.textContent = a.label;
          }

          const barWrap = barWrapRefs.current[i];
          const barFill = barFillRefs.current[i];
          if (barWrap && barFill) {
            if (typeof a.progress === 'number') {
              barWrap.style.display = 'block';
              barFill.style.width = `${Math.round(Math.max(0, Math.min(1, a.progress)) * 100)}%`;
            } else {
              barWrap.style.display = 'none';
            }
          }
        }
      },
    }));

    return (
      <div
        className="fixed inset-0 z-10 pointer-events-none overflow-hidden"
        aria-hidden="true"
      >
        {Array.from({ length: MAX_ANCHOR_SLOTS }).map((_, idx) => (
          <button
            key={idx}
            ref={(el) => {
              slotRefs.current[idx] = el;
            }}
            type="button"
            tabIndex={-1}
            onClick={() => {
              const fid = targetIdsRef.current[idx];
              if (fid) onClickAnchorFixture(fid);
            }}
            style={{
              opacity: 0,
              pointerEvents: 'none',
              position: 'absolute',
              top: 0,
              left: 0,
              willChange: 'transform',
            }}
            className="focus-ring-light px-2.5 py-1 rounded-lg border text-[11px] font-semibold shadow-md whitespace-nowrap cursor-pointer transition-opacity duration-100"
          >
            <span
              ref={(el) => {
                labelRefs.current[idx] = el;
              }}
            />
            <span
              ref={(el) => {
                barWrapRefs.current[idx] = el;
              }}
              style={{ display: 'none' }}
              className="mt-1 h-1.5 w-24 rounded-full bg-white/25 overflow-hidden"
            >
              <span
                ref={(el) => {
                  barFillRefs.current[idx] = el;
                }}
                className="block h-full bg-[#C4963D]"
                style={{ width: '0%' }}
              />
            </span>
          </button>
        ))}
      </div>
    );
  }
);

/* -------------------------------------------------------------------------- */
/* Contextual Floor Inspector (Compact Visual Display, Storage, POS, Staff)   */
/* -------------------------------------------------------------------------- */

interface FloorContextPanelProps {
  state: StoreState;
  selectedTarget: SelectedFloorTarget;
  layout: ViewportLayout;
  onClose: () => void;
  onAssignDisplaySku: (fixtureId: string, skuId: ProductId) => void;
  onClearDisplaySlot: (fixtureId: string, skuId: ProductId) => void;
  onStartRestock: (fixtureId: string, skuId?: ProductId) => void;
  onStartCheckout: (fixtureId: string) => void;
  onAssignEmployeeTask: (employeeId: string, task: EmployeeTask) => void;
  onSwitchFloor: (floor: number) => void;
  onOpenStoreStock: () => void;
  onQuickBuySku: (skuId: ProductId) => void;
  collapsed?: boolean;
  onToggleCollapse?: () => void;
}

export const FloorContextPanel: React.FC<FloorContextPanelProps> = ({
  state,
  selectedTarget,
  layout,
  onClose,
  onAssignDisplaySku,
  onClearDisplaySlot,
  onStartRestock,
  onStartCheckout,
  onAssignEmployeeTask,
  onSwitchFloor,
  onOpenStoreStock,
  onQuickBuySku,
  collapsed,
  onToggleCollapse,
}) => {
  const [localCollapsed, setLocalCollapsed] = useState(false);
  const isCollapsed = collapsed ?? localCollapsed;
  const toggleCollapse = onToggleCollapse ?? (() => setLocalCollapsed((v) => !v));

  // Empty tile index tapped -> opens Inventory Storage assignable picker
  const [activeEmptyTileIdx, setActiveEmptyTileIdx] = useState<number | null>(null);
  // Assigned tile index tapped once -> highlighted; tapped twice -> removes product
  const [highlightedSlotIdx, setHighlightedSlotIdx] = useState<number | null>(null);

  const selectedFixture =
    selectedTarget?.kind === 'fixture'
      ? state.fixtures.find((f) => f.id === selectedTarget.id) ?? null
      : null;

  const selectedEmployee =
    selectedTarget?.kind === 'employee'
      ? state.employees.find((e) => e.id === selectedTarget.id) ?? null
      : null;

  useEffect(() => {
    setActiveEmptyTileIdx(null);
    setHighlightedSlotIdx(null);
  }, [selectedFixture?.id, selectedEmployee?.id]);

  useEffect(() => {
    if (!selectedFixture) return;
    if (
      highlightedSlotIdx !== null &&
      highlightedSlotIdx >= selectedFixture.slots.length
    ) {
      setHighlightedSlotIdx(null);
    }
  }, [selectedFixture, highlightedSlotIdx]);

  // Strictly assignable products currently owned in Backroom Storage
  const assignableStorageSkus = useMemo(() => {
    if (!selectedFixture || !FIXTURES[selectedFixture.type].isDisplay) return [];
    const assigned = new Set(selectedFixture.slots.map((s) => s.skuId));
    return PRODUCT_LIST.filter((p) => {
      if (assigned.has(p.id)) return false;
      if (!p.compatibleDisplayTypes.includes(selectedFixture.type as never)) return false;
      return getTotalAvailableStorageForSku(state, p.id) > 0;
    }).sort((a, b) => a.shortName.localeCompare(b.shortName));
  }, [selectedFixture, state]);

  if (!selectedFixture && !selectedEmployee) return null;

  const containerClasses = layout.isPortrait
    ? 'ui-anim-sheet fixed left-2.5 right-2.5 bottom-[74px] z-20 max-h-[44vh] bg-[#FDFBF6] border border-[#D8D0C2] rounded-xl shadow-xl flex flex-col overflow-hidden pointer-events-auto'
    : `ui-anim-scale fixed top-[64px] right-3 z-20 ${
        layout.isCompactHeight
          ? 'w-[276px] max-h-[calc(100vh-132px)]'
          : 'w-[300px] max-h-[calc(100vh-146px)]'
      } bg-[#FDFBF6] border border-[#D8D0C2] rounded-xl shadow-xl flex flex-col overflow-hidden pointer-events-auto`;

  /* ---- EMPLOYEE INSPECTOR ---- */
  if (selectedEmployee) {
    const empStateLabel: Record<typeof selectedEmployee.state, string> = {
      standing: 'Standing ready',
      walking_to_post: 'Walking to checkout lane',
      working: 'Ringing up shopper',
      fetching_stock: 'Fetching stock from backroom',
      delivering_stock: 'Carrying stock to display',
      shelving: 'Shelving items',
      blocked_idle: 'Blocked — needs open doorway to Storage',
    };

    const tasks: Array<{ id: EmployeeTask; label: string; desc: string }> = [
      { id: 'idle', label: 'Idle', desc: 'Stands by' },
      { id: 'cashier', label: 'Cashier', desc: 'Checkout lanes' },
      { id: 'stocker', label: 'Stocker', desc: 'Restocks displays' },
      { id: 'auto', label: 'Auto', desc: 'Cashier + restock' },
    ];

    return (
      <aside
        data-testid="floor-context-panel"
        aria-label={`Employee ${selectedEmployee.name}`}
        className={containerClasses}
      >
        <div className="flex items-center justify-between px-3.5 py-2.5 border-b border-[#E4DDD0]">
          <div className="flex items-center gap-2 min-w-0">
            <UserCheck className="w-4 h-4 text-[#183C34] shrink-0" />
            <div className="min-w-0">
              <h3 className="font-display font-bold text-sm text-[#1A1F24] truncate">
                {selectedEmployee.name}
              </h3>
              <p className="text-[11px] text-[#596066] truncate">
                {isCollapsed ? `${selectedEmployee.assignedTask} · Lv. ${selectedEmployee.level || 1}` : empStateLabel[selectedEmployee.state]}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-0.5 shrink-0">
            <button
              type="button"
              data-testid="floor-inspector-collapse"
              aria-expanded={!isCollapsed}
              aria-label={isCollapsed ? 'Expand inspector' : 'Collapse inspector'}
              onClick={toggleCollapse}
              className="min-w-[32px] min-h-[32px] rounded-lg hover:bg-[#ECE5D7] inline-flex items-center justify-center cursor-pointer"
            >
              {isCollapsed ? <ChevronDown className="w-4 h-4 text-[#596066]" /> : <ChevronUp className="w-4 h-4 text-[#596066]" />}
            </button>
            <button
              type="button"
              aria-label="Close inspector"
              onClick={onClose}
              className="min-w-[32px] min-h-[32px] rounded-lg hover:bg-[#ECE5D7] inline-flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4 text-[#596066]" />
            </button>
          </div>
        </div>

        {!isCollapsed && (
        <div className="p-3 space-y-2.5 overflow-y-auto drawer-scroll">
          {selectedEmployee.state === 'blocked_idle' && (
            <div className="p-2.5 rounded-lg bg-[#FBECEB] border border-[#E9BDB9] text-xs text-[#8C1D18] flex gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>Needs an open interior door to Storage Room.</span>
            </div>
          )}

          {selectedEmployee.carryingSkuId && selectedEmployee.carryingQty > 0 && (
            <div className="text-xs text-[#1A1F24] bg-[#ECE5D7] px-2.5 py-1.5 rounded-lg flex justify-between">
              <span className="text-[#596066]">Carrying</span>
              <span className="font-mono-num font-semibold text-[#183C34]">
                {selectedEmployee.carryingQty}× {PRODUCTS[selectedEmployee.carryingSkuId]?.shortName}
              </span>
            </div>
          )}

          {/* Level & XP Card */}
          {(() => {
            const empLvl = selectedEmployee.level || 1;
            const empXp = selectedEmployee.xp || 0;
            const levelInfo = computeEmployeeLevel(empXp);
            return (
              <div className="p-2.5 rounded-lg bg-[#F6F2EA] border border-[#E4DDD0] space-y-1.5 text-xs">
                <div className="flex justify-between items-center font-bold">
                  <span className="text-[#1A1F24]">Level {empLvl} Associate</span>
                  <span className="font-mono-num text-[#183C34]">{empXp.toLocaleString()} XP</span>
                </div>
                {levelInfo.nextXp !== null ? (
                  <>
                    <div className="h-1.5 rounded-full bg-[#E4DDD0] overflow-hidden">
                      <div
                        className="h-full bg-[#183C34] ui-gauge-fill"
                        style={{ transform: `scaleX(${Math.max(0, Math.min(1, levelInfo.progressPct / 100))})` }}
                      />
                    </div>
                    <div className="text-[10px] text-[#596066] font-mono-num text-right">
                      {levelInfo.progressPct}% to Lv. {levelInfo.level + 1}
                    </div>
                  </>
                ) : (
                  <div className="text-[10px] text-[#B45309] font-mono-num text-right font-semibold">
                    Maximum Level Reached
                  </div>
                )}
              </div>
            );
          })()}

          <div className="grid grid-cols-2 gap-1.5">
            {tasks.map((t) => {
              const active = selectedEmployee.assignedTask === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => onAssignEmployeeTask(selectedEmployee.id, t.id)}
                  className={`ui-btn min-h-[42px] px-2.5 py-1.5 rounded-lg border text-left cursor-pointer ${
                    active
                      ? 'focus-ring-light bg-[#183C34] text-[#FDFBF6] border-[#183C34]'
                      : 'bg-[#FDFBF6] text-[#1A1F24] border-[#D8D0C2] hover:bg-[#ECE5D7]'
                  }`}
                >
                  <div className="text-xs font-bold">{t.label}</div>
                  <div className={`text-[10px] ${active ? 'text-[#D6E3DE]' : 'text-[#596066]'}`}>
                    {t.desc}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
        )}
      </aside>
    );
  }

  /* ---- FIXTURE INSPECTOR ---- */
  if (!selectedFixture) return null;
  const def = FIXTURES[selectedFixture.type];
  const displayTotal = getDisplayTotalUnits(selectedFixture);
  const queuedAtLane = state.customers.filter(
    (c) =>
      c.checkoutFixtureId === selectedFixture.id &&
      (c.state === 'queuing' || c.state === 'checking_out')
  );
  const frontCustomer = queuedAtLane[0] ?? null;

  const highlightedSlot =
    highlightedSlotIdx !== null ? selectedFixture.slots[highlightedSlotIdx] ?? null : null;
  const highlightedProd = highlightedSlot ? PRODUCTS[highlightedSlot.skuId] : null;
  const highlightedBackroomAvail = highlightedSlot
    ? getTotalAvailableStorageForSku(state, highlightedSlot.skuId)
    : 0;

  const anySlotRestockable =
    def.isDisplay &&
    displayTotal < def.capacity &&
    selectedFixture.slots.some((s) => getTotalAvailableStorageForSku(state, s.skuId) > 0);

  return (
    <aside
      data-testid="floor-context-panel"
      aria-label={`${def.name} inspector`}
      className={containerClasses}
    >
      {/* Compact Sticky Header */}
      <div className={`flex items-center justify-between px-3.5 py-2.5 ${isCollapsed ? '' : 'border-b border-[#E4DDD0]'}`}>
        <div className="flex items-baseline gap-2 min-w-0">
          <h3 className="font-display font-bold text-sm text-[#1A1F24] truncate">
            {def.shortName}
          </h3>
          {def.isDisplay && (
            <span className="font-mono-num text-xs font-bold text-[#183C34] shrink-0">
              {displayTotal}/{def.capacity}
            </span>
          )}
          {def.isStorage && (
            <span className="font-mono-num text-xs font-bold text-[#183C34] shrink-0">
              {getRackUsedUnits(selectedFixture)}/{def.capacity}
            </span>
          )}
        </div>
        <div className="flex items-center gap-0.5 shrink-0">
          <button
            type="button"
            data-testid="floor-inspector-collapse"
            aria-expanded={!isCollapsed}
            aria-label={isCollapsed ? 'Expand inspector' : 'Collapse inspector'}
            onClick={toggleCollapse}
            className="min-w-[32px] min-h-[32px] rounded-lg hover:bg-[#ECE5D7] inline-flex items-center justify-center cursor-pointer"
          >
            {isCollapsed ? <ChevronDown className="w-4 h-4 text-[#596066]" /> : <ChevronUp className="w-4 h-4 text-[#596066]" />}
          </button>
          <button
            type="button"
            aria-label="Close inspector"
            onClick={onClose}
            className="min-w-[32px] min-h-[32px] rounded-lg hover:bg-[#ECE5D7] inline-flex items-center justify-center cursor-pointer shrink-0"
          >
            <X className="w-4 h-4 text-[#596066]" />
          </button>
        </div>
      </div>

      {!isCollapsed && (
      <div className="p-3 space-y-2.5 overflow-y-auto drawer-scroll">
        {/* COMPACT VISUAL DISPLAY INSPECTOR (4 SQUARE SLOT TILES WITH LIVE FILL BARS) */}
        {def.isDisplay && (
          <>
            <div className="h-1 rounded-full bg-[#E4DDD0] overflow-hidden">
              <div
                className="h-full bg-[#183C34] ui-gauge-fill"
                style={{
                  transform: `scaleX(${Math.max(0, Math.min(1, displayTotal / Math.max(1, def.capacity)))})`,
                }}
              />
            </div>

            {/* 4 Square Shelf Slot Tiles */}
            <div
              data-testid="shelf-slot-tiles"
              className="grid grid-cols-4 gap-2"
            >
              {Array.from({ length: def.maxSlots }).map((_, idx) => {
                const slot = selectedFixture.slots[idx] ?? null;
                if (slot) {
                  const prod = PRODUCTS[slot.skuId];
                  if (!prod) return null;
                  const isHighlighted = highlightedSlotIdx === idx;
                  const perSlotCap = Math.max(1, Math.ceil(def.capacity / Math.max(1, def.maxSlots)));
                  const fillRatio = Math.max(0, Math.min(1, slot.qty / perSlotCap));
                  const fillColor =
                    slot.qty === 0
                      ? '#B42318'
                      : fillRatio <= 0.35
                      ? '#C4963D'
                      : '#1E6B52';
                  return (
                    <button
                      key={`${slot.skuId}-${idx}`}
                      type="button"
                      data-testid={`shelf-tile-${idx}`}
                      aria-label={`${prod.shortName} (${slot.qty} units)${
                        isHighlighted ? ' — tap again to remove' : ''
                      }`}
                      onClick={() => {
                        if (isHighlighted) {
                          onClearDisplaySlot(selectedFixture.id, slot.skuId);
                          setHighlightedSlotIdx(null);
                        } else {
                          setHighlightedSlotIdx(idx);
                          setActiveEmptyTileIdx(null);
                        }
                      }}
                      style={{
                        backgroundColor: isHighlighted
                          ? '#FDFBF6'
                          : `${prod.secondaryHex}22`,
                      }}
                      className={`ui-card-interactive relative aspect-square rounded-lg border p-1 pb-2 flex flex-col items-center justify-between overflow-hidden cursor-pointer ${
                        isHighlighted
                          ? 'border-[#C4963D] ring-2 ring-[#C4963D]/35'
                          : 'border-[#D8D0C2] hover:border-[#183C34]/60'
                      }`}
                    >
                      {isHighlighted && (
                        <span
                          aria-hidden="true"
                          className="absolute top-0.5 right-0.5 text-[#B42318]"
                        >
                          <X className="w-3 h-3" strokeWidth={2.5} />
                        </span>
                      )}
                      <div className="flex-1 flex items-center justify-center">
                        <ProductVisualIcon
                          archetypeId={prod.packagingArchetypeId}
                          accentHex={prod.accentHex}
                          secondaryHex={prod.secondaryHex}
                          size={28}
                        />
                      </div>
                      <span
                        className={`font-mono-num text-[11px] font-bold leading-none ${
                          slot.qty === 0 ? 'text-[#B42318]' : fillRatio <= 0.35 ? 'text-[#B45309]' : 'text-[#1A1F24]'
                        }`}
                      >
                        {slot.qty}
                      </span>
                      {/* Live horizontal stock-fill micro-bar */}
                      <span
                        aria-hidden="true"
                        className="absolute left-0 right-0 bottom-0 h-[3px] bg-[#E4DDD0]/80"
                      >
                        <span
                          className="block h-full origin-left transition-transform duration-200"
                          style={{
                            transform: `scaleX(${fillRatio})`,
                            backgroundColor: fillColor,
                          }}
                        />
                      </span>
                    </button>
                  );
                }

                const isTarget = activeEmptyTileIdx === idx;
                return (
                  <button
                    key={`empty-${idx}`}
                    type="button"
                    data-testid={`shelf-tile-empty-${idx}`}
                    aria-label={`Assign product to slot ${idx + 1}`}
                    onClick={() => {
                      setHighlightedSlotIdx(null);
                      setActiveEmptyTileIdx(isTarget ? null : idx);
                    }}
                    className={`ui-btn aspect-square rounded-lg border border-dashed flex items-center justify-center cursor-pointer ${
                      isTarget
                        ? 'border-[#C4963D] bg-[#C4963D]/10 text-[#183C34]'
                        : 'border-[#CBC2B2] bg-[#F6F2EA]/70 hover:border-[#183C34]/60 text-[#6F6A61]'
                    }`}
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                );
              })}
            </div>

            {/* 1st-Tap Highlighted Slot Strip (Name, Restock, Tap-again cue) */}
            {highlightedSlot && highlightedProd && (
              <div
                data-testid="shelf-slot-selected-bar"
                className="ui-anim-scale p-2.5 rounded-lg bg-[#F6F2EA] border border-[#D8D0C2] flex flex-col gap-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-[#1A1F24] truncate">
                      {highlightedProd.shortName}
                    </div>
                    <div className="font-mono-num text-[10px] text-[#596066]">
                      {formatMoney(
                        state.pricesBySkuCents[highlightedSlot.skuId] ??
                          highlightedProd.defaultRetailPriceCents
                      )}{' '}
                      · Rack {highlightedBackroomAvail} · Tap tile again to remove
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={
                      highlightedBackroomAvail <= 0 ||
                      displayTotal >= def.capacity ||
                      Boolean(state.player.activeTask)
                    }
                    onClick={() => onStartRestock(selectedFixture.id, highlightedSlot.skuId)}
                    className="ui-btn focus-ring-light min-h-[34px] px-2.5 rounded-lg bg-[#183C34] hover:bg-[#122E28] disabled:opacity-40 text-[#FDFBF6] text-xs font-semibold inline-flex items-center gap-1 cursor-pointer shrink-0 whitespace-nowrap"
                  >
                    <PackagePlus className="w-3.5 h-3.5" />
                    Restock
                  </button>
                </div>
                {highlightedBackroomAvail <= 0 && (
                  <button
                    type="button"
                    onClick={() => onQuickBuySku(highlightedSlot.skuId)}
                    className="ui-btn min-h-[34px] w-full rounded-lg bg-[#B45309] hover:bg-[#92400E] text-[#FDFBF6] text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Truck className="w-3.5 h-3.5" />
                    Quick Buy 1 Case ({highlightedProd.caseSize}u · {formatMoney(highlightedProd.caseSize * highlightedProd.wholesaleCostCents)})
                  </button>
                )}
              </div>
            )}

            {/* Quick Restock when no specific tile is active */}
            {activeEmptyTileIdx === null && highlightedSlotIdx === null && selectedFixture.slots.length > 0 && (
              <button
                type="button"
                disabled={!anySlotRestockable || Boolean(state.player.activeTask)}
                onClick={() => onStartRestock(selectedFixture.id)}
                className="ui-btn focus-ring-light w-full min-h-[38px] px-3 rounded-lg bg-[#183C34] hover:bg-[#122E28] disabled:opacity-40 text-[#FDFBF6] text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <PackagePlus className="w-3.5 h-3.5" />
                Restock Shelf
              </button>
            )}

            {/* Inventory Storage Picker (Opened by tapping an empty square tile) */}
            {activeEmptyTileIdx !== null && (
              <div
                data-testid="shelf-storage-picker"
                className="ui-anim-scale p-2.5 rounded-lg bg-[#F6F2EA] border border-[#D8D0C2] space-y-2"
              >
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold text-[#1A1F24]">
                    Storage Inventory
                  </span>
                  <button
                    type="button"
                    onClick={() => setActiveEmptyTileIdx(null)}
                    className="text-[11px] font-semibold text-[#596066] hover:text-[#1A1F24] cursor-pointer"
                  >
                    Close
                  </button>
                </div>

                {assignableStorageSkus.length === 0 ? (
                  <div className="py-2 text-center space-y-2">
                    <div className="text-[11px] text-[#596066]">
                      No assignable products in Storage.
                    </div>
                    <button
                      type="button"
                      onClick={onOpenStoreStock}
                      className="min-h-[34px] px-3 rounded-lg bg-[#183C34] hover:bg-[#122E28] text-[#FDFBF6] text-xs font-semibold cursor-pointer"
                    >
                      Order Wholesale
                    </button>
                  </div>
                ) : (
                  <div className="grid grid-cols-3 gap-1.5 max-h-44 overflow-y-auto drawer-scroll">
                    {assignableStorageSkus.map((p) => {
                      const avail = getTotalAvailableStorageForSku(state, p.id);
                      const spotCount = getAssignedSpotCountForSku(state, p.id);
                      return (
                        <button
                          key={p.id}
                          type="button"
                          data-testid={`assign-storage-${p.id}`}
                          onClick={() => {
                            onAssignDisplaySku(selectedFixture.id, p.id);
                            setActiveEmptyTileIdx(null);
                          }}
                          style={{ backgroundColor: `${p.secondaryHex}20` }}
                          className="ui-card-interactive p-1.5 rounded-lg border border-[#E4DDD0] hover:border-[#183C34] flex flex-col items-center gap-1 text-center cursor-pointer"
                        >
                          <ProductVisualIcon
                            archetypeId={p.packagingArchetypeId}
                            accentHex={p.accentHex}
                            secondaryHex={p.secondaryHex}
                            size={28}
                          />
                          <div className="w-full text-[10px] font-bold text-[#1A1F24] truncate leading-tight">
                            {p.shortName}
                          </div>
                          <ShelvingCompatibilityBadge product={p} size="sm" showLabel={false} />
                          <div className="font-mono-num text-[9px] text-[#596066] leading-none">
                            {spotCount > 0 ? `${spotCount} set` : 'New'} · {avail} u
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </>
        )}

        {/* STORAGE RACK */}
        {def.isStorage && (
          <>
            <div className="grid grid-cols-3 text-center font-mono-num border-y border-[#E4DDD0] py-2 divide-x divide-[#E4DDD0]">
              <div className="px-1.5">
                <div className="text-[10px] font-sans text-[#596066]">Used</div>
                <div className="text-sm font-bold text-[#1A1F24]">
                  {getRackUsedUnits(selectedFixture)}
                </div>
              </div>
              <div className="px-1.5">
                <div className="text-[10px] font-sans text-[#596066]">In Transit</div>
                <div className="text-sm font-bold text-[#B45309]">
                  {selectedFixture.reservedIncomingUnits}
                </div>
              </div>
              <div className="px-1.5">
                <div className="text-[10px] font-sans text-[#596066]">Free / 80</div>
                <div className="text-sm font-bold text-[#1E6B52]">
                  {getRackFreeCapacity(selectedFixture)}
                </div>
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold text-[#596066] flex items-center gap-1.5">
                <Boxes className="w-3.5 h-3.5" />
                Stored Stock · {def.storageRackClass}
              </div>
              {Object.keys(selectedFixture.storageBins).length === 0 ? (
                <div className="p-3 rounded-lg bg-[#ECE5D7]/60 text-xs text-[#596066]">
                  Rack is empty. Order stock in Store → Stock.
                </div>
              ) : (
                <div className="divide-y divide-[#E4DDD0] rounded-lg bg-[#F6F2EA] border border-[#E4DDD0] px-2.5">
                  {Object.entries(selectedFixture.storageBins).map(([skuId, qty]) => {
                    const avail = getRackAvailableSkuUnits(selectedFixture, skuId);
                    const reservedOut = qty - avail;
                    return (
                      <div key={skuId} className="py-2 flex items-center justify-between gap-2 text-xs">
                        <span className="font-medium text-[#1A1F24] truncate">
                          {PRODUCTS[skuId]?.name ?? skuId}
                        </span>
                        <span className="font-mono-num font-semibold text-[#183C34] shrink-0">
                          {qty}
                          {reservedOut > 0 ? ` (${reservedOut} out)` : ''}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </>
        )}

        {/* CHECKOUT LANE & SELF-CHECKOUT KIOSK */}
        {def.isCheckout && (
          <>
            <div className="flex items-center justify-between text-xs bg-[#F6F2EA] border border-[#E4DDD0] rounded-lg px-3 py-2">
              <span className="text-[#596066] flex items-center gap-1.5">
                <ShoppingCart className="w-3.5 h-3.5 text-[#183C34]" />
                Queue
              </span>
              <span className="font-mono-num font-bold text-[#1A1F24]">
                {queuedAtLane.length} shopper{queuedAtLane.length === 1 ? '' : 's'}
              </span>
            </div>

            {def.isSelfCheckout ? (
              <div className="p-3 rounded-lg bg-[#ECE5D7]/60 text-xs text-[#1A1F24] space-y-1">
                <div className="font-bold text-[#183C34]">Autonomous Self-Scan</div>
                <div className="text-[#596066]">
                  {frontCustomer
                    ? 'A shopper is scanning their basket automatically.'
                    : 'Shoppers scan and pay here without a cashier.'}
                </div>
              </div>
            ) : frontCustomer ? (
              <div className="p-2.5 rounded-lg bg-[#F6F2EA] border border-[#E4DDD0] space-y-2">
                <div className="text-xs font-bold text-[#1A1F24]">
                  Next Basket ({frontCustomer.basket.reduce((s, b) => s + b.qty, 0)} items)
                </div>
                <div className="space-y-1 text-xs">
                  {frontCustomer.basket.map((b, idx) => (
                    <div key={`${b.skuId}-${idx}`} className="flex justify-between">
                      <span className="text-[#596066] truncate">
                        {b.qty}× {PRODUCTS[b.skuId]?.shortName ?? b.skuId}
                      </span>
                      <span className="font-mono-num font-medium text-[#1A1F24]">
                        {formatMoney(b.unitPriceCents * b.qty)}
                      </span>
                    </div>
                  ))}
                </div>
                <button
                  type="button"
                  disabled={Boolean(state.player.activeTask) || frontCustomer.state === 'checking_out'}
                  onClick={() => onStartCheckout(selectedFixture.id)}
                  className="ui-btn focus-ring-light w-full min-h-[40px] rounded-lg bg-[#B45309] hover:bg-[#92400E] disabled:opacity-45 text-[#FDFBF6] text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  {frontCustomer.state === 'checking_out' ? 'Ringing Up...' : 'Ring Up Shopper'}
                </button>
              </div>
            ) : (
              <div className="p-3 rounded-lg bg-[#ECE5D7]/60 text-xs text-[#596066]">
                No shoppers waiting at this lane right now.
              </div>
            )}
          </>
        )}

        {/* STAIRCASE MULTI-FLOOR TRAVERSAL */}
        {def.isStairs && (() => {
          const baseFloor = selectedFixture.floor ?? 0;
          const upperFloor = baseFloor + 1;
          const playerFloor = state.player.floor ?? 0;
          const canGoUp = upperFloor < (state.topology.unlockedFloors ?? 1) && playerFloor !== upperFloor;
          const canGoDown = playerFloor !== baseFloor;
          return (
            <div className="space-y-2">
              <div className="p-2.5 rounded-lg bg-[#F6F2EA] border border-[#E4DDD0] text-xs text-[#596066]">
                Connects <span className="font-bold text-[#1A1F24]">{baseFloor + 1}F</span> and{' '}
                <span className="font-bold text-[#1A1F24]">{upperFloor + 1}F</span>.
              </div>
              {canGoUp && (
                <button
                  type="button"
                  data-testid="stairs-go-up"
                  onClick={() => onSwitchFloor(upperFloor)}
                  className="ui-btn focus-ring-light w-full min-h-[40px] rounded-lg bg-[#183C34] hover:bg-[#122E28] text-[#FDFBF6] text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <ArrowUp className="w-4 h-4" />
                  Go Up to {upperFloor + 1}F
                </button>
              )}
              {canGoDown && (
                <button
                  type="button"
                  data-testid="stairs-go-down"
                  onClick={() => onSwitchFloor(baseFloor)}
                  className="ui-btn focus-ring-light w-full min-h-[40px] rounded-lg bg-[#183C34] hover:bg-[#122E28] text-[#FDFBF6] text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <ArrowDown className="w-4 h-4" />
                  Go Down to {baseFloor + 1}F
                </button>
              )}
            </div>
          );
        })()}

        {/* DECOR PLANT */}
        {selectedFixture.type === 'plant' && (
          <div className="p-3 rounded-lg bg-[#ECE5D7]/60 text-xs text-[#596066]">
            Decorative planter. Reposition or sell in Build Mode.
          </div>
        )}
      </div>
      )}
    </aside>
  );
};
