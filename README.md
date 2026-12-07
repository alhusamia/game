# Vanguard

A tactical FPS in the browser, built with [three.js](https://threejs.org) and [Vite](https://vite.dev).

**Play online:** https://alhusamia.github.io/game/ (redeployed automatically on every push to `main`).

**With friends:** up to 6 players, one of them hosts from the deploy screen (*Play with friends*); no server needed. See [docs/MULTIPLAYER.md](docs/MULTIPLAYER.md).

## Run
Double-click **Start Games.command**: it starts a local server and opens the game at http://localhost:5173.
Close the Terminal window to stop it. (The first run installs packages if `node_modules` is missing.)

| Command | What it does |
|---|---|
| `npm run dev` | Play / develop with live reload |
| `npm test` | Unit tests for game rules (`tests/`) |
| `npm run build` | Production build into `dist/` (host it on any static server) |
| `npm run preview` | Serve that build locally |

## Layout
```
vanguard.html                            the game page: markup only (styles + code live in src/vanguard/)
index.html                               sends the site root to vanguard.html
public/assets/                           textures, HDR sky, soldier + gun models, sounds, served as files
src/
  vanguard/
    main.js                              entry: loads every system, waits for assets
    config/      weapons tuning modes loadouts   ← all gameplay numbers live here
    core/        state settings util     shared match state, saved settings/profile
    audio/       sound.js
    render/      scene materials weapon-models viewmodel hero soldiers fx loop
    world/       builder maps dressing collision nav
    game/        characters spawns match modes loadout weapon player bots killstreaks sim
    input/       input.js
    net/         net.js (WebRTC host/join) sync.js (online match: lobby, roster, sync)
    ui/          screens hud settings loadout-editor online
    dev/         self-test.js debug.js weapon-lab.js soldier-lab.js bake-map.js
tests/           unit tests (node --test, no browser)
```

## Conventions
- **One responsibility per module.** Every file starts with a one-line comment saying what it owns.
- **Data first.** Balance changes (damage, fire rate, unlock levels, score limits, bot difficulty, XP)
  are edits to `src/vanguard/config/*` only. Pure files there are covered by `npm test`.
- **Shared mutable state lives in `core/state.js`** (`match`, `view`).
  Other module variables are written only by the module that declares them; ES imports are read-only, so
  the build fails if that rule is broken.
- **Imports are explicit.** A module imports exactly what it uses; `main.js` imports every system once
  so its load-time setup runs in a safe order.
- **Assets** go in `public/assets/` and are referenced by path (`A['tex/name_color.jpg']`).
  Models load as `scene.glb`: a new glTF download (`scene.gltf` + `scene.bin`) is packed with `node scripts/pack-glb.mjs <its folder>`
  (GitHub Pages compresses `.glb` but not `.bin`).

## Adding things
- **A weapon:** add an entry to `WEAPONS` and `PRIMARIES` in `config/weapons.js`, give it proportions in
  `makeWeapon()` (`render/weapon-models.js`), add a test line in `tests/`.
- **A map:** add an entry to `MAPS` in `world/maps.js` (80 × 60 m, build with `both()` so it stays point-symmetric).
  A map made from a 3D model (Slums / City): put the model in `public/assets/models/maps/<file>/`, add its fit (scale, centre, hidden parts) to
  `MODEL_MAPS` in `world/model-maps.js` and an entry in `MAPS`, then bake it: with `npm run dev` running, open
  http://localhost:5173/bake-map.html?map=<id>. It turns the fitted model into collision boxes, checks bots can walk it, picks spawns and
  flags, draws a top view and saves `world/mapdata/<out>.json`. Re-bake whenever you change that map's fit. Dev only, not deployed.
  The startup self-test checks every spawn is reachable by bots.
- **A game mode:** add it to `MODES` in `config/modes.js`, put its runtime rules in `game/modes.js`
  (`modeStep`, `checkEnd`, `objectiveGoal`).
- **A perk / killstreak:** `config/loadouts.js` for the data, `game/killstreaks.js` for the behaviour.

## Debugging
On the dev server, the game exposes `window.vanguard` (match state, characters, killstreaks…) in the
browser console. Startup self-checks print to the console if a rule is broken.
To check gun models, open http://localhost:5173/weapon-lab.html: every weapon in a side view and in its
first-person pose (`?w=ar,sr` picks guns, `&att=optic:holo,barrel:supp` adds attachments). Dev only, not deployed.
http://localhost:5173/soldier-lab.html does the same for the soldier model (both teams, several angles, game daylight).

## Credits
Vanguard's soldiers, guns, first-person arms and the Slums / City / School maps are third-party 3D models from Sketchfab under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)
(each folder in `public/assets/models/` keeps its `LICENSE.txt`): Modern Tactical Soldier (ItsKrish7; simplified and rigged here), S.W.A.T. Operator (Mateusz Woliński, with parts by bobeer, VassKacsoHunor, Simon Coenen, Bzovius, Albin, Shedmon; refit to the same skeleton here), Slum Area Village Lowpoly (00amza), Low_poly City v2 (Riyan), Construction school (Stas Gunko; scaled ×1.3), AR-15 style rifle (Mateusz Woliński), FN Scar 17 (TristanGybels),
MP5 submachinegun (Michael Karel), KRSV VECTOR (h1ggs), M249 Machine Gun (Kendrick Russell), HK G28 Sniper Rifle (trolosqlfod), L115A3 (FREEZLER), Remington 870 Shotgun
(Milin Andrei), Colt M1911 (Ole Gunnar Isager), First Person arms (DJMaesen). Textures were downsized, the models fitted to the game's rig.
Sounds and textures elsewhere are CC0 (Freesound, Poly Haven); their sources are noted in the code next to where they are used.
