# CNC Ready project notes

## Product
CNC Ready is a free, single-player 3D factory tycoon, playable on desktop and touch devices. The first shift goes from stock to machining, delivery, payout, and the first upgrade. The longer run adds other machines, a crew, new bays, packing, and shipping. The goal is an entertaining factory, not CNC training. The machine timings and economy are game abstractions.

## Source map
- src/page.html and src/ui/game.css: browser shell and responsive styling.
- src/config.js: recipes, prices, cycle timings, unlocks, and zone boundaries.
- src/core/: pure production and save rules. These run without a browser or graphics.
- src/game/: machines and stations, crew, customers, economy, shop orchestration, and the end-to-end browser playtest.
- src/render/: reusable procedural meshes, materials, labels, and effects.
- src/platform/: keyboard, touch input, sound, frame timing, and the browser save adapter.
- src/ui/: HUD, tutorial, upgrades, and the Production board.
- scripts/: static build, local development server, and browser QA.
- test/: Node tests for save compatibility and capacity/phase rules.

The dependency direction is browser startup → game coordination → rendering, input, and pure rules. The production board reads machine state; it does not change the economy or cycle timings. The shop keeps its state in memory. Progress, unlocks, retained pad payments, crew and sound settings use the original localStorage v1 format; active orders and parts in transit are not saved. The site does not send saves to a server, collect analytics, or load ads.

The design uses original procedural artwork. Three.js r160 is pinned in the lockfile and bundled locally under the MIT license reproduced in the built file.

## Current release
- Industrial cutaway graphics, responsive HUD, and visible machining stages.
- A limited starter output tray, blocked-state feedback, and automatic restart when cleared.
- Production board with per-machine queue counts and parts produced during the current shift.
- Offline artifact, modular source, and repeatable checks.

## Next decisions (not implemented)
1. Observe new players without a walkthrough. Start with whether they complete a first order and buy the first upgrade.
2. If the loop is easy to learn, track how many return the next day in a consent-based closed playtest. Collect aggregate counts only; don't infer success from a handful of players.
3. Test touch performance on actual low- and mid-range phones before expanding the map or adding effects.
4. Consider rewarded ads only after players demonstrate repeat play. No ad code, billing, or tracking is configured in this release.

## Workshop art

`art/build_assets.py` generates the editable Blender source locally and the compact, material-batched `src/render/generated/workshop.js`. The latter is bundled into the standalone page; no network asset requests or runtime Blender installation are required. `src/render/workshop.js` decodes and shares the geometry. Machine collision and production rules stay separate from the art.

In Blender, run the generator in background mode from the checkout, or use the prebuilt meshes included here. The generator recreates its editable source; do not run it expecting it to export later manual edits.
