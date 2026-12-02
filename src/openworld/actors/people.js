// Pedestrians: model, walk animation, crowd.
import * as THREE from 'three';
import { X0, Z0 } from '../config.js';
import { pick, rnd } from '../core/util.js';
import { box, scene, std } from '../render/scene.js';
import { neon, palette } from '../world/city.js';

// ---- people ----
const skins = [0xf1c27d, 0xe0ac69, 0xc68642, 0x8d5524, 0xffdbac];
export function makeHuman(shirt, pants = 0x2a3a5a) {
  const g = new THREE.Group(); g.rotation.order = 'YXZ';
  const skin = std(pick(skins));
  const limb = (w, h, mat, x, y) => { const pivot = new THREE.Group(); pivot.position.set(x, y, 0); const m = box(w, h, w, mat); m.position.y = -h / 2; pivot.add(m); g.add(pivot); return pivot; };
  const legL = limb(.26, .85, std(pants), -.16, .9), legR = limb(.26, .85, std(pants), .16, .9);
  const torso = box(.62, .78, .34, std(shirt)); torso.position.y = 1.3; g.add(torso);
  const head = new THREE.Mesh(new THREE.SphereGeometry(.23, 12, 12), skin); head.position.y = 1.92; head.castShadow = true; g.add(head);
  const armL = limb(.18, .7, skin, -.42, 1.65), armR = limb(.18, .7, skin, .42, 1.65);
  g.userData.parts = { legL, legR, armL, armR };
  scene.add(g); return g;
}
export function animHuman(h, phase, amt) {
  const { legL, legR, armL, armR } = h.userData.parts;
  legL.rotation.x = Math.sin(phase) * amt; legR.rotation.x = -Math.sin(phase) * amt;
  armL.rotation.x = -Math.sin(phase) * amt * .8; armR.rotation.x = Math.sin(phase) * amt * .8;
}

export const npcs = [];
for (let i = 0; i < 60; i++) {
  const m = makeHuman(pick(palette.concat(neon)), pick([0x2a3a5a, 0x333333, 0xeeeeee, 0x7a5a3a]));
  const bx = X0 + 40 * Math.floor(rnd(0, 8)), bz = Z0 + 40 * Math.floor(rnd(0, 10));
  const side = Math.floor(rnd(0, 4)), t = rnd(7, 33);
  m.position.set(bx + [t, t, 7, 33][side], .2, bz + [7, 33, t, t][side]);
  m.userData.ent = { type: 'npc', mesh: m, dir: rnd(0, 6.28), timer: rnd(2, 6), phase: rnd(0, 6), knock: 0, vel: new THREE.Vector3(), fear: 0, dead: false };
  npcs.push(m.userData.ent);
}
