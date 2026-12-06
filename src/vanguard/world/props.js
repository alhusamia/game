// Loose props on Jolt (world/physics.js): oil drums that shots shove and blasts throw (offline; online they stay put so every screen
// agrees on the cover), and blast rubble that bounces off the map and settles (everywhere: it's only looks). Jolt (~1 MB JS + 2 MB wasm)
// is fetched when the first match starts, not on the menu; until it's in, drums stand where the map put them.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import wasmUrl from 'jolt-physics/jolt-physics.wasm.wasm?url';
import { MOVE } from '../config/tuning.js';
import { V3, rnd } from '../core/util.js';
import { chars } from '../game/characters.js';
import { TEX } from '../render/materials.js';
import { scene } from '../render/scene.js';
import { BOUNDS, barrelList, boxes } from './builder.js';
import { los } from './collision.js';
import { makeWorld } from './physics.js';

const DRUM = { r: .3, half: .45, mass: 30 }, RUBBLE = 48, M = new THREE.Matrix4(), P = new V3(), Q = new THREE.Quaternion(), SC = new V3(), p = [], q = [];
const drumGeo = mergeGeometries([new THREE.CylinderGeometry(DRUM.r, DRUM.r, DRUM.half * 2, 18), ...[-.15, .17].map(y => new THREE.TorusGeometry(.305, .018, 6, 18).rotateX(Math.PI / 2).translate(0, y, 0))]);
let drums;
export function buildDrums() { // called once the map is built (world/dressing.js): this module loads before the map adds its drums
  drums = new THREE.InstancedMesh(drumGeo, new THREE.MeshStandardMaterial({ ...TEX.metal, roughness: .85, metalness: .55 }), Math.max(1, barrelList.length));
  drums.count = barrelList.length; drums.castShadow = drums.receiveShadow = true; drums.frustumCulled = false; scene.add(drums);
  barrelList.forEach((b, i) => { drums.setColorAt(i, new THREE.Color(b.color)); setDrum(i, b.x, DRUM.half, b.z, 0, 0, 0, 1); });
}
const rubbleMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ roughness: 1, envMapIntensity: .45 }), RUBBLE);
rubbleMesh.castShadow = true; rubbleMesh.frustumCulled = false; rubbleMesh.count = 0; scene.add(rubbleMesh);
for (let i = 0; i < RUBBLE; i++) rubbleMesh.setColorAt(i, new THREE.Color().setHSL(.08, rnd(.05, .14), rnd(.1, .2)));
const rubble = []; // { body, size: [x, y, z], life }

function setDrum(i, x, y, z, qx, qy, qz, qw) { drums.setMatrixAt(i, M.compose(P.set(x, y, z), Q.set(qx, qy, qz, qw), SC.set(1, 1, 1))); drums.instanceMatrix.needsUpdate = true; }

let world = null, loading = null, live = false; // live: drums move (offline)
export function resetProps(online) { // a new match: drums back where the map put them, rubble swept away
  live = !online;
  loading ||= import('jolt-physics/wasm').then(m => m.default({ locateFile: () => wasmUrl })).then(J => { world = makeWorld(J); build(); place(); })
    .catch(e => console.error('physics failed to load: props stay put', e));
  if (world) place();
}
function build() {
  const { w, d } = BOUNDS; world.box([-w, -1, -d], [w, 0, d]); // the ground
  for (const b of boxes) if (!b.prop) world.box(b.min.toArray(), b.max.toArray());
  for (const b of barrelList) b.body = world.cylinder([b.x, DRUM.half, b.z], DRUM.r, DRUM.half, { mass: DRUM.mass, friction: .5, bounce: .15, lin: .05, ang: .6 });
}
function place() {
  barrelList.forEach((b, i) => { world.place(b.body, [b.x, DRUM.half, b.z]); b.box.min.set(b.x - .32, 0, b.z - .32); b.box.max.set(b.x + .32, .92, b.z + .32); setDrum(i, b.x, DRUM.half, b.z, 0, 0, 0, 1); });
  for (const r of rubble) world.remove(r.body); rubble.length = 0; rubbleMesh.count = 0;
}

export const physWorld = () => world; // (ragdolls: render/soldiers.js)
export function propsStep(h) {
  if (!world) return;
  for (const c of chars) { // soldiers as kinematic capsules: a rolling drum stops against you (a respawn jumps there instead of sweeping through)
    const at = [c.pos.x, c.alive ? c.pos.y + MOVE.stand / 2 : -50, c.pos.z];
    if (!c.cap) c.cap = world.capsule(at, MOVE.r * .9, MOVE.stand / 2 - MOVE.r);
    if (Math.abs(at[1] - (c.capY ?? at[1])) > 1 || Math.hypot(at[0] - (c.capX ?? at[0]), at[2] - (c.capZ ?? at[2])) > 2) world.place(c.cap, at); else world.moveTo(c.cap, at, h);
    [c.capX, c.capY, c.capZ] = at;
  }
  if (!live) for (const b of barrelList) world.place(b.body, [b.x, DRUM.half, b.z]); // online: rubble can't shift the cover either
  world.step(h);
  if (live) barrelList.forEach((b, i) => { if (!world.awake(b.body)) return; world.read(b.body, p, q); setDrum(i, p[0], p[1], p[2], q[0], q[1], q[2], q[3]); world.bounds(b.body, b.box.min, b.box.max); });
  for (let i = rubble.length - 1; i >= 0; i--) { const r = rubble[i]; if ((r.life -= h) <= 0) { world.remove(r.body); rubble.splice(i, 1); } }
  rubble.forEach((r, i) => { world.read(r.body, p, q); const k = Math.min(1, r.life); // the last second it shrinks away
    rubbleMesh.setMatrixAt(i, M.compose(P.fromArray(p), Q.fromArray(q), SC.fromArray(r.size).multiplyScalar(2 * k))); });
  rubbleMesh.count = rubble.length; rubbleMesh.instanceMatrix.needsUpdate = true;
}

export function shotProp(box, at, dir, dmg) { // a bullet into a drum: a shove at the hit point (off-centre hits spin it)
  const b = box?.prop; if (!live || !world || !b?.body) return; const k = dmg * 1.2; // (game-strong: a real round barely nudges 30 kg; this rocks it and a burst tips it)
  world.push(b.body, [dir.x * k, dir.y * k, dir.z * k], [at.x, at.y, at.z]);
}
export function blastProps(at, k = 1) { // returns true when it threw real rubble (the explosion then sends fewer particle chunks)
  if (!world) return false;
  if (live) for (const b of barrelList) {
    world.read(b.body, p, q); const c = new V3().fromArray(p), d = c.distanceTo(at), R = 7; if (d > R) continue;
    const n = c.clone().sub(at).normalize(); if (!los(at.clone().setY(at.y + .3), c.clone().addScaledVector(n, -.4))) continue; // a wall between saves it
    const f = 190 * k * Math.pow(1 - d / R, 1.5); n.y = Math.max(n.y, 0) + .55; n.normalize();
    world.push(b.body, [n.x * f, n.y * f, n.z * f], [p[0] + rnd(-.1, .1), p[1] - .15, p[2] + rnd(-.1, .1)]); // a little low: it tips as it goes
  }
  for (let i = 0; i < Math.round(12 * k); i++) {
    if (rubble.length >= RUBBLE) world.remove(rubble.shift().body);
    const size = [rnd(.04, .1), rnd(.03, .07), rnd(.04, .1)], dir = new V3(rnd(-1, 1), rnd(.5, 1.4), rnd(-1, 1)).normalize(), o = at.clone().addScaledVector(dir, .25); o.y = Math.max(o.y, .1) + .15;
    const body = world.chunk(o.toArray(), size, { mass: 1, friction: .8, bounce: .25, lin: .1, ang: .5 }), v = dir.multiplyScalar(rnd(4, 9) * k);
    world.setVel(body, v.toArray(), [rnd(-15, 15), rnd(-15, 15), rnd(-15, 15)]); rubble.push({ body, size, life: rnd(8, 12) });
  }
  return true;
}

// offline grenades: a Jolt body (bounces off walls, drums, rubble and soldiers, tumbles and rolls to a stop); online they keep the
// old box-bounce in game/grenades.js, which every screen runs the same way
const NADE = { r: .032, half: .014 }, nv = [];
export function nadeBody(o, vel, spin) {
  if (!live || !world) return null;
  const b = world.pebble(o.toArray(), NADE.r, NADE.half, { mass: .4, friction: .9, bounce: .45, lin: .05, ang: 6, fast: true });
  world.setVel(b, vel.toArray(), spin.toArray()); return b;
}
export function nadeRead(b, pos, quat, vel) { world.read(b, p, q); pos.fromArray(p); quat.fromArray(q); vel.fromArray(world.vel(b, nv)); }
export const nadeGone = b => world?.remove(b);
