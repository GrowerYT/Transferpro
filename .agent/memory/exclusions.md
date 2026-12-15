# Retail Tycoon — Exclusions & Boundaries

## Out-of-Scope Gameplay / Platform Features
- **No Multiplayer / Accounts / Cloud Backend**: Strictly single-player offline-first with `localStorage` persistence (do not wire Firebase, OAuth, or external servers unless explicitly requested later).
- **No Monetization / Ads / Random Events**: No IAPs, microtransactions, ad hooks, or random calamity/event generators.
- **No Spoilage or Delivery Fees**: Products do not expire on racks/displays, and supplier purchase orders do not add separate shipping fees beyond wholesale unit cost.
- **No Magic Auto-Restocking**: Stock moves strictly via supplier delivery -> backroom racks -> employee or player physical restock -> displays.

## Workspace Boundary Note
- Root contains pre-existing external files `/README.md` ("CapitalTycoon Casino Visual Motion Patch") and `/casino-visual-motion-update.patch` targeting a non-existent `src/components/casino/casinoTextures.tsx`. They are unrelated to Retail Tycoon and left outside application runtime unless explicitly cleaned up.
- `package.json` includes unused dependencies (`@google/genai`, `express`, `dotenv`, `motion`) that are not imported by `src/`.
