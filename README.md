# CapitalTycoon Casino Visual Motion Patch

This patch updates `src/components/casino/casinoTextures.tsx` only.

## Included
- Animated dashed ring on all three casino chip denominations.
- Shared motion layer on all 13 existing game covers: a slow rotating orbit ring, pulsing glint, drifting highlight, and floating sparkle.
- Gentle scale breathing on the slot-symbol SVG renderer.
- No new runtime dependencies; the game rules, RTP definitions, wallet accounting, and server-settled outcomes are untouched.

## Apply and verify
From the repository root:

```bash
git apply casino-visual-motion-update.patch
npm test
npm run build
```

The GitHub connector rejected both branch creation and file updates with HTTP 403 (`Resource not accessible by integration`). The patch is therefore prepared but has **not** been committed to the remote repository. The Canva image-generation request was started separately; it creates a visual concept, not production-ready per-game sprite files.
