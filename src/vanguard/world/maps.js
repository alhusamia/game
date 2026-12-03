// Map layouts (Foundry / Harbor / Plaza), the selected map, spawn points.
import * as THREE from 'three';
import { MODE } from '../config/modes.js';
import { S } from '../core/settings.js';
import { $, V3 } from '../core/util.js';
import { renderer, scene, sun } from '../render/scene.js';
import { CONC, MET, WALL, WOOD, addBox, barrels, bldg, both, deco, lampGeos, propGeos, stall, tint } from './builder.js';

export const MAPS = {
  foundry: { name: 'Foundry', desc: 'Foundry · catwalk flanks', planters: [[-14, -29.2], [24, -29.2]],
    climbs: [-22, 22].flatMap(z => [-1, 1].map(sx => ({ foot: new V3(sx * 12.4, 0, z), top: new V3(sx * 4.6, 2.8, z) }))), // bot routes up each catwalk stairway
    floor: { hue: 34, sat: 9, l: 50, n: 4 }, light: { exp: .95, fog: 0xd9d4cc, sun: 0xffe4c4, si: 2.4 },
    build() {
      for (const z of [-10, 10]) for (const [a, b] of [[-30, -22], [-17, -3], [3, 17], [22, 30]]) addBox((a + b) / 2, z, b - a, .8, 3.2, 'concrete', WALL);
      both(-31, 0, .8, 8, 2.4, 'concrete', WALL); both(-31, 20, .8, 6, 2.4, 'concrete', WALL); both(-31, -20, .8, 6, 2.4, 'concrete', WALL);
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
    floor: { hue: 210, sat: 4, l: 37, n: 2 }, light: { exp: .92, fog: 0xc9d0d8, sun: 0xf4f1ea, si: 2.1 },
    paint: [[-18, -9.3, 28, .15, 0xd4ad2a], [-18, 2.7, 28, .15, 0xd4ad2a], [-18, -15, 28, .15, 0xd4ad2a], [-18, 21.3, 28, .15, 0xd4ad2a]],
    build() {
      const RED = 0xb5452f, BLU = 0x2f6db5, GRN = 0x3d8a5a, ORG = 0xd08a2a, WHT = 0xe6e6e6, GRY = 0x7d8590, YEL = 0xd9a520;
      const box = (x, z, c, stack, rot) => { const [w, d] = rot ? [2.4, 6] : [6, 2.4]; both(x, z, w, d, 2.6, 'container', c); if (stack) both(x, z, w, d, 2.6, 'container', stack, 2.6); };
      // gantry crane over mid: 4 legs, top beams, cab + a container hanging from it (high parts don't block movement)
      for (const [x, z] of [[-5, -9], [5, -9]]) both(x, z, .9, .9, 11, 'paint', YEL);
      for (const z of [-9, 9]) addBox(0, z, 11.8, 1, 1, 'paint', YEL, 11);
      both(-5, 0, 1, 19, 1, 'paint', YEL, 11); addBox(0, 0, 3, 4, 1.8, 'metal', 0x2f3237, 9.4);
      deco(0, 9.2, 0, .08, .9, .08, 'metal', 0x222222); deco(0, 6, 0, 6, 2.6, 2.4, 'container', ORG);
      addBox(0, 0, 6, 2.4, 2.6, 'container', BLU);                                   // mid container under the crane
      both(-6, 3, 1.4, 1.4, 1.2, 'wood', WOOD); both(-7, -3.4, 2.4, .6, 1, 'concrete', CONC);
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
    floor: { hue: 30, sat: 14, l: 58, n: 16 }, light: { exp: 1, fog: 0xe3d2bd, sun: 0xffcf9a, si: 2.7 },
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
};
export const MAP_ID = MAPS[S.map] ? S.map : 'foundry', MAP = MAPS[MAP_ID];
MAP.build();
renderer.toneMappingExposure = MAP.light.exp; scene.fog.color.set(MAP.light.fog); sun.color.set(MAP.light.sun); sun.intensity = MAP.light.si;
$('mapTitle').textContent = MAP.name.toUpperCase(); $('loadMode').textContent = MODE.name; $('limitLbl').textContent = `First to ${MODE.limit}`;
for (const s of [1, -1]) { // pipe run + wall lamps along both long walls (every map)
  propGeos.push(tint(new THREE.CylinderGeometry(.16, .16, 80, 12).rotateZ(Math.PI / 2).translate(0, 4.3, 29.75 * s), 0x55595e));
  propGeos.push(tint(new THREE.CylinderGeometry(.1, .1, 80, 10).rotateZ(Math.PI / 2).translate(0, 4.75, 29.8 * s), 0x6d5a3c));
  for (let x = -36; x <= 36; x += 12) lampGeos.push(tint(new THREE.BoxGeometry(.6, .18, .25).translate(x, 5, 29.85 * s), 0xffffff));
}
export const SPAWNS = [[-37, 0], [-36, -7], [-36, 7], [-37, -16], [-37, 16], [-36, -25], [-36, 25]].flatMap(([x, z]) => [new V3(x, 0, z), new V3(-x, 0, -z)]);
