# Retail Tycoon — Verified Architecture

## 1. Build & Runtime Toolchain
- **App Entry**: `index.html` -> `src/main.tsx` -> `src/App.tsx`
- **Styling**: `src/index.css` (`@import "tailwindcss";`, `.font-mono-num`, `.pt-safe`, `.pb-safe`, fixed full-viewport shell) + Google Fonts (`Fraunces`, `Plus Jakarta Sans`, `JetBrains Mono`)
- **Vite Config (`vite.config.ts`)**: `@` alias to repo root; `copy-unbundled-src-assets` `closeBundle` plugin for `src/assets`; `DISABLE_HMR === 'true'` disables HMR and file watcher
- **Scripts (`package.json`)**: `dev` (`vite --port=3000 --host=0.0.0.0`), `build` (`vite build`), `preview`, `clean`, `lint` (`tsc --noEmit`); tests run via `tsx --test src/game/simulation.test.ts`

## 2. Layered Module Map

### Headless Simulation Core (`src/game/`)
Zero React/Three/DOM dependencies (except Web Audio in `audio.ts` and guarded `localStorage` in `migration.ts`):
- `types.ts` — Canonical v2 schemas (`StoreState`, `StoreTopology`, `PlacedFixture`, `DisplaySlot`, `SupplierOrder`, `BuildInventory`, `Customer`, `Employee`, `PlayerState`, `SimEvent`, `DaySummary`, `SaveEnvelopeV2`, `UserSettings`)
- `rng.ts` — Deterministic `Mulberry32` PRNG (`SeededRng`) and integer-cent helpers (`toCents`, `formatMoney`, `clampPriceCents`, `nextNickelUp`, `prevNickelDown`)
- `products.ts` & `catalog.ts` — 179-SKU catalogue, 20 categories, 4 suppliers, 10 fixtures, 3 store tiers, 4 shopper profiles, `LEGACY_V1_SKU_MAP`, and `validateCatalogue()`
- `rooms.ts` — Edge-based topology (`horizontalEdges`, `verticalEdges`), flood-fill `detectRooms`, `setRoomZone`, `validateEdgeEdit`, `canPlaceFixture`, `expandTopology`, `getFixtureAccessTiles`, `findGridPath`, `isPointBlockedByInteriorWall`
- `inventory.ts` — Display capacity & slots (`assignDisplaySkuSlot`, `clearDisplaySkuSlot`), class-compatible rack queries & `planRackAllocations`, `depositStockToCompatibleRacks`, `prepareFixtureRemovalOrMove`
- `orders.ts` — `computeOrderLeadMinutes`, `deriveOrderStatus`, `createSupplierOrder`, `orderSingleSku`, `cancelSupplierOrder`, `stepSupplierOrders` (`deliveryApplied` idempotent delivery)
- `buildShop.ts` — `checkoutBuildCart`, `placeFixtureFromInventory`, `moveFixtureToInventory`, `sellInstalledFixture`, `applyFoundationChanges`, `expandStore` (via `simulation.ts`)
- `customers.ts` — `computePriceAppeal`, `computeSpawnIntervalMinutes`, shopper spawn/pick/queue/abandon state machine, `returnCustomerBasketSafely`
- `employees.ts` — Autonomous roles (`idle | cashier | stocker | auto`), committed task state machine, atomic dual-end stocking reservations, `relocateInvalidEntitiesAfterBuild`
- `simulation.ts` — Fixed-step orchestrator (`FIXED_SIM_STEP_SEC = 0.1`, `MAX_FRAME_DELTA_SEC = 0.25`, `IN_GAME_MINUTES_PER_SIM_SEC = 3.5`), player movement & manual restock/checkout, recovery grant, day close & `startNextDay`
- `migration.ts` — `migrateV1ToV2`, `reconcileLoadedState`, serialization, `localStorage` save/load/corrupt backup, and settings persistence
- `audio.ts` — Procedural Web Audio synthesizer (`retailAudio`) with lazy gesture unlock, visibility suspend, and workspace ambience ducking

### Persistent 3D Engine (`src/scene/`)
- `RetailSceneEngine.ts` — Single-instance Three.js renderer mounted in `App.tsx`, `RoomEnvironment` IBL, `low`/`medium`/`high` presets, WebGL2 `fenceSync` + software-WebGL pacing, lighting curve over `minuteOfDay`, procedural store/fixture/character sync, instanced particles, raycasting, and 60Hz `onProjectAnchors` screen-space projection
- `models.ts` — Multi-part procedural meshes (`createFixtureMesh`, `createCustomerMesh`, `createEmployeeMesh`, `createPlayerMesh`, `createProductMesh`) and 14 packaging archetypes
- `textures.ts` — Procedural floor/wall/signage canvas textures and bounded LRU `ProductLabelCache`

### Hooks & UI Shell (`src/hooks/`, `src/components/`, `src/App.tsx`)
- `hooks/useViewportLayout.ts` — `useViewportLayout` (`isPortrait` when `width / height < 1.0`) and `detectRecommendedGraphicsQuality`
- `App.tsx` — Coordinates `StoreState`, settings, `gameMode`, `workspaceMode` (`'floor' | 'build' | 'store'`), 30s & event-driven auto-save, multi-tab `storage` listener, keyboard/joystick controls, and imperative `FloorAnchorsLayer`
- `components/`:
  - `TopBarAndNav.tsx` — Unified landscape header / portrait bottom thumb nav (`Floor`, `Build`, `Store`) + cash, time, open/close, speed
  - `FloorContextPanel.tsx` — Selected fixture/employee inspector & proximity action controls (`FloorAnchorsLayer` + bottom sheet / right rail)
  - `BuildModeView.tsx` — Full-screen light-slate 2.5D SVG floorplan editor (`Shop`, `Place`, `Walls`, `Rooms`)
  - `StoreManagementView.tsx` — Full-screen Warm Retail Ledger (`Overview`, `Stock`, `Staff`, `Finances`, `Operations`)
  - `Modals.tsx`, `TitleOverlay.tsx`, `TouchJoystick.tsx` — Pause/settings, Day Report, Corrupt Save Recovery, Title overlay, virtual mobile joystick

## 3. Cross-Mode Contracts
- `floor`: Live simulation + 3D rendering (`speed`: `0 | 1 | 2`).
- `build`: Simulation clock paused & Three.js draw skipped; edits mutate `buildInventory`, `fixtures`, and `topology`; exiting back to `floor`/`store` runs `relocateInvalidEntitiesAfterBuild`.
- `store`: Simulation continues stepping while Three.js draw is skipped; entering from `floor` invokes `cancelPlayerActiveTask` to release rack/display reservations cleanly.
- Switching into `build` or `store` ducks procedural ambience (`retailAudio.setWorkspaceMode`) to 35% gain (`-9 dB`).
