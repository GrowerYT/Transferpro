# Retail Tycoon — Proofed Feature Backlog Audit & Expanded Implementation Plan

**Source plan reviewed:** `implementation_plan (82).md`  
**Baseline reviewed:** `retail-tycoon-master-build-dec-15-2026-6-19-34-pm.zip`  
**Related requirements source:** `Retail_Tycoon_Feature_Backlog_Update_Prompt_Proofed_Expanded.txt`  
**Review status:** Read-only document review and baseline cross-check. No game source files have been modified.

---

## 1. Executive assessment

The Studio Agent's plan is a useful high-level outline, but it is **not yet a sufficiently complete or safe implementation plan**. It correctly identifies the 11 feature IDs, the major spatial/time/rendering subsystems, and the need for user decisions before implementation. However, it compresses several distinct requirements, turns some unresolved choices into proposed architecture, omits important migration and gameplay contracts, and labels some work as “zero risk” without evidence.

The most important corrections are:

1. **Preserve authorization status exactly.** B008, B012, B013, B025 and B068 are approved *concept directions only*. Their mechanics are unspecified. B333–B338 remain proposals, not approved for implementation. This audit does not authorize implementation of either group.
2. **Do not assume the B333 world origin or starter coordinates.** A fixed 50×50 coordinate system and starter chunk coordinate `(4,4)` are design proposals, not user decisions. The required starting land is a square 2×2 chunk region (10×10 tiles), with a basic starter store generated inside it. Acquired chunks must extend the connected store footprint automatically.
3. **Correct B338's day-boundary model.** The new day begins at midnight (00:00), not at the next opening time. The 10:00 AM–10:00 PM schedule is the proposed default operating window; six upgrades add one operating hour each, up to 18 hours. The precise way those extra hours are distributed remains unresolved. Settlement timing is also unresolved.
4. **Do not conflate physical walls, floor tiles, and visual visibility.** The baseline Three.js `interiorWallsGroup` currently receives the base floor, floor tiles, and interior wall geometry. Hiding that entire group would hide the floor. The plan correctly spots the risk but needs to specify a safe separation and preserve collision/topology independently of rendering.
5. **The current plan omits save migration detail.** Existing saves may have 10×10, 12×12 or 14×14 footprints and live game state. They must not be reset, shrunk, or silently reinterpreted when chunk topology is introduced.
6. **“Zero save schema risk” is too strong.** B335/B337 may avoid a gameplay save migration if implemented as transient presentation, but a persisted visibility preference or user-facing settings would change settings persistence. B334 may need camera/UI state but should not require game-world schema changes if strictly transient.
7. **The roadmap is too coarse.** It does not show prerequisites, feature-specific dependencies, verification gates, or how B025 interacts with B333. It also places complex gameplay features in an arbitrary order without first completing their design requirements.

The revised plan below separates verified baseline facts, user-stated requirements, technical recommendations, and unresolved decisions.

---

## 2. Scope, authority and status

### 2.1 Feature authorization matrix

| ID | Feature | Current status | What this audit permits |
|---|---|---|---|
| B008 | Environmental Effects | Approved concept direction only | Inspect and specify; do not invent mechanics or implement |
| B012 | Customer Reviews | Approved concept direction only | Inspect rating/customer systems and identify decisions |
| B013 | Marketing Campaigns | Approved concept direction only | Inspect customer/economy systems and identify decisions |
| B025 | Multiple Floors | Approved concept direction only | Inspect architecture and identify decisions |
| B068 | Self-Checkout Machines | Approved concept direction only | Inspect checkout/inventory/economy systems and identify decisions |
| B333 | Chunk-Based Land Expansion | Proposed; not approved for implementation | Preserve stated requirements; resolve unknowns |
| B334 | 3D Store Ghost View | Proposed; not approved for implementation | Preserve stated requirements; resolve unknowns |
| B335 | Live View Wall Visibility Toggle | Proposed; not approved for implementation | Preserve stated requirements; resolve unknowns |
| B336 | Progressive Product Range Unlocking | Proposed; not approved for implementation | Preserve stated requirements; resolve unknowns |
| B337 | Visual Shelving Compatibility Indicators | Proposed; not approved for implementation | Preserve stated requirements; resolve unknowns |
| B338 | Continuous 24-Hour Time & Store Operating Hours | Proposed; not approved for implementation | Preserve stated requirements; resolve unknowns |

A decision about one detail does not approve the whole feature. A feature's inclusion in an advisory roadmap does not grant implementation authority. Do not edit code, change saves, or remove existing behavior as part of this planning task.

---

## 3. Verified baseline — corrections and precision

The source archive is an established React 19 + TypeScript + Vite + Three.js, local-first, single-player project. It uses localStorage persistence. The following are baseline facts relevant to this plan:

### 3.1 State, topology and persistence

- `src/game/types.ts` defines `StoreState` and `StoreTopology`. The current topology is dimension-based and contains horizontal/vertical edge data, tile zones and a topology version. There is no established chunk ownership model or floor index in the baseline type structure inspected.
- `StoreState` includes store tier, grid dimensions, cash, day, `minuteOfDay`, speed, topology, fixtures, inventory, supplier orders, employees, customers, daily counters/history and a pending day report.
- `src/game/simulation.ts` declares `SAVE_VERSION = 2`; `src/game/migration.ts` handles save reconciliation and version migration.
- Store dimensions are currently tier-based: 10×10, 12×12 and 14×14. Store tiers also affect non-spatial benefits such as rent, staff limits, customer limits, spawn interval and category progression. A new land system must not silently erase or rebalance these tier benefits.
- Existing saves contain more than a grid: fixtures, inventory, orders, staff, cash, ratings, history, daily state and player progress must be preserved.

### 3.2 Simulation and clock

- `src/game/catalog.ts` currently defines the baseline opening at 08:00, last entry at 19:30 and closing at 20:00. The current daily wage constant is $40. These are **existing baseline values**, not the requested B338 target schedule.
- `src/game/simulation.ts` currently closes the day at the configured closing boundary, settles daily costs, creates a `DailyReport`, sets `pendingDayReport`, and clamps the clock to closing.
- `advanceSimulationWithAccumulator()` stops advancing while a pending report exists. The UI presents a day-report modal and a manual next-day action.
- `startNextDay()` currently increments the day and sets the clock to `OPENING_MINUTE` (currently 08:00), resets daily counters and recovery-grant eligibility, clears customers, repositions staff and player, and resets spawn cooldown.
- The application simulation loop pauses in Build workspace; Store management workspace continues simulation. This distinction must remain explicit when designing closed-hours play and any Quick Forward feature.

### 3.3 Scene and wall rendering

- `src/scene/RetailSceneEngine.ts` has separate `architectureGroup` and `interiorWallsGroup` scene groups.
- The baseline `interiorWallsGroup` receives the base floor and floor tiles as well as interior wall geometry. Therefore, the plan's warning is valid: simply hiding the entire group could hide floor surfaces as well as walls.
- The architecture group contains exterior/store architecture elements. Do not assume all visible wall meshes belong to a single group without checking the actual mesh creation and update paths.
- The normal Floor camera follows the player. Its existing pointer/camera behavior must not be reused for Ghost View if that would cause orbit/rotation instead of the requested drag-pan.
- The current lighting arc is tied to the existing 08:00–20:00 day window and must be revised to represent the full 00:00–24:00 cycle if B338 is approved.

### 3.4 Catalogue and checkout

- The catalogue currently contains 20 categories and 179 product SKUs.
- Product definitions already contain `compatibleDisplayTypes`, `primaryDisplayType` and `displayFamilyLabel`; these are the canonical metadata sources for B337.
- `src/game/inventory.ts` includes `CATEGORY_TIER_REQUIREMENTS`, secure-cabinet early unlock behavior for CAT-09/CAT-20, and product orderability checks tied to compatible installed storage racks.
- Canonical product IDs are used through ordering, storage, display and sales. B336 must extend this progression without duplicating products or bypassing the existing inventory pipeline.
- The existing game supports cashier employees and player-operated checkout. The inspected baseline does not establish a self-checkout station mechanic; do not treat an ordinary checkout fixture as proof that B068 already exists.

---

## 4. Corrected product and architecture decisions

The Studio Agent's Section 3 mixes firm requirements with design proposals. Use this corrected classification:

| Area | Confirmed requirement | Recommendation / unresolved choice |
|---|---|---|
| B333 coordinate system | 10×10 chunk world; each chunk is 5×5 tiles; maximum 50×50 tiles; starting land is a square 2×2 chunk area | Fixed origin vs. translated/bounded coordinates, exact starter chunk coordinates and adjacency rule remain undecided |
| B333 expansion | Only neighboring chunks may be acquired; owned land must remain one connected region; acquiring a chunk extends the store footprint across that chunk automatically | Define 4-way vs. 8-way adjacency, purchase formula, edge/entrance/room generation and save conversion |
| B338 clock | Continuous 24-hour clock; day index rolls at 00:00; default store hours 10:00–22:00; six upgrades add one operating hour each, maximum 18 operating hours | Decide whether added hours extend closing, move opening earlier, or allow schedule selection |
| B338 payroll | Use the user's exact overtime formula and each employee's configured base daily salary | Decide the settlement boundary, shift rules and rounding rule at sub-cent precision |
| B335 visibility | Visual-only toggle; must not modify topology, collision, room detection, pathfinding, door logic or persistence of the store layout | Decide whether it hides exterior walls, interior partitions, or both; decide whether the preference persists |
| B334 Ghost View | Separate mode inside Build Mode; fixed diagonal angled top-down view; drag pans in drag direction; no player/NPC actors; no free camera rotation; existing 2.5D SVG editor remains | Decide whether Ghost View is read-only or supports build interaction; define wall defaults, zoom and pan bounds |
| B337 compatibility | Use existing product compatibility metadata and display consistent indicators in Order Menu and Building Mode | Decide icon language, text/tooltip, color treatment and how to represent multiple compatible types |
| B336 progression | Unlock categories and individual product types; locked items cannot be ordered; unlocked items become orderable/sellable | Define “product type” granularity, costs, prerequisites, sequence and relationship to current tier/cabinet/rack gates |
| B025 floors | Multiple floors are desired as a concept | Stairs/escalators/elevators, floor footprint rules, navigation, room/fixture constraints and cross-floor logistics are all unspecified |

**Do not hard-code** `(4,4)` as the starter coordinate, a 4-way or 8-way adjacency rule, a particular land price curve, or a particular floor traversal system. Those are not confirmed user decisions.

---

## 5. Feature-by-feature audit and missing detail

### B008 — Environmental Effects

**Known:** The concept is approved for further development only. No environmental effect types, formulas, triggers or consequences were specified.

**Audit targets:** simulation time/weather/environment state (if any), scene lighting and ambient systems, store cleanliness/maintenance (if any), customer satisfaction, staff tasks, economy and save persistence.

**Missing decisions:** Which environmental phenomena are in scope; whether they are cosmetic or affect gameplay; trigger/frequency model; player controls and mitigation; effects on customers, staff, products or fixtures; costs; UI feedback; pause/closed-hours behavior; accessibility and performance expectations.

**Guardrail:** Do not invent weather, hazards, random calamities, product spoilage or penalties. Report only what the baseline demonstrably supports.

### B012 — Customer Reviews

**Known:** Customer reviews are a concept direction. The baseline has an aggregate numeric store rating (1.0–5.0) and rating changes associated with customer/staff/simulation behavior; no individual review-record feature has been established by the evidence reviewed.

**Audit targets:** customer lifecycle and satisfaction, rating delta calculation, daily reports/history, customer profiles, management UI and persistence.

**Missing decisions:** Review scale and content; whether reviews are per customer, sampled or aggregated; frequency and timing; rating calculation/weighting; retention/history; moderation or fixed text templates; whether reviews affect reputation, demand, unlocks or campaigns; UI location and filtering.

**Guardrail:** Do not duplicate or silently replace the existing aggregate rating. No invented text generation, review cadence, rewards or rating formula.

### B013 — Marketing Campaigns

**Known:** Campaign mechanics are unspecified. Customer spawning, shopper profiles, pricing and store rating already exist and are potential integration points.

**Audit targets:** customer spawn scheduling and caps, shopper profiles, demand multipliers, product/category availability, price sensitivity, economy, store rating and daily reporting.

**Missing decisions:** Campaign types; target audience/category; purchase cost and payment timing; duration and cooldown; reach/customer-volume effect; conversion or basket effect; stacking and cancellation; campaign UI; reporting/measurement; interaction with closed hours and store capacity.

**Guardrail:** Do not add a spawn multiplier, campaign price, duration or return-on-investment formula without user approval. Marketing must not bypass customer caps, opening hours or inventory availability.

### B025 — Multiple Floors

**Known:** Multiple floors are a concept direction only. Current topology, room detection, fixture placement, navigation and scene rendering are primarily dimension/grid based; no established floor identity or vertical traversal model was found in the baseline types inspected.

**Audit targets:** `StoreTopology`, room detection, placement bounds, pathfinding, player movement, customer/employee navigation, scene generation, camera bounds, entrance logic, save schema and build editor.

**Missing decisions:** Maximum floors; floor acquisition and costs; shared vs. independent floor footprint; vertical traversal type and capacity; travel time; accessibility; staff/customer routing; floor-specific zones and fixtures; stockroom/delivery routing; floor-specific visibility and build workflows; elevator/stair failure behavior if relevant.

**Dependency:** B025 has a direct architectural relationship with B333. Decide whether floors share the same chunk footprint before either spatial system is implemented. Do not assume the ground-floor chunk grid automatically defines all upper-floor rules.

### B068 — Self-Checkout Machines

**Known:** The baseline has cashier employees and player-operated checkout. A distinct self-checkout customer workflow is not established by the inspected code.

**Audit targets:** checkout fixtures and queues, customer basket completion, payment/sales accounting, cashier tasks, customer AI, checkout capacity, theft/loss logic (if any), fixture placement and save persistence.

**Missing decisions:** Machine purchase/placement requirements; capacity and queue behavior; whether customers self-scan automatically; payment/checkout duration; staffing/monitoring; failure/maintenance; customer eligibility; effect on cashier jobs; theft or error rules; revenue and reporting; UI feedback.

**Guardrail:** Do not assume self-checkout is simply a cashier-free existing checkout. Preserve sales, inventory decrement, customer departure, queue and daily financial invariants.

### B333 — Chunk-Based Land Expansion (proposal)

**Confirmed requirements:**
- Each chunk is 5×5 tiles.
- The world is a 10×10 chunk grid, maximum 100 chunks / 50×50 tiles.
- Starting unlocked land is a square 2×2 chunk region (4 chunks / 10×10 tiles).
- A basic starter store is generated inside the starting region.
- A newly acquired neighboring chunk automatically extends the store footprint across the entire chunk; it is not merely land reserved for later activation.
- The owned region must remain one connected region.

**Important interactions and risks:**
- Current `expandStore()` changes tier and grid dimensions and also affects tier-based economy/capacity/progression. Replace only the physical footprint behavior unless the user separately approves changes to those tier benefits.
- `rooms.ts` uses grid dimensions and topology edges for room detection, placement bounds, entrance coordinates and pathfinding. All must become compatible with non-rectangular connected chunk ownership.
- Build Mode SVG board generation and Three.js world geometry currently derive from grid dimensions.
- Existing 10×10, 12×12 and 14×14 saves do not map cleanly to 5×5 chunk increments. A migration strategy must preserve all existing content and player progress; never shrink a legacy store to the new 10×10 starting plot.
- World coordinate conversion, negative/positive bounds, camera framing, entrance placement, delivery access and actor positioning need explicit design.

**Unresolved decisions:** 4-way vs. 8-way adjacency; base price and exact exponential formula (including multiplier/exponent/rounding); fixed world origin vs. dynamic coordinate bounds; exact starting plot coordinates; generated floor/wall/room/door/utility behavior on a newly acquired chunk; treatment of irregular legacy footprint edges; whether existing tier purchases remain separate from land acquisition.

### B334 — 3D Store Ghost View (proposal)

**Confirmed requirements:**
- A dedicated 3D overview mode inside Build Mode.
- Shows the actual store architecture, fixtures and installed utilities.
- No player or NPC actors; camera does not follow the player.
- Fixed diagonal angled top-down camera orientation; no free rotation.
- Dragging pans/translates in the drag direction and must not reuse the existing Floor camera yaw/pitch orbit gesture.
- Additive to the current 2.5D SVG Build editor; it does not replace it.
- “Ghost” does not require transparent materials or a transparency shader.

**Missing decisions:** Read-only vs. build interaction; default visibility of exterior/interior walls; entry/exit control; zoom range; pan limits; selection/highlighting; treatment of inaccessible or hidden floors if B025 is later approved.

**Technical guardrails:** Render from the same authoritative store state and scene/model definitions. Do not create a separately editable duplicate world. Ensure entering/exiting Ghost View does not mutate player position, camera state in Floor mode, simulation state, or saved store data.

### B335 — Live View Wall Visibility Toggle (proposal)

**Confirmed requirements:** Separate from Build Mode and B334. In normal Live View, a toggle hides walls; toggling again restores them. It is visual-only and must not change/delete topology, collision, room detection, pathfinding, door logic or store persistence.

**Baseline correction:** `interiorWallsGroup` currently contains the base floor, floor tiles and interior wall geometry. Hiding the whole group would hide floor surfaces. The scene uses a separate `architectureGroup` for exterior/store architecture, but that does not by itself prove every wall can be safely toggled as a single unit.

**Missing decisions:** Exterior walls only, interior partitions only, or both; preference persisted or reset; whether doors/windows are hidden with their wall segments; whether the toggle applies in all camera angles.

**Implementation guardrails:** Separate render visibility from collision and topology. Refactor mesh grouping so floor surfaces remain visible. Keep wall-edge data, door state, room detection and pathfinding unchanged. Test repeated toggle cycles and scene rebuilds after topology changes.

### B336 — Progressive Product Range Unlocking (proposal)

**Confirmed requirements:** Progression/upgrades unlock product categories and individual product types within categories. Locked categories/types are unavailable in the Order Menu; unlocked types become orderable and sellable.

**Baseline interactions:** 20 categories / 179 SKUs; `CATEGORY_TIER_REQUIREMENTS`; Secure Display Cabinet early unlock for CAT-09/CAT-20; `isProductOrderableInStore()` checks compatible installed storage racks; canonical IDs flow through orders, storage, displays and sales.

**Missing decisions:** Whether the new progression replaces or augments store-tier/cabinet unlocks; meaning of “product type” (SKU, family or other grouping); category-level vs. SKU-level unlock granularity; upgrade cost/currency/prerequisites/order/pacing/permanence/refund; how already-owned stock behaves if an unlock becomes unavailable; rack/storage requirements and category ownership rules.

**Guardrails:** Do not duplicate the catalogue, invent product families, bypass canonical IDs, or weaken compatible storage/display rules. Define one authoritative unlock predicate and ensure Order Menu, ordering, delivery, storage, display, sales and save migration all agree.

### B337 — Visual Shelving Compatibility Indicators (proposal)

**Confirmed requirements:** Minimal, compact, recognizable and unobtrusive indicators show which shelving/display fixture type a product is intended for. Required in the Order Menu while browsing/selecting products and in Building Mode in the product selection/assignment context. Use the same visual language in both places. The indicator is not primarily a long explanatory text block.

**Baseline interactions:** `ProductDef` already provides `compatibleDisplayTypes`, `primaryDisplayType` and `displayFamilyLabel`. Use canonical metadata. The primary indicator should derive from `primaryDisplayType` when accurate; if metadata is ambiguous or inconsistent, report it rather than silently changing product definitions.

**Missing decisions:** Icon set; labels; color semantics; tooltip/accessibility text; whether all compatible types or only the primary type are shown; compact behavior on narrow layouts; handling of products with multiple valid display types.

**Guardrails:** Presentation only. Do not change actual compatibility rules, product definitions, rack eligibility, placement validation or inventory logic.

### B338 — Continuous 24-Hour Time & Store Operating Hours (proposal)

**Confirmed requirements:**
- Replace the blocking closing-day ledger/manual next-day transition with continuous 24-hour progression.
- Clock continues during closed periods; day index increments automatically at midnight.
- Default opening 10:00 AM; default closing 10:00 PM; default operating duration 12 hours.
- Six operating-hour upgrades; each adds one operating hour; maximum operating duration 18 hours.
- Closed time remains playable: player can stock, prepare, rearrange and manage. No new customers spawn while closed.
- Optional Quick Forward to the next scheduled opening may be offered, but must not remove the ability to remain in the closed period.
- At midnight, a new day begins at 00:00, not at opening time. Automatic rollover should preserve appropriate existing `startNextDay()` behavior: daily counter/eligibility resets, customer cleanup, task cleanup, player/employee repositioning where appropriate, and spawn cooldown reset.
- Remove the blocking closing ledger and manual next-day action if the feature is approved.
- Keep 1×/2× speed. Lighting must represent the full 00:00–24:00 cycle. Customer lifecycle must respect open/closed state.

**Exact overtime formula:**
```text
HourlyRate = DailyBaseSalary / 12
OvertimeHourlyRate = HourlyRate * 2
OvertimeCost = (DailyBaseSalary / 12) * 2 * OvertimeHours
TotalDailyEmployeeCost = DailyBaseSalary + OvertimeCost
```
Use each employee's actual configured daily base salary, integer cents and an explicitly defined rounding policy. Do not replace the existing $40 baseline daily wage with the illustrative salaries below.

**Illustrative example supplied by the user:** For a 16-hour operating day (4 overtime hours), daily base salaries of $120, $120 and $180 produce overtime costs of $80, $80 and $120, and total daily costs of $200, $200 and $300. Total base payroll is $420; overtime is $280; total is $700. This example validates the formula; it is not a change to the current $40 default wage.

**Unresolved decisions:** Whether opening remains fixed at 10:00 AM; whether extra hours extend closing later, opening earlier, or permit configurable schedules; upgrade costs/prerequisites/purchase location/permanence/refunds; payroll/rent settlement at closing or midnight; employee shift/work rules during closed hours; customer handling at closing; last-entry rule relationship; recovery-grant reset boundary; how historical daily financial reports are retained after removing the modal.

**Critical clock design correction:** Do not represent the persistent clock as an ordinary inclusive `0..1440` time-of-day value without a clear boundary invariant. Prefer a normalized clock in `[0, 1440)` with a rollover event when accumulated time reaches or exceeds 1440. Handle large deltas and multiple-day catch-up safely. Keep the rollover event deterministic and exactly-once per day. This is a technical recommendation, not a user-facing design change.

**Critical simulation distinction:** Build workspace currently pauses the simulation, while Store workspace continues stepping it. Preserve this unless the user explicitly changes it. Closed hours are not the same as paused simulation. Quick Forward must advance simulation through the same authoritative fixed-step path (or a rigorously equivalent path), not jump the clock while skipping employee tasks, deliveries, customer cleanup, payroll or daily state transitions.

---

## 6. Cross-feature dependencies and sequencing

The original roadmap should be treated as advisory only. The following dependency structure is safer:

1. **Design closure and baseline verification**
   - Resolve requirements and authorization for each feature.
   - Capture baseline test/build/lint status and representative save fixtures.
   - Define acceptance tests before implementation.
2. **Low-coupling presentation work (only after B335/B337 approval)**
   - B337 can likely be implemented as a presentation layer using existing product metadata, but verify every product's metadata first.
   - B335 requires scene graph refactoring and regression tests; it is not simply a CSS toggle and should not be called zero-risk.
3. **B334 inspection mode (after scene architecture review)**
   - Establish independent camera/control state and actor exclusion.
   - Ensure the mode uses the authoritative store state and does not interfere with Build Mode or Floor camera controls.
4. **B338 time architecture (after payroll/reporting decisions)**
   - Specify the day boundary, settlement event, operating schedule, shifts, customer closure behavior and report history first.
   - Then design save migration and deterministic rollover tests.
5. **B333 spatial topology (after B025 relationship decision)**
   - Decide coordinate origin, chunk adjacency, legacy-save mapping, room/entrance generation and whether upper floors share chunk ownership.
   - Then update topology, pathfinding, build editor, rendering, placement, actors and persistence as one coordinated change.
6. **B025 vertical architecture**
   - This may need to precede or be designed jointly with B333. Do not defer its spatial implications until after the chunk system is finalized.
7. **Gameplay systems B068/B336/B012/B013/B008**
   - Their implementation order cannot be responsibly fixed until their mechanics are specified. Each needs its own design and balance review; none should be bundled into a broad “deep systems” phase without acceptance criteria.

### Dependency map (conceptual)

```text
Authorization + detailed feature decisions
                 |
                 v
        Baseline tests / save fixtures
          /          |           \
         v           v            v
   B335/B337       B338       B333 <----> B025
      |              |            |
      v              v            v
   Scene UI       Clock/save    Topology/save
      \              |            /
       \             v           /
        ------ integration ------
                    |
                    v
       B334 scene inspection mode

B068 / B336 / B012 / B013 / B008
    each requires separate mechanics,
    balance, dependencies and acceptance
    criteria before sequencing is finalized.
```

---

## 7. Missing engineering work the original plan must add

### 7.1 Call-path and ownership map

The Studio Agent should identify the actual functions/components and state owners for each feature, not just list directories. At minimum:

- **App orchestration:** `src/App.tsx` — workspace switching, simulation loop, pause behavior, autosave and modal coordination.
- **State and types:** `src/game/types.ts` — canonical persisted state contracts.
- **Catalogue/constants:** `src/game/catalog.ts` and `src/game/products.ts` — dimensions, time/economy constants, products and compatibility metadata.
- **Simulation:** `src/game/simulation.ts` — fixed-step orchestration, expansion, closing settlement, daily reports and `startNextDay()`.
- **Topology/pathfinding:** `src/game/rooms.ts` — room detection, edges, placement bounds, entrance and pathfinding.
- **Inventory/progression:** `src/game/inventory.ts` — category availability, product orderability, rack and display constraints.
- **Customers/orders/staff:** `src/game/customers.ts`, `src/game/orders.ts`, `src/game/employees.ts` — spawning, delivery lead times, tasks, reservations and customer lifecycle.
- **Persistence:** `src/game/migration.ts` — save versioning, reconciliation and recovery.
- **Rendering:** `src/scene/RetailSceneEngine.ts`, `src/scene/models.ts`, `src/scene/textures.ts` — scene groups, geometry, camera and visual synchronization.
- **UI:** `src/components/BuildModeView.tsx`, `StoreManagementView.tsx`, `TopBarAndNav.tsx`, `Modals.tsx`, `FloorContextPanel.tsx` — build editor, ordering, HUD, reports and product assignment.

The implementation plan must name the exact functions/call paths found in the current source, not infer function names from this list. It must state which module owns each new piece of state and how that state is consumed.

### 7.2 Persistence and migration contract

Before any save-affecting feature:
- Record the current save schema and version; do not assume the version remains 2 after changes.
- Define deterministic migration from every supported prior version.
- Preserve cash, store rating, day/history, fixtures and their coordinates, product stock, supplier orders and delivery times, employees and tasks, customers where appropriate, player position, settings and all progression.
- Do not silently reset invalid or unmappable data. Define a safe fallback and a user-visible recovery path.
- Ensure migration is idempotent: loading and saving the same migrated state repeatedly must not drift or duplicate content.
- Test both fresh starts and existing save fixtures, including stores at all current tier sizes.
- Keep transient camera/UI visibility state out of durable game state unless persistence is explicitly chosen.

### 7.3 Determinism, economy and time invariants

- Money remains integer cents. Define rounding for overtime per employee before aggregation; test values that do not divide evenly by 12.
- Avoid double charging at closing and midnight. Settlement must be a single, exactly-once event for each business day.
- Ensure rollover can process a simulation step that crosses midnight, including a large frame delta or accumulated backlog.
- Decide whether deliveries, supplier lead times, employee tasks and reservations continue during closed hours; do not let a Quick Forward skip them.
- Daily reports and historical finances must remain accessible even if the modal is removed.
- Preserve 1×/2× simulation speed and fixed-step behavior.
- Keep recovery-grant eligibility and daily reset semantics explicit.

### 7.4 UI, accessibility and performance

- Define empty/loading/error states and narrow-screen behavior for new controls.
- Ensure icon-only toggles have accessible labels and clear active/inactive states.
- Avoid relying on color alone for B337 compatibility.
- Keep scene rebuilds and geometry disposal safe when toggling modes or expanding topology.
- Test large 50×50 maximum world performance, especially pathfinding, room detection, Build Mode SVG rendering and Three.js geometry updates.
- Ensure hidden walls do not disable interaction, collision, doors or occlusion behavior unexpectedly.

---

## 8. Required verification and acceptance matrix

The revised plan should include feature-specific acceptance criteria and regression tests. The following are minimum coverage areas, not authorization to implement:

| Feature | Minimum verification |
|---|---|
| B008 | Confirm no behavior is specified until user decisions exist; if later designed, test triggers, effects, mitigation, persistence and performance |
| B012 | Existing aggregate rating remains correct; review records do not double-count rating changes; history survives save/load |
| B013 | Campaign cost/duration/effects are deterministic; no customers spawn while closed; caps, inventory and economy remain valid |
| B025 | Multi-floor topology, pathfinding, traversal, placement, camera, rendering and save/load work across floors; no unreachable staff/customers |
| B068 | Checkout totals, stock decrement, queues, customer departure and daily finances remain correct; self-checkout does not duplicate or bypass sales |
| B333 | Starting 2×2 chunk region; 5×5 chunk dimensions; 50×50 world cap; connected ownership; legal neighbor purchases; full-chunk footprint extension; irregular shapes; legacy saves preserved |
| B334 | No actors; fixed diagonal camera; drag pans in drag direction; no rotation; store data matches live state; exiting restores prior Build/Floor state |
| B335 | Walls hide/show repeatedly; floor remains visible; collision/topology/pathfinding/doors/room detection unchanged; scene rebuild preserves chosen visual state |
| B336 | Locked items cannot be ordered; unlocked items can be ordered and sold; rack compatibility still enforced; canonical IDs and existing stock survive migration |
| B337 | Indicators match canonical metadata in both required UI contexts; multiple compatibility cases are legible; no underlying compatibility rule changes |
| B338 | 24-hour clock, closed-hours play, no closed-hour customer spawning, six +1h upgrades, 18h maximum, exact overtime examples, once-only midnight rollover, daily resets, reports/history, Quick Forward equivalence and save/load |

### Required cross-feature regression tests

- Store expansion while fixtures, staff, customers, orders and inventory exist.
- Save/load before and after each migration.
- Day rollover while employees are mid-task, supplier deliveries are pending, and customers are in the store.
- Closed-hours transition with active reservations, checkout queues and player tasks.
- Wall toggle while the scene is rebuilt after expansion.
- Ghost View entry/exit while Build Mode has an active selection or unsaved UI state.
- Product unlock progression with existing stock, pending orders and fixtures that are not compatible.
- Chunk expansion at world edges and around the starting region.
- B025/B333 interaction once floor ownership rules are decided.

---

## 9. User decisions still required

The original plan identifies some blockers but does not provide a complete decision register. These are the key unresolved choices to present to the user in grouped form.

### Spatial decisions
1. B333 adjacency: orthogonal only or diagonal adjacency too?
2. B333 origin: fixed world coordinates or a bounded/dynamic coordinate frame? What is the exact starting 2×2 chunk placement?
3. B333 price: what base price and exact growth formula, multiplier and rounding?
4. B333 generation: what walls, floors, room zones, doors, entrance and utilities appear on a newly acquired chunk?
5. B025/B333: do all floors share the same chunk footprint or can each floor have independent land?

### Time and staffing decisions
6. B338 extra hours: extend closing, move opening earlier, or allow a configurable opening/closing schedule?
7. B338 settlement: payroll and rent at store closing or midnight? Avoid duplicate settlement.
8. B338 staff: do employees work throughout all operating hours, have shifts, or have individual schedules? What happens during closed hours?
9. B338 closing: what happens to customers already shopping at closing, and how does last-entry time relate to the new schedule?
10. B338 upgrades: cost, prerequisites, purchase location, permanence and refund rules?
11. B338 history: where should daily financial reports be viewed after removing the blocking report modal?

### Presentation decisions
12. B335: hide exterior walls, interior partitions, or both? Persist preference?
13. B334: read-only overview or interactive building? Which walls are shown by default? What pan/zoom limits?
14. B337: show primary display type only or all compatible types? Which icon/label treatment?

### Progression and gameplay decisions
15. B336: what constitutes a “product type” — SKU, family or another grouping? Does the new system replace or augment tier/cabinet unlocks?
16. B336: what are unlock costs, prerequisites, order, pacing and permanence?
17. B008/B012/B013/B025/B068: specify mechanics and acceptance expectations before implementation. The current approved concept directions do not answer these questions.

---

## 10. Corrected implementation-readiness classification

| Feature | Readiness based on current information | Reason |
|---|---|---|
| B008 | Discovery only | Concept direction; mechanics unspecified |
| B012 | Discovery only | Rating exists, review model and behavior unspecified |
| B013 | Discovery only | Campaign mechanics and economy balance unspecified |
| B025 | Architecture discovery / blocking design | Requires decisions about vertical traversal and spatial model |
| B068 | Discovery only | Checkout integration known; self-checkout workflow unspecified |
| B333 | Requirements partially defined; blocking decisions remain | Chunk dimensions/starting area/connected expansion known; origin, adjacency, pricing, generation and legacy migration unresolved |
| B334 | Requirements partially defined; blocking decisions remain | Camera and content requirements known; interaction and view behavior incomplete |
| B335 | Requirements partially defined; blocking decisions remain | Visual-only contract known; wall scope and persistence unresolved; scene grouping requires refactor |
| B336 | Requirements partially defined; blocking decisions remain | Unlock outcomes known; progression model and compatibility with existing gates unresolved |
| B337 | Closest to presentation-ready, but still needs decisions and metadata audit | Canonical metadata exists; icon/representation choices and data validation remain |
| B338 | Requirements substantially defined; blocking decisions remain | Clock, hours, upgrades and formula known; schedule distribution, settlement, staffing, customer closure and reporting unresolved |

No feature should be labelled implementation-ready solely because its UI placement or primary data structure is apparent.

---

## 11. Recommended revised roadmap

This is a dependency-aware planning sequence, not implementation authorization:

**Stage 0 — Close requirements and establish evidence**
- Reconfirm status and scope for all 11 IDs.
- Complete feature-specific decisions.
- Record baseline build/lint/test status and save fixtures.
- Produce exact call-path map and acceptance tests.

**Stage 1 — Resolve coupled architecture**
- Decide B025/B333 floor-to-chunk relationship.
- Decide B338 settlement, staff schedule and daily-report history.
- Decide B335 wall visibility scope and B334 camera interaction.
- Decide B336 progression relationship to existing tier and fixture gates.

**Stage 2 — Isolated presentation candidates**
- B337 metadata audit and indicator design.
- B335 scene graph separation and visual-only toggle.
- B334 detached Ghost View camera and same-state rendering.
- Each remains gated by explicit feature approval.

**Stage 3 — Time and persistence redesign**
- B338 continuous clock and exactly-once midnight rollover.
- Operating-hour upgrades and overtime accounting.
- Closed-hours simulation and Quick Forward.
- Save migration, historical reporting and full regression suite.

**Stage 4 — Spatial topology redesign**
- B333 chunk ownership, connected-region rules and non-rectangular topology.
- Build editor, scene, placement, pathfinding, entrances, delivery access and migration.
- Integrate B025 only after the floor/chunk relationship is settled.

**Stage 5 — Separately specified gameplay systems**
- B068, B336, B012, B013 and B008 in the order established by their own dependencies and approved designs.
- Do not assume a universal order now.

---

## 12. Required Studio Agent deliverable format

The next Studio Agent response should not merely repeat this plan. It should provide:

1. **Evidence table:** claim, exact source file/function, observed behavior, confidence and implication.
2. **Status table:** concept approval vs. implementation authorization, kept separate.
3. **Feature sheets:** existing baseline support, required changes, dependencies, state ownership, UI touchpoints, save impact, risks, unresolved decisions and acceptance tests.
4. **Migration plan:** each supported save version, transformations, preservation guarantees and rollback/recovery behavior.
5. **Dependency graph:** particularly B025↔B333 and B338↔payroll/reporting/customer/staff systems.
6. **Test matrix:** unit, integration, migration, UI/scene and performance coverage.
7. **Decision register:** only genuine user decisions; distinguish required blockers from optional refinements.
8. **Scope confirmation:** explicitly state that no code was changed and that implementation remains blocked pending the user's authorization.

Do not claim a function, file, field or behavior exists unless it has been verified in the supplied source. Do not mark an uninspected subsystem as absent. Clearly label facts, user requirements, recommendations and unknowns.

---

## 13. Final scope and safety gate

This revised plan is a proofed and expanded planning document only. It does not approve implementation, settle unresolved product decisions, or authorize changes to the game.

The Studio Agent must preserve the baseline project, all existing saves and unrelated functionality. Any later implementation prompt must identify the exact approved feature IDs and scope, specify the user decisions already resolved, and require incremental changes with tests and a clear completion report.

**No game source files were modified during this review.**
