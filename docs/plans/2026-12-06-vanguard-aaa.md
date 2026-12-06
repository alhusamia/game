# Vanguard → AAA look and feel: plan (rev 6)

Goal: from the first menu to the last kill, Vanguard should look and feel like a modern AAA tactical shooter (CS2 / CoD MW / Valorant polish), using Jolt Physics and Effekseer where they add real value.

Owner constraints: free assets only (CC0, or MIT/CC-BY with credit), the owner downloads assets, every visual change ships with a before/after recording, commit only on approval.

Scores are 1–10. **Now** = the game today, from the audit on 2026-12-06 (code + frame captures). **Target** = what the phase must reach. A layer is approved only when its plan scores ≥ 8 on the rubric at the end. Rev 1 scored 3–5 per layer in an independent review; this revision fixes every point raised (the changelog is at the end).

Out of scope: mobile/touch (desktop browser, keyboard + mouse only); new maps; new game modes.

## Baseline (measured 2026-12-06)
- **JS bundle:** `vite build` gives 1,045 kB, 302 kB gzipped (`dist/build/vanguard-*.js`).
- **Assets:** 64.6 MB decoded across 227 requests (models, textures, sounds).
- **Dev server load (this Mac, local):** load event at 0.27 s, last asset at 6.0 s.
- **Movement (`config/tuning.js` MOVE):** walk 5 m/s, sprint 7.5 m/s. Bots move at 3–5.5 m/s (`game/bots.js`); remote players up to 7.5 m/s.
- **Bob today (`render/loop.js`):** `bobT += dt·8·(sp/5)·0.8`, i.e. 1.28 rad per metre and one step per π. That is ≈ 2.0 steps/s walking and ≈ 3.1 steps/s sprinting. It is already distance-driven and the rates are right.
- **Footsteps today (`game/player.js:59`):** a sound every 2.0 m (walk) or 2.6 m (sprint) of distance, counted separately from `bobT`, so the sound drifts against the bob.
- **Camera roll today:** peaks ≈ 0.95° while running straight (`roll = sin(bobT)·(.004+.007·sprint)·bobA`, with bobA up to 1.6).
- **Viewmodel:**
  - `vmCam` has a fixed vertical FOV of 55° (`render/viewmodel.js:15`). The world camera keeps horizontal FOV fixed (`hipVfov()`, `render/scene.js:25`).
  - Long guns: `wearReal()` re-bases only `pose.hip` on the shared `GRIP_AT`. `pose.sprint` keeps the code-built values (e.g. `[.14,-.29,-.5]`), and loop.js adds `ry = s·.6`, `rz = s·.44`. That is the cause of the "gun drops off the bottom with no hands" sprint (captured).
- **Third person:**
  - The Operator clips are **in place** (Idle / Walk 1.03 s / Run 0.70 s).
  - Weights come by speed band, at `timeScale = 1`, so feet slide. Walk and Run are not phase-synced.
  - Backwards movement is an instant `timeScale = -1` flip.
- **Online:** a grenade travels as (origin, velocity) and each client simulates its own flight (`net/sync.js:126,159,205`).
- **Front-end:** a light-grey scrolling page.
  - A loadout editor already exists (`ui/loadout-editor.js`) with stat bars (`statBars`), attachment deltas (`now` vs `stock`) and the 3D hero print (`render/hero.js`).
- **Post chain (`render/scene.js`):** RenderPass → GTAO → UnrealBloom → OutputPass.

## Layer scores today

| # | Layer | Now | Target | Main gap (evidence above) |
|---|---|---|---|---|
| 1 | Front-end | 3 | 8 | Scrolling light page; no full-screen 3D backdrop, motion tokens or UI sound; loadout pieces exist but are buried |
| 2 | FP movement | 4 | 8 | Sprint pose broken for real gun models (no hands, big yaw/roll); footsteps out of phase with bob; no bob/motion setting |
| 3 | Weapon framing | 6 | 9 | Stock and big sleeve visible at narrow aspects; vmCam vertical-FOV vs world horizontal-FOV mismatch |
| 4 | TP locomotion | 4 | 8 | Fixed playrate → foot sliding; walk/run out of phase; instant backwards flip |
| 5 | Physics | 3 | 8 | Hand-written AABB only; canned death fall; nothing reacts to blasts |
| 6 | VFX | 4 | 8 | Sprite explosions and smoke; no layered fireball or debris |
| 7 | HUD | 6 | 8 | Minimap canvas has no DPR scaling (blurry); streak cards overlap the bottom centre |
| 8 | Audio | 6 | 8 | Footsteps not on the step phase; one surface; no indoor/outdoor reverb; no UI sounds |
| 9 | Rendering | 5 | 7 | Washed-out sky and fog; flat exposure |
| 10 | Perf & loading | 7 | 8 | Fine today; no budgets enforced |
| 11 | Settings & accessibility | 5 | 8 | FOV and shake exist; no motion/bob intensity, no colourblind option for team colours |
| 12 | Online sync | 7 | 8 | Grenades stay on the shared arc online; ragdoll impulse needs hit data in the `kill` event (PROTOCOL 1 → 2) |

---

## Phase 1: Movement, framing, bots (layers 2, 3, 4, 11-motion)

### 1A. First-person sprint and bob (`render/loop.js`, `game/player.js`, `render/gun-models.js`)
- **Fix the sprint pose for real models.**
  - In `wearReal()`, re-base `pose.sprint` on `GRIP_AT` too: `SPRINT_AT = GRIP_AT + [-.02, -.06, +.03]` (a lowered, slightly closer carry).
  - Replace the loop.js sprint rotations `ry = s·.6, rz = s·.44` with a per-family `sprintRot`: long guns `[.12, .35, .55]` (pitch, yaw, roll), i.e. canted ~30° with the muzzle down-left; pistol `[.3, .1, .2]`.
  - The stride swing drops from `±.07` to `±.03` rad yaw and `±.02` roll.
- **One step phase for everything, owned by the sim.**
  - The phase moves from the render loop into the fixed-step sim: `W.bobT += moved·1.28` in `game/player.js` (the same 1.28 rad/m as today, so the same rates). The render loop reads it **interpolated**: `bobR = W.prevBobT + (W.bobT − W.prevBobT)·(acc/H)`, using the accumulator that already exists at `loop.js:52` (`acc/H` ∈ [0,1) is the leftover after stepping; `W.prevBobT` is saved at the start of each player step). A 120/144 Hz display therefore doesn't stair-step. Paused, killcam and menu states never advance the sim, so they need no extra guards.
  - The **low point** is defined as `|sin W.bobT| = 1`, i.e. `bobT = π/2 + kπ`: the camera's lowest point (`bobY = −|sin|·a`). The gun's vertical bob is changed from today's `−|cos|` to `−|sin|`, so camera and gun bottom out together.
  - The footstep fires when `floor((W.bobT − π/2)/π)` increments while on the ground. This replaces the separate 2.0 m / 2.6 m counter at `player.js:59`.
- **Figure-8 on the gun, camera nearly still.**
  - Gun: vertical `−|sin φ|·A`, lateral `sin φ·A/2`, roll `sin φ·A/3`. A = 0.9 cm walk, 1.6 cm sprint.
  - Camera: vertical bob cut to 20 % of today. **Stride roll removed** (0° running straight). Strafe lean capped at 0.6°.
- **Sprint in/out springs.**
  - A critically damped spring `x'' = ω²(target − x) − 2ωx'`, with ω = 21.6 rad/s in (90 % in 0.18 s) and ω = 19.4 rad/s out (0.20 s). Today: `lerp(dt·10)` ≈ 0.23 s, with no overshoot.
  - Landing dip 2–6 cm scaled by fall speed, on a spring with ω = 19.4 (back in 0.2 s). Today: a linear decay over 0.33 s.
- **Setting.** "Camera motion" slider, 0–100 % (default 100), in `ui/settings.js`, stored as `S.motion` in `core/settings.js` DEF. It scales camera bob, lean and landing dip; at 0 % the camera never moves with steps.
- **Checks (scripted, logged):**
  - Every sprint frame of a 5 s straight run with each gun: both gloves' screen-space boxes (Box3 of the IK hands, projected with vmCam) lie inside the viewport.
  - Camera roll over the same run: max |roll| ≤ 0.05° straight-line, ≤ 0.6° while strafing.
  - Each footstep fires within ±1 frame of the bob low point (logged `bobT mod π` at each step).
  - Smoothness at 120 Hz: frames stepped at 1/120 s; the per-frame change in `bobR` is monotone between low points, with no zero-change frames while moving.
  - A before/after sprint clip.

### 1B. Long-gun framing: grip to muzzle (`render/gun-models.js`, `render/viewmodel.js`, `render/arms.js`)
- **Aspect math: keep the stock's screen position fixed and move the whole viewmodel.** A fixed horizontal FOV would grow the gun 1.4× vertically at 21:9. Shifting only the grip runs into parallax: the stock is nearer the camera, so it moves differently from the grip.
  - `vmCam` keeps vertical FOV 55° at every aspect, so gun height on screen stays constant.
  - Per gun, the framing tool measures the stock's rear point `S = (xs, ys, zs)` in camera space at 16:10. Its NDC x is `xs / (tan27.5°·aspect·|zs|)`.
  - To keep that NDC x identical at any aspect, the **whole `vm` group** (gun, arms and the `SHOULDER` anchor together, so the IK reach is unchanged) shifts by `Δx = xs·(aspect/1.6 − 1)`.
    - 4:3: Δx ≈ −0.17·xs
    - 21:9: Δx ≈ +0.46·xs
  - The stock's crop is then exactly the same on every aspect. The deeper grip and muzzle move inward slightly in NDC on wide screens, which is the CS behaviour.
  - **Faded out when aiming:** `vm.position.x = Δx·(1 − adsK)`, so the sights stay dead centre at every aspect (iron sights and real optics aim through the viewmodel).
  - **Weapon switch:** Δx is per gun. The new gun's Δx is applied at the swap moment (`W.swapped`, the halfway point of `switchAnim`, when the gun is lowered and off-screen), so the group never visibly jumps.
  - It's recomputed in the existing resize handler (`loop.js:27`) as well as in `wearReal`.
  - Fallback, only if the framing tool still fails at some aspect: a per-aspect yaw of up to +0.06 rad, logged.
- **Per-gun hip offset on top of the shared `GRIP_AT`.**
  - Keep `GRIP_AT` and `SHOULDER` as the shared anchors. Add `GUNS[id].hipNudge = [dx, dy, dz]`, at most 3 cm per axis, computed once by the framing tool at 16:10. The aspect shift above moves the group, not the grip, so the 3 cm limit holds at every aspect and the IK reach stays the same.
  - The crop is solved by the nudge and the shared hold together.
- **`framingReport()` dev tool** (`dev/framing.js`). For every long gun at hip, at 1280×960 (4:3), 1280×720 (16:9) and 1280×548 (21:9):
  - projects the grip, the muzzle, the stock's rear point (from the real model's Box3 in gun space) and the left forearm mesh
  - Pass:
    - the stock's rear point is off-screen (x > 1 or y < −1 in NDC)
    - the grip and muzzle are on-screen
    - the gun's projected box covers ≤ 25 % of the viewport
    - the sleeve covers ≤ 12 % of the viewport
  - Runs **in the real game in the browser** (`vanguard.html?framing`, dev builds only) with the real GLBs: it sets each aspect with `renderer.setSize` **and** `camera.aspect` / `vmCam.aspect` + `updateProjectionMatrix()`, then poses each gun at hip, prints the result as JSON to the console (the capture script saves it to `weapon-preview/framing.json`) and draws a red FAIL banner on any failure. There's no headless node runner: GLTFLoader with textures under node would need stubs and wouldn't prove anything more.
- **Check:**
  - The report passes for all 8 long guns at all 3 aspects.
  - **At ADS**, the sight centre (iron sight post, or optic reticle centre) projects within 1 px of screen centre at all 3 aspects.
  - A 3×3 screenshot grid for the owner.

### 1C. Third-person running (`render/loop.js`, `render/soldiers.js`)
**Speeds to cover:**
- bots 3–5.5 m/s (`game/bots.js:35–48`)
- remote players and your own third-person body: walk 5 m/s, sprint 7.5 m/s

- **Step 0: measure before tuning.**
  - At load, sample Walk and Run at 120 Hz with a scratch mixer.
  - Read the foot bones' **world** positions after `updateMatrixWorld`. The Mixamo armature is in centimetres under a 0.01 scale, so world space already accounts for it.
  - On frames where a foot is the lower one and within 3 cm of its lowest height (planted), take the foot's backward speed along the model's forward axis.
  - Clip speed = the median, cached as `u.clipSpeed = { Walk, Run }` and logged.
  - **The bands below are then set from these numbers before any tuning is committed.**
- **Speed bands, playrate kept within 0.8–1.35.**
  - Walk: `timeScale = clamp(v / Walk.speed, .8, 1.35)` for v ≤ `1.35·Walk.speed`.
  - Run: `timeScale = clamp(v / Run.speed, .8, 1.35)` for v ≥ `0.8·Run.speed`.
  - Weights cross-fade linearly across the overlap.
  - A **sprint clip** is needed if `1.35·Run.speed < 7.5 m/s` (likely: Mixamo-style runs are about 3.5–4 m/s).
    - Option A: the Quaternius Universal Animation Library (CC0), its sprint retargeted to the Operator skeleton with `SkeletonUtils.retargetClip` at load.
    - **Primary instead:** a Mixamo "Sprint Forward" (free Mixamo licence; the owner downloads it), converted to GLB. The Operator already uses `mixamorig` bones, so there's no retarget. The Quaternius retarget becomes the fallback.
    - The same speed measurement and band rule then apply to it.
  - No leg-swing scaling (it would lift the feet off the ground). No foot IK for now.
- **Phase sync (sync group).**
  - While two bands blend, the follower's `timeScale` is set to `leader.timeScale · follower.duration / leader.duration`, so their normalised phases advance together.
  - On entering a blend, the follower's `time` is set once from the leader's normalised phase, **before** `mixer.update(dt)`.
- **Backwards.**
  - Separate reversed actions: `mixer.clipAction(clip.clone())`, with `timeScale` negative. The forward and reversed sets cross-fade over 0.2 s when the move angle crosses ±100°.
  - This replaces today's instant `timeScale = -1` flip.
- **Speed input** for remote players is smoothed (`exp`, 0.1 s), against net jitter.
- **Check (scripted):**
  - foot slide = the planted foot's world displacement per planted frame, logged for bots at 3, 4 and 5.5 m/s and for a remote-style body at 7.5 m/s, on Foundry
  - pass: mean < 2 cm, p95 < 4 cm (today's numbers are logged first as the "before")
  - a side-view clip

---

## Phase 2: Front-end (layer 1) (`vanguard.html`, `ui/screens.js`, `ui/loadout-editor.js`, `render/hero.js`)
- **Re-stage what exists.** One fixed-viewport, full-screen dark screen. No page scroll at any size ≥ 1024×640.
  - Left: a 4-item action stack (Play, Loadouts, Online, Settings) with one oversized PLAY. There's no "Quit" in a browser game.
  - Right: a **backdrop scene built from assets already shipped, no new downloads:**
    - the Operator (Operator.glb) holding the selected class's real gun, in the existing hero pose
    - a 12 m dark concrete floor disc using the current map's ground texture
    - 1 shadowed spot key light, 1 rim light, fog to near-black
    - a slow camera drift (±4° yaw, 20 s loop)
  - It replaces the small "print" box from `render/hero.js`.
- **Loadout.** Reuse `ui/loadout-editor.js` and `statBars`, restyled into the dark system. The attachment delta already exists (`now` vs `stock`) and becomes coloured +/− segments on hover. Every screen is within 2 clicks of Play; Esc goes back everywhere.
- **Pre-match.**
  1. Play → mode/map tiles.
  2. Deploy screen: map art (a render of the map from the existing scene), the mode rules, one tip, a 3 s progress bar while assets warm.
  3. The existing in-game countdown.
- **Design tokens** (one CSS file):
  - Type: condensed uppercase display face (the existing display font) for headers, tabular numerals for stats.
  - Colour: background #0d0f10 → #16191b, text #e8e6e1, one accent (#e5482e, the current red).
  - Motion: 160 ms ease-out (cubic-bezier(.2,.7,.2,1)), list stagger 40 ms.
  - UI sounds: hover tick, confirm, back, from a CC0 UI pack the owner downloads (e.g. Kenney UI Audio, CC0).
- **Budget.**
  - The menu 3D scene ≤ 40 draw calls (`renderer.info.render.calls`), and GPU time ≤ 4 ms, measured with `EXT_disjoint_timer_query_webgl2` (the same helper as Phase 4).
  - The backdrop renders at half resolution when the window is > 1920 px wide.
- **Reference.** 2 menu stills (CoD MW2019 main menu, Valorant main menu) saved next to the review screenshots for a side-by-side check.
- **Checks:**
  - a recorded walkthrough menu → loadout → deploy
  - draw calls and GPU time logged
  - no scrollbar at 1280×720 and 1024×640
  - keyboard-only navigation works (Tab/Enter/Esc)

---

## Phase 3: Jolt Physics (layer 5) (npm `jolt-physics`, MIT)
- **Build and loading.**
  - Single-threaded `jolt-physics/wasm`, loaded with Vite `?url`. No COOP/COEP needed.
  - Loaded after the menu is interactive.
  - Size measured from the installed package before committing (budget below).
  - If init fails, the game runs exactly as today (feature flag `physics.on`).
- **Stepping.** `jolt.Step(H, 1)` is called inside `sim.step(h)` (`game/sim.js:24`), with H = 1/60. The world time scale (killcam) multiplies dt before the sim, so ragdolls slow down with the killcam automatically.
- **Order:**
  1. **Cosmetic props and debris.**
     - The static world is one static compound of the existing AABB boxes.
     - Grenade blasts push loose props (crates, cans, barrels placed by `world/dressing.js`) and spawn 6–10 short-lived debris pieces that live 4 s.
     - Props are **cosmetic only**: they never block bullets or movement and are not networked. Every client simulates its own, and that is fine.
  2. **Grenade bounce: offline only.**
     - Online keeps today's arc unchanged. Every peer already gets the same origin and velocity and runs the same fixed-step code, and the thrower's game decides the damage (`grenades.js:24`). Swapping in Jolt online would break that agreement.
     - So no detonation snap and no new grenade message are needed.
     - If Jolt fails to load, offline grenades use today's arc.
  3. **Death ragdolls.**
     - A hand-built Jolt skeleton from 15 Mixamo bones (Hips, Spine, Spine2, Head, L/R Arm, ForeArm, UpLeg, Leg, plus Neck).
     - On death: start from the current pose, apply an impulse at the hit point along the bullet direction scaled by `hitK`, copy body transforms to the bones, and sleep or freeze after 3 s.
     - Cosmetic only (the body position doesn't matter to gameplay).
     - The headshot killcam starts the ragdoll at the impact moment (replacing the `deadT = 0` hold).
     - **Online:**
       - **New `hitAt` and `hitDir` parameters**, separate from today's `at`. Today's `at` is the damage-indicator source used by `showDmgDir` (`match.js:49`); reusing it for a bullet's hit point would point the arrow at yourself.
       - The path: `damage(t, amount, by, head, src, at, hitAt, hitDir)` (`game/match.js:40`) → `kill(v, k, head, src, hitAt, hitDir)` (`match.js:57`) → `hostKill(v, k, head, src, hitAt, hitDir)` → the `kill` event (`net/sync.js:212`), which gains `at` (3 floats) and `d` (3 floats). The client handler at `sync.js:200` passes them on to `kill`.
       - Callers updated:
         - `game/weapon.js:46` and `game/bots.js:102`: pass `e.point` and `e.dir`
         - `game/killstreaks.js:95,125,156`
         - `game/melee.js:43`: already computes `at` and `dir`
         - `game/grenades.js:59` (frag blast): the blast centre, with direction from the blast to the victim
         - `net/sync.js:164`, where the host applies a client's hit claim: the claim message `netHit` (`sync.js:121`, `{t:'hit', v, a, h, s}`) gains `p` (hit point, 3 floats) and `d` (direction, 3 floats), sent through `damage(..., hitAt, hitDir)` → `netHit(t, amount, head, src, hitAt, hitDir)` (`match.js:42`). Without this, every kill made by an online friend would reach the host without hit data. This change is covered by the same PROTOCOL 2 bump.
       - `composer.reset()` is never called (it would clone the targets and un-share the depth texture of the Phase 4 fallback). A comment and a dev assert guard it.
       - Sources per kill type:
         - bullet: the `resolveShot` hit point, with the aim direction
         - frag or airstrike: the blast centre, with direction from the blast to the victim
         - knife: the victim's chest, with the attacker's forward
       - `PROTOCOL` goes from 1 to 2 (`net/net.js:6`, checked at `sync.js:150`), so mismatched versions refuse to join.
       - Clients use them for the ragdoll impulse.
       - A peer without Jolt plays today's canned fall.
- **Not now:** CharacterVirtual for the player (changes movement feel; only if stairs/slopes fail), Jolt raycasts for hitscan, mesh collision.
- **Memory rules.**
  - Temporaries are allocated once.
  - Kept shapes are `AddRef`'d.
  - Bodies are destroyed on map change.
- **Checks:**
  - Grenade-bounce and ragdoll clips: a body shot, a headshot and an explosion.
  - A soak test: 10 scripted matches back-to-back, with the wasm heap (`Jolt.HEAPU8.length` and the used-bytes counter) flat within 5 %.
  - JS+wasm added ≤ 1.0 MB gz.
  - Physics step p95 ≤ 1.5 ms with 12 ragdolls + 20 props.
  - Online test: host + one client in two tabs. Grenades behave exactly as today. A kill made by the **host** and a kill made by the **client** each show a ragdoll pushed along the shot on both peers, with non-null `at` and `d` logged for both.

---

## Phase 4: Effekseer VFX (layer 6) (EffekseerForWebGL, MIT)
- **Version.** Pin the newest release that has a downloadable WebGL runtime. Version and wasm size are measured from the downloaded zip before integration.
- **Integration.**
  - One context sharing the WebGL context. Its viewport and pixel ratio follow `composer.setPixelRatio` (adaptive resolution).
  - **Pass position: straight after `RenderPass`, before GTAO.**
    - The composer's HalfFloat targets keep a depth renderbuffer (`depthBuffer` defaults to true), and RenderPass doesn't swap. So the next pass, drawing into `readBuffer` with **no clear**, depth-tests against the scene.
    - **Call order** (`resetState()` unbinds the framebuffer, so it must come first): `renderer.resetState()` → `renderer.setRenderTarget(readBuffer)` → `ctx.draw()` → `renderer.resetState()`.
    - **Check:** an explosion placed behind a wall is invisible, and one in front of the wall is visible.
    - After GTAO the buffers swap and the scene depth is gone, so a pass placed later would draw through walls.
  - **Every frame:**
    - `ctx.setProjectionMatrix(camera.projectionMatrix.elements)`
    - `ctx.setCameraMatrix(camera.matrixWorldInverse.elements)`
    - viewport and pixel ratio follow `composer.setPixelRatio` (adaptive resolution)
  - **AO over effects.** GTAO's blend multiplies its AO over the final colour, effects included (true for any particle system, three.quarks too). The fire therefore takes the AO of the wall behind it in occluded corners. Measured: an explosion in a corner with GTAO on vs off.
    - If the luminance loss inside the effect is > 10 %, lower `gtao.blendIntensity` until it's ≤ 10 %, with a scene screenshot pair checking that the AO is still visible.
    - If that costs too much AO, the effects move after GTAO with **one shared `DepthTexture` on both composer targets**: `renderTarget1.depthTexture = renderTarget2.depthTexture = new DepthTexture(w, h)`, re-made on resize. The fullscreen passes (GTAO blend) don't write depth (FullScreenQuad materials, `depthWrite: false`), so the scene depth survives the swap and the effect pass after GTAO still depth-tests. No private three APIs are needed.
  - **Sorting.** Effekseer draws in its own pass, so it never sorts against today's sprite puffs. The sprite effects it replaces (explosion, smoke grenade, impact puffs) are retired, not layered. Slide dust and landing puffs stay as sprites, since they don't overlap.
  - Bloom comes after it, so fire glows.
  - The pass calls `renderer.resetState()` before and after `ctx.draw()`.
  - `ctx.update(dt·60)` uses the world-scaled dt, so effects slow down in the killcam and pause in menus.
  - Viewmodel effects (the muzzle flash) stay on today's system.
- **Effects, first wave:**
  - explosion: fireball, shockwave ring, debris sparks, lingering smoke
  - smoke grenade: volume, ~14 s
  - bullet impacts per surface: concrete, metal, wood, dirt. They use the existing surface system: built maps already store `surf` on every box (`addBox(..., surf)`, `world/builder.js:14–16`), `worldHit` returns `b.surf` (`world/collision.js:62`), and `burst(p, n, surf)` uses `FXC` (`render/fx.js`).
- **Assets.**
  - CC0 packs listed on effekseer.github.io (official, tktk, Pierre's, AndrewFM). Each pack's licence page is checked and recorded in `public/assets/fx/CREDITS.md`.
  - The effects are restyled to a realistic military look in the free Effekseer editor. The owner downloads the packs.
- **Fallback.** If Effekseer's GL state handling fights the composer (state leaks, the 1.80 runtime error), use three.quarks (MIT, native Three.js objects, rendered in the scene) with the same effect list. This is decided in the first week. The AO handling above applies the same way.
- **Checks:**
  - A before/after clip of an explosion, a smoke grenade and impacts on 4 surfaces.
  - GPU time of the Effekseer pass measured with `EXT_disjoint_timer_query_webgl2`: ≤ 2 ms with 3 overlapping explosions + 1 smoke.

---

## Phase 5: Polish (layers 7, 8, 9, 10, 11)
- **HUD (7).**
  - Minimap canvas at `160·devicePixelRatio` px (crisp).
  - Killstreak cards move to the right edge above the ammo, and show only when ≤ 1 kill away or ready.
  - Check: screenshots at 1× and 2× DPR at 1280×720, with no overlap between the killfeed, ammo, streaks and minimap (element rects logged).
- **Audio (8).**
  - **Surfaces:** per-box surfaces already exist on built maps (`builder.js:14–16`, `worldHit(...).surf` at `collision.js:62`). Footsteps use `worldHit(pos, down).surf`, **replacing** today's `onMetal` box-top check (`audio/guns.js:119`), so only one surface rule exists. The only gap is model maps: their `MAP.data.boxes` (`maps.js:152`, baked by `dev/bake-map.js:25–30` from a height grid with no material data) all get `MAP.surf`. Also, `worldHit` returns a hard-coded `surf: 'concrete'` for the y = 0 ground plane (`collision.js:61`), which is under most footsteps. **The ground-plane hit will look up `MAP.surfRegions` by (x, z), falling back to `MAP.surf`**, on built and model maps alike. Model-map boxes gain **hand-tagged regions** in the map config, `MAP.surfRegions = [[x0, z0, x1, z1, 'metal'], …]`. At load, each box takes the surface of the region containing its centre, otherwise `MAP.surf`. A merged baked box spanning two regions takes its centre's tag; this is accepted and noted. Tagging is done once per model map with the dev map view.
  - **Surface check:** a scripted walk across one tagged region on a model map and one on a built map logs the surface at each footstep. The log must switch exactly at the region edge (±1 step).
  - **Reverb:** a ConvolverNode with 2 CC0 impulse responses (small room, outdoor; the owner downloads them, e.g. from OpenAIR's CC-licensed set, licence checked). Indoors means a ray up hits a box within 6 m, cross-faded over 0.3 s.
  - **UI sounds:** from Phase 2.
  - **Check:** a recording with the footstep audio onset within ±1 frame of the camera bob low point (`|sin W.bobT| = 1`), and one indoor/outdoor gunshot pair.
- **Rendering (9).**
  - **Today's values** (`render/scene.js`, overridden per map by `MAP.light` in `world/maps.js:156`):
    - `Fog(0xd9d4cc, 110, 420)`
    - `toneMappingExposure` .95
    - `backgroundIntensity` .85, `environmentIntensity` .7
  - **Today's per-map exposure** is .92–1.15 (`MAP.light.exp`, `maps.js:17,38,62,79,127,129,132`). The indoor map runs at exp 1.15, hemi 1.5. Fog near/far and `backgroundIntensity` are global today.
  - **Targets:**
    - Fog near/far and `backgroundIntensity` move into `MAP.light` so they can vary per map.
    - **Outdoor maps:**
      - exposure +5–10 % over the current per-map value
      - `backgroundIntensity` 0.6–0.75
      - fog **colour stays the per-map value** (each map keeps its own tint: `0xd9d4cc`, `0xc9d0d8`, `0xe3d2bd`, …). All maps share one HDR sky, so the horizon colour can't give per-map identity. Only near 60–90 m and far 300–380 m change.
      - `environmentIntensity` 0.8–0.9
    - **Indoor map (`MAP.indoor`):** exposure and hemi unchanged. Only fog colour toward a neutral grey, and the same histogram check.
  - **Reference:** one CS2 daylight still (Dust II-style open area) saved with the review screenshots.
  - **Check:**
    - a before/after luminance histogram from the same camera spot: midtone median 0.35–0.55, < 2 % of pixels clipped in the sky, measured by a script reading the canvas
    - cost ≤ 0.5 ms, since this is values only
  - GTAO stays (it already gives contact shadowing).
- **Perf & loading (10).**
  - `scripts/size-limit.mjs` runs after `vite build` and fails if the main JS is > 330 kB gz (baseline 302) or the Jolt + Effekseer chunks are > 1.6 MB gz together.
  - A scripted 60 s bot match logs frame time; pass at p95 ≤ 16.7 ms on this Mac.
  - Jolt and Effekseer load lazily after the menu is up; the last menu asset arrives no later than baseline + 1 s.
- **Settings & accessibility (11).**
  - Camera motion slider `S.motion` (Phase 1).
  - **Team colours:** blue/orange IFF already exists (arm bands and a helmet marker on the 3D model, `render/soldiers.js:115–116`) and is deuteranopia/protanopia-safe. The gap is that at distance it's a few pixels and colour-only. Add a **HUD-space friendly marker:**
    - a 12 px chevron above a teammate's head
    - shown within 60 m
    - fades over 0.2 s
    - shown through walls for teammates (standard in CoD/Valorant)
    - **enemies get no marker** (that would be a wall-hack). Enemy identification stays the model's colour, plus the absence of a chevron.
  - **Reduced flashes:** `S.flash` 0–100 %, scaling muzzle-flash light, explosion light and the killcam white flash.
  - Killcam and shake toggles already exist.
  - **Check:** screenshots run through simulated deuteranopia, protanopia and tritanopia matrices (a script on the canvas pixels), with teammates still identifiable by the chevron in each; each option logged as it takes effect.

---

## Order and checkpoints
1. Phase 1: movement, framing, bots. These are the owner's direct complaints.
2. Phase 2: front-end.
3. Phase 3: Jolt (props → grenades → ragdolls).
4. Phase 4: Effekseer.
5. Phase 5: polish.

Each phase must pass all of these before commit:
- `npm test` and `vite build` pass
- its scripted checks pass and their logs are saved to `weapon-preview/`
- a before/after recording, checked in full-size frames
- the owner's approval

## Review rubric (per layer)
1. **Grounded:** the gap is shown in the current code or captures.
2. **AAA reference:** the approach matches how shipping AAA games do it (sources in the research notes below).
3. **Specific:** files, values and mechanisms are named; an engineer could start tomorrow.
4. **Verifiable:** the checks are measurable, scripted where possible, and recorded.
5. **Risk-aware:** cost, fallback, online impact, and what is deliberately skipped.

A layer passes at ≥ 8/10.

**Review result (rev 6, independent reviewer, 6 rounds):** all 12 layers and all 5 phases score 8. The scores rest on reading the code; the plan's own scripted checks prove each phase when it is built.

## Research notes (sources)
- **CoD movement:** blog.activision.com/call-of-duty/2019-10/The-Basics-of-Call-of-Duty-Modern-Warfare-Movement
- **Tactical sprint:** callofduty.fandom.com/wiki/Tactical_Sprint
- **Viewmodel animation (springs, sway normalisation):** sreitich.github.io/fpp-animation
- **Figure-8 bob:** godotforums.org/d/37749-half-circle-weapon-bob
- **Motion accessibility:** devdocs.xbox.com/gaming/accessibility/xbox-accessibility-guidelines/117
- **Stride and orientation warping:** dev.epicgames.com/documentation/en-us/unreal-engine/pose-warping-in-unreal-engine
- **CS2 viewmodel:**
  - hotspawn.com/counter-strike/guide/cs2-viewmodel-commands
  - steamanalyst.com/guides/cs2-viewmodel
- **Menu UX:**
  - uxdesign.cc/rainbow-six-siege-main-menu-a-ux-case-study-24940427cfa4
  - huntshowdown.com/news/developer-insight-upcoming-ui-improvements
- **Jolt JS:**
  - github.com/jrouwe/JoltPhysics.js (npm `jolt-physics`, MIT)
  - Examples: character_virtual.html, ray_cast.html, rig/
- **Effekseer WebGL:**
  - github.com/effekseer/EffekseerForWebGL (MIT)
  - Free effects: effekseer.github.io/en/contribute.html
  - Post-processing sample: tests/post_processing_threejs.html
- **three.quarks:** github.com/Alchemist0823/three.quarks (MIT)

## Changelog rev 5 → rev 6
- **Online hit data:** added the frag blast (`grenades.js:59`) and the host's client-claim path (`sync.js:164`). The client's `hit` message carries the hit point and direction. The online test covers client-made kills, and a guard keeps `composer.reset()` from un-sharing the depth texture.
- **Audio:** the ground plane looks up surface regions too (it was hard-coded concrete), with a scripted surface-walk check.

## Changelog rev 4 → rev 5
- **Framing:** the group shift fades out with ADS, and an ADS sight-centring check is added. The per-gun shift is applied at the swap halfway point.
- **Effekseer:** explicit `resetState` → `setRenderTarget` → `draw` → `resetState` order, plus a behind-the-wall check. The depth fallback is now a shared `DepthTexture` (no private APIs).
- **Rendering:** per-map fog colours kept; only fog distances change.
- **Online:** separate `hitAt`/`hitDir` arguments, so the damage indicator isn't broken, with every caller listed.
- **Audio:** model-map surfaces come from hand-tagged regions.
- **Bob:** where `prevBobT` is saved.

## Changelog rev 3 → rev 4
- **Bob:** the sim-owned phase is interpolated in the render loop with the existing accumulator, plus a 120 Hz smoothness check.
- **Framing:** the stock's screen position is kept fixed per aspect by shifting the whole `vm` group (shoulder included) by `xs·(aspect/1.6 − 1)`, which fixes the parallax error. Recomputed on resize; the framing tool sets the camera aspect.
- **Online kills:** hit point and direction plumbed `damage → kill → hostKill → kill event`, with a source per kill type.
- **Effekseer:** matrices synced every frame; draws into `readBuffer` with no clear; sprite effects it replaces are retired. The AO handling is corrected (any particle system gets darkened), with a `blendIntensity` and depth-blit path. three.quarks is the fallback for GL-state problems only.
- **Audio:** per-box surfaces already exist on built maps; only model maps need the field.
- **Rendering:** per-map targets, the indoor map exempt, fog and background moved into `MAP.light`.
- **Accessibility:** friendly-only HUD chevron, enemies unmarked.
- **Sprint clip:** Mixamo primary (no retarget), Quaternius fallback.
- **Baseline:** 302 kB everywhere.

## Changelog rev 2 → rev 3
- **Footsteps:** fire at the camera's low point (`π/2 + kπ`). The gun bob changes to `−|sin|`, so camera and gun bottom out together. The phase now lives in the sim, so no pause/killcam guards are needed. Spring ω values given.
- **Framing:** keep the 55° vertical FOV and anchor the hold to the right edge per aspect. A fixed horizontal FOV would have enlarged the gun at 21:9. The check runs in the real game, not headless.
- **Third person:**
  - covers 3–7.5 m/s
  - measures clip speeds first, in world space
  - Walk band `timeScale` defined
  - a CC0 sprint clip when Run can't reach 7.5 m/s, instead of leg-swing scaling
  - a sync group for phase
  - reversed action clones for backwards
- **Jolt grenades:** offline only. Online keeps the shared arc and thrower authority. The `kill` event gains the hit point and direction for ragdolls, and PROTOCOL is bumped.
- **Effekseer:** pass placed right after RenderPass, where depth exists. AO darkening is measured, with an early fallback to three.quarks. The viewport follows the pixel ratio.
- **Audio:** per-box surface tags extend the existing `MAP.surf`.
- **Rendering:** current values and target ranges named, plus a histogram check.
- **Accessibility:** IFF shapes, a reduced-flash option, simulated colourblind checks.
- **Front-end:** the backdrop is built from shipped assets, "Quit" dropped, GPU timer method named, reference stills.

## Changelog rev 1 → rev 2
- **Movement facts corrected:** the bob is already distance-driven at 2.0 and 3.1 steps/s (the rev 1 stride numbers were wrong). The real gaps are the footstep phase and the broken sprint pose for real models.
- **Roll check:** made strict (≤ 0.05° straight).
- **New settings:** `S.motion` and the slider.
- **Framing:** aspect math defined; per-gun nudges on top of the shared `GRIP_AT` and `SHOULDER`; coverage measured by projection.
- **Third person:** in-place clips measured from planted feet; speed bands keep playrate in 0.8–1.35; phase sync formula; backwards cross-fade; slide measured in cm.
- **Jolt:** stepped inside `sim.step`. Online grenade desync handled by sending the host's detonation position. Props and ragdolls are cosmetic. Per-peer fallback. Heap soak and size budget added.
- **Effekseer:** pass placed between GTAO and bloom with depth, `resetState()` and scaled dt; GPU timer budget; version measured, not assumed.
- **HUD, audio, rendering, perf:** concrete values, mechanisms and checks.
- **Layers added:** settings and accessibility, online sync. Mobile declared out of scope.
- **Front-end:** reuses the existing loadout editor, stat bars and hero print.
