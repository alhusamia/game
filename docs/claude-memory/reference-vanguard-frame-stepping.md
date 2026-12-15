---
name: reference-vanguard-frame-stepping
description: How to capture Vanguard animation frames when the browser pane is hidden (rAF throttled to ~1 fps)
metadata:
  node_type: memory
  type: reference
  originSessionId: 18f4e202-fc96-4e17-8a09-3674efb093e8
  modified: 2026-12-09T12:41:24.016Z
---

When the Claude window isn't showing the session, the browser pane runs as a background page and `renderer.setAnimationLoop` runs ~1 fps, so timed screenshots show frozen frames.

Workaround that worked (2026-12-06): patch `window.requestAnimationFrame` to push callbacks into a queue (NOT a single slot: the screenshot tool registers its own rAF callback and would replace the game's), patch `performance.now` to a fake clock, then advance with a loop that adds 1000/60 ms and runs every queued callback. Step N frames between screenshots. `window.vanguard` (dev only) exposes match/view/chars/player/W; other modules can be reached with `await import('/src/vanguard/...')` (same instance).

Stale modules: after Vite HMR edits, `await import('/src/vanguard/x.js')` can return a DIFFERENT instance from the one the game uses (the game imports `x.js?t=...`), so readings silently come out as zeros. Use objects from `window.vanguard` (now also exposes camera, vmCam, composer) or check `m.scene === vanguard.scene`. `vanguard.html?framing` loads dev/framing.js → `await framingReport(async n => step(n))`.

Check renders with your own camera (`renderer.render(scene, cam)`): the game's frame loop leaves `renderer.autoClear = false` (viewmodel pass). Without clearing, every view after the first is depth-tested against the previous one and shows patches of sky where buildings are. Before each view, set `renderer.setRenderTarget(null); renderer.autoClear = true; renderer.clear()`, and restore autoClear after. Fixed 2026-12-09: repeat renders came out pixel-identical.

Bot facing: a soldier at `at` faces point P with `yaw = atan2(-(P.x-at.x), -(P.z-at.z))`.

Related: [[feedback-vanguard-viewmodel-check]]
