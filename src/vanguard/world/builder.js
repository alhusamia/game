// Map building blocks: collision boxes + merged, textured geometry, buildings, stalls, props.
import * as THREE from 'three';
import { V3, rnd } from '../core/util.js';
import { TILE } from '../render/materials.js';

// =====================================================================
// MAPS: Foundry / Harbor / Plaza — all 80 × 60 m, point-symmetric (chosen on the deploy screen)
// =====================================================================
export const boxes = [], geoBy = {}, dressList = [];
export const SURF = { concrete: { metal: 0 }, metal: { metal: .5 }, container: { metal: .3 }, wood: { metal: 0 }, paint: { metal: 0, rough: .8 }, glass: { metal: .95, rough: .06 } };
export function addBox(x, z, w, d, h, surf, color, y0 = 0, solid = true) {
  if (solid) {
    boxes.push({ min: new V3(x - w / 2, y0, z - d / 2), max: new V3(x + w / 2, y0 + h, z + d / 2), surf: surf === 'container' ? 'metal' : surf === 'paint' ? 'concrete' : surf });
    dressList.push({ x, z, w, d, h, surf, color, y0 });
  }
  const g = new THREE.BoxGeometry(w, h, d); g.translate(x, y0 + h / 2, z);
  const c = (surf === 'paint' || surf === 'glass' ? new THREE.Color(color) : new THREE.Color(color).lerp(new THREE.Color(0xffffff), surf === 'container' ? 0 : .72)).offsetHSL(0, 0, rnd(-.04, .02)), n = g.attributes.position.count, a = new Float32Array(n * 3); // scans carry the real color
  for (let i = 0; i < n; i++) c.toArray(a, i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  const uv = g.attributes.uv, size = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]], ou = rnd(0, 1), T = TILE[surf];
  for (let fc = 0; fc < 6; fc++) for (let v = 0; v < 4; v++) { const i = fc * 4 + v; uv.setXY(i, uv.getX(i) * size[fc][0] / T + ou, uv.getY(i) * size[fc][1] / T + (fc === 2 || fc === 3 ? ou : 0)); }
  (geoBy[surf] ||= []).push(g);
}
export const both = (x, z, ...rest) => { addBox(x, z, ...rest); addBox(-x, -z, ...rest); }; // point symmetry = fair for both teams
export const WALL = 0x5b5e63, CONC = 0x7d7f82, WOOD = 0x7a5a3a, MET = 0x3f474f;
export const propGeos = [], lampGeos = [];
export const tint = (g, color) => { const c = new THREE.Color(color), n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) c.toArray(a, i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; };
function barrel(x, z, color) {
  boxes.push({ min: new V3(x - .32, 0, z - .32), max: new V3(x + .32, .92, z + .32), surf: 'metal' });
  propGeos.push(tint(new THREE.CylinderGeometry(.3, .3, .9, 18).translate(x, .45, z), color));
  for (const y of [.3, .62]) propGeos.push(tint(new THREE.TorusGeometry(.305, .018, 6, 18).rotateX(Math.PI / 2).translate(x, y, z), color));
}
export const deco = (x, y, z, w, h, d, surf, color) => addBox(x, z, w, d, h, surf, color, y, false); // visual only: no collision, no bot-nav effect
export const barrels = list => { for (const s of [1, -1]) for (const [x, z, c] of list) barrel(x * s, z * s, c); };
// perimeter (every map): 80 × 60 m, spawns at each short end, so spawns / nav grid / minimap / streaks work on every layout
addBox(0, -30.5, 82, 1, 6, 'concrete', 0x4b4e52); addBox(0, 30.5, 82, 1, 6, 'concrete', 0x4b4e52);
addBox(-40.5, 0, 1, 60, 6, 'concrete', 0x4b4e52); addBox(40.5, 0, 1, 60, 6, 'concrete', 0x4b4e52);
// town building: plaster block with cornice, floor band, two storeys of framed windows on every face (point-mirrored like `both`)
export function bldg(x, z, w, d, h, color) {
  for (const [X, Z] of [[x, z], [-x, -z]]) {
    addBox(X, Z, w, d, h, 'paint', color);
    deco(X, h, Z, w + .3, .35, d + .3, 'paint', 0x7d6e5c); deco(X, 3.3, Z, w + .12, .16, d + .12, 'paint', 0xa8957a); deco(X, 0, Z, w + .08, .3, d + .08, 'paint', 0x5e5246);
    for (const [len, nx, nz] of [[w, 0, 1], [w, 0, -1], [d, 1, 0], [d, -1, 0]]) {
      const off = (nx ? w : d) / 2 + .02;
      for (let t = -len / 2 + 1.6; t <= len / 2 - 1.2; t += 2.6) for (const yy of [1.1, 4.3]) {
        const gx = X + (nx ? nx * off : t), gz = Z + (nz ? nz * off : t);
        deco(gx, yy, gz, nx ? .04 : 1.3, 1.7, nx ? 1.3 : .04, 'glass', 0x24323d);
        deco(gx + nx * .04, yy - .1, gz + nz * .04, nx ? .14 : 1.5, .1, nx ? 1.5 : .14, 'paint', 0x6d5e4c);
        deco(gx + nx * .04, yy + 1.7, gz + nz * .04, nx ? .1 : 1.5, .12, nx ? 1.5 : .1, 'paint', 0x6d5e4c);
      }
    }
  }
}
export function stall(x, z, color) { // market stall: solid counter, awning + poles are visual
  both(x, z, 3, 1.2, 1.1, 'wood', WOOD);
  for (const [X, Z] of [[x, z], [-x, -z]]) { deco(X, 2.3, Z, 3.4, .08, 2.2, 'paint', color); for (const px of [-1.5, 1.5]) deco(X + px, 1.1, Z - Math.sign(Z || 1) * .9, .08, 1.2, .08, 'metal', 0x3a3d40); }
}
