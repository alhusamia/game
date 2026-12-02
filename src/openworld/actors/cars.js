// Cars: model, traffic, driving AI.
import * as THREE from 'three';
import { npcs } from './people.js';
import { X0, X1, Z0, Z1 } from '../config.js';
import { ps } from '../core/state.js';
import { pick, rnd } from '../core/util.js';
import { player } from '../player/player.js';
import { canvasTex, scene, std } from '../render/scene.js';

// ---- car models: side profiles (z = length, y = height) extruded across the width ----
const BODIES = {
  sedan: { w: 1.86, body: [[-2.25, .32], [2.25, .32], [2.3, .62], [2.2, .9], [.95, 1.02], [-1.55, 1.04], [-2.22, .98], [-2.3, .62]], glass: [[.95, 1], [.3, 1.46], [-.8, 1.46], [-1.55, 1.02]], wheels: [-1.4, 1.42] },
  hatch: { w: 1.8, body: [[-1.95, .32], [1.95, .32], [2, .62], [1.9, .88], [.75, 1.0], [-1.9, 1.02], [-2.0, .62]], glass: [[.75, .98], [.1, 1.48], [-1.75, 1.46], [-1.92, 1.0]], wheels: [-1.25, 1.25] },
  suv: { w: 1.98, body: [[-2.35, .42], [2.35, .42], [2.42, .78], [2.3, 1.1], [1.05, 1.2], [-2.3, 1.22], [-2.42, .78]], glass: [[1.05, 1.18], [.45, 1.82], [-2.15, 1.82], [-2.3, 1.2]], wheels: [-1.5, 1.5], r: .46 },
  sports: { w: 1.92, body: [[-2.25, .28], [2.3, .28], [2.38, .5], [2.1, .72], [.7, .86], [-1.7, .92], [-2.3, .86], [-2.38, .5]], glass: [[.7, .84], [-.1, 1.2], [-.9, 1.2], [-1.75, .9]], wheels: [-1.45, 1.4], r: .4 },
};
function extrude(points, width, bevel) {
  const s = new THREE.Shape(points.map(([z, y]) => new THREE.Vector2(z, y)));
  const g = new THREE.ExtrudeGeometry(s, { depth: width - 2 * bevel, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 3, curveSegments: 1 });
  g.rotateY(-Math.PI / 2); g.translate(width / 2 - bevel, 0, 0); g.computeVertexNormals(); return g;
}
const withArches = (pts, wz, r) => { // cut round wheel arches into the bottom edge of the profile
  const R = r + .07, out = [pts[0]];
  for (const zc of wz) for (let i = 0; i <= 8; i++) { const a = Math.PI - i * Math.PI / 8; out.push([zc + R * Math.cos(a), r + R * Math.sin(a)]); }
  return out.concat(pts.slice(1));
};
const geoCache = {};
const shared = {
  glass: new THREE.MeshPhysicalMaterial({ color: 0x0b1118, roughness: .04, metalness: .2, clearcoat: 1 }),
  tire: std(0x161616, { roughness: .9 }), rim: std(0xc8ccd2, { roughness: .2, metalness: 1 }), trim: std(0x111214, { roughness: .5, metalness: .3 }),
  head: std(0xffffff, { emissive: 0xfff4dc, emissiveIntensity: .6 }), tail: std(0x550008, { emissive: 0xff1020, emissiveIntensity: .5 }),
  brake: std(0x880010, { emissive: 0xff1020, emissiveIntensity: 5 }),
  plate: std(0xffffff, { map: canvasTex(128, 32, (g, W, H) => { g.fillStyle = '#f4f4ef'; g.fillRect(0, 0, W, H); g.fillStyle = '#1a3a8a'; g.font = 'bold 22px monospace'; g.textAlign = 'center'; g.fillText('CB·' + Math.floor(rnd(100, 999)), W / 2, 24); }) }),
};
const shadowTex = canvasTex(64, 64, (g, W) => { const r = g.createRadialGradient(W / 2, W / 2, 4, W / 2, W / 2, W / 2); r.addColorStop(0, 'rgba(0,0,0,.6)'); r.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = r; g.fillRect(0, 0, W, W); });
export const blobMat = new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false });
const mesh = (geo, mat, x = 0, y = 0, z = 0, shadow = true) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = shadow; m.receiveShadow = true; return m; };
const carCols = [0xb01e2e, 0x1d3f7a, 0xf2f2f0, 0x111111, 0x8c939b, 0x3a5a40, 0xd9a520, 0x5b2a86, 0xe86a1c, 0x1f7a8c];

function makeCar(color, type = pick(['sedan', 'sedan', 'hatch', 'suv', 'sports'])) {
  const T = BODIES[type], r = T.r || .38, g = new THREE.Group();
  const geo = geoCache[type] ||= { body: extrude(withArches(T.body, T.wheels, r), T.w, .09), glass: extrude(T.glass, T.w - .16, .06), tire: new THREE.CylinderGeometry(r, r, .26, 20).rotateZ(Math.PI / 2), rim: new THREE.CylinderGeometry(r * .62, r * .62, .27, 12).rotateZ(Math.PI / 2) };
  const paint = new THREE.MeshPhysicalMaterial({ color, metalness: .55, roughness: .32, clearcoat: 1, clearcoatRoughness: .06 });
  g.add(mesh(geo.body, paint), mesh(geo.glass, shared.glass));
  const len = Math.max(...T.body.map(p => p[0])), front = T.body.find(p => p[0] === len)[1], back = Math.min(...T.body.map(p => p[0]));
  g.userData.roofY = Math.max(...T.glass.map(p => p[1]));
  const lamp = (mat, z, y) => [-1, 1].map(s => g.add(mesh(new THREE.BoxGeometry(.46, .13, .1), mat, s * (T.w / 2 - .32), y, z, false)).children.at(-1));
  lamp(shared.head, len - .02, front + .12);
  const tails = lamp(shared.tail, back + .02, front + .14);
  g.add(mesh(new THREE.BoxGeometry(.8, .2, .06), shared.trim, 0, front - .02, len + .02, false));
  g.add(mesh(new THREE.BoxGeometry(.5, .13, .03), shared.plate, 0, front - .12, back - .04, false));
  for (const s of [-1, 1]) g.add(mesh(new THREE.BoxGeometry(.14, .12, .22), paint, s * (T.w / 2 + .04), T.glass[0][1] + .06, T.glass[0][0] - .25));
  const wheels = [];
  for (const z of T.wheels) for (const s of [-1, 1]) {
    const pivot = new THREE.Group(), spin = new THREE.Group(); pivot.position.set(s * (T.w / 2 - .08), r, z);
    spin.add(mesh(geo.tire, shared.tire), mesh(geo.rim, shared.rim, s * .01, 0, 0, false)); pivot.add(spin); g.add(pivot);
    wheels.push({ pivot, spin, front: z > 0 });
  }
  const blob = mesh(new THREE.PlaneGeometry(T.w + .9, len - back + .8), blobMat, 0, .03, (len + back) / 2, false); blob.rotation.x = -Math.PI / 2; g.add(blob);
  g.userData.parts = { paint, wheels, tails, r };
  scene.add(g); return g;
}
export const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
export const cars = [];
export function addCar(x, z, ai, dir, type) {
  const g = makeCar(pick(carCols), type);
  const c = { type: 'car', mesh: g, ai, speed: 0, heading: 0, hp: 6, dead: false, dir, lx: x, lz: z, bodyMat: g.userData.parts.paint };
  g.userData.ent = c; g.position.set(x, 0, z); cars.push(c); return c;
}
for (let i = 0; i < 22; i++) {
  const x = X0 + 40 * Math.floor(rnd(1, 8)), z = Z0 + 40 * Math.floor(rnd(1, 10));
  addCar(x, z, true, pick(DIRS));
}
addCar(125, 10, false, null, 'sports'); // parked cars next to the start
addCar(125, -14, false, null, 'suv').heading = Math.PI;
cars.at(-1).mesh.rotation.y = Math.PI;

// wheels roll with speed, front wheels steer, tail lights flare when braking
export function animCar(c, dt, steer = 0, braking = false) {
  const { wheels, tails, r } = c.mesh.userData.parts;
  for (const w of wheels) { w.spin.rotation.x += c.speed * dt / r; if (w.front) w.pivot.rotation.y += (steer * .45 - w.pivot.rotation.y) * Math.min(1, dt * 10); }
  const m = braking && !c.dead ? shared.brake : shared.tail; if (tails[0].material !== m) for (const t of tails) t.material = m;
}
export const setCarLights = night => { shared.head.emissiveIntensity = .6 + night * 7; shared.tail.emissiveIntensity = .5 + night * 2.5; };

export function aiCar(c, dt) {
  const [dx, dz] = c.dir;
  const px = c.lx - dz * 3, pz = c.lz + dx * 3; // drive in a lane right of the centre line
  let blocked = false;
  const check = (x, z) => { const ax = x - px, az = z - pz, f = ax * dx + az * dz, side = Math.abs(ax * dz - az * dx); if (f > 0 && f < 8 && side < 2.2) blocked = true; };
  if (ps.mode === 'foot' && !ps.inside) check(player.position.x, player.position.z);
  for (const o of cars) if (o !== c) check(o.mesh.position.x, o.mesh.position.z);
  for (const n of npcs) if (!n.dead) check(n.mesh.position.x, n.mesh.position.z);
  const before = c.speed;
  c.speed += ((blocked ? 0 : 11) - c.speed) * Math.min(1, dt * (blocked ? 6 : 1.5));
  const move = c.speed * dt;
  const axis = dx ? 'lx' : 'lz', d = dx || dz, prev = c[axis], next = prev + d * move;
  if (Math.floor((prev - X0) / 40) !== Math.floor((next - X0) / 40)) { // crossed an intersection (X0 and Z0 are both -200)
    c[axis] = 40 * Math.max(Math.floor((prev - X0) / 40), Math.floor((next - X0) / 40)) + X0;
    const opts = DIRS.filter(([ex, ez]) => !(ex === -dx && ez === -dz) &&
      c.lx + ex * 40 >= X0 && c.lx + ex * 40 <= X1 && c.lz + ez * 40 >= Z0 && c.lz + ez * 40 <= Z1);
    c.dir = pick(opts.length ? opts : [[-dx, -dz]]);
    c.lx += c.dir[0] * .01; c.lz += c.dir[1] * .01;
  } else c[axis] = next;
  c.heading = Math.atan2(c.dir[0], c.dir[1]);
  c.mesh.position.set(c.lx - c.dir[1] * 3, 0, c.lz + c.dir[0] * 3);
  const turn = Math.atan2(Math.sin(c.heading - c.mesh.rotation.y), Math.cos(c.heading - c.mesh.rotation.y));
  c.mesh.rotation.y += turn * Math.min(1, dt * 8);
  animCar(c, dt, Math.sign(turn) * Math.min(1, Math.abs(turn)), c.speed < before - .05);
}
