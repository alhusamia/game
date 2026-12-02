// Pedestrians: model, walk animation, crowd.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { X0, Z0 } from '../config.js';
import { pick, rnd } from '../core/util.js';
import { scene } from '../render/scene.js';

// ---- people: each rigid body segment is one vertex-coloured mesh sharing a single material ----
const SKINS = [0xf3d0b4, 0xe6b48e, 0xcf9a72, 0xa8714a, 0x7a4b2e, 0x553321];
const HAIRS = [0x16110d, 0x3a281b, 0x6b4a2b, 0xa8824f, 0xd9c18c, 0x8d8d8d, 0x7a2e1a];
const SHIRTS = [0xf2f2ee, 0x222831, 0x2e5c8a, 0xb23a48, 0x3e7d5a, 0xd9a441, 0x8a6bbf, 0xe07a5f, 0x4a4e69, 0x9ec1cf, 0xff5d8f, 0x2ec4b6];
const PANTS = [0x2f4466, 0x1d1f24, 0xb9a27c, 0x6b6f76, 0xe9e4d8, 0x3b2f2a];
const SHOES = [0xf1f1f1, 0x161616, 0x5a3a22, 0x8a1c1c];
const humanMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .78 });
function tint(geo, hex, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1) {
  geo.scale(sx, sy, sz); geo.translate(x, y, z);
  const c = new THREE.Color(hex), n = geo.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3);
  geo.setAttribute('color', new THREE.BufferAttribute(a, 3)); return geo;
}
const part = (...geos) => { const m = new THREE.Mesh(mergeGeometries(geos), humanMat); m.castShadow = true; m.receiveShadow = true; return m; };
const Cap = (r, l) => new THREE.CapsuleGeometry(r, l, 4, 10), Sph = (r, w = 14, h = 10) => new THREE.SphereGeometry(r, w, h);

export function makeHuman(shirt = pick(SHIRTS), pants = pick(PANTS)) {
  const skin = pick(SKINS), hair = pick(HAIRS), shoes = pick(SHOES), sleeves = Math.random() < .4;
  const g = new THREE.Group(); g.rotation.order = 'YXZ';
  const body = [
    tint(Sph(1), pants, 0, .96, 0, .19, .13, .12),
    tint(Cap(.17, .3), shirt, 0, 1.24, 0, 1.12, 1, .64),
    tint(new THREE.CylinderGeometry(.05, .06, .14, 8), skin, 0, 1.6, 0),
    tint(Sph(.115), skin, 0, 1.73, 0, 1, 1.16, 1.08),
    tint(new THREE.SphereGeometry(.124, 14, 8, 0, Math.PI * 2, 0, Math.PI * .55), hair, 0, 1.748, -.014, 1, 1.12, 1.1),
    tint(Sph(.017, 6, 4), 0x111111, -.042, 1.75, .108), tint(Sph(.017, 6, 4), 0x111111, .042, 1.75, .108),
  ];
  if (Math.random() < .35) body.push(tint(new THREE.BoxGeometry(.24, .3, .07), hair, 0, 1.64, -.1));
  g.add(part(...body));
  const pivot = (parent, x, y) => { const p = new THREE.Group(); p.position.set(x, y, 0); parent.add(p); return p; };
  const parts = {};
  for (const [s, k] of [[-1, 'L'], [1, 'R']]) {
    const leg = pivot(g, s * .105, .92); leg.add(part(tint(Cap(.085, .3), pants, 0, -.22, 0)));
    const knee = pivot(leg, 0, -.44); knee.add(part(tint(Cap(.065, .3), pants, 0, -.2, 0), tint(new THREE.BoxGeometry(.12, .09, .27), shoes, 0, -.44, .04)));
    const arm = pivot(g, s * .235, 1.47); arm.add(part(tint(Cap(.056, .2), shirt, 0, -.14, 0)));
    const elbow = pivot(arm, 0, -.29); elbow.add(part(tint(Cap(.046, .18), sleeves ? shirt : skin, 0, -.12, 0), tint(Sph(.052, 8, 6), skin, 0, -.28, .01, .8, 1.1, .9)));
    Object.assign(parts, { ['leg' + k]: leg, ['knee' + k]: knee, ['arm' + k]: arm, ['elbow' + k]: elbow, ['hand' + k]: pivot(elbow, 0, -.3) });
  }
  g.userData.parts = parts;
  scene.add(g); return g;
}
export function animHuman(h, phase, amt) {
  const p = h.userData.parts, s = Math.sin(phase), c = Math.cos(phase);
  p.legL.rotation.x = s * amt * .8; p.legR.rotation.x = -s * amt * .8;
  p.kneeL.rotation.x = Math.max(0, -c) * amt * 1.2; p.kneeR.rotation.x = Math.max(0, c) * amt * 1.2; // the swinging leg bends
  p.armL.rotation.x = -s * amt * .7; p.armR.rotation.x = s * amt * .7;
  p.elbowL.rotation.x = -.15 - amt * (.35 + .25 * Math.max(0, s)); p.elbowR.rotation.x = -.15 - amt * (.35 + .25 * Math.max(0, -s));
  p.armL.rotation.z = p.armR.rotation.z = 0;
}

export const npcs = [];
for (let i = 0; i < 60; i++) {
  const m = makeHuman();
  const bx = X0 + 40 * Math.floor(rnd(0, 8)), bz = Z0 + 40 * Math.floor(rnd(0, 10));
  const side = Math.floor(rnd(0, 4)), t = rnd(7, 33);
  m.position.set(bx + [t, t, 7, 33][side], .2, bz + [7, 33, t, t][side]);
  m.userData.ent = { type: 'npc', mesh: m, dir: rnd(0, 6.28), timer: rnd(2, 6), phase: rnd(0, 6), knock: 0, vel: new THREE.Vector3(), fear: 0, dead: false };
  npcs.push(m.userData.ent);
}
