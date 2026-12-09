// Map building blocks: collision boxes + merged, textured geometry, buildings, stalls, props.
import * as THREE from 'three';
import { V3, rnd } from '../core/util.js';
import { TILE } from '../render/materials.js';

// =====================================================================
// MAPS: Foundry / Harbor / Plaza — all 80 × 60 m, point-symmetric (chosen on the deploy screen)
// =====================================================================
export const boxes = [], geoBy = {}, dressList = [];
export const BOUNDS = { w: 80, d: 60 }; // play area (m); the map sets it before anything reads it (walls, collision, bot grid, minimap)
export const SURF = { plaster: { metal: 0 }, brick: { metal: 0 }, roof: { metal: 0 }, block: { metal: 0 }, concrete: { metal: 0 }, metal: { metal: .5 }, container: { metal: .3 }, wood: { metal: 0 }, paint: { metal: 0, rough: .8 }, glass: { metal: .95, rough: .06 } };
const HIT = { container: 'metal', paint: 'concrete', plaster: 'concrete', brick: 'concrete', roof: 'concrete', block: 'concrete' }; // what a bullet hits (impact sound / dust)
const KEEP = { paint: 0, glass: 0, container: 0, plaster: .4, brick: .85, roof: .8, block: 0 }; // how much of the vertex colour tints the photo texture (1 - share lerped to white)
export function addBox(x, z, w, d, h, surf, color, y0 = 0, solid = true) {
  if (solid) {
    boxes.push({ min: new V3(x - w / 2, y0, z - d / 2), max: new V3(x + w / 2, y0 + h, z + d / 2), surf: HIT[surf] || surf });
    dressList.push({ x, z, w, d, h, surf, color, y0 });
  }
  const g = new THREE.BoxGeometry(w, h, d); g.translate(x, y0 + h / 2, z);
  const c = new THREE.Color(color).lerp(new THREE.Color(0xffffff), KEEP[surf] ?? .72).offsetHSL(0, 0, rnd(-.04, .02)), n = g.attributes.position.count, a = new Float32Array(n * 3); // scans carry the real color
  for (let i = 0; i < n; i++) c.toArray(a, i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  const uv = g.attributes.uv, size = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]], ou = rnd(0, 1), T = TILE[surf];
  for (let fc = 0; fc < 6; fc++) for (let v = 0; v < 4; v++) { const i = fc * 4 + v; uv.setXY(i, uv.getX(i) * size[fc][0] / T + ou, uv.getY(i) * size[fc][1] / T + (fc === 2 || fc === 3 ? ou : 0)); }
  (geoBy[surf] ||= []).push(g);
}
export const solid = (x, z, w, d, h, surf, y0 = 0, over = false) => boxes.push({ min: new V3(x - w / 2, y0, z - d / 2), max: new V3(x + w / 2, y0 + h, z + d / 2), surf, over }); // over: a wall over a doorway or window (left off the minimap) // collision only (the look is built from deco parts)
export const both = (x, z, ...rest) => { addBox(x, z, ...rest); addBox(-x, -z, ...rest); }; // point symmetry = fair for both teams
export const WALL = 0xa49e92, CONC = 0x7d7f82, WOOD = 0x7a5a3a, MET = 0x3f474f;
export const propGeos = [], lampGeos = [];
export const tint = (g, color) => { const c = new THREE.Color(color), n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) c.toArray(a, i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; };
export const barrelList = []; // oil drums: drawn and moved by world/props.js (knocked about by shots and blasts offline); the box is what you bump into
export function barrel(x, z, color) {
  const box = { min: new V3(x - .32, 0, z - .32), max: new V3(x + .32, .92, z + .32), surf: 'metal' };
  boxes.push(box); barrelList.push(box.prop = { x, z, color, box });
}
export const deco = (x, y, z, w, h, d, surf, color) => addBox(x, z, w, d, h, surf, color, y, false); // visual only: no collision, no bot-nav effect
export const barrels = list => { for (const s of [1, -1]) for (const [x, z, c] of list) barrel(x * s, z * s, c); };
export function perimeter(h = 6) { // outer walls round the play area (spawns at each short end)
  const { w, d } = BOUNDS; addBox(0, -d / 2 - .5, w + 2, 1, h, 'block', 0x989489); addBox(0, d / 2 + .5, w + 2, 1, h, 'block', 0x989489);
  addBox(-w / 2 - .5, 0, 1, d, h, 'block', 0x989489); addBox(w / 2 + .5, 0, 1, d, h, 'block', 0x989489);
}
// a tilted slab (roof planes): textured at real scale like addBox, then rotated and placed. Visual only.
export function slab(x, y, z, w, h, d, rx, rz, surf, color) {
  const g = new THREE.BoxGeometry(w, h, d), uv = g.attributes.uv, size = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]], T = TILE[surf];
  for (let fc = 0; fc < 6; fc++) for (let v = 0; v < 4; v++) { const i = fc * 4 + v; uv.setXY(i, uv.getX(i) * size[fc][0] / T, uv.getY(i) * size[fc][1] / T); }
  g.rotateX(rx).rotateZ(rz).translate(x, y, z); (geoBy[surf] ||= []).push(tint(g, new THREE.Color(color).lerp(new THREE.Color(0xffffff), KEEP[surf] ?? .72).getHex()));
}
function gable(X, Y, Z, span, rise, along, color) { // triangular plaster wall closing each end of a pitched roof (along: the roof runs along x, so the gable faces x)
  const sh = new THREE.Shape([new THREE.Vector2(-span / 2, 0), new THREE.Vector2(span / 2, 0), new THREE.Vector2(0, rise)]), g = new THREE.ExtrudeGeometry(sh, { depth: .2, bevelEnabled: false }).translate(0, 0, -.1);
  const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / TILE.plaster, uv.getY(i) / TILE.plaster);
  if (along) g.rotateY(Math.PI / 2); g.translate(X, Y, Z); (geoBy.plaster ||= []).push(tint(g, new THREE.Color(color).lerp(new THREE.Color(0xffffff), KEEP.plaster).getHex()));
}
// town building (point-mirrored like `both`): plaster walls on a brick plinth, stone floor band, clay-tile pitched roof with eaves and gables,
// two storeys of recessed windows (frame, sill, lintel; wooden shutters on some, a balcony on some), a door, drainpipes, an AC unit
const SHUTTER = [0x3f5f4a, 0x40566e, 0x6b4a32, 0x7a2f2a];
export function bldg(x, z, w, d, h, color) {
  const alongX = w >= d, span = alongX ? d : w, len = alongX ? w : d, pitch = .5, rise = (span / 2 + .35) * Math.tan(pitch), sh = SHUTTER[Math.floor(rnd(0, 4))];
  for (const [X, Z, flip] of [[x, z, 1], [-x, -z, -1]]) {
    addBox(X, Z, w, d, h, 'plaster', color);
    deco(X, 0, Z, w + .1, .95, d + .1, 'brick', 0xa0705a);                                          // brick plinth
    deco(X, 3.15, Z, w + .14, .2, d + .14, 'plaster', 0xe6dccb);                                     // stone floor band
    deco(X, h - .05, Z, w + .5, .2, d + .5, 'plaster', 0xddd2bf);                                    // eaves
    const halfRun = (span / 2 + .35) / Math.cos(pitch);
    for (const sd of [-1, 1]) { // two roof planes meeting at the ridge
      const off = sd * (span / 2 + .35) / 2, cy = h + .15 + rise / 2;
      if (alongX) slab(X, cy, Z + off, len + .7, .1, halfRun, sd * pitch, 0, 'roof', 0xb8705a); else slab(X + off, cy, Z, halfRun, .1, len + .7, 0, -sd * pitch, 'roof', 0xb8705a);
    }
    deco(X, h + .15 + rise - .06, Z, alongX ? len + .74 : .22, .14, alongX ? .22 : len + .74, 'roof', 0x8a4c3a);  // ridge tiles
    for (const e of [-1, 1]) gable(X + (alongX ? e * (len / 2 - .1) : 0), h + .15, Z + (alongX ? 0 : e * (len / 2 - .1)), span + .2, rise, alongX, color);
    for (const c of [[-1, -1], [1, 1]]) deco(X + c[0] * (w / 2 + .06), 0, Z + c[1] * (d / 2 + .06), .09, h, .09, 'metal', 0x6e6a64); // drainpipes
    let door = false, ac = false;
    for (const [L, nx, nz] of [[w, 0, 1], [w, 0, -1], [d, 1, 0], [d, -1, 0]]) {
      const off = (nx ? w : d) / 2, P = (t, o, y, a, b, c, surf, col) => deco(X + (nx ? nx * (off + o) : t), y, Z + (nz ? nz * (off + o) : t), nx ? c : a, b, nx ? a : c, surf, col);
      const slots = []; for (let t = -L / 2 + 1.6; t <= L / 2 - 1.2; t += 2.6) slots.push(t);
      slots.forEach((t, i) => [1.15, 4.35].forEach((yy, fl) => {
        if (!door && fl === 0 && nz === flip && i === Math.floor(slots.length / 2)) { door = true; // front door: dark wood in a stone frame, a step
          P(t, .015, 0, 1.2, 2.3, .03, 'wood', 0x4a3424); P(t, .05, 2.3, 1.5, .16, .1, 'plaster', 0xe6dccb); for (const e of [-.68, .68]) P(t + e, .05, 0, .14, 2.3, .1, 'plaster', 0xe6dccb);
          P(t, .22, 0, 1.6, .14, .45, 'concrete', 0x9d968a); P(t + .4, .05, 1.05, .05, .12, .04, 'metal', 0xb89a52); return; }
        const curtain = Math.random() < .3;
        P(t, .012, yy, 1.24, 1.66, .02, 'glass', curtain ? 0x6e6458 : [0x1e2a33, 0x24323d, 0x2b3946][i % 3]);           // glass, set back into the wall
        P(t, .06, yy - .1, 1.5, .1, .16, 'plaster', 0xe6dccb); P(t, .04, yy + 1.66, 1.46, .14, .1, 'plaster', 0xe6dccb);  // sill, lintel
        for (const e of [-.66, .66]) P(t + e, .04, yy, .07, 1.66, .08, 'wood', 0xd9d4c8); P(t, .03, yy + .8, 1.24, .05, .04, 'wood', 0xd9d4c8);   // frame + transom
        if (fl === 0 && Math.random() < .4) for (let k = -.45; k <= .46; k += .15) P(t + k, .08, yy, .025, 1.6, .025, 'metal', 0x2b2c2e);           // bars on ground-floor windows
        if (Math.random() < .55) for (const e of [-1, 1]) P(t + e * .98, .05, yy - .02, .64, 1.7, .05, 'wood', sh);                                // open shutters
        if (fl === 1 && i === 0 && Math.random() < .6) { P(t, .45, yy - .25, 1.7, .14, .9, 'concrete', 0xb7b0a4);                                 // balcony: slab + railing
          for (let k = -.8; k <= .81; k += .2) P(t + k, .82, yy - .11, .03, .95, .03, 'metal', 0x2e3134); P(t, .82, yy + .84, 1.7, .05, .05, 'metal', 0x2e3134); }
        if (!ac && fl === 1 && nx && i === slots.length - 1) { ac = true; P(t, .25, yy - .9, .8, .55, .4, 'metal', 0xc9c9c4); P(t, .46, yy - .82, .5, .4, .02, 'metal', 0x6a6c6e); } // AC unit + grille
      }));
    }
  }
}
export function stall(x, z, color) { // market stall: solid counter, awning + poles are visual
  both(x, z, 3, 1.2, 1.1, 'wood', WOOD);
  for (const [X, Z] of [[x, z], [-x, -z]]) { deco(X, 2.3, Z, 3.4, .08, 2.2, 'paint', color); for (const px of [-1.5, 1.5]) deco(X + px, 1.1, Z - Math.sign(Z || 1) * .9, .08, 1.2, .08, 'metal', 0x3a3d40); }
}
