# Retail Tycoon — Confirmed Decisions

1. **Workspace Separation (Three Exclusive Views)**:
   - Live 3D **Floor** gameplay (player movement, manual restock/checkout, inspection).
   - Full-screen 2.5D **Build** floorplan editor using a **clean modern light slate floorplan** aesthetic (`#f1f5f9` drafting canvas, exterior/interior wall weights, door swing arcs, Retail/Storage zone tinting).
   - Full-screen **Store** management suite using a **Warm Retail Ledger** theme (`#fbf8f1` cream paper, `#ffffff` cards, `#183a34` forest green primary actions, `#b45309` amber accents, tabular monospace figures, zero pill clutter).
2. **Responsive Orientation Design**:
   - Independent portrait (`width / height < 1.0`) and landscape layouts via `useViewportLayout` rather than cramped desktop scaling.
3. **Graphics & Audio Defaults**:
   - Auto-detect GPU capability at boot (`detectRecommendedGraphicsQuality`: software WebGL or `<=2` cores / `<=2GB` RAM -> `low`; coarse touch or `<960px` -> `medium`; desktop GPU -> `high`). User overrides persist in `retail_tycoon_settings_v2`.
   - Procedural Web Audio starts with gentle store ambience enabled (`muted: false, master: 80, ambience: 38, effects: 78`), unlocks on first user gesture, auto-suspends on hidden tab, and ducks ambience `-9 dB` in `Build` / `Store`.
4. **Canonical Economy & Single-Player Scope**:
   - Preserves original Retail Tycoon baseline ($850 start, 08:00–20:00 hours, 10x10/12x12/14x14 tiers, $120 hire / $40 wage, $350 recovery grant under $50).
   - Integer-cent (`*Cents`) accounting everywhere; nickel (`$0.05`) pricing steppers clamped to `[wholesaleCostCents, defaultRetailPriceCents * 2]`.
5. **Local-First Persistence**:
   - Offline `localStorage` with non-destructive `v1` -> `v2` migration, `v1` backup preservation, corrupt save isolation, and cross-tab `storage` notifications.
