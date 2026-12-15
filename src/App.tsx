import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, PackagePlus, X } from 'lucide-react';
import { BuildModeView } from './components/BuildModeView';
import {
  FloorAnchorsLayer,
  FloorContextPanel,
  type FloorAnchorsHandle,
} from './components/FloorContextPanel';
import { CorruptSaveModal, DayReportModal, PauseModal } from './components/Modals';
import { StoreManagementView, type StoreSectionId } from './components/StoreManagementView';
import { TitleOverlay } from './components/TitleOverlay';
import { TopBarAndNav } from './components/TopBarAndNav';
import { TouchJoystick } from './components/TouchJoystick';
import { retailAudio } from './game/audio';
import { FIXED_SIM_STEP_SEC, FIXTURES, PRODUCTS } from './game/catalog';
import {
  clearLocalSaveV2,
  loadOrMigrateFromLocalStorage,
  loadUserSettings,
  retryV1MigrationFromBackup,
  SAVE_STORAGE_KEY_V2,
  saveToLocalStorage,
  saveUserSettings,
} from './game/migration';
import { formatMoney } from './game/rng';
import {
  advanceSimulationWithAccumulator,
  applyFoundationChanges,
  assignDisplaySkuSlot,
  assignEmployeeTask,
  cancelPlayerActiveTask,
  cancelSupplierOrder,
  checkoutBuildCart,
  claimRecoveryGrant,
  clearDisplaySkuSlot,
  createInitialState,
  createSupplierOrder,
  expandStore,
  fireEmployee,
  getNearbyFixture,
  getTileZone,
  hireEmployee,
  moveFixtureToInventory,
  movePlayer,
  placeFixtureFromInventory,
  relocateInvalidEntitiesAfterBuild,
  resetProductPrice,
  rotateInstalledFixture,
  sellInstalledFixture,
  setRoomZone,
  startNextDay,
  startPlayerCheckout,
  startPlayerRestock,
  stepProductPriceNickel,
  type BuildCart,
  type FoundationEdgeChange,
} from './game/simulation';
import type {
  AudioSettings,
  EmployeeTask,
  FixtureType,
  GameModeState,
  GraphicsQuality,
  ProductId,
  RoomInfo,
  RoomZone,
  RotationQuarter,
  SimEvent,
  StoreState,
  SupplierId,
  UserSettings,
  WorkspaceMode,
} from './game/types';
import {
  detectRecommendedGraphicsQuality,
  useViewportLayout,
} from './hooks/useViewportLayout';
import {
  RetailSceneEngine,
  type SelectedFloorTarget,
} from './scene/RetailSceneEngine';

function formatSavedTime(iso: string | null): string | null {
  if (!iso) return null;
  try {
    const d = new Date(iso);
    return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  } catch {
    return null;
  }
}

export function App() {
  const layout = useViewportLayout();
  const detectedGfx = useMemo(() => detectRecommendedGraphicsQuality(), []);

  const bootLoad = useMemo(() => loadOrMigrateFromLocalStorage(), []);

  const [corruptModal, setCorruptModal] = useState<{
    message: string;
    hasV1Backup: boolean;
  } | null>(() =>
    bootLoad.corruptDetected
      ? {
          message: bootLoad.error ?? 'Saved store data could not be loaded.',
          hasV1Backup: bootLoad.hasV1Backup,
        }
      : null
  );

  const [hasSavedStore, setHasSavedStore] = useState<boolean>(() => Boolean(bootLoad.state));
  const [storeState, setStoreState] = useState<StoreState>(() =>
    bootLoad.state ?? createInitialState()
  );

  const autoStartParam = useMemo(() => {
    if (typeof window === 'undefined') return false;
    return new URLSearchParams(window.location.search).get('autostart') === '1';
  }, []);

  const [gameMode, setGameMode] = useState<GameModeState>(() =>
    autoStartParam && !bootLoad.corruptDetected ? 'playing' : 'title'
  );
  const [workspaceMode, setWorkspaceMode] = useState<WorkspaceMode>('floor');
  const [storeInitialSection, setStoreInitialSection] = useState<StoreSectionId>('overview');
  const [selectedTarget, setSelectedTarget] = useState<SelectedFloorTarget>(null);

  const [settings, setSettings] = useState<UserSettings>(() =>
    loadUserSettings({
      graphicsQuality: detectedGfx.quality,
      graphicsOverridden: false,
      audio: {
        muted: false,
        master: 80,
        ambience: 38,
        effects: 78,
      },
    })
  );

  const [toast, setToast] = useState<{ id: number; text: string; tone: 'neutral' | 'warn' | 'error' } | null>(null);
  const [lastSavedIso, setLastSavedIso] = useState<string | null>(() =>
    bootLoad.state ? bootLoad.state.savedAtIso : null
  );
  const [isFullscreen, setIsFullscreen] = useState(false);

  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<RetailSceneEngine | null>(null);
  const anchorsRef = useRef<FloorAnchorsHandle | null>(null);

  const stateRef = useRef<StoreState>(storeState);
  const gameModeRef = useRef<GameModeState>(gameMode);
  const workspaceModeRef = useRef<WorkspaceMode>(workspaceMode);
  const simAccumulatorRef = useRef<{ value: number }>({ value: 0 });
  const lastUiSyncRef = useRef<number>(0);
  const lastNearbyFixtureIdRef = useRef<string | null>(null);
  const lastPlayerTaskIdRef = useRef<string | null>(null);
  const lastFootstepDistRef = useRef<number>(0);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback(
    (text: string, tone: 'neutral' | 'warn' | 'error' = 'neutral') => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
      setToast({ id: Date.now(), text, tone });
      toastTimerRef.current = window.setTimeout(() => setToast(null), 3200);
    },
    []
  );

  const persistNow = useCallback(
    (nextState: StoreState, quiet = true) => {
      const res = saveToLocalStorage(nextState);
      if (res.ok) {
        setLastSavedIso(res.savedAtIso);
        setHasSavedStore(true);
        if (!quiet) showToast('Store saved offline.');
      } else if (res.error) {
        showToast(res.error, 'error');
      }
    },
    [showToast]
  );

  const commitState = useCallback(
    (next: StoreState, options: { save?: boolean } = {}) => {
      stateRef.current = next;
      setStoreState(next);
      engineRef.current?.syncState(next);
      if (options.save) persistNow(next, true);
    },
    [persistNow]
  );

  // Apply audio settings & workspace ambience ducking
  useEffect(() => {
    retailAudio.applySettings(settings.audio);
    saveUserSettings(settings);
  }, [settings]);

  useEffect(() => {
    retailAudio.setWorkspaceMode(workspaceMode);
    workspaceModeRef.current = workspaceMode;
    engineRef.current?.setWorkspaceMode(workspaceMode);
  }, [workspaceMode]);

  useEffect(() => {
    gameModeRef.current = gameMode;
    engineRef.current?.setGameMode(gameMode);
  }, [gameMode]);

  useEffect(() => {
    engineRef.current?.setSelectedTarget(selectedTarget);
  }, [selectedTarget]);

  // Show migration notice once if v1 -> v2 occurred
  useEffect(() => {
    if (bootLoad.migratedFromV1) {
      showToast('Store upgraded to v2 — legacy v1 backup saved safely.');
    }
  }, [bootLoad.migratedFromV1, showToast]);

  // Unlock Web Audio cleanly on first user gesture
  useEffect(() => {
    const unlock = () => {
      retailAudio.unlockFromGesture();
    };
    window.addEventListener('pointerdown', unlock, { once: true });
    window.addEventListener('keydown', unlock, { once: true });
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
  }, []);

  // Multi-tab localStorage collision guard
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === SAVE_STORAGE_KEY_V2 && e.newValue) {
        showToast('Store updated in another tab — open Menu to reload if needed.', 'warn');
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [showToast]);

  // Fullscreen listener
  useEffect(() => {
    const onFs = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);

  // Event audio/toast feedback handler
  const handleSimEvents = useCallback(
    (events: SimEvent[]) => {
      for (const ev of events) {
        if (ev.type === 'sale') retailAudio.playSaleChime();
        else if (ev.type === 'restock') retailAudio.playRestockPop();
        else if (ev.type === 'delivery') {
          retailAudio.playDeliveryChime();
          if (ev.label) showToast(ev.label);
        } else if (ev.type === 'door_open') retailAudio.playDoorCue();
        else if (ev.type === 'day_end') {
          retailAudio.playDayComplete();
          persistNow(stateRef.current, true);
        } else if (ev.type === 'grant' && ev.label) {
          showToast(ev.label, 'warn');
        }
      }
    },
    [persistNow, showToast]
  );

  // Mount persistent Three.js RetailSceneEngine ONCE
  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;

    const engine = new RetailSceneEngine(
      mount,
      stateRef.current,
      settings.graphicsQuality,
      {
        onSelectObject: (target) => {
          setSelectedTarget(target);
          if (target) retailAudio.playTap();
        },
        onProjectAnchors: (anchors) => {
          anchorsRef.current?.updateAnchors(anchors);
        },
      }
    );

    engine.setGameMode(gameModeRef.current);
    engine.setWorkspaceMode(workspaceModeRef.current);
    engine.setSimTickHook((rawDt, moveWorldX, moveWorldZ) => {
      if (gameModeRef.current !== 'playing') return;
      if (workspaceModeRef.current === 'build') return;

      let curr = stateRef.current;
      let moved = false;

      if (workspaceModeRef.current === 'floor' && !curr.pendingDayReport) {
        const prevX = curr.player.x;
        const prevZ = curr.player.z;
        const afterMove = movePlayer(curr, moveWorldX, moveWorldZ, rawDt);
        if (afterMove !== curr) {
          curr = afterMove;
          moved = true;
          const dist = Math.hypot(curr.player.x - prevX, curr.player.z - prevZ);
          lastFootstepDistRef.current += dist;
          if (lastFootstepDistRef.current >= 0.95) {
            lastFootstepDistRef.current = 0;
            const zone = getTileZone(
              curr.topology,
              Math.floor(curr.player.x),
              Math.floor(curr.player.z)
            );
            retailAudio.playFootstep(zone);
          }
        }
      }

      const simRes = advanceSimulationWithAccumulator(curr, rawDt, simAccumulatorRef.current);
      const simAlpha = Math.max(0, Math.min(1, simAccumulatorRef.current.value / FIXED_SIM_STEP_SEC));

      if (simRes.stepsExecuted > 0) {
        stateRef.current = simRes.state;
        engine.syncState(simRes.state, simAlpha);
      } else if (moved) {
        stateRef.current = simRes.state;
        engine.syncPlayerVisual(simRes.state.player);
        engine.setSimAlpha(simAlpha);
      } else {
        engine.setSimAlpha(simAlpha);
      }

      if (simRes.events.length > 0) {
        engine.emitEvents(simRes.events);
        handleSimEvents(simRes.events);
      }

      if (simRes.stepsExecuted > 0 || moved) {
        const nearbyId =
          workspaceModeRef.current === 'floor' && !simRes.state.pendingDayReport
            ? getNearbyFixture(simRes.state)?.id ?? null
            : null;
        const taskId = simRes.state.player.activeTask?.id ?? null;
        const uiContextChanged =
          nearbyId !== lastNearbyFixtureIdRef.current || taskId !== lastPlayerTaskIdRef.current;

        const now = performance.now();
        if (
          uiContextChanged ||
          (simRes.stepsExecuted > 0 && now - lastUiSyncRef.current >= 160) ||
          simRes.events.length > 0 ||
          simRes.state.pendingDayReport
        ) {
          lastUiSyncRef.current = now;
          lastNearbyFixtureIdRef.current = nearbyId;
          lastPlayerTaskIdRef.current = taskId;
          setStoreState(simRes.state);
        }
      }
    });

    engineRef.current = engine;
    return () => {
      engine.dispose();
      engineRef.current = null;
    };
    // Intentionally mounted once for persistent WebGL context
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Live graphics quality updates without remounting WebGL
  useEffect(() => {
    engineRef.current?.applyGraphicsQuality(settings.graphicsQuality);
  }, [settings.graphicsQuality]);

  // Background simulation timer when in Store mode (where 3D rAF pauses rendering,
  // RetailSceneEngine still advances simTickHook in its lightweight tick loop, so no double-ticking!)
  // Deterministic 30-second autosave while playing
  useEffect(() => {
    if (gameMode !== 'playing') return;
    const id = window.setInterval(() => {
      persistNow(stateRef.current, true);
    }, 30000);
    return () => window.clearInterval(id);
  }, [gameMode, persistNow]);

  // Cross-Mode Handoff Contract
  const switchWorkspaceMode = useCallback(
    (nextMode: WorkspaceMode) => {
      const prevMode = workspaceModeRef.current;
      if (prevMode === nextMode) return;

      let nextState = stateRef.current;

      // Floor -> Store cancels any active hands-on player timed task cleanly
      if (prevMode === 'floor' && nextMode === 'store' && nextState.player.activeTask) {
        nextState = cancelPlayerActiveTask(nextState);
        showToast('Hands-on task cancelled while reviewing Store ledger.');
      }

      // Leaving Build -> Floor/Store relocates any entities trapped by newly drawn walls/fixtures
      if (prevMode === 'build' && nextMode !== 'build') {
        nextState = relocateInvalidEntitiesAfterBuild(nextState);
      }

      if (nextMode !== 'floor') {
        setSelectedTarget(null);
      }

      commitState(nextState, { save: true });
      setWorkspaceMode(nextMode);
      retailAudio.playTap();
    },
    [commitState, showToast]
  );

  // Proximity hands-on action handler (E / Space / Mobile button)
  const triggerProximityAction = useCallback(() => {
    if (gameModeRef.current !== 'playing' || workspaceModeRef.current !== 'floor') return;
    const curr = stateRef.current;
    if (curr.pendingDayReport) return;
    if (curr.player.activeTask) {
      commitState(cancelPlayerActiveTask(curr));
      showToast('Task cancelled.');
      return;
    }

    const nearby = getNearbyFixture(curr);
    if (!nearby) return;
    const def = FIXTURES[nearby.type];
    if (def.isCheckout) {
      const res = startPlayerCheckout(curr, nearby.id);
      if (res.ok) {
        commitState(res.state);
        retailAudio.playTap();
      } else if (res.error) {
        showToast(res.error, 'warn');
      }
    } else if (def.isDisplay) {
      const res = startPlayerRestock(curr, nearby.id);
      if (res.ok) {
        commitState(res.state);
        retailAudio.playTap();
      } else if (res.error) {
        showToast(res.error, 'warn');
      }
    } else {
      setSelectedTarget({ kind: 'fixture', id: nearby.id });
    }
  }, [commitState, showToast]);

  // Global keyboard shortcuts (disabled while typing inside inputs)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (gameModeRef.current === 'title') return;

      if (e.code === 'Escape') {
        if (selectedTarget) {
          setSelectedTarget(null);
        } else if (gameModeRef.current === 'paused') {
          setGameMode('playing');
        } else {
          setGameMode('paused');
        }
        return;
      }

      if (gameModeRef.current !== 'playing') return;

      if (e.key === '1') switchWorkspaceMode('floor');
      else if (e.key === '2') switchWorkspaceMode('build');
      else if (e.key === '3') switchWorkspaceMode('store');
      else if (e.code === 'KeyP') setGameMode('paused');
      else if (e.code === 'KeyM') {
        setSettings((prev) => ({
          ...prev,
          audio: { ...prev.audio, muted: !prev.audio.muted },
        }));
      } else if (e.code === 'KeyT' && workspaceModeRef.current !== 'build') {
        const curr = stateRef.current;
        commitState({ ...curr, speed: curr.speed === 1 ? 2 : 1 });
      } else if (
        (e.code === 'KeyE' || e.code === 'Space') &&
        workspaceModeRef.current === 'floor'
      ) {
        e.preventDefault();
        triggerProximityAction();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [commitState, selectedTarget, switchWorkspaceMode, triggerProximityAction]);

  /* ---- ACTION HANDLERS ---- */
  const handleStartFromTitle = (fresh: boolean) => {
    retailAudio.unlockFromGesture();
    if (fresh) {
      clearLocalSaveV2();
      const next = createInitialState();
      commitState(next, { save: true });
    }
    setWorkspaceMode('floor');
    setGameMode('playing');
  };

  const handleAssignDisplaySku = (fixtureId: string, skuId: ProductId) => {
    const res = assignDisplaySkuSlot(stateRef.current, fixtureId, skuId);
    if (res.ok) {
      commitState(res.state);
      retailAudio.playTap();
    } else if (res.error) {
      showToast(res.error, 'warn');
    }
  };

  const handleClearDisplaySlot = (fixtureId: string, skuId: ProductId) => {
    const res = clearDisplaySkuSlot(stateRef.current, fixtureId, skuId);
    if (res.ok) {
      commitState(res.state);
      retailAudio.playTap();
      showToast('Slot cleared and stock returned to Storage.');
    } else if (res.error) {
      showToast(res.error, 'error');
    }
  };

  const handleStartRestock = (fixtureId: string, skuId?: ProductId) => {
    const res = startPlayerRestock(stateRef.current, fixtureId, skuId, {
      bypassReachCheck: true,
    });
    if (res.ok) {
      commitState(res.state);
      retailAudio.playTap();
    } else if (res.error) {
      showToast(res.error, 'warn');
    }
  };

  const handleStartCheckout = (fixtureId: string) => {
    const res = startPlayerCheckout(stateRef.current, fixtureId, {
      bypassReachCheck: true,
    });
    if (res.ok) {
      commitState(res.state);
      retailAudio.playTap();
    } else if (res.error) {
      showToast(res.error, 'warn');
    }
  };

  const handleCheckoutBuildCart = (cart: BuildCart): boolean => {
    const res = checkoutBuildCart(stateRef.current, cart);
    if (res.ok) {
      commitState(res.state, { save: true });
      retailAudio.playPlaceThump();
      showToast(`Purchased Build Shop items (-${formatMoney(res.spentCents)}).`);
      return true;
    }
    if (res.error) {
      retailAudio.playBuildInvalid();
      showToast(res.error, 'error');
    }
    return false;
  };

  const handlePlaceFromInventory = (
    type: FixtureType,
    gridX: number,
    gridZ: number,
    rotation: RotationQuarter
  ): boolean => {
    const res = placeFixtureFromInventory(stateRef.current, type, gridX, gridZ, rotation);
    if (res.ok) {
      commitState(res.state);
      retailAudio.playPlaceThump();
      return true;
    }
    if (res.error) {
      retailAudio.playBuildInvalid();
      showToast(res.error, 'error');
    }
    return false;
  };

  const handleRotateFixture = (fixtureId: string): boolean => {
    const res = rotateInstalledFixture(stateRef.current, fixtureId);
    if (res.ok) {
      commitState(res.state, { save: true });
      retailAudio.playTap();
      return true;
    }
    if (res.error) {
      retailAudio.playBuildInvalid();
      showToast(res.error, 'error');
    }
    return false;
  };

  const handleMoveFixtureToInventory = (fixtureId: string) => {
    const res = moveFixtureToInventory(stateRef.current, fixtureId);
    if (res.ok) {
      commitState(res.state);
      retailAudio.playTap();
      showToast('Moved fixture to Build Inventory ($0).');
    } else if (res.error) {
      retailAudio.playBuildInvalid();
      showToast(res.error, 'error');
    }
  };

  const handleSellFixture = (fixtureId: string) => {
    const res = sellInstalledFixture(stateRef.current, fixtureId);
    if (res.ok) {
      commitState(res.state, { save: true });
      retailAudio.playSaleChime();
      showToast(
        res.warning ?? `Sold fixture (+${formatMoney(res.refundCents)}).`,
        res.warning ? 'warn' : 'neutral'
      );
    } else if (res.error) {
      retailAudio.playBuildInvalid();
      showToast(res.error, 'error');
    }
  };

  const handleApplyFoundationChanges = (changes: FoundationEdgeChange[]): boolean => {
    const res = applyFoundationChanges(stateRef.current, changes);
    if (res.ok) {
      commitState(res.state, { save: true });
      retailAudio.playPlaceThump();
      showToast('Floorplan walls & doors updated.');
      return true;
    }
    if (res.error) {
      retailAudio.playBuildInvalid();
      showToast(res.error, 'error');
    }
    return false;
  };

  const handleSetRoomZone = (room: RoomInfo, zone: RoomZone) => {
    const res = setRoomZone(stateRef.current, room.id, zone);
    if (res.ok) {
      commitState(res.state, { save: true });
      retailAudio.playTap();
      showToast(`Room zoned as ${zone === 'storage' ? 'Storage Room' : 'Retail Floor'}.`);
    } else if (res.error) {
      retailAudio.playBuildInvalid();
      showToast(res.error, 'error');
    }
  };

  const handlePlaceSupplierOrder = (
    supplierId: SupplierId,
    items: Array<{ skuId: ProductId; cases: number }>
  ): boolean => {
    const res = createSupplierOrder(stateRef.current, supplierId, items);
    if (res.ok && res.order) {
      commitState(res.state, { save: true });
      retailAudio.playTap();
      showToast(
        `Order dispatched (${res.order.totalCases} cases, ETA ${res.order.totalTransitMinutes}m).`
      );
      return true;
    }
    if (res.error) showToast(res.error, 'error');
    return false;
  };

  const handleCancelOrder = (orderId: string) => {
    const res = cancelSupplierOrder(stateRef.current, orderId);
    if (res.ok) {
      commitState(res.state, { save: true });
      retailAudio.playTap();
      showToast('Order cancelled — 100% refunded and rack capacity released.');
    } else if (res.error) {
      showToast(res.error, 'warn');
    }
  };

  const handleHireEmployee = () => {
    const res = hireEmployee(stateRef.current, 'idle');
    if (res.ok) {
      commitState(res.state, { save: true });
      retailAudio.playTap();
      showToast('Associate hired — assign a role to put them to work.');
    } else if (res.error) {
      showToast(res.error, 'warn');
    }
  };

  const handleAssignEmployeeTask = (employeeId: string, task: EmployeeTask) => {
    commitState(assignEmployeeTask(stateRef.current, employeeId, task));
    retailAudio.playTap();
  };

  const handleFireEmployee = (employeeId: string) => {
    commitState(fireEmployee(stateRef.current, employeeId), { save: true });
    if (selectedTarget?.kind === 'employee' && selectedTarget.id === employeeId) {
      setSelectedTarget(null);
    }
    showToast('Associate dismissed.');
  };

  const handleExpandStore = () => {
    const res = expandStore(stateRef.current);
    if (res.ok) {
      commitState(res.state, { save: true });
      retailAudio.playDayComplete();
      showToast(`Store expanded to ${res.state.gridWidth}×${res.state.gridDepth}!`);
    } else if (res.error) {
      showToast(res.error, 'error');
    }
  };

  const handleClaimGrant = () => {
    const res = claimRecoveryGrant(stateRef.current);
    if (res.ok) {
      commitState(res.state, { save: true });
      retailAudio.playSaleChime();
      showToast('Small Business Recovery Grant credited.');
    }
  };

  const handleReloadSaved = () => {
    const loaded = loadOrMigrateFromLocalStorage();
    if (loaded.state) {
      commitState(loaded.state);
      setSelectedTarget(null);
      showToast('Reloaded last saved store.');
    } else {
      showToast('No saved store found on this device.', 'warn');
    }
  };

  const handleResetNewStore = () => {
    clearLocalSaveV2();
    const fresh = createInitialState();
    commitState(fresh, { save: true });
    setSelectedTarget(null);
    setWorkspaceMode('floor');
    showToast('Started a fresh Day 1 store.');
  };

  const handleToggleFullscreen = () => {
    if (!document.fullscreenEnabled) return;
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    } else {
      document.documentElement.requestFullscreen().catch(() => {});
    }
  };

  // Nearby fixture prompt for Floor hands-on interaction
  const nearbyFixture = useMemo(() => {
    if (gameMode !== 'playing' || workspaceMode !== 'floor') return null;
    return getNearbyFixture(storeState);
  }, [gameMode, workspaceMode, storeState]);

  const activeTask = storeState.player.activeTask;
  const fullscreenSupported =
    typeof document !== 'undefined' && Boolean(document.fullscreenEnabled);

  return (
    <div
      className="relative w-full h-full overflow-hidden select-none"
      data-game-mode={gameMode}
      data-workspace-mode={workspaceMode}
      data-layout={layout.isPortrait ? 'portrait' : 'landscape'}
    >
      {/* Persistent 3D WebGL Canvas Mount */}
      <div
        ref={mountRef}
        data-testid="floor-3d-canvas"
        className={`fixed inset-0 z-0 ${workspaceMode === 'floor' ? 'visible' : 'invisible'}`}
      />

      {/* World-Anchored 60Hz Floor Indicators */}
      {gameMode === 'playing' && workspaceMode === 'floor' && (
        <FloorAnchorsLayer
          ref={anchorsRef}
          onClickAnchorFixture={(fixtureId) =>
            setSelectedTarget({ kind: 'fixture', id: fixtureId })
          }
        />
      )}

      {/* Title Screen */}
      {gameMode === 'title' && !corruptModal && (
        <TitleOverlay
          hasSavedStore={hasSavedStore}
          savedDay={storeState.day}
          savedCashCents={storeState.cashCents}
          onStart={handleStartFromTitle}
        />
      )}

      {/* Persistent Top HUD & Independent Portrait/Landscape Mode Navigation */}
      {gameMode !== 'title' && (
        <TopBarAndNav
          state={storeState}
          workspaceMode={workspaceMode}
          layout={layout}
          settings={settings}
          recommendedQuality={detectedGfx.quality}
          lastSavedTimeLabel={formatSavedTime(lastSavedIso)}
          isFullscreen={isFullscreen}
          fullscreenSupported={fullscreenSupported}
          onSelectWorkspace={switchWorkspaceMode}
          onToggleSpeed={() =>
            commitState({ ...stateRef.current, speed: stateRef.current.speed === 1 ? 2 : 1 })
          }
          onToggleMute={() =>
            setSettings((prev) => ({
              ...prev,
              audio: { ...prev.audio, muted: !prev.audio.muted },
            }))
          }
          onUpdateAudio={(patch: Partial<AudioSettings>) =>
            setSettings((prev) => ({
              ...prev,
              audio: { ...prev.audio, ...patch },
            }))
          }
          onSelectQuality={(quality: GraphicsQuality) =>
            setSettings((prev) => ({
              ...prev,
              graphicsQuality: quality,
              graphicsOverridden: true,
            }))
          }
          onToggleFullscreen={handleToggleFullscreen}
          onSaveNow={() => persistNow(stateRef.current, false)}
          onReloadSaved={handleReloadSaved}
          onResetNewStore={handleResetNewStore}
          onPauseGame={() => setGameMode('paused')}
          onReturnTitle={() => {
            persistNow(stateRef.current, true);
            setGameMode('title');
          }}
        />
      )}

      {/* FLOOR MODE CONTROLS: Joystick, Contextual Action & Object Inspector */}
      {gameMode === 'playing' && workspaceMode === 'floor' && (
        <>
          <FloorContextPanel
            state={storeState}
            selectedTarget={selectedTarget}
            layout={layout}
            onClose={() => setSelectedTarget(null)}
            onAssignDisplaySku={handleAssignDisplaySku}
            onClearDisplaySlot={handleClearDisplaySlot}
            onStartRestock={handleStartRestock}
            onStartCheckout={handleStartCheckout}
            onAssignEmployeeTask={handleAssignEmployeeTask}
            onOpenStoreStock={() => {
              setStoreInitialSection('order');
              switchWorkspaceMode('store');
            }}
            onQuickBuySku={(skuId) => {
              const p = PRODUCTS[skuId];
              if (p) {
                handlePlaceSupplierOrder(p.supplierId, [{ skuId, cases: 1 }]);
                showToast(`Quick ordered 1 case of ${p.shortName}.`);
              }
            }}
          />

          {/* Bottom-left Touch Joystick (mobile/touch or portrait) */}
          {(layout.isPortrait || layout.isTouchCoarse) && !selectedTarget && (
            <div
              className={`fixed left-3.5 z-20 pointer-events-none ${
                layout.isPortrait ? 'bottom-[80px]' : 'bottom-4'
              }`}
            >
              <TouchJoystick
                onChange={(x, z) => engineRef.current?.setJoystickInput(x, z)}
              />
            </div>
          )}

          {/* Active Timed Task Bar or Proximity Hands-On Action Button */}
          <div
            className={`fixed right-3.5 z-20 pointer-events-none flex flex-col items-end gap-2 ${
              layout.isPortrait
                ? selectedTarget
                  ? 'top-[62px]'
                  : 'bottom-[88px]'
                : 'bottom-4'
            }`}
          >
            {activeTask ? (
              <div className="ui-anim-scale pointer-events-auto px-3.5 py-2 rounded-xl bg-[#183a34] text-[#fbf8f1] border border-[#d4a853] shadow-lg flex items-center gap-3">
                <div>
                  <div className="text-xs font-bold">
                    {activeTask.kind === 'restock'
                      ? `Stocking ${activeTask.skuId ? PRODUCTS[activeTask.skuId]?.shortName : ''} (+${activeTask.unitsStockedSoFar ?? 0})`
                      : 'Ringing Up Shopper'}
                  </div>
                  <div className="mt-1 h-1.5 w-32 rounded-full bg-white/25 overflow-hidden">
                    <div
                      className="h-full bg-[#e6be67] transition-all"
                      style={{
                        width: `${
                          activeTask.kind === 'restock'
                            ? Math.min(
                                100,
                                Math.round(
                                  ((storeState.fixtures
                                    .find((f) => f.id === activeTask.fixtureId)
                                    ?.slots.find((s) => s.skuId === activeTask.skuId)?.qty ?? 0) /
                                    10) *
                                    100
                                )
                              )
                            : Math.min(
                                100,
                                Math.round(
                                  (activeTask.elapsedMinutes / Math.max(1, activeTask.totalMinutes)) * 100
                                )
                              )
                        }%`,
                      }}
                    />
                  </div>
                </div>
                <button
                  type="button"
                  aria-label="Cancel active task"
                  onClick={() => commitState(cancelPlayerActiveTask(stateRef.current))}
                  className="ui-btn focus-ring-light min-w-[36px] min-h-[36px] rounded-lg bg-white/15 hover:bg-white/25 inline-flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            ) : (
              nearbyFixture &&
              (FIXTURES[nearbyFixture.type].isDisplay || FIXTURES[nearbyFixture.type].isCheckout) && (
                <button
                  type="button"
                  data-testid="proximity-action-btn"
                  onClick={triggerProximityAction}
                  className="ui-anim-scale ui-btn focus-ring-light pointer-events-auto min-h-[46px] px-4 rounded-xl bg-[#183a34] hover:bg-[#132f2a] text-[#fbf8f1] border border-[#d4a853]/70 shadow-lg text-xs font-semibold inline-flex items-center gap-2 cursor-pointer whitespace-nowrap"
                >
                  {FIXTURES[nearbyFixture.type].isCheckout ? (
                    <>
                      <CheckCircle2 className="w-4 h-4 text-[#e6be67]" />
                      Ring Up (E)
                    </>
                  ) : (
                    <>
                      <PackagePlus className="w-4 h-4 text-[#e6be67]" />
                      Restock {FIXTURES[nearbyFixture.type].shortName} (E)
                    </>
                  )}
                </button>
              )
            )}
          </div>
        </>
      )}

      {/* FULL-SCREEN PAUSED 2.5D FLOORPLAN BUILD MODE */}
      {gameMode === 'playing' && workspaceMode === 'build' && (
        <BuildModeView
          state={storeState}
          layout={layout}
          onCheckoutBuildCart={handleCheckoutBuildCart}
          onPlaceFromInventory={handlePlaceFromInventory}
          onRotateFixture={handleRotateFixture}
          onMoveFixtureToInventory={handleMoveFixtureToInventory}
          onSellFixture={handleSellFixture}
          onApplyFoundationChanges={handleApplyFoundationChanges}
          onSetRoomZone={handleSetRoomZone}
        />
      )}

      {/* FULL-SCREEN LIVE WARM RETAIL LEDGER STORE MANAGEMENT MODE */}
      {gameMode === 'playing' && workspaceMode === 'store' && (
        <StoreManagementView
          state={storeState}
          layout={layout}
          initialSection={storeInitialSection}
          onStepPrice={(skuId, dir) =>
            commitState(stepProductPriceNickel(stateRef.current, skuId, dir))
          }
          onResetPrice={(skuId) =>
            commitState(resetProductPrice(stateRef.current, skuId))
          }
          onPlaceSupplierOrder={handlePlaceSupplierOrder}
          onCancelOrder={handleCancelOrder}
          onHireEmployee={handleHireEmployee}
          onAssignEmployeeTask={handleAssignEmployeeTask}
          onFireEmployee={handleFireEmployee}
          onExpandStore={handleExpandStore}
          onClaimGrant={handleClaimGrant}
        />
      )}

      {/* TOAST FEEDBACK */}
      {toast && (
        <div
          key={toast.id}
          role="status"
          aria-live="polite"
          className={`ui-anim-toast fixed left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-xl shadow-lg text-xs font-semibold max-w-[90vw] text-center pointer-events-none ${
            layout.isPortrait ? 'top-[62px]' : 'top-[68px]'
          } ${
            toast.tone === 'error'
              ? 'bg-[#b91c1c] text-white'
              : toast.tone === 'warn'
              ? 'bg-[#b45309] text-white'
              : 'bg-[#183a34] text-[#fbf8f1]'
          }`}
        >
          {toast.text}
        </div>
      )}

      {/* MODALS */}
      {gameMode === 'paused' && (
        <PauseModal
          state={storeState}
          onResume={() => setGameMode('playing')}
          onSaveNow={() => persistNow(stateRef.current, false)}
          onReturnTitle={() => {
            persistNow(stateRef.current, true);
            setGameMode('title');
          }}
        />
      )}

      {gameMode === 'playing' && storeState.pendingDayReport && (
        <DayReportModal
          state={storeState}
          report={storeState.pendingDayReport}
          onClaimGrant={handleClaimGrant}
          onStartNextDay={() => {
            const next = startNextDay(stateRef.current);
            commitState(next, { save: true });
            retailAudio.playTap();
          }}
        />
      )}

      {corruptModal && (
        <CorruptSaveModal
          message={corruptModal.message}
          hasV1Backup={corruptModal.hasV1Backup}
          onStartFresh={() => {
            clearLocalSaveV2();
            const fresh = createInitialState();
            commitState(fresh, { save: true });
            setCorruptModal(null);
            setGameMode('playing');
          }}
          onRetryV1Migration={() => {
            const retried = retryV1MigrationFromBackup();
            if (retried.state) {
              commitState(retried.state, { save: true });
              setCorruptModal(null);
              setGameMode('playing');
              showToast('Legacy v1 store migrated successfully.');
            } else {
              showToast(retried.error ?? 'Legacy backup could not be migrated.', 'error');
            }
          }}
        />
      )}
    </div>
  );
}

export default App;
