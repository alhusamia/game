// Map layouts (Foundry / Harbor / Plaza / Depot / Slums / City), the selected map, spawn points.
import * as THREE from 'three';
import { MODE } from '../config/modes.js';
import { S } from '../core/settings.js';
import { $, V3, rnd } from '../core/util.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { A, assetsReady, renderer, scene, sun } from '../render/scene.js';
import { MODEL_MAPS, fitModel } from './model-maps.js';
import { BOUNDS, CONC, MET, WALL, WOOD, addBox, perimeter, solid, barrel, barrels, bldg, both, deco, lampGeos, propGeos, stall, tint } from './builder.js';
import { addTarget, rangeSign } from '../game/targets.js';

export const MAPS = {
  foundry: { name: 'Foundry', desc: 'Foundry · catwalk flanks', planters: [[-14, -29.2], [24, -29.2]],
    climbs: [-22, 22].flatMap(z => [-1, 1].map(sx => ({ foot: new V3(sx * 12.4, 0, z), top: new V3(sx * 4.6, 2.8, z) }))), // bot routes up each catwalk stairway
    floor: { hue: 34, sat: 9, l: 50, n: 4 }, light: { exp: .6, vmExp: .95, bg: .7, env: .85, fogNear: 75, fogFar: 340, fog: 0xd9d4cc, sun: 0xffe4c4, si: 2.4 },
    build() {
      for (const z of [-10, 10]) for (const [a, b] of [[-30, -22], [-17, -3], [3, 17], [22, 30]]) addBox((a + b) / 2, z, b - a, .8, 3.2, 'block', WALL);
      both(-31, 0, .8, 8, 2.4, 'block', WALL); both(-31, 20, .8, 6, 2.4, 'block', WALL); both(-31, -20, .8, 6, 2.4, 'block', WALL);
      // mid lane
      addBox(0, 0, 4, 4, 2.4, 'metal', 0x3d4a55);
      both(-12, 3, 3.2, .8, 1.1, 'concrete', CONC); both(-20, -4, 1.8, 1.8, 1.5, 'wood', WOOD);
      both(-6, -5, 2, 1.4, 1.2, 'metal', 0x4a5a52); both(-25, 5, 1.6, 1.6, 1, 'wood', WOOD); both(-16, -7, 1.2, 1.2, 1.2, 'wood', WOOD);
      // side lanes: catwalk (elevated position, 2 entries via stairs at each end)
      both(0, -22, 10.4, 4, .4, 'metal', MET, 2.4);
      both(0, -24.1, 10.4, .2, .5, 'metal', MET, 2.8); both(0, -19.9, 10.4, .2, .5, 'metal', MET, 2.8);
      both(-2.5, -22, .4, .4, 2.4, 'metal', MET); both(2.5, -22, .4, .4, 2.4, 'metal', MET);
      for (let k = 1; k <= 7; k++) { const x = 5.2 + (7 - k) * .8 + .4; both(x, -22, .8, 2.4, .4 * k, 'metal', 0x48505a); both(-x, -22, .8, 2.4, .4 * k, 'metal', 0x48505a); }
      both(-18, -14, 6, 2.4, 2.6, 'container', 0x3d7a55); both(16, -27, 6, 2.4, 2.6, 'container', 0x2f6db5);
      both(-10, -15, 1.6, 1.6, 1.6, 'wood', WOOD); both(-10, -15, 1.1, 1.1, 1.1, 'wood', 0x6b4e32, 1.6);
      both(12, -14, 1.4, 1.4, 1.2, 'wood', WOOD); both(-26, -25, 2, 2, 1.4, 'wood', WOOD); both(24, -17, 1.2, 3, 1.1, 'concrete', CONC);
      both(-35, -12, 2.4, 1, 1.2, 'concrete', CONC);
      barrels([[-22, 12.4, 0x8c2a22], [-21.3, 12.9, 0x2b4f7a], [-22.1, 13.1, 0x8c2a22], [-8, -27.6, 0x4f6b3a], [-7.3, -27.9, 0x8c2a22], [-33.5, -28.4, 0x2b4f7a], [-32.8, -28.6, 0x6b6b6b]]);
    } },
  // HARBOR: container terminal under a gantry crane. Rows of containers (some double-stacked) cut the yard into lanes; overcast light.
  harbor: { name: 'Harbor', desc: 'Harbor · container rows', planters: [],
    floor: { hue: 210, sat: 4, l: 37, n: 2 }, light: { exp: .64, vmExp: .92, bg: .7, env: .85, fogNear: 75, fogFar: 340, fog: 0xc9d0d8, sun: 0xf4f1ea, si: 2.1 },
    paint: [[-18, -9.3, 28, .15, 0xd4ad2a], [-18, 2.7, 28, .15, 0xd4ad2a], [-18, -15, 28, .15, 0xd4ad2a], [-18, 21.3, 28, .15, 0xd4ad2a]],
    build() {
      const RED = 0xb5452f, BLU = 0x2f6db5, GRN = 0x3d8a5a, ORG = 0xd08a2a, WHT = 0xe6e6e6, GRY = 0x7d8590, YEL = 0xd9a520;
      const box = (x, z, c, stack, rot) => { const [w, d] = rot ? [2.4, 6] : [6, 2.4]; both(x, z, w, d, 2.6, 'container', c); if (stack) both(x, z, w, d, 2.6, 'container', stack, 2.6); };
      // gantry crane over mid: 4 legs, top beams, cab + a container hanging from it (high parts don't block movement)
      for (const [x, z] of [[-5, -9], [5, -9]]) both(x, z, .9, .9, 11, 'paint', YEL);
      for (const z of [-9, 9]) addBox(0, z, 11.8, 1, 1, 'paint', YEL, 11);
      both(-5, 0, 1, 19, 1, 'paint', YEL, 11); addBox(0, 0, 9, 1, 1, 'paint', YEL, 11); addBox(0, 0, 3, 4, 1.8, 'metal', 0x2f3237, 9.4);
      deco(0, 8.6, 0, .08, .8, .08, 'metal', 0x222222); deco(0, 6, 0, 6, 2.6, 2.4, 'container', ORG); // (the cab hangs from a girder across the middle, the container from it by its cable: both had hung on nothing)
      addBox(0, 0, 6, 2.4, 2.6, 'container', BLU);                                   // mid container under the crane
      both(-6, 3, 1.4, 1.4, 1.2, 'wood', WOOD); both(-7, -3.4, 2.4, .6, 1, 'concrete', CONC);
      both(-13, -.9, 1.6, 1.8, 1.6, 'wood', WOOD); both(-13, .9, 1.6, 1.8, 1.6, 'wood', WOOD); both(-13, .9, 1.1, 1.1, 1.1, 'wood', 0x6b4e32, 1.6); // crates on the flag lane: A and C saw 90% of B down it (B sat empty under fire), now 33%
      box(-24, -6, RED); box(-12, -6, GRN); box(-18, 6, WHT, ORG); box(-6, 6, GRY);  // inner rows (z = ±6)
      box(-26, -18, BLU, RED); box(-15, -18, ORG); box(-4, -18, GRN);                 // outer rows (z = ±18)
      box(-22, 18, RED); box(-9, 18, BLU, WHT);
      both(-27, -12, 1.4, 1.4, 1.2, 'wood', WOOD); both(-14, -12, 2.4, .6, 1, 'concrete', CONC);   // side-lane cover
      both(-20, 12, 1.4, 1.4, 1.4, 'wood', WOOD); both(-8, 12, 2.4, .6, 1, 'concrete', CONC);
      both(-20, -25, 2, 2, 1.4, 'wood', WOOD); both(-8, -26, 1.4, 1.4, 1.1, 'wood', WOOD); both(-29, -24, 2.4, .6, 1, 'concrete', CONC); // flank cover
      box(-14, -27.6, WHT, 0, false);
      for (const x of [-30, -18, -6]) both(x, -29.4, .5, .5, .8, 'paint', 0x2b2d30);                // mooring bollards
      barrels([[-28.5, 8.5, 0x2b4f7a], [-28, 9.2, 0x8c2a22], [-11, -22.5, 0x4f6b3a], [-3, 25, 0x8c2a22], [-2.4, 25.4, 0x6b6b6b]]);
    } },
  // PLAZA: old-town square — a fountain in the middle, market stalls, plaster buildings forming streets and alleys; golden light.
  plaza: { name: 'Plaza', desc: 'Plaza · fountain square + alleys', planters: [[-6, -13], [-28, 4]],
    floor: { hue: 30, sat: 14, l: 58, n: 16 }, light: { exp: .73, vmExp: 1, bg: .7, env: .85, fogNear: 75, fogFar: 340, fog: 0xe3d2bd, sun: 0xffcf9a, si: 2.7 },
    build() {
      bldg(-22, -13, 8, 8, 7, 0xd9c7a8); bldg(-22, 13, 8, 8, 7.6, 0xc98f6a);           // corner blocks
      bldg(-8, -22, 10, 6, 7.2, 0xe2d8c4); bldg(8, -22, 10, 6, 6.6, 0xb8a58a);          // north / south blocks (3 m street between)
      // fountain: rim walls you can vault, water, central column
      for (const [x, z, w, d] of [[0, -2.8, 6, .4], [0, 2.8, 6, .4], [-2.8, 0, .4, 5.2], [2.8, 0, .4, 5.2]]) addBox(x, z, w, d, .7, 'concrete', 0x9d968a);
      addBox(0, 0, 1, 1, 2.4, 'concrete', 0x9d968a); deco(0, 2.4, 0, 1.8, .25, 1.8, 'paint', 0x8d867a); deco(0, .05, 0, 5.2, .45, 5.2, 'glass', 0x2c4c5a);
      stall(-10, 6.5, 0xb5452f); stall(-10, -7, 0x2f6db5);
      both(-14, 0, .8, 5, 1, 'concrete', CONC);                                       // low walls splitting the long mid sightline
      both(-12, -15, 1.4, 1.4, 1.2, 'wood', WOOD); both(-30, -27, 1.4, 1.4, 1.2, 'wood', WOOD); both(-18, -27, 2.4, .6, 1, 'concrete', CONC);
      both(-30, 22, 2, 2, 1.4, 'wood', WOOD); both(-15, 24, 2.4, .6, 1, 'concrete', CONC);
      barrels([[-17, -20, 0x8c2a22], [-16.4, -20.4, 0x2b4f7a], [-29, 12.5, 0x4f6b3a]]);
    } },
  // DEPOT: a 120 × 90 m logistics hall under one roof. Ground: racks in the hall, loading docks + trailers at each end (spawns), offices under the
  // mezzanines. Level 1 (4.2 m): open-plan offices on both mezzanines, two bridges across the hall. Level 2 (8.4 m): crane platforms + a gantry
  // walkway over the hall, ladders only. Skylights over the hall, lamps everywhere else.
  depot: { name: 'Depot', desc: 'Depot · indoor, 3 levels, ladders', planters: [], size: [120, 90], wallH: 13, indoor: true, levels: [4.2, 8.4],
    floor: { hue: 30, sat: 5, l: 44, n: 4 }, light: { exp: 1.15, fog: 0x6b6b69, sun: 0xfff0dc, si: 2.4, hemi: 1.5 },
    spawns: [[-56, 0], [-56, -4], [-56, 4], [-57, -14], [-57, 16], [-56, -32], [-56, 30]],
    ladders: [[-30, 21.6, 0, 4.2, 0, -1], [30, -21.6, 0, 4.2, 0, 1], [6, 21.6, 0, 4.2, 0, -1], [-6, -21.6, 0, 4.2, 0, 1], // hall → mezzanine
      [-4, 29.1, 4.2, 8.4, 0, -1], [4, -29.1, 4.2, 8.4, 0, 1]],                                                            // mezzanine → crane platform
    build() {
      const Y1 = 4.2, Y2 = 8.4, ORANGE = 0xc8682a, BLUE = 0x2f5f9a, RAIL = 0x3b3f44;
      const rail = (x, z, w, d, y) => { addBox(x, z, w, d, 1, 'paint', RAIL, y); }; // waist-high safety rail (solid: you can't walk off, bullets ring off it)
      // --- the hall: pallet racks (solid blocks dressed as uprights, beams, shelves and loads), a few crates and containers ---
      const rack = (x, z) => { solid(x, z, 6, 1.2, 3.1, 'metal'); for (const s of [-1, 1]) for (const dx of [-3, -1, 1, 3]) deco(x + dx, 0, z + s * .55, .09, 3.1, .09, 'paint', BLUE);
        for (const y of [.12, 1.45, 2.75]) for (const s of [-1, 1]) deco(x, y, z + s * .55, 6, .12, .06, 'paint', ORANGE);
        for (const y of [.24, 1.57]) for (const dx of [-2, 0, 2]) { const kind = Math.random(); if (kind < .45) deco(x + dx, y, z, 1.5, 1.05, 1, 'wood', WOOD); else if (kind < .8) for (const o of [-.4, .4]) deco(x + dx + o, y, z, .7, rnd(.5, .9), .9, 'paint', 0xa98a5e); else deco(x + dx, y, z, 1.6, .9, .95, 'paint', 0x3e6f9e); } };
      for (const [x, z] of [[-10, 8], [-22, 8], [-34, 8], [10, 8], [22, 8], [-16, 15], [16, 15], [-4, 15]]) { rack(x, z); rack(-x, -z); }
      addBox(0, 0, 4, 4, 2.4, 'metal', 0x3d4a55); both(-28, 0, 1.6, 1.6, 1.4, 'wood', WOOD); both(-14, -1, 2.4, .8, 1.1, 'concrete', CONC); both(-40, 3, 6, 2.4, 2.6, 'container', 0x2f6db5); // (the centre block: addBox, not both: its mirror is itself, and drawn twice its faces fought)
      // --- loading docks (spawns): trailers backed up to the roller doors ---
      for (const z of [-24, -8, 10]) { both(-50, z, 8, 2.6, 3.4, 'container', [0xb5452f, 0xe6e6e6, 0x3d8a5a][Math.abs(z) % 3]); both(-55.6, z, 2.6, 2.4, 2.2, 'paint', 0x2b2d30); }
      for (const z of [-24, -8, 10]) for (const m of [1, -1]) deco(-59.9 * m, 0, z * m, .1, 4.6, 4, 'container', 0x6b7076); // roller doors (in the wall: visual only)
      // --- mezzanines (level 1) over the offices on both long sides, columns along the hall edge ---
      both(0, 33.6, 96, 22.8, .3, 'paint', 0x6a665f, Y1 - .3);
      for (let x = -44; x <= 44; x += 8) both(x, 22.4, .5, .5, Y1 - .3, 'paint', 0x4b5157);
      for (const [a, b] of [[-48, -45.6], [-42.4, -31], [-29, -19.6], [-16.4, 5], [7, 16.4], [19.6, 42.4], [45.6, 48]]) both((a + b) / 2, 22.25, b - a, .1, 1, 'paint', RAIL, Y1); // edge rail, gaps for the stairs / ladders / bridges
      // ground floor under them: a corridor, then offices (doorways near the corridor)
      for (const [a, b] of [[-48, -40], [-36, -20], [-16, -4], [0, 12], [16, 28], [32, 48]]) both((a + b) / 2, 26, b - a, .25, Y1 - .3, 'block', WALL);
      for (const x of [-36, -24, -12, 0, 12, 24, 36]) both(x, 36.5, .25, 17, Y1 - .3, 'block', WALL);
      for (const [x, z] of [[-30, 40], [-18, 31], [-6, 41], [6, 33], [18, 39], [30, 30], [42, 36]]) { both(x, z, 1.6, .8, .78, 'wood', 0x6e5236); both(x + 1.4, z, .6, .6, 1, 'paint', 0x2b2d30); } // desks + filing cabinets
      // upstairs (level 1): open-plan office, low partitions and desks
      for (const [x, z, w, d] of [[-38, 30, 6, .15], [-38, 36, .15, 8], [-20, 32, 8, .15], [-12, 38, .15, 10], [12, 30, 10, .15], [26, 36, .15, 9], [38, 31, 8, .15]]) both(x, z, w, d, 1.4, 'paint', 0x7d8a92, Y1);
      for (const [x, z] of [[-30, 27], [-18, 41], [-6, 27], [8, 41], [20, 27], [34, 41]]) both(x, z, 1.8, .9, .78, 'wood', 0x6e5236, Y1);
      // stairs: four flights, 12 steps of 35 cm
      for (const x of [-44, 44]) { for (let k = 1; k <= 12; k++) both(x, 14.6 + (k - .5) * .6, 2.4, .6, .35 * k, 'paint', 0x5a5f64); both(x - 1.25, 18.2, .08, 7.2, 1, 'paint', RAIL, 0); }
      // bridges across the hall (level 1)
      for (const x of [-18, 18]) { addBox(x, 0, 3, 44.4, .3, 'paint', 0x4b5157, Y1 - .3); for (const s of [-1.55, 1.55]) addBox(x + s, 0, .1, 44.4, 1, 'paint', RAIL, Y1); }
      // level 2: crane platforms on the mezzanines + a gantry walkway across the hall
      both(0, 34, 14, 9, .3, 'paint', 0x4b5157, Y2 - .3); for (const [x, z] of [[-6.5, 30], [6.5, 30], [-6.5, 38], [6.5, 38]]) both(x, z, .4, .4, Y2 - .3 - Y1, 'paint', 0x4b5157, Y1);
      for (const x of [-7.05, 7.05]) both(x, 34, .1, 9, 1, 'paint', RAIL, Y2); both(0, 38.45, 14, .1, 1, 'paint', RAIL, Y2); both(4.25, 29.55, 5.5, .1, 1, 'paint', RAIL, Y2); both(-1.4, 37.6, 1.6, 1.6, 1.2, 'wood', WOOD, Y2); both(3.4, 36, 1.2, 1.2, 1, 'wood', WOOD, Y2); // rails (open where the ladder and the gantry arrive); crates on the platform (the big one against the back rail: at 38.5 it hung half off; behind a comment since the map was made, they never stood)
      addBox(0, 0, 2.2, 59, .3, 'paint', 0x4b5157, Y2 - .3); for (const s of [-1.15, 1.15]) addBox(s, 0, .1, 59, 1, 'paint', RAIL, Y2); // gantry walkway, platform to platform
      // roof: steel trusses, sheet roof with two skylight strips over the hall, hanging lamps
      for (const [z0, z1] of [[-45, -10], [-6, 6], [10, 45]]) deco(0, 13, (z0 + z1) / 2, 122, .25, z1 - z0, 'paint', 0x5d6064);
      for (let x = -55; x <= 55; x += 10) deco(x, 12.2, 0, .3, .8, 90, 'paint', 0x3e4246);
      for (let x = -50; x <= 50; x += 10) for (const z of [-14, 14]) lampGeos.push(tint(new THREE.BoxGeometry(2.4, .12, .4).translate(x, 11.2, z), 0xffffff));
      for (let x = -44; x <= 44; x += 8) for (const z of [30, 40, -30, -40]) { lampGeos.push(tint(new THREE.BoxGeometry(1.2, .06, .5).translate(x, Y1 - .34, z), 0xffffff), tint(new THREE.BoxGeometry(1.2, .06, .5).translate(x, Y2 + 3.6, z), 0xffffff)); }
      for (const [x, y, z] of [[-30, 10, 0], [0, 10, 0], [30, 10, 0], [-30, 3.4, 32], [30, 3.4, -32], [0, 3.4, 34], [0, 3.4, -34], [-30, 7.6, 34], [30, 7.6, -34], [-52, 9, 0], [52, 9, 0]]) {
        const l = new THREE.PointLight(0xffe6c4, 60, 26, 1.6); l.position.set(x, y, z); scene.add(l); } // warm work lights (no shadows: cheap)
    },
    links: [], // filled below from the stairs and ladders
  },
  // SLUMS / CITY / SCHOOL: made from downloaded models (Sketchfab, CC BY). Their fit (scale, crop, hidden parts) lives in MODEL_MAPS (world/model-maps.js);
  // collision boxes, spawns and flags are baked from the same fitted geometry into world/mapdata/<out>.json (bake-map.html on the dev server)
  slums: { name: 'Slums', desc: 'Slums · shanty village alleys', planters: [], ...MODEL_MAPS.slums,
    floor: { hue: 32, sat: 14, l: 44, n: 3 }, light: { exp: .59, vmExp: .95, bg: .7, env: .85, fogNear: 75, fogFar: 340, fog: 0xd8ccb6, sun: 0xffdcae, si: 2.5 } },
  city: { name: 'City', desc: 'City · blocks and open streets', planters: [], ...MODEL_MAPS.city,
    floor: { hue: 210, sat: 4, l: 42, n: 2 }, light: { exp: .42, vmExp: .95, bg: .7, env: .85, fogNear: 75, fogFar: 340, fog: 0xd2d8e0, sun: 0xfff1dc, si: 2.4 } },
  school: { name: 'School', desc: 'School · roofless classrooms, close quarters', planters: [], ...MODEL_MAPS.school,
    floor: { hue: 28, sat: 8, l: 46, n: 3 }, light: { exp: .5, vmExp: .95, bg: .7, env: .85, fogNear: 75, fogFar: 340, fog: 0xd9d2c6, sun: 0xffe6c4, si: 2.5 } },
  // FIRING RANGE (the Range mode only): covered booths on the west firing line, 8 lanes of targets at 10 / 25 / 40 / 60 m, an earth berm behind
  range: { name: 'Firing Range', desc: 'Range · 8 lanes, 10 to 60 m', planters: [[-36, -29.2], [-36, 29.2]], practice: true,
    floor: { hue: 38, sat: 16, l: 54, n: 4 }, light: { exp: .83, vmExp: 1, bg: .7, env: .85, fogNear: 75, fogFar: 340, fog: 0xe3d8c8, sun: 0xffe2bd, si: 2.6 },
    paint: [[-30, 0, .2, 54, 0xe8e4dc]], // firing line
    build() {
      const LINE = -30, lanes = [-21, -15, -9, -3, 3, 9, 15, 21];
      for (const z of [-27, ...lanes.map(z => z + 3)]) { addBox(LINE - 1.4, z, 2.8, .12, 1.3, 'wood', WOOD); deco(LINE - 1.4, 2.7, z, .12, .12, .12, 'metal', MET); } // booth dividers
      for (const z of lanes) { addBox(LINE - .4, z, .6, 1.8, .85, 'wood', 0x6e5236); deco(LINE - .4, .85, z, .64, .05, 1.84, 'paint', 0x3a3d40); }   // shooting benches
      deco(LINE - 1.6, 2.75, 0, 3.6, .14, 56, 'paint', 0x55595c); for (const z of [-27, ...lanes.map(z => z + 3)]) for (const dx of [-3.2, -.1]) deco(LINE + dx, 0, z, .14, 2.75, .14, 'metal', MET); // booth roof + posts (on the dividers, clear of the lanes)
      addBox(37.5, 0, 5, 60, 3.6, 'concrete', 0x8a7458); deco(34.6, 0, 0, 1, 1.4, 60, 'concrete', 0x7d6a50); // earth berm + its toe
      for (const [d, kinds] of [[10, 'pppppppp'], [25, 'pspmpsps'], [40, 'spspspsp'], [60, 'ssssssss']]) {
        const x = LINE + d; rangeSign(x, -27.4, `${d} m`);
        kinds.split('').forEach((k, i) => { if (k === 'm') addTarget('mover', x, lanes[i], { span: 2.3, speed: 2 }); else addTarget(k === 's' ? 'steel' : 'paper', x, lanes[i]); });
      }
      barrel(-37, -26, 0x2b4f7a); barrel(-36.4, -25.6, 0x8c2a22); // (one pair: barrels() mirrors them, and the mirror pair stood buried in the berm)
    } },
};
{ const d = MAPS.depot, P = (x, y, z) => new V3(x, y, z); // Depot's level links: stair flights (foot → top) and ladders (hang point → over the top)
  for (const x of [-44, 44]) for (const m of [1, -1]) d.links.push({ a: P(x * m, 0, 13.6 * m), b: P(x * m, 4.2, 23.4 * m) });
  d.ladders.forEach(([x, z, y0, y1, nx, nz], i) => d.links.push({ a: P(x + nx * .5, y0, z + nz * .5), b: P(x - nx * .9, y1, z - nz * .9), ladder: i })); }
export const MAP_ID = MODE.practice ? 'range' : MAPS[S.map] && !MAPS[S.map].practice ? S.map : 'foundry', MAP = MAPS[MAP_ID];
if (MAP.out) MAP.data = (await import(`./mapdata/${MAP.out}.json`)).default; // a model map's baked boxes / spawns / flags: only the chosen map's file loads (~25 kB gz kept out of the main bundle)
[BOUNDS.w, BOUNDS.d] = MAP.size || [80, 60]; export const MW = BOUNDS.w, MD = BOUNDS.d; // big maps keep the 4:3 shape (minimap / air-strike map)
if (MAP.data) for (const [x0, z0, x1, z1, h, y0 = 0] of MAP.data.boxes) solid((x0 + x1) / 2, (z0 + z1) / 2, x1 - x0, z1 - z0, h, MAP.surf, y0, !!y0); // a model map: collision only (the model is the look)
else MAP.build();
perimeter(MAP.wallH);
if (MW > 80) { const e = MW * .65; Object.assign(sun.shadow.camera, { left: -e, right: e, top: e, bottom: -e, far: 260 }); sun.shadow.camera.updateProjectionMatrix(); } // shadows cover the whole big map
// MAP.light: exp, bg, env set so each map's midtone median sits at ~0.53 with no sky clipping (measured from 3 fixed views, the
// histogram check in docs/plans/2026-12-06-vanguard-aaa.md); fog colour stays each map's own tint
// vmExp: the exposure everything else is drawn at (gun in hand, menu operator, gunsmith): the old per-map value, so they look as before.
// render/loop.js switches to exp for the world pass only.
if (S.dusk && !MAP.indoor) { const L = MAP.light; Object.assign(L, { exp: L.exp * .78, vmExp: (L.vmExp ?? L.exp) * .9, bg: (L.bg ?? .85) * .5, env: (L.env ?? .7) * .6, fog: 0x9a7466, sun: 0xff9550, si: L.si * .8, hemi: .32 }); } // Settings → Dusk lighting
export const torch = S.night && !MAP.indoor ? new THREE.SpotLight(0xfff1d6, 260, 45, .38, .5, 1.6) : null; if (torch) { torch.castShadow = false; scene.add(torch, torch.target); assetsReady.then(() => { scene.background = new THREE.Color(0x070b14); }); } // (a dark sky: the sky image keeps its sunset glow even dimmed)
if (S.rain && !MAP.indoor) { const L = MAP.light; Object.assign(L, { exp: L.exp * .82, bg: (L.bg ?? .85) * .45, env: (L.env ?? .7) * .7, fog: 0x8c939b, si: L.si * .35, fogNear: 15, fogFar: 140 }); } // Settings → Rain: overcast, shorter haze
if (S.snow && !MAP.indoor) { const L = MAP.light; Object.assign(L, { exp: L.exp * 1.05, bg: (L.bg ?? .85) * .6, env: (L.env ?? .7) * .9, fog: 0xdfe6ee, sun: 0xdde8ff, si: L.si * .45, fogNear: 10, fogFar: 110 }); } // Settings → Snow: white overcast, flakes (render/loop.js)
if (S.night && !MAP.indoor) { const L = MAP.light; Object.assign(L, { exp: L.exp * .9, vmExp: (L.vmExp ?? L.exp) * .35, bg: .08, env: .12, fog: 0x0c1220, sun: 0x9db4ff, si: L.si * .12, hemi: .1, fogNear: 8, fogFar: 90 }); } // Settings → Night (after Rain and Snow, so their bright haze does not turn the night into day): moonlight, a flashlight on your gun (render/loop.js)
export const foggy = !!S.fog && !MAP.indoor; if (foggy) { const L = MAP.light, c = S.night ? L.fog : 0xaeb4ba; Object.assign(L, { fog: c, fogNear: 3, fogFar: 45, bg: (L.bg ?? .85) * .5, si: L.si * .5 }); assetsReady.then(() => { scene.background = new THREE.Color(c); }); } // Settings → Fog: thick haze 3-45 m, a grey sky; bots can't spot you past 38 m either (game/bots.js)
export const snow = S.snow && !MAP.indoor ? new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(Float32Array.from({ length: 6000 * 3 }, (_, i) => i % 3 === 1 ? rnd(0, 14) : rnd(-18, 18)), 3)), new THREE.PointsMaterial({ color: 0xffffff, size: .11, map: (() => { const c = document.createElement('canvas'); c.width = c.height = 32; const x = c.getContext('2d'), g = x.createRadialGradient(16, 16, 0, 16, 16, 16); g.addColorStop(0, '#fff'); g.addColorStop(.5, 'rgba(255,255,255,.8)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 32, 32); return new THREE.CanvasTexture(c); })(), transparent: true, opacity: .95, depthWrite: false })) : null; if (snow) { snow.frustumCulled = false; scene.add(snow); }
// rain streaks in a 36 m box that follows the camera (render/loop.js moves them)
export const rain = S.rain && !MAP.indoor ? new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(5000 * 6), 3)), new THREE.LineBasicMaterial({ color: 0xdfe6ee, transparent: true, opacity: .6, depthWrite: false })) : null;
if (rain) { const p = rain.geometry.attributes.position.array; for (let i = 0; i < p.length; i += 6) { const x = rnd(-18, 18), z = rnd(-18, 18); p[i] = p[i + 3] = x; p[i + 2] = z; p[i + 5] = z + .06; p[i + 1] = rnd(0, 18); } rain.frustumCulled = false; scene.add(rain); }
{ const L = MAP.light; renderer.toneMappingExposure = L.vmExp ?? L.exp; if (L.hemi) scene.children.find(o => o.isHemisphereLight).intensity = L.hemi; scene.fog.color.set(L.fog); sun.color.set(L.sun); sun.intensity = L.si;
  if (L.fogNear) [scene.fog.near, scene.fog.far] = [L.fogNear, L.fogFar]; if (L.bg != null) scene.backgroundIntensity = L.bg; if (L.env != null) scene.environmentIntensity = L.env; }
$('mapTitle').textContent = MAP.name.toUpperCase(); $('loadMode').textContent = MODE.name; $('limitLbl').textContent = MODE.practice ? 'No enemies · no time limit' : `First to ${MODE.limit}`;
for (const s of [1, -1]) { // pipe run + wall lamps along both long walls (every map)
  if (MAP.indoor) break; // (indoor maps light themselves)
  propGeos.push(tint(new THREE.CylinderGeometry(.16, .16, MW, 12).rotateZ(Math.PI / 2).translate(0, 4.3, (MD / 2 - .25) * s), 0x55595e));
  propGeos.push(tint(new THREE.CylinderGeometry(.1, .1, MW, 10).rotateZ(Math.PI / 2).translate(0, 4.75, (MD / 2 - .2) * s), 0x6d5a3c));
  for (let x = -MW / 2 + 4; x <= MW / 2 - 4; x += 12) lampGeos.push(tint(new THREE.BoxGeometry(.6, .18, .25).translate(x, 5, (MD / 2 - .15) * s), 0xffffff));
}
export const mapModelReady = MAP.model ? new GLTFLoader().loadAsync(A[`models/maps/${MAP.model.file}/scene.glb`]).then(gl => { scene.add(fitModel(gl.scene, MAP.model)); }) : Promise.resolve();
export const SPAWNS = MAP.data ? MAP.data.spawns.map(([x, z]) => new V3(x, 0, z)) : (MAP.spawns || [[-37, 0], [-36, -7], [-36, 7], [-37, -16], [-37, 16], [-36, -25], [-36, 25]]).flatMap(([x, z]) => [new V3(x, 0, z), new V3(-x, 0, -z)]);
