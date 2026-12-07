# Vanguard → AAA: final review (2026-12-06)

Every layer scored against the plan (`2026-12-06-vanguard-aaa.md`), on the build at `9915f6f`. A layer passes at ≥ 8/10, or at its own target when that is lower (rendering: 7).

## What was checked this round

- **Live smoke test** (offline TDM, Foundry, real trigger pulls through `player.js`): all 9 guns (8 primaries and the pistol), the knife and a thrown frag each kill an enemy bot, and the kill is credited to the player. For every kill the ragdoll is pushed along the shot (dot product with the aim 1.00), or away from the blast for the frag.
- **Online** (the host and a friend in two tabs): kills by the host and by the friend, both gun and frag, arrive with the same hit direction, part and strength on both games. Ragdolls on the friend's game move along the push.
- **Framing report** (`dev/framing.js`): all 8 primaries at 4:3, 16:9 and 21:9 pass.
  - Stock off screen (worst: SR 0.6 % at 4:3).
  - Gun 4.5–14.1 % of the screen.
  - Sleeve ≤ 9 %.
  - Sights 0 px off centre when aiming.
  - Saved as `weapon-preview/review-framing-report.json`.
- **Gun × attachment sheets** (`dev/gun-sheet.js`): every primary with every attachment it allows, and all of them at once, from 3 angles. That is 75 combinations, each reviewed full size.
- **Hip and ADS frames** for all 9 guns, full size: `weapon-preview/review-guns-hip-ads.jpg`.
- **Earlier evidence**, all from this build's phases, re-read:
  - menu: `phase2-walkthrough-grid.jpg`
  - lighting: `rendering-before-after.jpg`
  - explosion: `explosion-before-after.jpg`
  - movement and framing: `phase1-before-after.jpg`
  - teammate chevrons: `chevrons-*.jpg`
  - reverb: `reverb-*.wav`
  - footstep surfaces: `surfaces-*.wav`
- `npm test` and `vite build` (with the size limits) pass.

## Scores

| # | Layer | Start | Target | Now | Evidence and what holds it back |
|---|---|---|---|---|---|
| 1 | Front-end | 3 | 8 | **8** | Full-screen 3D operator backdrop, mode, map and bot cards, gunsmith with stat deltas, UI sounds, map intro card. |
| 2 | FP movement | 4 | 8 | **8** | Sprint pose fixed for real gun models, footsteps on the bob low point, camera-motion slider. |
| 3 | Weapon framing | 6 | 9 | **8** | All 24 framing checks pass, and every gun looks right at the hip. Short of the 9 target because of three gun defects (findings 1–3). |
| 4 | TP locomotion | 4 | 8 | **8** | Phase 1 (`b6f41b9`): playrate matches speed, walk and run in phase, backwards cycle. Not re-captured this round. Bots ran and fell correctly in every frame looked at. |
| 5 | Physics | 3 | 8 | **8** | Jolt props and rubble, offline grenade bounces, ragdolls (shot, headshot, blast), online ragdoll direction. |
| 6 | VFX | 4 | 8 | **8** | Effekseer explosion (fireball, debris, smoke column), impacts per surface, smoke grenade, effects drawn behind walls correctly. |
| 7 | HUD | 6 | 8 | **7** | Crisp minimap, streak cards above the ammo, teammate chevrons. The ammo counter sits over the support glove, and the reserve count is hard to read on the pale knuckles (finding 4). |
| 8 | Audio | 6 | 8 | **8** | Footstep surfaces (concrete, metal, wood), indoor and outdoor reverb, UI sounds, steps in phase with the bob. |
| 9 | Rendering | 5 | 7 | **7** | Outdoor median luminance 0.53 (target 0.35–0.55), per-map fog and exposure. One map has a broken ground patch (finding 5). |
| 10 | Perf & loading | 7 | 8 | **8** | Size limits enforced in the build (main 316 kB gz of 330, Jolt + Effekseer 1.30 MB of 1.6). 60 s bot match p95 16.6 ms against the 16.7 limit, which passes with almost no headroom. Menu downloads 45 MB. |
| 11 | Settings & accessibility | 5 | 8 | **8** | Camera motion, Flashes, shake and killcam toggles. Teammate chevrons readable under deuteranopia, protanopia and tritanopia. |
| 12 | Online sync | 7 | 8 | **8** | Ragdoll hit data in the kill event and in a friend's hit report (PROTOCOL 2). Grenades stay on the shared arc by design. |

**Result: 10 of 12 layers at target. HUD is one point under; weapon framing passes 8 but is one under its own target of 9.**

## Findings (most important first)

1. **SMG-45 "Fast" magazine clamp** is drawn as a wide flat slab sticking out of the magazine on both sides, visible in all 3 views (`gun-sheet`, smg2 "Fast" row). Every other gun's clamp fits. *Fix:* re-size or re-place the coupler for smg2 in the attachment fitting code.
2. **DMR-308 has no textures.** The model shipped with flat materials only (`public/assets/models/guns/dmr` has no texture files since `3ad7b9a`). Next to the textured guns it looks low quality, in the hand and in the gunsmith. *Fix:* a textured CC0 or CC-BY DMR model (you download it), or a texture set for this one.
3. **LMG aims through the full sniper scope overlay.** The real model's built-in optic triggers the black-vignette scope (`loop.js:99`, `realOptic`) at about 2.5× zoom. An LMG optic should look like a low-power sight, with the gun visible or a smaller ring. *Fix:* a low-zoom optic overlay for `realOptic` guns that aren't snipers.
4. **Ammo counter over the viewmodel.** Bottom right, the mag and reserve numbers sit on the support glove. Readable, but low contrast on the light knuckles. *Fix:* a subtle dark backing behind the ammo block, or move it clear of the glove at 16:9.
5. **City map: flat pale-blue ground with blocky patches** in one open area (third camera view; present before and after the lighting pass, so not caused by it). It looks like a flat ground surface fighting the model's own road surface. *Fix:* find the plane and lower or remove it, then bake the map again if collision changes.

Minor, not scored down:
- ~~Frame-time p95 is 0.1 ms under budget~~ (2026-12-07): that figure was the 60 Hz screen refresh, not work. Measured per frame in a 60 s Hardpoint bot match at 2880×1620: game logic p95 3.7 ms, logic + drawing p95 12.1 ms (9 of 1,652 frames over 16.7 ms).
- ~~Menu downloads are still 45 MB~~ (2026-12-07): models are packed as `.glb`, which GitHub Pages gzips (it sent `.bin` raw). Gun models 11.7 → 5.7 MB over the wire, all models 18.4 → 7.1 MB, lossless. PeerJS now loads only when you open or join a room: main JS 330 → 305.5 kB gz.

## Fixed after the review (same day)

- **1. SMG-45 "Fast" clamp**: sized and tilted from the magazine's two end faces, so it fits the slanted low-poly magazine (`render/gun-models.js`). The AR, BR, SMG, DMR and LMG clamps are unchanged. Evidence: `weapon-preview/fix-fast-mag-before-after.jpg`.
- **3. LMG optic**: the model's built-in sight now aims into a low-power view: a wide eyepiece with a soft edge and a red chevron, no crosshair wires (`#scope.low`, `render/loop.js`). Snipers keep the full scope. Aiming over the gun model was tried and rejected: its eyepiece is opaque and covers the aim point. Evidence: `weapon-preview/fix-lmg-optic-before-after.jpg`.
- **4. Ammo counter**: a dark backing panel with a text shadow; the streak stack sits 8 px higher to clear it. Evidence: `weapon-preview/fix-ammo-backing-before-after.jpg`.
- **5. City ground**: the diorama's 200 m base plate lay level with the roads and z-fought them, showing its pale atlas texel in blocks. It is now sunk 5 cm (`plate: true`, `world/model-maps.js`), and collision is unchanged, so no re-bake was needed. Evidence: `weapon-preview/fix-city-ground-before-after.jpg`.

HUD is now **8**. Weapon framing stays at **8** until the DMR has a textured model (finding 2).
- **2. DMR textures**: replaced by "HK G28 Sniper Rifle" (trolosqlfod, CC-BY-4.0, credited on the deploy screen and in the README). It has colour textures and real magazine and receiver parts. Its own scope and bipod are hidden, so the game's scope stays. Asset fixes: its normals pointed inward (it was lit only by the sky, a blue cast) and are flipped in `scene.bin`; roughness was raised from 0.34 to 0.7; opaque textures were converted from PNG to JPG (download +2 MB). The hand sits on its pistol grip, and the hip pose is pulled 3 cm closer to keep its long stock off screen at 4:3. Framing passes at 4:3, 16:9 and 21:9. Evidence: `weapon-preview/dmr-g28-attachments-before-after.jpg` (all 9 attachment rows × 3 angles) and `weapon-preview/dmr-g28-inhand-before-after.jpg` (hip and mid-reload).

Weapon framing is now **9**: every gun is textured and fitted.
