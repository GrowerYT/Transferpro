import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  DoorOpen,
  Eye,
  Grid,
  Hand,
  Hammer,
  Minus,
  Package,
  Plus,
  RotateCw,
  ShoppingBag,
  Trash2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  DOOR_COST_CENTS,
  FIXTURE_LIST,
  FIXTURES,
  WALL_COST_CENTS,
} from '../game/catalog';
import {
  canPlaceFixture,
  computeBuildCartTotalCents,
  computeFoundationDelta,
  detectRooms,
  getFixtureDimensions,
  validateEdgeEdit,
  type BuildCart,
  type EdgeSpec,
  type FoundationEdgeChange,
} from '../game/simulation';
import { edgeKey, getHorizontalEdge, getVerticalEdge } from '../game/rooms';
import { formatMoney } from '../game/rng';
import type {
  EdgeType,
  FixtureType,
  PlacedFixture,
  RoomInfo,
  RoomZone,
  RotationQuarter,
  StoreState,
} from '../game/types';
import type { ViewportLayout } from '../hooks/useViewportLayout';

type BuildToolTab = 'shop' | 'place' | 'walls' | 'rooms';
type WallBrush = 'wall' | 'door' | 'open';
type ShopFilter = 'all' | 'foundations' | 'retail' | 'storage';

interface BuildModeViewProps {
  state: StoreState;
  layout: ViewportLayout;
  onCheckoutBuildCart: (cart: BuildCart) => boolean;
  onPlaceFromInventory: (
    type: FixtureType,
    gridX: number,
    gridZ: number,
    rotation: RotationQuarter
  ) => boolean;
  onRotateFixture: (fixtureId: string) => boolean;
  onMoveFixtureToInventory: (fixtureId: string) => void;
  onSellFixture: (fixtureId: string) => void;
  onApplyFoundationChanges: (changes: FoundationEdgeChange[]) => boolean;
  onSetRoomZone: (room: RoomInfo, zone: RoomZone) => void;
}

const TILE_PX = 48;
const RULER_PAD = 30;

function fixtureShortTag(type: FixtureType): string {
  switch (type) {
    case 'shelf':
      return 'SHELF';
    case 'cooler':
      return 'COOL';
    case 'bakery_case':
      return 'BAKE';
    case 'freezer':
      return 'FRZ';
    case 'secure_cabinet':
      return 'LOCK';
    case 'checkout':
      return 'POS';
    case 'storage':
      return 'AMB';
    case 'chilled_storage':
      return 'CHIL';
    case 'frozen_storage':
      return 'FRZR';
    case 'plant':
      return 'DECOR';
  }
}

function fixtureFillColor(type: FixtureType): { fill: string; stroke: string; text: string } {
  const def = FIXTURES[type];
  if (def.isCheckout) return { fill: '#fef3c7', stroke: '#b45309', text: '#78350f' };
  if (def.isStorage) {
    if (type === 'chilled_storage') return { fill: '#e0f2fe', stroke: '#0284c7', text: '#0c4a6e' };
    if (type === 'frozen_storage') return { fill: '#dbeafe', stroke: '#1d4ed8', text: '#1e3a8a' };
    return { fill: '#f1f5f9', stroke: '#475569', text: '#1e293b' };
  }
  if (type === 'plant') return { fill: '#dcfce7', stroke: '#15803d', text: '#14532d' };
  if (type === 'freezer' || type === 'cooler') {
    return { fill: '#ecfeff', stroke: '#0e7490', text: '#164e63' };
  }
  if (type === 'secure_cabinet') return { fill: '#fef9c3', stroke: '#a16207', text: '#713f12' };
  return { fill: '#ffffff', stroke: '#183a34', text: '#183a34' };
}

export const BuildModeView: React.FC<BuildModeViewProps> = ({
  state,
  layout,
  onCheckoutBuildCart,
  onPlaceFromInventory,
  onRotateFixture,
  onMoveFixtureToInventory,
  onSellFixture,
  onApplyFoundationChanges,
  onSetRoomZone,
}) => {
  const [toolTab, setToolTab] = useState<BuildToolTab>('place');
  const [shopFilter, setShopFilter] = useState<ShopFilter>('all');
  const [showZones, setShowZones] = useState(true);
  const [panMode, setPanMode] = useState(false);
  const [zoom, setZoom] = useState(1.0);
  const [fitZoom, setFitZoom] = useState(1.0);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [paletteExpanded, setPaletteExpanded] = useState(true);

  // Build Shop cart
  const [cart, setCart] = useState<BuildCart>({ fixtures: {}, walls: 0, doors: 0 });

  // Place tool state (stagedCell prevents accidental instant placement on first tap)
  const [selectedPlaceType, setSelectedPlaceType] = useState<FixtureType | null>(null);
  const [rotation, setRotation] = useState<RotationQuarter>(0);
  const [stagedCell, setStagedCell] = useState<{ x: number; z: number } | null>(null);
  const [hoverCell, setHoverCell] = useState<{ x: number; z: number } | null>(null);
  const [selectedFixtureId, setSelectedFixtureId] = useState<string | null>(null);

  // Walls/Doors draft state
  const [wallBrush, setWallBrush] = useState<WallBrush>('wall');
  const [edgeDraft, setEdgeDraft] = useState<Record<string, FoundationEdgeChange>>({});

  // Rooms tool state
  const [selectedRoomId, setSelectedRoomId] = useState<string | null>(null);

  // Drafting viewport ResizeObserver & pan/zoom refs
  const canvasViewportRef = useRef<HTMLDivElement | null>(null);
  const userZoomedRef = useRef(false);
  const lastGridSigRef = useRef('');

  // Smooth unified pointer drag-to-pan state
  const dragRef = useRef<{
    pointerId: number | null;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
    dragged: boolean;
  }>({
    pointerId: null,
    startX: 0,
    startY: 0,
    origX: 0,
    origY: 0,
    dragged: false,
  });
  const suppressClickUntilRef = useRef<number>(0);

  const boardW = state.gridWidth * TILE_PX;
  const boardH = state.gridDepth * TILE_PX;
  const svgW = boardW + RULER_PAD * 2;
  const svgH = boardH + RULER_PAD * 2;

  const clampPan = (nx: number, ny: number, z: number) => {
    const maxX = Math.max(240, Math.round(svgW * z * 0.72));
    const maxY = Math.max(220, Math.round(svgH * z * 0.72));
    return {
      x: Math.max(-maxX, Math.min(maxX, nx)),
      y: Math.max(-maxY, Math.min(maxY, ny)),
    };
  };

  // Auto-fit blueprint scale to central drafting viewport across desktop & mobile
  useEffect(() => {
    if (toolTab === 'shop') return;
    const el = canvasViewportRef.current;
    if (!el) return;

    const gridSig = `${state.gridWidth}x${state.gridDepth}`;
    if (lastGridSigRef.current !== gridSig) {
      lastGridSigRef.current = gridSig;
      userZoomedRef.current = false;
    }

    const computeFit = (w: number, h: number) => {
      if (w <= 0 || h <= 0) return;
      const pad = w < 520 ? 28 : 68;
      const topReserve = w < 520 ? 54 : 58;
      const usableW = Math.max(160, w - pad);
      const usableH = Math.max(160, h - pad - topReserve);
      const raw = Math.min(usableW / svgW, usableH / svgH);
      const snapped = Math.max(0.45, Math.min(2.2, Math.floor(raw * 20) / 20));
      setFitZoom(snapped);
      if (!userZoomedRef.current) {
        setZoom(snapped);
        setPan({ x: 0, y: 0 });
      }
    };

    computeFit(el.clientWidth, el.clientHeight);
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      computeFit(entry.contentRect.width, entry.contentRect.height);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [toolTab, svgW, svgH, state.gridWidth, state.gridDepth]);

  // Keyboard 'R' shortcut to rotate staged or selected utility
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.code === 'KeyR' && toolTab === 'place') {
        if (selectedPlaceType) {
          setRotation((r) => ((r + 1) % 4) as RotationQuarter);
        } else if (selectedFixtureId) {
          onRotateFixture(selectedFixtureId);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [toolTab, selectedPlaceType, selectedFixtureId, onRotateFixture]);

  const rooms = useMemo(
    () => detectRooms(state.topology, state.fixtures),
    [state.topology, state.fixtures]
  );

  const selectedRoom = useMemo(
    () => rooms.find((r) => r.id === selectedRoomId) ?? rooms[0] ?? null,
    [rooms, selectedRoomId]
  );

  const selectedInstalledFixture = useMemo(
    () => state.fixtures.find((f) => f.id === selectedFixtureId) ?? null,
    [state.fixtures, selectedFixtureId]
  );

  const draftChanges = useMemo(() => Object.values(edgeDraft), [edgeDraft]);
  const foundationDelta = useMemo(
    () => computeFoundationDelta(state, draftChanges),
    [state, draftChanges]
  );

  const cartTotalCents = useMemo(() => computeBuildCartTotalCents(cart), [cart]);
  const cartItemCount = useMemo(() => {
    let n = (cart.walls || 0) + (cart.doors || 0);
    for (const q of Object.values(cart.fixtures)) n += q || 0;
    return n;
  }, [cart]);
  const checkoutCount = state.fixtures.filter((f) => f.type === 'checkout').length;

  const activePreviewCell = stagedCell ?? hoverCell;
  const previewValidation = useMemo(() => {
    if (toolTab !== 'place' || !selectedPlaceType || !activePreviewCell) return null;
    return canPlaceFixture(state, selectedPlaceType, activePreviewCell.x, activePreviewCell.z, rotation);
  }, [toolTab, selectedPlaceType, activePreviewCell, state, rotation]);

  const stagedValidation = useMemo(() => {
    if (toolTab !== 'place' || !selectedPlaceType || !stagedCell) return null;
    return canPlaceFixture(state, selectedPlaceType, stagedCell.x, stagedCell.z, rotation);
  }, [toolTab, selectedPlaceType, stagedCell, state, rotation]);

  const adjustCartFixture = (type: FixtureType, delta: number) => {
    setCart((prev) => {
      const next = Math.max(0, (prev.fixtures[type] ?? 0) + delta);
      return { ...prev, fixtures: { ...prev.fixtures, [type]: next } };
    });
  };

  const adjustCartFoundation = (kind: 'walls' | 'doors', delta: number) => {
    setCart((prev) => ({
      ...prev,
      [kind]: Math.max(0, prev[kind] + delta),
    }));
  };

  const handleCheckoutCart = () => {
    const ok = onCheckoutBuildCart(cart);
    if (ok) {
      setCart({ fixtures: {}, walls: 0, doors: 0 });
    }
  };

  const handleConfirmStagedPlacement = () => {
    if (!selectedPlaceType || !stagedCell) return;
    const ok = onPlaceFromInventory(selectedPlaceType, stagedCell.x, stagedCell.z, rotation);
    if (ok) {
      const remaining = (state.buildInventory.fixtures[selectedPlaceType] ?? 1) - 1;
      setStagedCell(null);
      if (remaining <= 0) setSelectedPlaceType(null);
    }
  };

  const toggleDraftEdge = (edge: EdgeSpec) => {
    if (performance.now() < suppressClickUntilRef.current) return;
    const key = `${edge.orientation}:${edgeKey(edge.x, edge.z)}`;
    const baseType =
      edge.orientation === 'h'
        ? getHorizontalEdge(state.topology, edge.x, edge.z)
        : getVerticalEdge(state.topology, edge.x, edge.z);

    if (baseType === 'exterior_wall' || baseType === 'entrance_door') return;

    const valid = validateEdgeEdit(state.topology, state.fixtures, edge, wallBrush);
    if (!valid.valid) return;

    setEdgeDraft((prev) => {
      const next = { ...prev };
      if (baseType === wallBrush) {
        delete next[key];
      } else if (next[key]?.nextType === wallBrush) {
        delete next[key];
      } else {
        next[key] = { edge, nextType: wallBrush };
      }
      return next;
    });
  };

  const handleConfirmDraft = () => {
    if (draftChanges.length === 0) return;
    const ok = onApplyFoundationChanges(draftChanges);
    if (ok) setEdgeDraft({});
  };

  const handleCellClick = (x: number, z: number) => {
    if (panMode || performance.now() < suppressClickUntilRef.current) return;
    if (toolTab === 'rooms') {
      const found = rooms.find((r) => r.cells.some((c) => c.x === x && c.z === z));
      if (found) setSelectedRoomId(found.id);
      return;
    }
    if (toolTab === 'place') {
      if (selectedPlaceType) {
        // Highlight & stage plan location instead of instantaneous placement
        setStagedCell({ x, z });
        return;
      }
      const hit = state.fixtures.find((f) => {
        const { w, d } = getFixtureDimensions(f.type, f.rotation);
        return x >= f.gridX && x < f.gridX + w && z >= f.gridZ && z < f.gridZ + d;
      });
      setSelectedFixtureId(hit ? hit.id : null);
    }
  };

  const renderEdgeLine = (
    orientation: 'h' | 'v',
    x: number,
    z: number,
    baseType: EdgeType
  ) => {
    const key = `${orientation}:${edgeKey(x, z)}`;
    const draft = edgeDraft[key];
    const effectiveType: EdgeType = draft ? draft.nextType : baseType;
    const x1 = RULER_PAD + x * TILE_PX;
    const y1 = RULER_PAD + z * TILE_PX;
    const x2 = orientation === 'h' ? x1 + TILE_PX : x1;
    const y2 = orientation === 'v' ? y1 + TILE_PX : y1;

    const isExterior = baseType === 'exterior_wall' || baseType === 'entrance_door';
    const isDrafted = Boolean(draft);

    return (
      <g key={key}>
        {effectiveType === 'exterior_wall' && (
          <line
            x1={x1}
            y1={y1}
            x2={x2}
            y2={y2}
            stroke="#1e293b"
            strokeWidth={4.5}
            strokeLinecap="square"
          />
        )}
        {effectiveType === 'entrance_door' && (
          <>
            <line
              x1={x1}
              y1={y1}
              x2={x2}
              y2={y2}
              stroke="#183a34"
              strokeWidth={4}
              strokeDasharray="6 4"
            />
            <path
              d={`M ${x1} ${y1} A ${TILE_PX * 0.72} ${TILE_PX * 0.72} 0 0 0 ${x1 + TILE_PX * 0.72} ${y1 - TILE_PX * 0.72}`}
              fill="none"
              stroke="#183a34"
              strokeWidth={1.4}
              strokeDasharray="3 3"
            />
          </>
        )}
        {effectiveType === 'wall' && (
          <line
            x1={x1}
            y1={y1}
            x2={x2}
            y2={y2}
            stroke={isDrafted ? '#0284c7' : '#334155'}
            strokeWidth={3.5}
            strokeLinecap="square"
          />
        )}
        {effectiveType === 'door' && (
          <>
            <line
              x1={x1}
              y1={y1}
              x2={x2}
              y2={y2}
              stroke={isDrafted ? '#0284c7' : '#b45309'}
              strokeWidth={3}
              strokeDasharray="5 3"
            />
            {orientation === 'h' ? (
              <path
                d={`M ${x1 + 4} ${y1} A ${TILE_PX * 0.7} ${TILE_PX * 0.7} 0 0 1 ${x1 + TILE_PX * 0.75} ${y1 + TILE_PX * 0.7}`}
                fill="none"
                stroke={isDrafted ? '#0284c7' : '#b45309'}
                strokeWidth={1.3}
                strokeDasharray="3 2"
              />
            ) : (
              <path
                d={`M ${x1} ${y1 + 4} A ${TILE_PX * 0.7} ${TILE_PX * 0.7} 0 0 1 ${x1 + TILE_PX * 0.7} ${y1 + TILE_PX * 0.75}`}
                fill="none"
                stroke={isDrafted ? '#0284c7' : '#b45309'}
                strokeWidth={1.3}
                strokeDasharray="3 2"
              />
            )}
          </>
        )}
        {isDrafted && effectiveType === 'open' && (
          <line
            x1={x1}
            y1={y1}
            x2={x2}
            y2={y2}
            stroke="#dc2626"
            strokeWidth={2.5}
            strokeDasharray="4 4"
          />
        )}

        {toolTab === 'walls' && !isExterior && !panMode && (
          <line
            x1={x1}
            y1={y1}
            x2={x2}
            y2={y2}
            stroke="transparent"
            strokeWidth={18}
            className="cursor-pointer hover:stroke-[#0284c7]/35"
            onClick={(e) => {
              e.stopPropagation();
              toggleDraftEdge({ orientation, x, z });
            }}
          />
        )}
      </g>
    );
  };

  const renderFixtureFrontArrow = (f: {
    type: FixtureType;
    gridX: number;
    gridZ: number;
    rotation: RotationQuarter;
  }) => {
    const { w, d } = getFixtureDimensions(f.type, f.rotation);
    const cx = RULER_PAD + (f.gridX + w / 2) * TILE_PX;
    const cy = RULER_PAD + (f.gridZ + d / 2) * TILE_PX;
    // Matches getFixtureFrontTiles:
    // rot 0 => South (+Z), rot 1 => West (-X), rot 2 => North (-Z), rot 3 => East (+X)
    const angle =
      f.rotation === 0 ? 90 : f.rotation === 1 ? 180 : f.rotation === 2 ? -90 : 0;
    const offset = Math.min(w, d) * TILE_PX * 0.34;
    const ax = cx + Math.cos((angle * Math.PI) / 180) * offset;
    const ay = cy + Math.sin((angle * Math.PI) / 180) * offset;
    return (
      <g transform={`translate(${ax}, ${ay}) rotate(${angle})`} pointerEvents="none">
        <polygon points="5,0 -3,-3.5 -3,3.5" fill="#183a34" />
      </g>
    );
  };

  const ownedFixtureEntries = FIXTURE_LIST.map((def) => ({
    def,
    qty: state.buildInventory.fixtures[def.type] ?? 0,
  }));

  const tabButtons: Array<{ id: BuildToolTab; label: string; icon: React.ReactNode }> = [
    { id: 'shop', label: 'Shop', icon: <ShoppingBag className="w-3.5 h-3.5" /> },
    { id: 'place', label: 'Place', icon: <Package className="w-3.5 h-3.5" /> },
    { id: 'walls', label: 'Walls', icon: <Hammer className="w-3.5 h-3.5" /> },
    { id: 'rooms', label: 'Rooms', icon: <Grid className="w-3.5 h-3.5" /> },
  ];

  const topOffset = layout.isCompactHeight ? 'top-[52px]' : 'top-[58px]';
  const bottomOffset = layout.isPortrait ? 'bottom-[64px]' : 'bottom-0';

  const foundationsList = [
    {
      key: 'walls' as const,
      name: 'Interior Wall Segment',
      cost: WALL_COST_CENTS,
      owned: state.buildInventory.walls,
      dims: '1 edge',
      zone: 'Any Interior',
    },
    {
      key: 'doors' as const,
      name: 'Interior Door',
      cost: DOOR_COST_CENTS,
      owned: state.buildInventory.doors,
      dims: '1 edge',
      zone: 'Connects Rooms',
    },
  ];

  const retailFixtures = FIXTURE_LIST.filter((d) => d.requiredZone !== 'storage');
  const storageFixtures = FIXTURE_LIST.filter((d) => d.requiredZone === 'storage');

  /* ---- SHARED SIDE-PANEL CONTENT FOR PLACE / WALLS / ROOMS ---- */
  const renderBlueprintToolContent = () => (
    <div className="flex-1 overflow-y-auto drawer-scroll p-3 space-y-3">
      {checkoutCount === 0 && (
        <div className="p-2.5 rounded-xl bg-[#fef3c7] border border-[#f59e0b]/50 text-xs text-[#92400e] flex gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>No Checkout Lane placed — shoppers need one to pay.</span>
        </div>
      )}

      {/* PLACE TAB */}
      {toolTab === 'place' && (
        <>
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[#334155] truncate">
              {selectedPlaceType
                ? `Placing: ${FIXTURES[selectedPlaceType].shortName}`
                : 'Pick item below or tap floorplan'}
            </span>
            {selectedPlaceType && (
              <button
                type="button"
                onClick={() => setRotation(((rotation + 1) % 4) as RotationQuarter)}
                className="ui-btn focus-ring-light min-h-[36px] px-2.5 rounded-lg bg-[#e2e8f0] hover:bg-[#cbd5e1] text-[#1e293b] text-xs font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
              >
                <RotateCw className="w-3.5 h-3.5" />
                Rotate ({rotation * 90}°)
              </button>
            )}
          </div>

          {/* Staged Pre-Placement Plan Card */}
          {selectedPlaceType && stagedCell && (
            <div
              data-testid="staged-placement-card"
              className={`ui-anim-scale p-3 rounded-xl bg-white border-2 space-y-2 ${
                stagedValidation?.valid ? 'border-[#15803d]' : 'border-[#b91c1c]'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-xs font-bold text-[#1e293b] truncate">
                    {FIXTURES[selectedPlaceType].name}
                  </div>
                  <div className="text-[11px] font-mono-num text-[#64748b]">
                    Tile ({stagedCell.x}, {stagedCell.z}) · {rotation * 90}°
                  </div>
                </div>
                <button
                  type="button"
                  aria-label="Cancel staged placement"
                  onClick={() => setStagedCell(null)}
                  className="ui-btn focus-ring-light p-1 rounded-md text-[#64748b] hover:bg-[#f1f5f9] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              {stagedValidation && (
                <div
                  className={`text-[11px] font-semibold inline-flex items-center gap-1.5 ${
                    stagedValidation.valid ? 'text-[#15803d]' : 'text-[#b91c1c]'
                  }`}
                >
                  {stagedValidation.valid ? (
                    <>
                      <Check className="w-3.5 h-3.5 shrink-0" />
                      <span>Valid footprint — ready to install</span>
                    </>
                  ) : (
                    <>
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                      <span>{stagedValidation.reason}</span>
                    </>
                  )}
                </div>
              )}
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => setRotation(((rotation + 1) % 4) as RotationQuarter)}
                  className="ui-btn focus-ring-light min-h-[40px] rounded-lg bg-[#f1f5f9] hover:bg-[#e2e8f0] text-[#1e293b] text-xs font-semibold inline-flex items-center justify-center gap-1 cursor-pointer"
                >
                  <RotateCw className="w-3.5 h-3.5" />
                  Rotate
                </button>
                <button
                  type="button"
                  disabled={!stagedValidation?.valid}
                  onClick={handleConfirmStagedPlacement}
                  className="ui-btn focus-ring-light min-h-[40px] rounded-lg bg-[#183a34] hover:bg-[#132f2a] disabled:opacity-45 text-white text-xs font-semibold inline-flex items-center justify-center gap-1 cursor-pointer"
                >
                  <Check className="w-3.5 h-3.5" />
                  Place Here
                </button>
              </div>
            </div>
          )}

          {/* Selected Installed Fixture Inspector (Rotate / Move / Sell) */}
          {selectedInstalledFixture && !selectedPlaceType && (
            <div className="ui-anim-scale p-3 rounded-xl bg-white border-2 border-[#183a34] space-y-2">
              <div className="flex items-center justify-between">
                <div>
                  <div className="text-xs font-bold text-[#1e293b]">
                    {FIXTURES[selectedInstalledFixture.type].name}
                  </div>
                  <div className="text-[11px] text-[#64748b] font-mono-num">
                    Tile ({selectedInstalledFixture.gridX}, {selectedInstalledFixture.gridZ}) ·{' '}
                    {selectedInstalledFixture.rotation * 90}°
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedFixtureId(null)}
                  className="p-1 text-[#64748b] cursor-pointer"
                  aria-label="Deselect fixture"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                <button
                  type="button"
                  data-testid="rotate-installed-btn"
                  onClick={() => onRotateFixture(selectedInstalledFixture.id)}
                  className="ui-btn min-h-[40px] rounded-lg bg-[#f1f5f9] hover:bg-[#e2e8f0] text-[#1e293b] text-xs font-semibold inline-flex items-center justify-center gap-1 cursor-pointer"
                >
                  <RotateCw className="w-3.5 h-3.5" />
                  Rotate
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onMoveFixtureToInventory(selectedInstalledFixture.id);
                    setSelectedFixtureId(null);
                  }}
                  className="ui-btn focus-ring-light min-h-[40px] rounded-lg bg-[#183a34] hover:bg-[#132f2a] text-white text-xs font-semibold cursor-pointer"
                >
                  Move ($0)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onSellFixture(selectedInstalledFixture.id);
                    setSelectedFixtureId(null);
                  }}
                  className="ui-btn min-h-[40px] rounded-lg border border-[#fecaca] bg-[#fef2f2] hover:bg-[#fee2e2] text-[#b91c1c] text-xs font-semibold cursor-pointer"
                >
                  Sell +{formatMoney(FIXTURES[selectedInstalledFixture.type].sellRefundCents)}
                </button>
              </div>
            </div>
          )}

          <div className="space-y-1.5">
            <h3 className="text-[11px] font-bold uppercase tracking-wider text-[#475569]">
              Build Inventory (Placement $0)
            </h3>
            {ownedFixtureEntries.filter((e) => e.qty > 0).length === 0 ? (
              <div className="p-3 rounded-xl bg-white border border-[#cbd5e1] text-xs text-[#64748b] space-y-2">
                <p>No fixtures in Build Inventory yet. Purchase utilities in Shop or move an installed fixture here.</p>
                <button
                  type="button"
                  onClick={() => setToolTab('shop')}
                  className="min-h-[38px] px-3 rounded-lg bg-[#183a34] text-white text-xs font-semibold cursor-pointer"
                >
                  Open Build Shop
                </button>
              </div>
            ) : (
              ownedFixtureEntries
                .filter((e) => e.qty > 0)
                .map(({ def, qty }) => {
                  const active = selectedPlaceType === def.type;
                  return (
                    <button
                      key={def.type}
                      type="button"
                      onClick={() => {
                        setSelectedPlaceType(active ? null : def.type);
                        setStagedCell(null);
                        setSelectedFixtureId(null);
                      }}
                      className={`ui-btn w-full min-h-[46px] p-2.5 rounded-xl border text-left flex items-center justify-between gap-2 cursor-pointer ${
                        active
                          ? 'focus-ring-light bg-[#183a34] text-white border-[#183a34] shadow-xs'
                          : 'bg-white text-[#1e293b] border-[#cbd5e1] hover:bg-[#f8fafc]'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-bold truncate">{def.name}</div>
                        <div className={`text-[11px] ${active ? 'text-[#d1fae5]' : 'text-[#64748b]'}`}>
                          {def.width}×{def.depth} · {def.requiredZone === 'storage' ? 'Storage Room' : 'Retail Floor'}
                        </div>
                      </div>
                      <span className="font-mono-num text-xs font-bold shrink-0">×{qty}</span>
                    </button>
                  );
                })
            )}
          </div>
        </>
      )}

      {/* WALLS / DOORS TAB */}
      {toolTab === 'walls' && (
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-2 font-mono-num text-xs">
            <div className="p-2 rounded-xl bg-white border border-[#cbd5e1]">
              <div className="text-[10px] font-sans text-[#64748b]">Walls Owned</div>
              <div className="font-bold text-[#1e293b]">
                {state.buildInventory.walls}
                {foundationDelta.wallsDelta !== 0 && (
                  <span
                    className={
                      foundationDelta.wallsDelta > state.buildInventory.walls
                        ? 'text-[#b91c1c]'
                        : 'text-[#0284c7]'
                    }
                  >
                    {' '}
                    ({foundationDelta.wallsDelta > 0
                      ? `-${foundationDelta.wallsDelta}`
                      : `+${Math.abs(foundationDelta.wallsDelta)}`}
                    )
                  </span>
                )}
              </div>
            </div>
            <div className="p-2 rounded-xl bg-white border border-[#cbd5e1]">
              <div className="text-[10px] font-sans text-[#64748b]">Doors Owned</div>
              <div className="font-bold text-[#1e293b]">
                {state.buildInventory.doors}
                {foundationDelta.doorsDelta !== 0 && (
                  <span
                    className={
                      foundationDelta.doorsDelta > state.buildInventory.doors
                        ? 'text-[#b91c1c]'
                        : 'text-[#0284c7]'
                    }
                  >
                    {' '}
                    ({foundationDelta.doorsDelta > 0
                      ? `-${foundationDelta.doorsDelta}`
                      : `+${Math.abs(foundationDelta.doorsDelta)}`}
                    )
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-1.5">
            {(
              [
                { id: 'wall' as const, label: 'Draw Wall', icon: <Hammer className="w-3.5 h-3.5" /> },
                { id: 'door' as const, label: 'Place Door', icon: <DoorOpen className="w-3.5 h-3.5" /> },
                { id: 'open' as const, label: 'Remove', icon: <Trash2 className="w-3.5 h-3.5" /> },
              ] as const
            ).map((b) => (
              <button
                key={b.id}
                type="button"
                onClick={() => setWallBrush(b.id)}
                className={`ui-btn focus-ring-light min-h-[44px] rounded-xl text-xs font-semibold inline-flex flex-col items-center justify-center gap-0.5 border cursor-pointer ${
                  wallBrush === b.id
                    ? 'bg-[#183a34] text-white border-[#183a34]'
                    : 'bg-white text-[#334155] border-[#cbd5e1] hover:bg-[#f8fafc]'
                }`}
              >
                {b.icon}
                <span>{b.label}</span>
              </button>
            ))}
          </div>

          <p className="text-xs text-[#475569]">
            Tap interior grid edges on the floorplan to stage wall or doorway edits, then apply below.
          </p>

          {draftChanges.length > 0 && (
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={handleConfirmDraft}
                className="ui-btn focus-ring-light min-h-[44px] rounded-xl bg-[#183a34] hover:bg-[#132f2a] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Check className="w-4 h-4" />
                Apply ({draftChanges.length})
              </button>
              <button
                type="button"
                onClick={() => setEdgeDraft({})}
                className="ui-btn focus-ring-light min-h-[44px] rounded-xl bg-white border border-[#cbd5e1] hover:bg-[#f1f5f9] text-[#334155] text-xs font-semibold cursor-pointer"
              >
                Cancel Draft
              </button>
            </div>
          )}
        </div>
      )}

      {/* ROOMS TAB */}
      {toolTab === 'rooms' && (
        <div className="space-y-2.5">
          <p className="text-xs text-[#475569]">
            Tap an enclosed room on the floorplan or pick one below to assign its zone.
          </p>
          {rooms.map((room, idx) => {
            const selected = selectedRoom?.id === room.id;
            return (
              <div
                key={room.id}
                className={`p-3 rounded-xl border space-y-2 ${
                  selected ? 'bg-white border-[#183a34] shadow-xs' : 'bg-white/80 border-[#cbd5e1]'
                }`}
              >
                <div className="flex items-center justify-between">
                  <button
                    type="button"
                    onClick={() => setSelectedRoomId(room.id)}
                    className="text-left cursor-pointer"
                  >
                    <div className="text-xs font-bold text-[#1e293b]">
                      Room {idx + 1} · {room.zone === 'retail' ? 'Retail Floor' : 'Storage Room'}
                    </div>
                    <div className="text-[11px] text-[#64748b] font-mono-num">
                      {room.tileCount} tiles · {room.fixtureIds.length} fixtures
                      {room.isEntranceRoom ? ' · Entrance' : ''}
                    </div>
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    disabled={room.zone === 'retail'}
                    onClick={() => onSetRoomZone(room, 'retail')}
                    className={`min-h-[38px] rounded-lg text-xs font-semibold cursor-pointer ${
                      room.zone === 'retail'
                        ? 'bg-[#183a34] text-white'
                        : 'bg-[#f1f5f9] text-[#334155] hover:bg-[#e2e8f0]'
                    }`}
                  >
                    Retail Floor
                  </button>
                  <button
                    type="button"
                    disabled={room.zone === 'storage' || room.isEntranceRoom}
                    onClick={() => onSetRoomZone(room, 'storage')}
                    className={`min-h-[38px] rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-45 ${
                      room.zone === 'storage'
                        ? 'bg-[#b45309] text-white'
                        : 'bg-[#f1f5f9] text-[#334155] hover:bg-[#e2e8f0]'
                    }`}
                  >
                    Storage Room
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );

  /* ==================== STORE-PAGE BUILD SHOP VIEW ==================== */
  if (toolTab === 'shop') {
    const showFoundations = shopFilter === 'all' || shopFilter === 'foundations';
    const showRetail = shopFilter === 'all' || shopFilter === 'retail';
    const showStorage = shopFilter === 'all' || shopFilter === 'storage';

    return (
      <section
        data-testid="build-mode-view"
        aria-label="Build Supply Store"
        className={`fixed left-0 right-0 ${topOffset} ${bottomOffset} z-20 bg-[#fbf8f1] text-[#1c2430] flex flex-col overflow-hidden`}
      >
        {/* Top Build Navigation Strip */}
        <header className="shrink-0 border-b border-[#e5ddd0] bg-[#f4eee2] px-3 sm:px-5 py-2 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 overflow-x-auto">
            {tabButtons.map((t) => {
              const active = toolTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  data-testid={`build-tab-${t.id}`}
                  onClick={() => setToolTab(t.id)}
                  className={`ui-btn focus-ring-light min-h-[40px] px-3 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
                    active
                      ? 'bg-[#183a34] text-[#fbf8f1]'
                      : 'bg-white text-[#334155] border border-[#e5ddd0] hover:bg-[#ede6d8]'
                  }`}
                >
                  {t.icon}
                  <span>{t.label}</span>
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2 overflow-x-auto">
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'retail', label: 'Retail Displays' },
                { id: 'storage', label: 'Storage Racks' },
                { id: 'foundations', label: 'Foundations' },
              ] as Array<{ id: ShopFilter; label: string }>
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setShopFilter(f.id)}
                className={`ui-btn focus-ring-light min-h-[36px] px-2.5 rounded-lg text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0 ${
                  shopFilter === f.id
                    ? 'bg-[#183a34] text-white'
                    : 'bg-white border border-[#e5ddd0] text-[#334155] hover:bg-[#ede6d8]'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </header>

        {/* Scrollable Store-Page Fixture Catalogue */}
        <main className="ui-anim-fade-up flex-1 min-h-0 overflow-y-auto drawer-scroll p-3 sm:p-5">
          <div className="max-w-6xl mx-auto space-y-5">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div>
                <h1 className="font-display text-2xl font-bold text-[#1c2430]">
                  Build & Fixture Supply
                </h1>
                <p className="text-xs text-[#556373]">
                  Purchase fixtures and wall materials into Build Inventory, then switch to Place to preview, rotate, and install ($0 placement).
                </p>
              </div>
              <div className="font-mono-num text-xs text-[#556373]">
                Cash <strong className="text-[#134b3e]">{formatMoney(state.cashCents)}</strong>
              </div>
            </div>

            {showRetail && (
              <section className="space-y-2.5">
                <h2 className="font-display text-base font-bold text-[#1c2430]">
                  Retail Floor Fixtures & Displays
                </h2>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
                  {retailFixtures.map((def) => {
                    const inCart = cart.fixtures[def.type] ?? 0;
                    const owned = state.buildInventory.fixtures[def.type] ?? 0;
                    const colors = fixtureFillColor(def.type);
                    return (
                      <div
                        key={def.type}
                        className={`ui-card-interactive p-3 rounded-xl bg-white border flex flex-col justify-between gap-2.5 ${
                          inCart > 0
                            ? 'border-[#183a34] ring-1 ring-[#183a34]/20'
                            : 'border-[#e5ddd0]'
                        }`}
                      >
                        <div
                          className="relative h-20 rounded-xl border border-[#e5ddd0] flex items-center justify-center"
                          style={{ backgroundColor: colors.fill }}
                        >
                          <div
                            className="rounded-md border-2 flex items-center justify-center font-mono-num text-[10px] font-bold"
                            style={{
                              width: def.width === 2 ? 64 : 34,
                              height: 34,
                              borderColor: colors.stroke,
                              color: colors.text,
                              backgroundColor: '#ffffffc8',
                            }}
                          >
                            {fixtureShortTag(def.type)}
                          </div>
                          {owned > 0 && (
                            <span className="absolute top-1.5 right-2 font-mono-num text-[11px] font-bold text-[#183a34]">
                              {owned} owned
                            </span>
                          )}
                        </div>

                        <div>
                          <div className="font-bold text-sm text-[#1c2430] truncate">
                            {def.name}
                          </div>
                          <div className="flex items-baseline justify-between gap-1 mt-1 font-mono-num">
                            <span className="text-base font-bold text-[#183a34]">
                              {formatMoney(def.costCents)}
                            </span>
                            <span className="text-[11px] text-[#556373]">
                              {def.width}×{def.depth}
                              {def.capacity > 0 ? ` · ${def.capacity}u` : ''}
                            </span>
                          </div>
                        </div>

                        {inCart === 0 ? (
                          <button
                            type="button"
                            onClick={() => adjustCartFixture(def.type, 1)}
                            className="w-full min-h-[40px] rounded-xl bg-[#183a34] hover:bg-[#132f2a] text-[#fbf8f1] text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            Add
                          </button>
                        ) : (
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              aria-label={`Remove ${def.name} from cart`}
                              onClick={() => adjustCartFixture(def.type, -1)}
                              className="min-w-[40px] min-h-[40px] rounded-xl border border-[#d6ccbc] bg-[#fbf8f1] hover:bg-[#ede6d8] inline-flex items-center justify-center cursor-pointer"
                            >
                              <Minus className="w-4 h-4" />
                            </button>
                            <div className="flex-1 text-center font-mono-num text-xs font-bold text-[#183a34]">
                              {inCart}
                            </div>
                            <button
                              type="button"
                              aria-label={`Add ${def.name} to cart`}
                              onClick={() => adjustCartFixture(def.type, 1)}
                              className="min-w-[40px] min-h-[40px] rounded-xl bg-[#183a34] hover:bg-[#132f2a] text-[#fbf8f1] inline-flex items-center justify-center cursor-pointer"
                            >
                              <Plus className="w-4 h-4" />
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>
            )}

            {showStorage && (
              <section className="space-y-2.5">
                <h2 className="font-display text-base font-bold text-[#1c2430]">
                  Backroom Storage Racks
                </h2>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
                  {storageFixtures.map((def) => {
                    const inCart = cart.fixtures[def.type] ?? 0;
                    const owned = state.buildInventory.fixtures[def.type] ?? 0;
                    const colors = fixtureFillColor(def.type);
                    return (
                      <div
                        key={def.type}
                        className={`ui-card-interactive p-3 rounded-xl bg-white border flex flex-col justify-between gap-2.5 ${
                          inCart > 0
                            ? 'border-[#183a34] ring-1 ring-[#183a34]/20'
                            : 'border-[#e5ddd0]'
                        }`}
                      >
                        <div
                          className="relative h-20 rounded-xl border border-[#e5ddd0] flex items-center justify-center"
                          style={{ backgroundColor: colors.fill }}
                        >
                          <div
                            className="rounded-md border-2 flex items-center justify-center font-mono-num text-[10px] font-bold"
                            style={{
                              width: 64,
                              height: 34,
                              borderColor: colors.stroke,
                              color: colors.text,
                              backgroundColor: '#ffffffc8',
                            }}
                          >
                            {fixtureShortTag(def.type)}
                          </div>
                          {owned > 0 && (
                            <span className="absolute top-1.5 right-2 font-mono-num text-[11px] font-bold text-[#183a34]">
                              {owned} owned
                            </span>
                          )}
                        </div>

                        <div>
                          <div className="font-bold text-sm text-[#1c2430] truncate">
                            {def.name}
                          </div>
                          <div className="flex items-baseline justify-between gap-1 mt-1 font-mono-num">
                            <span className="text-base font-bold text-[#183a34]">
                              {formatMoney(def.costCents)}
                            </span>
                            <span className="text-[11px] text-[#556373]">
                              {def.width}×{def.depth} · {def.capacity}u
                            </span>
                          </div>
                        </div>

                        {inCart === 0 ? (
                          <button
                            type="button"
                            onClick={() => adjustCartFixture(def.type, 1)}
                            className="w-full min-h-[40px] rounded-xl bg-[#183a34] hover:bg-[#132f2a] text-[#fbf8f1] text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            Add
                          </button>
                        ) : (
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              aria-label={`Remove ${def.name} from cart`}
                              onClick={() => adjustCartFixture(def.type, -1)}
                              className="min-w-[40px] min-h-[40px] rounded-xl border border-[#d6ccbc] bg-[#fbf8f1] hover:bg-[#ede6d8] inline-flex items-center justify-center cursor-pointer"
                            >
                              <Minus className="w-4 h-4" />
                            </button>
                            <div className="flex-1 text-center font-mono-num text-xs font-bold text-[#183a34]">
                              {inCart}
                            </div>
                            <button
                              type="button"
                              aria-label={`Add ${def.name} to cart`}
                              onClick={() => adjustCartFixture(def.type, 1)}
                              className="min-w-[40px] min-h-[40px] rounded-xl bg-[#183a34] hover:bg-[#132f2a] text-[#fbf8f1] inline-flex items-center justify-center cursor-pointer"
                            >
                              <Plus className="w-4 h-4" />
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>
            )}

            {showFoundations && (
              <section className="space-y-2.5">
                <h2 className="font-display text-base font-bold text-[#1c2430]">
                  Foundations & Partitions
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  {foundationsList.map((item) => {
                    const inCart = cart[item.key];
                    return (
                      <div
                        key={item.key}
                        className={`ui-card-interactive p-3 rounded-xl bg-white border flex flex-col justify-between gap-2.5 ${
                          inCart > 0
                            ? 'border-[#183a34] ring-1 ring-[#183a34]/20'
                            : 'border-[#e5ddd0]'
                        }`}
                      >
                        <div className="relative h-20 rounded-xl border border-[#e5ddd0] bg-[#f4eee2] flex items-center justify-center">
                          {item.key === 'walls' ? (
                            <Hammer className="w-7 h-7 text-[#334155]" />
                          ) : (
                            <DoorOpen className="w-7 h-7 text-[#b45309]" />
                          )}
                          {item.owned > 0 && (
                            <span className="absolute top-1.5 right-2 font-mono-num text-[11px] font-bold text-[#183a34]">
                              {item.owned} owned
                            </span>
                          )}
                        </div>

                        <div>
                          <div className="font-bold text-sm text-[#1c2430]">
                            {item.name}
                          </div>
                          <div className="flex items-baseline justify-between gap-1 mt-1 font-mono-num">
                            <span className="text-base font-bold text-[#183a34]">
                              {formatMoney(item.cost)}
                            </span>
                            <span className="text-[11px] text-[#556373]">{item.dims}</span>
                          </div>
                        </div>

                        {inCart === 0 ? (
                          <button
                            type="button"
                            onClick={() => adjustCartFoundation(item.key, 1)}
                            className="w-full min-h-[40px] rounded-xl bg-[#183a34] hover:bg-[#132f2a] text-[#fbf8f1] text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            Add
                          </button>
                        ) : (
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              aria-label={`Remove ${item.name} from cart`}
                              onClick={() => adjustCartFoundation(item.key, -1)}
                              className="min-w-[40px] min-h-[40px] rounded-xl border border-[#d6ccbc] bg-[#fbf8f1] hover:bg-[#ede6d8] inline-flex items-center justify-center cursor-pointer"
                            >
                              <Minus className="w-4 h-4" />
                            </button>
                            <div className="flex-1 text-center font-mono-num text-xs font-bold text-[#183a34]">
                              {inCart}
                            </div>
                            <button
                              type="button"
                              aria-label={`Add ${item.name} to cart`}
                              onClick={() => adjustCartFoundation(item.key, 1)}
                              className="min-w-[40px] min-h-[40px] rounded-xl bg-[#183a34] hover:bg-[#132f2a] text-[#fbf8f1] inline-flex items-center justify-center cursor-pointer"
                            >
                              <Plus className="w-4 h-4" />
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>
            )}
          </div>
        </main>

        {/* Full-Width Docked Checkout Bar */}
        <footer className="shrink-0 border-t border-[#d6ccbc] bg-[#f4eee2] px-3 sm:px-5 py-2.5">
          <div className="max-w-6xl mx-auto flex flex-wrap items-center justify-between gap-2.5">
            <div className="font-mono-num text-xs text-[#1c2430]">
              <span className="font-bold">{cartItemCount} items</span> · Subtotal{' '}
              <strong className="text-sm text-[#183a34]">{formatMoney(cartTotalCents)}</strong>
              {cartTotalCents > state.cashCents && (
                <span className="ml-2 font-sans font-semibold text-[#b91c1c]">
                  Insufficient cash
                </span>
              )}
            </div>

            <div className="flex items-center gap-2">
              {cartItemCount > 0 && (
                <button
                  type="button"
                  onClick={() => setCart({ fixtures: {}, walls: 0, doors: 0 })}
                  className="ui-btn focus-ring-light min-h-[42px] px-3 rounded-xl bg-white border border-[#d6ccbc] hover:bg-[#ede6d8] text-xs font-semibold text-[#334155] cursor-pointer"
                >
                  Clear
                </button>
              )}
              <button
                type="button"
                onClick={() => setToolTab('place')}
                className="ui-btn focus-ring-light min-h-[42px] px-3.5 rounded-xl bg-white border border-[#d6ccbc] hover:bg-[#ede6d8] text-xs font-semibold text-[#1c2430] cursor-pointer"
              >
                Place Inventory
              </button>
              <button
                type="button"
                data-testid="build-shop-purchase"
                disabled={cartTotalCents <= 0 || cartTotalCents > state.cashCents}
                onClick={handleCheckoutCart}
                className="ui-btn focus-ring-light min-h-[42px] px-4 rounded-xl bg-[#183a34] hover:bg-[#132f2a] disabled:opacity-45 text-[#fbf8f1] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <ShoppingBag className="w-4 h-4" />
                Purchase
              </button>
            </div>
          </div>
        </footer>
      </section>
    );
  }

  /* ==================== 2.5D BLUEPRINT EDITOR (PLACE / WALLS / ROOMS) ==================== */
  return (
    <section
      data-testid="build-mode-view"
      aria-label="2.5D Blueprint Build Mode"
      className={`fixed left-0 right-0 ${topOffset} ${bottomOffset} z-20 bg-[#f1f5f9] flex ${
        layout.isPortrait ? 'flex-col' : 'flex-row'
      } overflow-hidden`}
    >
      {/* 2.5D ARCHITECTURAL FLOORPLAN VIEWPORT */}
      <div
        ref={canvasViewportRef}
        className={`relative flex-1 min-h-0 overflow-hidden bg-[#f1f5f9] flex items-center justify-center select-none ${
          panMode ? 'cursor-grab active:cursor-grabbing' : ''
        }`}
        style={{ touchAction: 'none' }}
        onWheel={(e) => {
          const factor = e.deltaY < 0 ? 1.1 : 0.91;
          userZoomedRef.current = true;
          setZoom((z) => {
            const nextZ = Math.max(0.45, Math.min(2.4, Number((z * factor).toFixed(2))));
            setPan((p) => clampPan(p.x, p.y, nextZ));
            return nextZ;
          });
        }}
        onPointerDown={(e) => {
          if (e.button !== 0 && e.button !== 1 && e.button !== 2) return;
          dragRef.current = {
            pointerId: e.pointerId,
            startX: e.clientX,
            startY: e.clientY,
            origX: pan.x,
            origY: pan.y,
            dragged: false,
          };
          try {
            e.currentTarget.setPointerCapture(e.pointerId);
          } catch {
            // ignore capture errors on synthetic events
          }
        }}
        onPointerMove={(e) => {
          if (dragRef.current.pointerId !== e.pointerId) return;
          const dx = e.clientX - dragRef.current.startX;
          const dy = e.clientY - dragRef.current.startY;
          if (panMode || Math.hypot(dx, dy) > 6) {
            dragRef.current.dragged = true;
            setPan(clampPan(dragRef.current.origX + dx, dragRef.current.origY + dy, zoom));
          }
        }}
        onPointerUp={(e) => {
          if (dragRef.current.pointerId !== e.pointerId) return;
          if (dragRef.current.dragged) {
            suppressClickUntilRef.current = performance.now() + 90;
          }
          dragRef.current.pointerId = null;
          dragRef.current.dragged = false;
          try {
            e.currentTarget.releasePointerCapture(e.pointerId);
          } catch {
            // ignore
          }
        }}
        onPointerCancel={(e) => {
          if (dragRef.current.pointerId !== e.pointerId) return;
          dragRef.current.pointerId = null;
          dragRef.current.dragged = false;
        }}
        onContextMenu={(e) => e.preventDefault()}
      >
        {/* Floorplan Viewport Controls */}
        <div
          className="absolute top-2.5 left-2.5 z-10 flex items-center gap-1.5 flex-wrap"
          onPointerDown={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            onClick={() => setShowZones((v) => !v)}
            className={`ui-btn focus-ring-light min-h-[38px] px-2.5 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer shadow-xs ${
              showZones
                ? 'bg-[#183a34] text-white border-[#183a34]'
                : 'bg-white text-[#334155] border-[#cbd5e1] hover:bg-[#f8fafc]'
            }`}
          >
            <Eye className="w-3.5 h-3.5" />
            Zones
          </button>

          <button
            type="button"
            onClick={() => setPanMode((v) => !v)}
            className={`ui-btn focus-ring-light min-h-[38px] px-2.5 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer shadow-xs ${
              panMode
                ? 'bg-[#b45309] text-white border-[#b45309]'
                : 'bg-white text-[#334155] border-[#cbd5e1] hover:bg-[#f8fafc]'
            }`}
            title="Lock drag-only panning (you can also drag anytime)"
          >
            <Hand className="w-3.5 h-3.5" />
            {panMode ? 'Pan Lock' : 'Drag/Tap'}
          </button>

          <button
            type="button"
            aria-label="Zoom out floorplan"
            onClick={() => {
              userZoomedRef.current = true;
              setZoom((z) => {
                const nz = Math.max(0.45, Number((z - 0.15).toFixed(2)));
                setPan((p) => clampPan(p.x, p.y, nz));
                return nz;
              });
            }}
            className="ui-btn focus-ring-light min-w-[38px] min-h-[38px] rounded-lg bg-white border border-[#cbd5e1] hover:bg-[#f8fafc] text-[#334155] inline-flex items-center justify-center cursor-pointer shadow-xs"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </button>
          <span
            aria-label="Current floorplan zoom"
            className="min-h-[38px] px-2 rounded-lg bg-white/95 border border-[#cbd5e1] text-[#334155] font-mono-num text-xs font-semibold inline-flex items-center shadow-xs"
          >
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            aria-label="Zoom in floorplan"
            onClick={() => {
              userZoomedRef.current = true;
              setZoom((z) => {
                const nz = Math.min(2.4, Number((z + 0.15).toFixed(2)));
                setPan((p) => clampPan(p.x, p.y, nz));
                return nz;
              });
            }}
            className="ui-btn focus-ring-light min-w-[38px] min-h-[38px] rounded-lg bg-white border border-[#cbd5e1] hover:bg-[#f8fafc] text-[#334155] inline-flex items-center justify-center cursor-pointer shadow-xs"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => {
              userZoomedRef.current = false;
              setZoom(fitZoom);
              setPan({ x: 0, y: 0 });
            }}
            className="ui-btn focus-ring-light min-h-[38px] px-2.5 rounded-lg bg-white border border-[#cbd5e1] hover:bg-[#f8fafc] text-[#475569] text-xs font-semibold cursor-pointer shadow-xs"
          >
            Fit
          </button>
        </div>

        {/* Floating Pre-Placement Confirm & Rotate Bar over Blueprint */}
        {toolTab === 'place' && selectedPlaceType && (
          <div
            data-testid="blueprint-placement-bar"
            onPointerDown={(e) => e.stopPropagation()}
            className="ui-anim-scale absolute bottom-3 left-1/2 -translate-x-1/2 z-10 px-3 py-2 rounded-xl bg-white border border-[#cbd5e1] shadow-xl flex items-center gap-2 max-w-[94%]"
          >
            <div className="min-w-0">
              <div className="text-xs font-bold text-[#1e293b] truncate">
                {FIXTURES[selectedPlaceType].shortName}
                {stagedCell ? ` @ (${stagedCell.x}, ${stagedCell.z})` : ' — Tap tile to preview'}
              </div>
              {stagedCell && stagedValidation && (
                <div
                  className={`text-[11px] font-semibold inline-flex items-center gap-1 truncate ${
                    stagedValidation.valid ? 'text-[#15803d]' : 'text-[#b91c1c]'
                  }`}
                >
                  {stagedValidation.valid ? (
                    <>
                      <Check className="w-3 h-3 shrink-0" />
                      <span>Clear to place</span>
                    </>
                  ) : (
                    <>
                      <AlertTriangle className="w-3 h-3 shrink-0" />
                      <span className="truncate">{stagedValidation.reason}</span>
                    </>
                  )}
                </div>
              )}
            </div>

            <button
              type="button"
              data-testid="rotate-preview-btn"
              onClick={() => setRotation(((rotation + 1) % 4) as RotationQuarter)}
              className="ui-btn focus-ring-light min-h-[36px] px-2.5 rounded-lg bg-[#f1f5f9] hover:bg-[#e2e8f0] text-[#1e293b] text-xs font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
            >
              <RotateCw className="w-3.5 h-3.5" />
              {rotation * 90}°
            </button>

            {stagedCell && (
              <>
                <button
                  type="button"
                  data-testid="confirm-place-btn"
                  disabled={!stagedValidation?.valid}
                  onClick={handleConfirmStagedPlacement}
                  className="ui-btn focus-ring-light min-h-[36px] px-3 rounded-lg bg-[#183a34] hover:bg-[#132f2a] disabled:opacity-45 text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Check className="w-3.5 h-3.5" />
                  Place
                </button>
                <button
                  type="button"
                  aria-label="Clear preview"
                  onClick={() => setStagedCell(null)}
                  className="ui-btn focus-ring-light min-w-[34px] min-h-[36px] rounded-lg border border-[#cbd5e1] hover:bg-[#f1f5f9] inline-flex items-center justify-center cursor-pointer shrink-0"
                >
                  <X className="w-3.5 h-3.5 text-[#475569]" />
                </button>
              </>
            )}
          </div>
        )}

        {/* Interactive Architectural SVG Floorplan */}
        <div
          style={{
            transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom})`,
            transformOrigin: 'center center',
            willChange: 'transform',
          }}
        >
          <svg
            width={svgW}
            height={svgH}
            viewBox={`0 0 ${svgW} ${svgH}`}
            className="drop-shadow-sm block"
            role="img"
            aria-label="Interactive store floorplan"
          >
            <rect x={0} y={0} width={svgW} height={svgH} rx={8} fill="#f8fafc" stroke="#cbd5e1" />

            {/* North & West Numeric Tile Rulers */}
            {Array.from({ length: state.gridWidth }).map((_, x) => (
              <text
                key={`rn-${x}`}
                x={RULER_PAD + x * TILE_PX + TILE_PX / 2}
                y={RULER_PAD - 10}
                textAnchor="middle"
                fontSize={10}
                fontFamily="JetBrains Mono, monospace"
                fill="#64748b"
              >
                {x}
              </text>
            ))}
            {Array.from({ length: state.gridDepth }).map((_, z) => (
              <text
                key={`rw-${z}`}
                x={RULER_PAD - 12}
                y={RULER_PAD + z * TILE_PX + TILE_PX / 2 + 3}
                textAnchor="middle"
                fontSize={10}
                fontFamily="JetBrains Mono, monospace"
                fill="#64748b"
              >
                {z}
              </text>
            ))}

            {/* Tile Cells & Zone Tinting */}
            {Array.from({ length: state.gridDepth }).map((_, z) =>
              Array.from({ length: state.gridWidth }).map((__, x) => {
                const room = rooms.find((r) => r.cells.some((c) => c.x === x && c.z === z));
                const zone: RoomZone = room?.zone ?? 'retail';
                const fill = !showZones
                  ? '#ffffff'
                  : zone === 'storage'
                  ? '#fef3c7'
                  : '#ecfdf5';
                return (
                  <rect
                    key={`cell-${x}-${z}`}
                    x={RULER_PAD + x * TILE_PX}
                    y={RULER_PAD + z * TILE_PX}
                    width={TILE_PX}
                    height={TILE_PX}
                    fill={fill}
                    stroke="#cbd5e1"
                    strokeWidth={1}
                    className={panMode ? 'cursor-grab' : 'cursor-pointer'}
                    onMouseEnter={() => setHoverCell({ x, z })}
                    onMouseLeave={() => setHoverCell(null)}
                    onClick={() => handleCellClick(x, z)}
                  />
                );
              })
            )}

            {/* Room Labels positioned cleanly over unoccupied open tiles */}
            {showZones &&
              rooms.map((r) => {
                const occupied = new Set<string>();
                for (const f of state.fixtures) {
                  const { w, d } = getFixtureDimensions(f.type, f.rotation);
                  for (let dz = 0; dz < d; dz++) {
                    for (let dx = 0; dx < w; dx++) {
                      occupied.add(`${f.gridX + dx},${f.gridZ + dz}`);
                    }
                  }
                }
                const openCells = r.cells.filter((c) => !occupied.has(`${c.x},${c.z}`));
                const pool = openCells.length > 0 ? openCells : r.cells;
                const cx = pool.reduce((s, c) => s + c.x + 0.5, 0) / Math.max(1, pool.length);
                const cz = pool.reduce((s, c) => s + c.z + 0.5, 0) / Math.max(1, pool.length);
                return (
                  <text
                    key={`rlbl-${r.id}`}
                    x={RULER_PAD + cx * TILE_PX}
                    y={RULER_PAD + cz * TILE_PX + 3}
                    textAnchor="middle"
                    fontSize={10}
                    fontWeight={700}
                    fill={r.zone === 'storage' ? '#92400e' : '#065f46'}
                    opacity={0.72}
                    pointerEvents="none"
                  >
                    {r.zone === 'storage' ? 'STORAGE' : 'RETAIL'}
                  </text>
                );
              })}

            {/* Installed Fixtures with Front-Face Orientation Arrows */}
            {state.fixtures.map((f: PlacedFixture) => {
              const { w, d } = getFixtureDimensions(f.type, f.rotation);
              const fx = RULER_PAD + f.gridX * TILE_PX + 3;
              const fy = RULER_PAD + f.gridZ * TILE_PX + 3;
              const fw = w * TILE_PX - 6;
              const fd = d * TILE_PX - 6;
              const colors = fixtureFillColor(f.type);
              const isSelected = selectedFixtureId === f.id;
              return (
                <g
                  key={f.id}
                  onClick={(e) => {
                    if (
                      toolTab === 'place' &&
                      !selectedPlaceType &&
                      !panMode &&
                      performance.now() >= suppressClickUntilRef.current
                    ) {
                      e.stopPropagation();
                      setSelectedFixtureId(f.id);
                    }
                  }}
                  className={toolTab === 'place' && !selectedPlaceType ? 'cursor-pointer' : ''}
                >
                  <rect
                    x={fx}
                    y={fy}
                    width={fw}
                    height={fd}
                    rx={4}
                    fill={colors.fill}
                    stroke={isSelected ? '#0284c7' : colors.stroke}
                    strokeWidth={isSelected ? 3 : 1.75}
                  />
                  <text
                    x={fx + fw / 2}
                    y={fy + fd / 2 + 3}
                    textAnchor="middle"
                    fontSize={9.5}
                    fontWeight={700}
                    fontFamily="JetBrains Mono, monospace"
                    fill={colors.text}
                    pointerEvents="none"
                  >
                    {fixtureShortTag(f.type)}
                  </text>
                  {f.type !== 'plant' && renderFixtureFrontArrow(f)}
                </g>
              );
            })}

            {/* Live Staged or Hover Placement Ghost Preview */}
            {toolTab === 'place' && selectedPlaceType && activePreviewCell && (
              (() => {
                const { w, d } = getFixtureDimensions(selectedPlaceType, rotation);
                const valid = previewValidation?.valid ?? false;
                const isStaged = Boolean(stagedCell);
                return (
                  <g pointerEvents="none">
                    <rect
                      x={RULER_PAD + activePreviewCell.x * TILE_PX + 2}
                      y={RULER_PAD + activePreviewCell.z * TILE_PX + 2}
                      width={w * TILE_PX - 4}
                      height={d * TILE_PX - 4}
                      rx={4}
                      fill={
                        valid
                          ? isStaged
                            ? 'rgba(22, 163, 74, 0.38)'
                            : 'rgba(22, 163, 74, 0.22)'
                          : isStaged
                          ? 'rgba(220, 38, 38, 0.38)'
                          : 'rgba(220, 38, 38, 0.22)'
                      }
                      stroke={valid ? '#15803d' : '#b91c1c'}
                      strokeWidth={isStaged ? 3 : 2}
                      strokeDasharray={isStaged ? undefined : '4 3'}
                    />
                    {renderFixtureFrontArrow({
                      type: selectedPlaceType,
                      gridX: activePreviewCell.x,
                      gridZ: activePreviewCell.z,
                      rotation,
                    })}
                  </g>
                );
              })()
            )}

            {/* All Horizontal & Vertical Grid Edges */}
            {Array.from({ length: state.gridDepth + 1 }).map((_, z) =>
              Array.from({ length: state.gridWidth }).map((__, x) =>
                renderEdgeLine('h', x, z, getHorizontalEdge(state.topology, x, z))
              )
            )}
            {Array.from({ length: state.gridDepth }).map((_, z) =>
              Array.from({ length: state.gridWidth + 1 }).map((__, x) =>
                renderEdgeLine('v', x, z, getVerticalEdge(state.topology, x, z))
              )
            )}
          </svg>
        </div>
      </div>

      {/* TOOL PALETTE: Right Rail in Landscape | Collapsible Bottom Sheet in Portrait */}
      <aside
        className={
          layout.isPortrait
            ? `bg-[#f8fafc] border-t border-[#cbd5e1] flex flex-col ${
                paletteExpanded ? 'h-[44%]' : 'h-[52px]'
              }`
            : 'w-[330px] lg:w-[360px] shrink-0 bg-[#f8fafc] border-l border-[#cbd5e1] flex flex-col'
        }
      >
        <div className="flex items-center justify-between gap-1 px-2.5 py-1.5 border-b border-[#cbd5e1]">
          <div className="grid grid-cols-4 gap-1 flex-1">
            {tabButtons.map((t) => {
              const active = toolTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  data-testid={`build-tab-${t.id}`}
                  onClick={() => {
                    setToolTab(t.id);
                    setPaletteExpanded(true);
                  }}
                  className={`ui-btn focus-ring-light min-h-[38px] px-1.5 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-[#183a34] text-white'
                      : 'text-[#334155] hover:bg-[#e2e8f0]'
                  }`}
                >
                  {t.icon}
                  <span>{t.label}</span>
                </button>
              );
            })}
          </div>
          {layout.isPortrait && (
            <button
              type="button"
              onClick={() => setPaletteExpanded((v) => !v)}
              className="ui-btn focus-ring-light min-h-[38px] px-2 rounded-lg text-xs font-semibold text-[#475569] cursor-pointer"
            >
              {paletteExpanded ? 'Hide' : 'Tools'}
            </button>
          )}
        </div>

        {(layout.isLandscape || paletteExpanded) && renderBlueprintToolContent()}
      </aside>
    </section>
  );
};
