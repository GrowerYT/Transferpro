# Retail Tycoon — Open Items

1. **Stray Root Files Decision**: Confirm whether to delete `/README.md` and `/casino-visual-motion-update.patch` (added externally for a non-existent `src/components/casino/casinoTextures.tsx`).
2. **Post-Snapshot Build & Test Verification**: Run `npx tsx --test src/game/simulation.test.ts`, `npm run lint`, and `npm run build` after any cleanup or next feature work.
3. **Unused Package Cleanup (Optional)**: Decide later whether to prune unused dependencies (`@google/genai`, `express`, `dotenv`, `motion`) from `package.json`.
