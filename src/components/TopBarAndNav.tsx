import React, { useEffect, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Cloud,
  CloudRain,
  Compass,
  Eye,
  EyeOff,
  FastForward,
  Layers,
  Maximize2,
  Menu,
  Minimize2,
  Pause,
  Play,
  RotateCcw,
  Save,
  Settings,
  SkipForward,
  Sparkles,
  Store,
  Sun,
  Trash2,
  Volume2,
  VolumeX,
  Wrench,
  X,
} from 'lucide-react';
import {
  CLEANLINESS_LOW_THRESHOLD,
  getOperatingSchedule,
  isStoreOpenAtMinute,
} from '../game/catalog';
import { formatClock, formatHourMinute24 } from '../game/simulation';
import { formatMoney, formatMoneyCompact } from '../game/rng';
import type {
  AudioSettings,
  GraphicsQuality,
  StoreState,
  UserSettings,
  WorkspaceMode,
} from '../game/types';
import type { ViewportLayout } from '../hooks/useViewportLayout';
import { MarketEmblem } from './EditorialIcons';

interface TopBarAndNavProps {
  state: StoreState;
  workspaceMode: WorkspaceMode;
  layout: ViewportLayout;
  settings: UserSettings;
  recommendedQuality: GraphicsQuality;
  lastSavedTimeLabel: string | null;
  isFullscreen: boolean;
  fullscreenSupported: boolean;
  dockCollapsed: boolean;
  onToggleDock: () => void;
  onSelectWorkspace: (mode: WorkspaceMode) => void;
  onToggleSpeed: () => void;
  onQuickForward: () => void;
  onSwitchFloor: (floor: number) => void;
  onToggleMute: () => void;
  onUpdateAudio: (patch: Partial<AudioSettings>) => void;
  onSelectQuality: (quality: GraphicsQuality) => void;
  onToggleWalls: () => void;
  onToggleFullscreen: () => void;
  onSaveNow: () => void;
  onReloadSaved: () => void;
  onResetNewStore: () => void;
  onPauseGame: () => void;
  onReturnTitle: () => void;
}

export const TopBarAndNav: React.FC<TopBarAndNavProps> = ({
  state,
  workspaceMode,
  layout,
  settings,
  recommendedQuality,
  lastSavedTimeLabel,
  isFullscreen,
  fullscreenSupported,
  dockCollapsed,
  onToggleDock,
  onSelectWorkspace,
  onToggleSpeed,
  onQuickForward,
  onSwitchFloor,
  onToggleMute,
  onUpdateAudio,
  onSelectQuality,
  onToggleWalls,
  onToggleFullscreen,
  onSaveNow,
  onReloadSaved,
  onResetNewStore,
  onPauseGame,
  onReturnTitle,
}) => {
  const [menuOpen, setMenuOpen] = useState(false);
  const [confirmAction, setConfirmAction] = useState<'reload' | 'reset' | null>(null);

  const isBuild = workspaceMode === 'build';
  const isFloor = workspaceMode === 'floor';
  const activeDeliveries = state.orders.filter(
    (o) => o.status !== 'delivered' && o.status !== 'cancelled'
  ).length;
  const upgrades = state.operatingHourUpgrades ?? 0;
  const schedule = getOperatingSchedule(upgrades);
  const isOpen = isStoreOpenAtMinute(state.minuteOfDay, upgrades);
  const unlockedFloors = state.topology.unlockedFloors ?? 1;
  const activeFloor = state.activeFloor ?? 0;
  const cleanliness = Math.round(state.cleanliness ?? 100);
  const weather = state.weather ?? 'clear';

  const navItems: Array<{ id: WorkspaceMode; label: string; keycap: string; icon: React.ReactNode }> = [
    { id: 'floor', label: 'Floor', keycap: '1', icon: <Compass className="w-4 h-4 shrink-0" /> },
    { id: 'build', label: 'Build', keycap: '2', icon: <Wrench className="w-4 h-4 shrink-0" /> },
    { id: 'store', label: 'Store', keycap: '3', icon: <Store className="w-4 h-4 shrink-0" /> },
  ];
  const activeNavIndex = Math.max(0, navItems.findIndex((i) => i.id === workspaceMode));

  const closeMenu = () => {
    setMenuOpen(false);
    setConfirmAction(null);
  };

  useEffect(() => {
    if (!menuOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        closeMenu();
      }
    };
    window.addEventListener('keydown', onKeyDown, { capture: true });
    return () => window.removeEventListener('keydown', onKeyDown, { capture: true });
  }, [menuOpen]);

  const weatherGlyph =
    weather === 'rain' ? (
      <CloudRain className="w-3.5 h-3.5 text-[#2B5D73]" />
    ) : weather === 'overcast' ? (
      <Cloud className="w-3.5 h-3.5 text-[#64727D]" />
    ) : (
      <Sun className="w-3.5 h-3.5 text-[#C4963D]" />
    );

  return (
    <>
      {/* TOP BAR — Sleek floating 3-zone header in Floor Mode; unified hairline bar in Build/Store */}
      <header
        data-testid="top-hud-bar"
        className={`fixed top-0 left-0 right-0 z-30 pointer-events-auto transition-colors ${
          isFloor
            ? 'px-3 sm:px-5 pt-safe pt-2 pointer-events-none'
            : `${
                isBuild ? 'bg-[#EFECE4]' : 'bg-[#F6F2EA]'
              } border-b border-[rgba(24,32,38,0.10)] ${
                layout.isCompactHeight ? 'px-2.5 py-1' : 'px-3 sm:px-4 py-1.5'
              } pt-safe`
        } text-[#182026]`}
      >
        <div
          className={
            isFloor
              ? 'pointer-events-auto mx-auto max-w-6xl h-[48px] px-2.5 sm:px-3.5 rounded-xl bg-[#FDFBF6]/94 border border-[rgba(24,32,38,0.11)] shadow-[0_10px_28px_-16px_rgba(24,32,38,0.28)] flex items-center justify-between gap-2'
              : 'flex items-center justify-between gap-2 min-h-[44px]'
          }
        >
          {/* LEFT: Editorial Brand in Floor Mode | Compact Ledger Metrics in Build/Store */}
          <div className="flex items-center gap-2 sm:gap-2.5 min-w-0 overflow-hidden">
            {isFloor ? (
              <div className="flex items-center gap-2.5 min-w-0">
                <MarketEmblem className="w-7 h-7 shrink-0" />
                <div className="min-w-0 leading-none">
                  <div className="font-display font-bold text-sm sm:text-[15px] text-[#182026] truncate">
                    Retail Tycoon
                  </div>
                  {layout.isPortrait && (
                    <div
                      data-testid="hud-cash"
                      className="font-mono-num text-[11px] font-semibold text-[#183C34] mt-0.5"
                    >
                      {formatMoneyCompact(state.cashCents)} · D{state.day} {formatClock(state.minuteOfDay)}
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <>
                <span
                  data-testid="hud-cash"
                  className="font-mono-num font-bold text-sm sm:text-base text-[#183C34] whitespace-nowrap shrink-0"
                  title={formatMoney(state.cashCents)}
                >
                  {layout.isPortrait
                    ? formatMoneyCompact(state.cashCents)
                    : formatMoney(state.cashCents)}
                </span>
                <span className="text-[#64727D]/50 select-none shrink-0" aria-hidden="true">
                  ·
                </span>
                <span
                  data-testid="hud-clock"
                  title={`Store Hours: ${formatHourMinute24(schedule.openMinute)}–${formatHourMinute24(schedule.closeMinute)}`}
                  className="font-mono-num text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 text-[#182026]"
                >
                  D{state.day} {formatClock(state.minuteOfDay)}
                </span>
                <span
                  data-testid="hud-open-status"
                  title={`Open ${formatHourMinute24(schedule.openMinute)}–${formatHourMinute24(schedule.closeMinute)}`}
                  className={`text-[11px] font-bold uppercase tracking-wider whitespace-nowrap shrink-0 ${
                    isOpen ? 'text-[#1E6B52]' : 'text-[#B45309]'
                  }`}
                >
                  {isOpen ? 'Open' : 'Closed'}
                </span>
                {isBuild ? (
                  <span
                    data-testid="hud-paused-indicator"
                    className="text-xs font-semibold text-[#B45309] whitespace-nowrap shrink-0"
                  >
                    · Paused
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={onToggleSpeed}
                    aria-label={`Simulation speed ${state.speed}x, toggle speed`}
                    className="ui-btn min-h-[34px] min-w-[44px] px-2 rounded-md border border-[rgba(24,32,38,0.14)] bg-[#FDFBF6] hover:bg-[#ECE5D7] text-[#182026] font-mono-num text-xs font-bold inline-flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    {state.speed === 2 ? (
                      <>
                        <FastForward className="w-3.5 h-3.5 text-[#183C34]" />
                        2×
                      </>
                    ) : (
                      <>
                        <Play className="w-3 h-3 text-[#183C34]" />
                        1×
                      </>
                    )}
                  </button>
                )}
                {layout.isLandscape && !layout.isCompactHeight && activeDeliveries > 0 && (
                  <span className="text-xs font-medium text-[#B45309] whitespace-nowrap shrink-0">
                    · {activeDeliveries} in transit
                  </span>
                )}
              </>
            )}
          </div>

          {/* CENTER (Landscape only): Gliding Floor | Build | Store navigation */}
          {layout.isLandscape && (
            <nav
              aria-label="Primary workspace navigation"
              data-testid="landscape-workspace-nav"
              className="relative grid grid-cols-3 bg-[#ECE5D7] p-0.5 rounded-lg shrink-0 border border-[rgba(24,32,38,0.08)]"
            >
              <span
                aria-hidden="true"
                className="pointer-events-none absolute top-0.5 bottom-0.5 left-0.5 w-[calc((100%-4px)/3)] rounded-md bg-[#183C34] shadow-xs transition-transform duration-[180ms]"
                style={{
                  transform: `translate3d(${activeNavIndex * 100}%, 0, 0)`,
                  transitionTimingFunction: 'cubic-bezier(0.22, 1, 0.36, 1)',
                }}
              />
              {navItems.map((item) => {
                const active = workspaceMode === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    data-testid={`nav-${item.id}`}
                    aria-current={active ? 'page' : undefined}
                    onClick={() => onSelectWorkspace(item.id)}
                    className={`relative z-10 min-h-[36px] px-4 rounded-md text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
                      active
                        ? 'focus-ring-light text-[#FDFBF6]'
                        : 'text-[#44525E] hover:text-[#182026]'
                    }`}
                  >
                    {item.icon}
                    <span>{item.label}</span>
                    {!layout.isTouchCoarse && !layout.isCompactHeight && (
                      <span
                        className={`ml-0.5 ui-keycap ${
                          active ? 'ui-keycap-dark' : ''
                        }`}
                      >
                        {item.keycap}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>
          )}

          {/* RIGHT: Sound, Fullscreen, Menu */}
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={onToggleMute}
              aria-label={settings.audio.muted ? 'Unmute audio' : 'Mute audio'}
              className="ui-btn min-w-[40px] min-h-[40px] rounded-lg hover:bg-[#ECE5D7] text-[#182026] inline-flex items-center justify-center cursor-pointer shrink-0"
            >
              {settings.audio.muted ? (
                <VolumeX className="w-4 h-4 text-[#B45309]" />
              ) : (
                <Volume2 className="w-4 h-4 text-[#183C34]" />
              )}
            </button>

            {fullscreenSupported && (
              <button
                type="button"
                onClick={onToggleFullscreen}
                aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
                className="ui-btn min-w-[40px] min-h-[40px] rounded-lg hover:bg-[#ECE5D7] text-[#182026] inline-flex items-center justify-center cursor-pointer shrink-0"
              >
                {isFullscreen ? (
                  <Minimize2 className="w-4 h-4" />
                ) : (
                  <Maximize2 className="w-4 h-4" />
                )}
              </button>
            )}

            <button
              type="button"
              data-testid="menu-button"
              aria-label="Open store menu and settings"
              aria-expanded={menuOpen}
              onClick={() => {
                setMenuOpen((v) => !v);
                setConfirmAction(null);
              }}
              className={`ui-btn min-w-[42px] min-h-[40px] px-2.5 rounded-lg font-semibold text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 border ${
                menuOpen
                  ? 'focus-ring-light bg-[#183C34] text-[#FDFBF6] border-[#183C34]'
                  : 'bg-[#FDFBF6] hover:bg-[#ECE5D7] text-[#182026] border-[rgba(24,32,38,0.12)]'
              }`}
            >
              <Menu className="w-4 h-4 shrink-0" />
              {layout.isLandscape && <span>Menu</span>}
            </button>
          </div>
        </div>
      </header>

      {/* LIVE FLOOR MODE: COLLAPSIBLE EDITORIAL BOTTOM DOCK (H Zen Toggle) */}
      {isFloor && layout.isLandscape && (
        <div
          className="fixed bottom-3 left-1/2 -translate-x-1/2 z-30 pointer-events-none flex flex-col items-center gap-1.5 pb-safe max-w-[96vw]"
          data-testid="floor-bottom-dock-wrap"
        >
          <button
            type="button"
            data-testid="floor-dock-toggle"
            aria-expanded={!dockCollapsed}
            onClick={onToggleDock}
            title="Toggle bottom control dock (H)"
            className="pointer-events-auto ui-btn min-h-[26px] px-2.5 rounded-full bg-[#FDFBF6]/92 hover:bg-[#ECE5D7] border border-[rgba(24,32,38,0.12)] text-[11px] font-medium text-[#44525E] inline-flex items-center gap-1 shadow-xs cursor-pointer"
          >
            {dockCollapsed ? (
              <>
                <ChevronUp className="w-3.5 h-3.5" />
                <span>Show Dock</span>
              </>
            ) : (
              <>
                <ChevronDown className="w-3.5 h-3.5" />
                <span>Hide Dock</span>
              </>
            )}
            {!layout.isTouchCoarse && <span className="ui-keycap scale-90">H</span>}
          </button>

          <div
            data-testid="floor-bottom-dock"
            aria-hidden={dockCollapsed}
            className={`transition-all duration-[220ms] ${
              dockCollapsed
                ? 'opacity-0 translate-y-4 pointer-events-none'
                : 'opacity-100 translate-y-0 pointer-events-auto'
            }`}
            style={{ transitionTimingFunction: 'cubic-bezier(0.22, 1, 0.36, 1)' }}
          >
            <div className="flex items-center gap-2.5 px-3.5 py-2 rounded-xl bg-[#FDFBF6]/95 border border-[rgba(24,32,38,0.12)] shadow-[0_14px_34px_-18px_rgba(24,32,38,0.34)] whitespace-nowrap">
              <span
                data-testid="hud-cash"
                className="font-mono-num font-bold text-sm sm:text-[15px] text-[#183C34]"
                title={formatMoney(state.cashCents)}
              >
                {formatMoney(state.cashCents)}
              </span>

              <span className="h-4 w-px bg-[rgba(24,32,38,0.12)]" aria-hidden="true" />

              <span
                data-testid="hud-clock"
                title={`Store Hours: ${formatHourMinute24(schedule.openMinute)}–${formatHourMinute24(schedule.closeMinute)}`}
                className="font-mono-num text-xs font-semibold text-[#182026]"
              >
                D{state.day} {formatClock(state.minuteOfDay)}
              </span>

              <span
                data-testid="hud-open-status"
                className={`text-[11px] font-bold uppercase tracking-wider ${
                  isOpen ? 'text-[#1E6B52]' : 'text-[#B45309]'
                }`}
              >
                {isOpen ? 'Open' : 'Closed'}
              </span>

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={onToggleSpeed}
                  aria-label={`Simulation speed ${state.speed}x, toggle speed`}
                  className="ui-btn min-h-[34px] min-w-[46px] px-2 rounded-md border border-[rgba(24,32,38,0.14)] bg-[#F6F2EA] hover:bg-[#ECE5D7] text-[#182026] font-mono-num text-xs font-bold inline-flex items-center justify-center gap-1 cursor-pointer"
                >
                  {state.speed === 2 ? (
                    <>
                      <FastForward className="w-3.5 h-3.5 text-[#183C34]" />
                      2×
                    </>
                  ) : (
                    <>
                      <Play className="w-3 h-3 text-[#183C34]" />
                      1×
                    </>
                  )}
                </button>

                {!isOpen && (
                  <button
                    type="button"
                    data-testid="hud-quick-forward"
                    onClick={onQuickForward}
                    title={`Fast-forward to ${formatHourMinute24(schedule.openMinute)} opening`}
                    className="ui-btn min-h-[34px] px-2.5 rounded-md border border-[#C4963D]/60 bg-[#FAF1DE] hover:bg-[#F3E2BC] text-[#8A5A0A] text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <SkipForward className="w-3.5 h-3.5 shrink-0" />
                    <span>Open</span>
                  </button>
                )}
              </div>

              {unlockedFloors > 1 && (
                <>
                  <span className="h-4 w-px bg-[rgba(24,32,38,0.12)]" aria-hidden="true" />
                  <div
                    data-testid="hud-floor-switcher"
                    aria-label="Active store floor"
                    className="flex items-center gap-0.5 bg-[#ECE5D7] p-0.5 rounded-md"
                  >
                    <Layers className="w-3.5 h-3.5 text-[#64727D] ml-1 mr-0.5 shrink-0" />
                    {Array.from({ length: unlockedFloors }).map((_, fIdx) => {
                      const active = activeFloor === fIdx;
                      return (
                        <button
                          key={fIdx}
                          type="button"
                          data-testid={`hud-floor-${fIdx + 1}f`}
                          onClick={() => onSwitchFloor(fIdx)}
                          className={`min-h-[28px] px-2 rounded text-[11px] font-mono-num font-bold cursor-pointer ${
                            active
                              ? 'bg-[#183C34] text-[#FDFBF6]'
                              : 'text-[#44525E] hover:bg-[#FDFBF6]/60'
                          }`}
                        >
                          {fIdx + 1}F
                        </button>
                      );
                    })}
                  </div>
                </>
              )}

              <span className="h-4 w-px bg-[rgba(24,32,38,0.12)]" aria-hidden="true" />

              <button
                type="button"
                onClick={onToggleWalls}
                title={settings.wallsVisible ? 'Hide interior & exterior walls' : 'Show walls'}
                className={`ui-btn min-h-[34px] px-2 rounded-md text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer border ${
                  settings.wallsVisible
                    ? 'bg-[#F6F2EA] border-[rgba(24,32,38,0.14)] text-[#182026]'
                    : 'bg-[#FAF1DE] border-[#C4963D]/55 text-[#8A5A0A]'
                }`}
              >
                {settings.wallsVisible ? (
                  <Eye className="w-3.5 h-3.5 text-[#183C34]" />
                ) : (
                  <EyeOff className="w-3.5 h-3.5" />
                )}
                <span>Walls</span>
              </button>

              <span
                title={`Weather: ${weather}`}
                className="inline-flex items-center gap-1 text-xs font-medium text-[#44525E] capitalize"
              >
                {weatherGlyph}
                <span>{weather}</span>
              </span>

              {cleanliness < CLEANLINESS_LOW_THRESHOLD && (
                <span
                  title={`Store cleanliness ${cleanliness}% — clean floors in Store Expand`}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#B45309] font-mono-num"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  {cleanliness}%
                </span>
              )}

              {activeDeliveries > 0 && (
                <span className="text-xs font-medium text-[#B45309] font-mono-num">
                  {activeDeliveries} transit
                </span>
              )}
            </div>
          </div>
        </div>
      )}

      {/* PORTRAIT BOTTOM THUMB-ZONE PRIMARY NAVIGATION BAR */}
      {layout.isPortrait && (
        <nav
          aria-label="Primary workspace navigation"
          data-testid="portrait-workspace-nav"
          className={`fixed bottom-0 left-0 right-0 z-30 pointer-events-auto border-t border-[rgba(24,32,38,0.12)] pb-safe ${
            isBuild ? 'bg-[#EFECE4]' : 'bg-[#FDFBF6]'
          }`}
        >
          <div className="grid grid-cols-3 gap-1.5 px-2.5 pt-1.5 pb-1">
            {navItems.map((item) => {
              const active = workspaceMode === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  data-testid={`nav-${item.id}`}
                  aria-current={active ? 'page' : undefined}
                  onClick={() => onSelectWorkspace(item.id)}
                  className={`ui-btn min-h-[46px] rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap ${
                    active
                      ? 'focus-ring-light bg-[#183C34] text-[#FDFBF6] shadow-xs'
                      : 'bg-[#ECE5D7]/80 text-[#44525E] hover:bg-[#ECE5D7]'
                  }`}
                >
                  {item.icon}
                  {item.label}
                </button>
              );
            })}
          </div>
        </nav>
      )}

      {/* EDITORIAL STORE MENU MODAL */}
      {menuOpen && (
        <div
          className="ui-anim-backdrop fixed inset-0 z-50 bg-[#182026]/42 flex items-start justify-end p-3 sm:p-4 pt-16"
          role="dialog"
          aria-modal="true"
          aria-label="Store menu and settings"
          onClick={closeMenu}
        >
          <div
            className="ui-anim-scale w-full max-w-sm bg-[#FDFBF6] border border-[rgba(24,32,38,0.14)] rounded-xl shadow-2xl overflow-hidden max-h-[82vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-4 py-3 border-b border-[rgba(24,32,38,0.10)]">
              <div className="flex items-center gap-2">
                <Settings className="w-4 h-4 text-[#183C34]" />
                <h2 className="font-display text-lg font-bold text-[#182026]">
                  Store Menu
                </h2>
              </div>
              <button
                type="button"
                aria-label="Close store menu"
                onClick={closeMenu}
                className="min-w-[38px] min-h-[38px] rounded-md hover:bg-[#ECE5D7] inline-flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4 text-[#44525E]" />
              </button>
            </div>

            <div className="p-4 space-y-4 overflow-y-auto drawer-scroll">
              <section className="space-y-2">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-[#64727D]">
                    Offline Save
                  </h3>
                  <span className="font-mono-num text-[11px] text-[#64727D]">
                    {lastSavedTimeLabel ? `Saved ${lastSavedTimeLabel}` : 'Not saved yet'}
                  </span>
                </div>

                <div className="grid grid-cols-1 gap-2">
                  <button
                    type="button"
                    data-testid="menu-save-now"
                    onClick={() => {
                      onSaveNow();
                      setConfirmAction(null);
                    }}
                    className="ui-btn min-h-[44px] px-3 rounded-lg bg-[#183C34] hover:bg-[#122E28] text-[#FDFBF6] font-semibold text-sm inline-flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Save className="w-4 h-4" />
                    Save Now
                  </button>

                  {confirmAction === 'reload' ? (
                    <div className="p-2.5 rounded-lg bg-[#FAF1DE] border border-[#C4963D]/40 space-y-2">
                      <p className="text-xs text-[#6A450A] font-medium">
                        Reload last saved store? Unsaved changes since last save will be lost.
                      </p>
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            onReloadSaved();
                            closeMenu();
                          }}
                          className="min-h-[40px] rounded-md bg-[#B45309] text-white text-xs font-semibold cursor-pointer"
                        >
                          Confirm Reload
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmAction(null)}
                          className="min-h-[40px] rounded-md bg-[#FDFBF6] border border-[rgba(24,32,38,0.14)] text-[#182026] text-xs font-semibold cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmAction('reload')}
                      className="ui-btn min-h-[44px] px-3 rounded-lg bg-[#ECE5D7] hover:bg-[#E1D8C5] text-[#182026] font-semibold text-sm inline-flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <RotateCcw className="w-4 h-4" />
                      Reload Saved Store
                    </button>
                  )}

                  {confirmAction === 'reset' ? (
                    <div className="p-2.5 rounded-lg bg-[#FBEAE7] border border-[#B42318]/35 space-y-2">
                      <p className="text-xs text-[#8D1B12] font-medium">
                        Start a brand-new Day 1 store? Current store progress will be cleared.
                      </p>
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          data-testid="confirm-reset-store"
                          onClick={() => {
                            onResetNewStore();
                            closeMenu();
                          }}
                          className="min-h-[40px] rounded-md bg-[#B42318] text-white text-xs font-semibold cursor-pointer"
                        >
                          Reset Store
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmAction(null)}
                          className="min-h-[40px] rounded-md bg-[#FDFBF6] border border-[rgba(24,32,38,0.14)] text-[#182026] text-xs font-semibold cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmAction('reset')}
                      className="ui-btn min-h-[44px] px-3 rounded-lg border border-[#B42318]/28 bg-[#FDFBF6] hover:bg-[#FBEAE7] text-[#B42318] font-semibold text-sm inline-flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                      New Store / Reset
                    </button>
                  )}
                </div>
              </section>

              <section className="space-y-2.5 pt-3 border-t border-[rgba(24,32,38,0.10)]">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-[#64727D]">
                    Audio Mixer
                  </h3>
                  <button
                    type="button"
                    onClick={onToggleMute}
                    className="text-xs font-semibold text-[#183C34] underline cursor-pointer"
                  >
                    {settings.audio.muted ? 'Unmute All' : 'Mute All'}
                  </button>
                </div>

                {(
                  [
                    { key: 'master', label: 'Master' },
                    { key: 'ambience', label: 'Store Ambience' },
                    { key: 'effects', label: 'Effects' },
                  ] as const
                ).map((ch) => (
                  <label key={ch.key} className="block space-y-1">
                    <div className="flex justify-between text-xs font-medium text-[#44525E]">
                      <span>{ch.label}</span>
                      <span className="font-mono-num">{settings.audio[ch.key]}%</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={settings.audio[ch.key]}
                      onChange={(e) =>
                        onUpdateAudio({ [ch.key]: Number(e.target.value), muted: false })
                      }
                      className="ui-slider w-full cursor-pointer"
                    />
                  </label>
                ))}
              </section>

              <section className="space-y-2 pt-3 border-t border-[rgba(24,32,38,0.10)]">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-[#64727D]">
                    3D Graphics Quality
                  </h3>
                  <span className="text-[11px] font-mono-num text-[#64727D]">
                    Auto: {recommendedQuality.toUpperCase()}
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {(['low', 'medium', 'high'] as GraphicsQuality[]).map((q) => {
                    const active = settings.graphicsQuality === q;
                    return (
                      <button
                        key={q}
                        type="button"
                        onClick={() => onSelectQuality(q)}
                        className={`ui-btn min-h-[40px] rounded-lg text-xs font-semibold capitalize cursor-pointer border ${
                          active
                            ? 'focus-ring-light bg-[#183C34] text-[#FDFBF6] border-[#183C34]'
                            : 'bg-[#F6F2EA] text-[#44525E] border-[rgba(24,32,38,0.12)] hover:bg-[#ECE5D7]'
                        }`}
                      >
                        {q}
                      </button>
                    );
                  })}
                </div>
                <button
                  type="button"
                  data-testid="menu-walls-toggle"
                  aria-pressed={!settings.wallsVisible}
                  onClick={onToggleWalls}
                  className="ui-btn w-full min-h-[42px] px-3 rounded-lg border border-[rgba(24,32,38,0.12)] bg-[#F6F2EA] hover:bg-[#ECE5D7] text-[#182026] text-xs font-semibold flex items-center justify-between cursor-pointer"
                >
                  <span className="inline-flex items-center gap-2">
                    {settings.wallsVisible ? (
                      <Eye className="w-4 h-4 text-[#183C34]" />
                    ) : (
                      <EyeOff className="w-4 h-4 text-[#B45309]" />
                    )}
                    Live View Walls
                  </span>
                  <span className="font-mono-num text-[11px] font-bold text-[#183C34]">
                    {settings.wallsVisible ? 'Visible' : 'Hidden'}
                  </span>
                </button>
              </section>

              <section className="grid grid-cols-2 gap-2 pt-3 border-t border-[rgba(24,32,38,0.10)]">
                <button
                  type="button"
                  onClick={() => {
                    closeMenu();
                    onPauseGame();
                  }}
                  className="ui-btn min-h-[44px] rounded-lg bg-[#ECE5D7] hover:bg-[#E1D8C5] text-[#182026] text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Pause className="w-3.5 h-3.5" />
                  Pause Game
                </button>
                <button
                  type="button"
                  onClick={() => {
                    closeMenu();
                    onReturnTitle();
                  }}
                  className="ui-btn min-h-[44px] rounded-lg border border-[rgba(24,32,38,0.12)] bg-[#FDFBF6] hover:bg-[#ECE5D7] text-[#44525E] text-xs font-semibold cursor-pointer"
                >
                  Title Screen
                </button>
              </section>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
