import React, { useEffect, useState } from 'react';
import {
  FastForward,
  Maximize2,
  Menu,
  Minimize2,
  Pause,
  Play,
  RotateCcw,
  Save,
  Settings,
  Store,
  Trash2,
  Volume2,
  VolumeX,
  Wrench,
  X,
  Compass,
} from 'lucide-react';
import { formatClock } from '../game/simulation';
import { formatMoney, formatMoneyCompact } from '../game/rng';
import type {
  AudioSettings,
  GraphicsQuality,
  StoreState,
  UserSettings,
  WorkspaceMode,
} from '../game/types';
import type { ViewportLayout } from '../hooks/useViewportLayout';

interface TopBarAndNavProps {
  state: StoreState;
  workspaceMode: WorkspaceMode;
  layout: ViewportLayout;
  settings: UserSettings;
  recommendedQuality: GraphicsQuality;
  lastSavedTimeLabel: string | null;
  isFullscreen: boolean;
  fullscreenSupported: boolean;
  onSelectWorkspace: (mode: WorkspaceMode) => void;
  onToggleSpeed: () => void;
  onToggleMute: () => void;
  onUpdateAudio: (patch: Partial<AudioSettings>) => void;
  onSelectQuality: (quality: GraphicsQuality) => void;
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
  onSelectWorkspace,
  onToggleSpeed,
  onToggleMute,
  onUpdateAudio,
  onSelectQuality,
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
  const activeDeliveries = state.orders.filter(
    (o) => o.status !== 'delivered' && o.status !== 'cancelled'
  ).length;

  const navItems: Array<{ id: WorkspaceMode; label: string; icon: React.ReactNode }> = [
    { id: 'floor', label: 'Floor', icon: <Compass className="w-4 h-4 shrink-0" /> },
    { id: 'build', label: 'Build', icon: <Wrench className="w-4 h-4 shrink-0" /> },
    { id: 'store', label: 'Store', icon: <Store className="w-4 h-4 shrink-0" /> },
  ];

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

  return (
    <>
      {/* TOP BAR */}
      <header
        data-testid="top-hud-bar"
        className={`fixed top-0 left-0 right-0 z-30 pointer-events-auto border-b transition-colors ${
          isBuild
            ? 'bg-[#f8fafc] border-[#cbd5e1] text-[#1e293b]'
            : 'bg-[#fbf8f1] border-[#dfd6c5] text-[#1c2430]'
        } ${layout.isCompactHeight ? 'px-2.5 py-1' : 'px-3 sm:px-4 py-1.5'} pt-safe`}
      >
        <div className="flex items-center justify-between gap-2 min-h-[44px]">
          {/* LEFT: Compact Ledger Metrics (unboxed, tabular, single-line) */}
          <div className="flex items-center gap-2 sm:gap-3 min-w-0 overflow-hidden">
            <span
              data-testid="hud-cash"
              className="font-mono-num font-bold text-sm sm:text-base text-[#134b3e] whitespace-nowrap shrink-0"
              title={formatMoney(state.cashCents)}
            >
              {layout.isPortrait
                ? formatMoneyCompact(state.cashCents)
                : formatMoney(state.cashCents)}
            </span>

            <span className="text-[#a89f90] select-none shrink-0" aria-hidden="true">
              ·
            </span>

            <span
              data-testid="hud-clock"
              className="font-mono-num text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0"
            >
              D{state.day} {formatClock(state.minuteOfDay)}
            </span>

            {isBuild ? (
              <span
                data-testid="hud-paused-indicator"
                className="text-xs font-bold text-[#b45309] whitespace-nowrap shrink-0"
              >
                · Paused
              </span>
            ) : (
              <button
                type="button"
                onClick={onToggleSpeed}
                aria-label={`Simulation speed ${state.speed}x, toggle speed`}
                className="ui-btn min-h-[36px] min-w-[44px] px-2 rounded-lg border border-[#d6ccbc] bg-[#f3ede1] hover:bg-[#e8decb] text-[#1c2430] font-mono-num text-xs font-bold inline-flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
              >
                {state.speed === 2 ? (
                  <>
                    <FastForward className="w-3.5 h-3.5 text-[#183a34]" />
                    2×
                  </>
                ) : (
                  <>
                    <Play className="w-3 h-3 text-[#183a34]" />
                    1×
                  </>
                )}
              </button>
            )}

            {layout.isLandscape && !layout.isCompactHeight && activeDeliveries > 0 && (
              <span className="text-xs font-medium text-[#b45309] whitespace-nowrap shrink-0">
                · {activeDeliveries} in transit
              </span>
            )}
          </div>

          {/* CENTER (Landscape only): Floor | Build | Store primary navigation */}
          {layout.isLandscape && (
            <nav
              aria-label="Primary workspace navigation"
              data-testid="landscape-workspace-nav"
              className="flex items-center gap-1 bg-[#ede6d8] p-1 rounded-xl shrink-0 border border-[#dfd6c5]/70"
            >
              {navItems.map((item) => {
                const active = workspaceMode === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    data-testid={`nav-${item.id}`}
                    aria-current={active ? 'page' : undefined}
                    onClick={() => onSelectWorkspace(item.id)}
                    className={`ui-btn min-h-[38px] px-3.5 rounded-lg text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 ${
                      active
                        ? 'focus-ring-light bg-[#183a34] text-[#fbf8f1] shadow-sm'
                        : 'text-[#334155] hover:bg-[#e2d8c5]'
                    }`}
                  >
                    {item.icon}
                    {item.label}
                  </button>
                );
              })}
            </nav>
          )}

          {/* RIGHT: Sound, Fullscreen, Menu utilities */}
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={onToggleMute}
              aria-label={settings.audio.muted ? 'Unmute audio' : 'Mute audio'}
              className="ui-btn min-w-[44px] min-h-[44px] rounded-xl hover:bg-[#ede6d8] text-[#1c2430] inline-flex items-center justify-center cursor-pointer shrink-0"
            >
              {settings.audio.muted ? (
                <VolumeX className="w-4 h-4 text-[#b45309]" />
              ) : (
                <Volume2 className="w-4 h-4 text-[#183a34]" />
              )}
            </button>

            {fullscreenSupported && (
              <button
                type="button"
                onClick={onToggleFullscreen}
                aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
                className="ui-btn min-w-[44px] min-h-[44px] rounded-xl hover:bg-[#ede6d8] text-[#1c2430] inline-flex items-center justify-center cursor-pointer shrink-0"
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
              className={`ui-btn min-w-[44px] min-h-[44px] px-2.5 rounded-xl font-semibold text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 ${
                menuOpen
                  ? 'focus-ring-light bg-[#183a34] text-[#fbf8f1] shadow-sm'
                  : 'bg-[#ede6d8] hover:bg-[#e2d8c5] text-[#1c2430]'
              }`}
            >
              <Menu className="w-4 h-4 shrink-0" />
              {layout.isLandscape && <span>Menu</span>}
            </button>
          </div>
        </div>
      </header>

      {/* PORTRAIT BOTTOM THUMB-ZONE PRIMARY NAVIGATION BAR */}
      {layout.isPortrait && (
        <nav
          aria-label="Primary workspace navigation"
          data-testid="portrait-workspace-nav"
          className={`fixed bottom-0 left-0 right-0 z-30 pointer-events-auto border-t pb-safe ${
            isBuild
              ? 'bg-[#f8fafc] border-[#cbd5e1]'
              : 'bg-[#fbf8f1] border-[#dfd6c5]'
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
                  className={`ui-btn min-h-[46px] rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap ${
                    active
                      ? 'focus-ring-light bg-[#183a34] text-[#fbf8f1] shadow-sm'
                      : 'bg-[#ede6d8]/80 text-[#2b3746] hover:bg-[#e5dccb]'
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

      {/* COMPACT MENU MODAL (Save/Reload/Reset, Audio Mixer, Graphics Quality, Pause) */}
      {menuOpen && (
        <div
          className="ui-anim-backdrop fixed inset-0 z-50 bg-[#18222d]/45 flex items-start justify-end p-3 sm:p-4 pt-16"
          role="dialog"
          aria-modal="true"
          aria-label="Store menu and settings"
          onClick={closeMenu}
        >
          <div
            className="ui-anim-scale w-full max-w-sm bg-[#fbf8f1] border border-[#d6ccbc] rounded-2xl shadow-2xl overflow-hidden max-h-[82vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-4 py-3 border-b border-[#e5ddd0]">
              <div className="flex items-center gap-2">
                <Settings className="w-4 h-4 text-[#183a34]" />
                <h2 className="font-display text-lg font-bold text-[#1c2430]">
                  Store Menu
                </h2>
              </div>
              <button
                type="button"
                aria-label="Close store menu"
                onClick={closeMenu}
                className="min-w-[40px] min-h-[40px] rounded-lg hover:bg-[#ede6d8] inline-flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4 text-[#475569]" />
              </button>
            </div>

            <div className="p-4 space-y-4 overflow-y-auto drawer-scroll">
              {/* Save / Persistence */}
              <section className="space-y-2">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-[#556373]">
                    Offline Save
                  </h3>
                  <span className="font-mono-num text-[11px] text-[#64748b]">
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
                    className="min-h-[44px] px-3 rounded-xl bg-[#183a34] hover:bg-[#132f2a] text-[#fbf8f1] font-semibold text-sm inline-flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Save className="w-4 h-4" />
                    Save Now
                  </button>

                  {confirmAction === 'reload' ? (
                    <div className="p-2.5 rounded-xl bg-[#fef3c7] border border-[#f59e0b]/40 space-y-2">
                      <p className="text-xs text-[#78350f] font-medium">
                        Reload last saved store? Unsaved changes since last save will be lost.
                      </p>
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            onReloadSaved();
                            closeMenu();
                          }}
                          className="min-h-[40px] rounded-lg bg-[#b45309] text-white text-xs font-semibold cursor-pointer"
                        >
                          Confirm Reload
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmAction(null)}
                          className="min-h-[40px] rounded-lg bg-white border border-[#d6ccbc] text-[#1c2430] text-xs font-semibold cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmAction('reload')}
                      className="min-h-[44px] px-3 rounded-xl bg-[#ede6d8] hover:bg-[#e1d8c6] text-[#1c2430] font-semibold text-sm inline-flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <RotateCcw className="w-4 h-4" />
                      Reload Saved Store
                    </button>
                  )}

                  {confirmAction === 'reset' ? (
                    <div className="p-2.5 rounded-xl bg-[#fee2e2] border border-[#ef4444]/40 space-y-2">
                      <p className="text-xs text-[#991b1b] font-medium">
                        Start a brand-new Day 1 store? Current v2 progress will be cleared (legacy v1 backup stays intact).
                      </p>
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          data-testid="confirm-reset-store"
                          onClick={() => {
                            onResetNewStore();
                            closeMenu();
                          }}
                          className="min-h-[40px] rounded-lg bg-[#b91c1c] text-white text-xs font-semibold cursor-pointer"
                        >
                          Reset Store
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmAction(null)}
                          className="min-h-[40px] rounded-lg bg-white border border-[#d6ccbc] text-[#1c2430] text-xs font-semibold cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmAction('reset')}
                      className="min-h-[44px] px-3 rounded-xl border border-[#e5c7c7] bg-white hover:bg-[#fef2f2] text-[#b91c1c] font-semibold text-sm inline-flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                      New Store / Reset
                    </button>
                  )}
                </div>
              </section>

              {/* Audio Mixer */}
              <section className="space-y-2.5 pt-3 border-t border-[#e5ddd0]">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-[#556373]">
                    Audio Mixer
                  </h3>
                  <button
                    type="button"
                    onClick={onToggleMute}
                    className="text-xs font-semibold text-[#183a34] underline cursor-pointer"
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
                    <div className="flex justify-between text-xs font-medium text-[#334155]">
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

              {/* Graphics Quality */}
              <section className="space-y-2 pt-3 border-t border-[#e5ddd0]">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-[#556373]">
                    3D Graphics Quality
                  </h3>
                  <span className="text-[11px] text-[#64748b]">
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
                        className={`ui-btn min-h-[42px] rounded-xl text-xs font-semibold capitalize cursor-pointer border ${
                          active
                            ? 'focus-ring-light bg-[#183a34] text-[#fbf8f1] border-[#183a34] shadow-xs'
                            : 'bg-white text-[#334155] border-[#d6ccbc] hover:bg-[#f3ede1]'
                        }`}
                      >
                        {q}
                        {q === recommendedQuality ? ' ★' : ''}
                      </button>
                    );
                  })}
                </div>
              </section>

              {/* Pause / Title */}
              <section className="grid grid-cols-2 gap-2 pt-3 border-t border-[#e5ddd0]">
                <button
                  type="button"
                  onClick={() => {
                    closeMenu();
                    onPauseGame();
                  }}
                  className="ui-btn min-h-[44px] rounded-xl bg-[#ede6d8] hover:bg-[#e1d8c6] text-[#1c2430] text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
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
                  className="ui-btn min-h-[44px] rounded-xl border border-[#d6ccbc] bg-white hover:bg-[#f3ede1] text-[#475569] text-xs font-semibold cursor-pointer"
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
