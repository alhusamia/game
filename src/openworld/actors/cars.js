// Cars: model, traffic, driving AI.
import * as THREE from 'three';
import { npcs } from './people.js';
import { X0, X1, Z0, Z1 } from '../config.js';
import { ps } from '../core/state.js';
import { pick, rnd } from '../core/util.js';
import { player } from '../player/player.js';
import { box, scene, std } from '../render/scene.js';

// ---- cars ----
const carCols = [0xff4f8b, 0x3fd0ff, 0xffffff, 0xffd43b, 0x7c4dff, 0x20c997, 0xff922b, 0x222222];
function makeCar(color) {
  const g = new THREE.Group();
  const body = box(2.1, .75, 4.4, std(color, { metalness: .5, roughness: .3 })); body.position.y = .7; g.add(body);
  const cabin = box(1.8, .62, 2.1, std(0x1b2a3a, { metalness: .8, roughness: .1 })); cabin.position.set(0, 1.38, -.25); g.add(cabin);
  for (const x of [-1.05, 1.05]) for (const z of [-1.45, 1.45]) {
    const w = new THREE.Mesh(new THREE.CylinderGeometry(.42, .42, .3, 12), std(0x111111)); w.rotation.z = Math.PI / 2; w.position.set(x, .42, z); g.add(w);
  }
  for (const x of [-.65, .65]) {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(.4, .2, .05), new THREE.MeshBasicMaterial({ color: 0xffffee })); hl.position.set(x, .8, 2.21); g.add(hl);
    const tl = new THREE.Mesh(new THREE.BoxGeometry(.4, .2, .05), new THREE.MeshBasicMaterial({ color: 0xff2030 })); tl.position.set(x, .8, -2.21); g.add(tl);
  }
  scene.add(g); return g;
}
export const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
export const cars = [];
export function addCar(x, z, ai, dir) {
  const g = makeCar(pick(carCols));
  const c = { type: 'car', mesh: g, ai, speed: 0, heading: 0, hp: 6, dead: false, dir, lx: x, lz: z, bodyMat: g.children[0].material };
  g.userData.ent = c; g.position.set(x, 0, z); cars.push(c); return c;
}
for (let i = 0; i < 18; i++) {
  const x = X0 + 40 * Math.floor(rnd(1, 8)), z = Z0 + 40 * Math.floor(rnd(1, 10));
  addCar(x, z, true, pick(DIRS));
}
addCar(125, 10, false, null); // parked car next to the start
addCar(125, -14, false, null).heading = Math.PI;
cars.at(-1).mesh.rotation.y = Math.PI;

export function aiCar(c, dt) {
  const [dx, dz] = c.dir;
  const px = c.lx - dz * 3, pz = c.lz + dx * 3; // drive in a lane right of the centre line
  let blocked = false;
  const check = (x, z) => { const ax = x - px, az = z - pz, f = ax * dx + az * dz, side = Math.abs(ax * dz - az * dx); if (f > 0 && f < 8 && side < 2.2) blocked = true; };
  if (ps.mode === 'foot') check(player.position.x, player.position.z);
  for (const o of cars) if (o !== c) check(o.mesh.position.x, o.mesh.position.z);
  for (const n of npcs) if (!n.dead) check(n.mesh.position.x, n.mesh.position.z);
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
  c.mesh.rotation.y += Math.atan2(Math.sin(c.heading - c.mesh.rotation.y), Math.cos(c.heading - c.mesh.rotation.y)) * Math.min(1, dt * 8);
}
