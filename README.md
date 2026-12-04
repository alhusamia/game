# 3D Games

Four browser games built with [three.js](https://threejs.org) and [Vite](https://vite.dev):
**Skyforge Drift**, **Ember Keep**, **Coral Bay** (open world) and **Vanguard** (tactical FPS).

**Play online:** https://alhusamia.github.io/game/ (redeployed automatically on every push to `main`).

## Run
Double-click **Start Games.command**: it starts a local server and opens the menu at http://localhost:5173.
Close the Terminal window to stop it. (The first run installs packages if `node_modules` is missing.)

| Command | What it does |
|---|---|
| `npm run dev` | Play / develop with live reload |
| `npm test` | Unit tests for game rules (`tests/`) |
| `npm run build` | Production build into `dist/` (host it on any static server) |
| `npm run preview` | Serve that build locally |

## Layout
```
index.html, drift.html, ember.html,      one page per game: markup only
openworld.html, vanguard.html            (styles + code live in src/<game>/)
public/assets/                           textures, HDR sky, soldier model, served as files
src/
  menu/          main.js, style.css      the game picker
  drift/         main.js, style.css      Skyforge Drift (small: one module)
  ember/         main.js, style.css      Ember Keep (small: one module)
  openworld/     Coral Bay
    main.js                              entry: starts the frame loop
    config.js                            world bounds, water levels, sky colours
    core/        state.js util.js        shared player state, helpers
    audio/       sound.js ambience.js
    render/      scene.js effects.js
    world/       city.js collision.js
    actors/      people.js cars.js
    police/      wanted.js               wanted level, police AI, arrests
    player/      player.js shooting.js
    input/       input.js
    ui/          minimap.js
    game/        update.js               per-frame update
  vanguard/      Vanguard
    main.js                              entry: loads every system, waits for assets
    config/      weapons tuning modes loadouts   ← all gameplay numbers live here
    core/        state settings util     shared match state, saved settings/profile
    audio/       sound.js
    render/      scene materials weapon-models viewmodel hero soldiers fx loop
    world/       builder maps dressing collision nav
    game/        characters spawns match modes loadout weapon player bots killstreaks sim
    input/       input.js
    ui/          screens hud settings loadout-editor
    dev/         self-test.js debug.js
tests/           unit tests (node --test, no browser)
extras/          unused textures kept for later
```

## Conventions
- **One responsibility per module.** Every file starts with a one-line comment saying what it owns.
- **Data first.** Balance changes (damage, fire rate, unlock levels, score limits, bot difficulty, XP)
  are edits to `src/vanguard/config/*` only. Pure files there are covered by `npm test`.
- **Shared mutable state lives in `core/state.js`** (`match`, `view` in Vanguard; `ps` in Coral Bay).
  Other module variables are written only by the module that declares them; ES imports are read-only, so
  the build fails if that rule is broken.
- **Imports are explicit.** A module imports exactly what it uses; `main.js` imports every system once
  so its load-time setup runs in a safe order.
- **Assets** go in `public/assets/` and are referenced by path (`A['tex/name_color.jpg']` in Vanguard).

## Adding things (Vanguard)
- **A weapon:** add an entry to `WEAPONS` and `PRIMARIES` in `config/weapons.js`, give it proportions in
  `makeWeapon()` (`render/weapon-models.js`), add a test line in `tests/`.
- **A map:** add an entry to `MAPS` in `world/maps.js` (80 × 60 m, build with `both()` so it stays point-symmetric).
  The startup self-test checks every spawn is reachable by bots.
- **A game mode:** add it to `MODES` in `config/modes.js`, put its runtime rules in `game/modes.js`
  (`modeStep`, `checkEnd`, `objectiveGoal`).
- **A perk / killstreak:** `config/loadouts.js` for the data, `game/killstreaks.js` for the behaviour.

## Debugging
On the dev server, Vanguard exposes `window.vanguard` (match state, characters, killstreaks…) in the
browser console. Startup self-checks print to the console if a rule is broken.
To check gun models, open http://localhost:5173/weapon-lab.html: every weapon in a side view and in its
first-person pose (`?w=ar,sr` picks guns, `&att=optic:holo,barrel:supp` adds attachments). Dev only, not deployed.
http://localhost:5173/soldier-lab.html does the same for the soldier model (both teams, several angles, game daylight).

## Credits
Vanguard's soldiers, guns and first-person arms are third-party 3D models from Sketchfab under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)
(each folder in `public/assets/models/` keeps its `LICENSE.txt`): Modern Tactical Soldier (ItsKrish7; simplified and rigged here), AR-15 style rifle (Mateusz Woliński), FN Scar 17 (TristanGybels),
MP5 submachinegun (Michael Karel), M249 Machine Gun (Kendrick Russell), Low-Poly SR-25 and Low-Poly L115A3 (TastyTony), Remington 870 Shotgun
(Milin Andrei), Colt M1911 (Ole Gunnar Isager), First Person hands rigged (DavidFischer). Textures were downsized, the models fitted to the game's rig.
Sounds and textures elsewhere are CC0 (Freesound, Poly Haven); their sources are noted in the code next to where they are used.
