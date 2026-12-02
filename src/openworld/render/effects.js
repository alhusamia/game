// Particles, tracers, NPC scare / knock-back.
import * as THREE from 'three';
import { npcs } from '../actors/people.js';
import { noise, tone } from '../audio/sound.js';
import { rnd } from '../core/util.js';
import { crime } from '../police/wanted.js';
import { scene } from './scene.js';

// ---- effects ----
const fx = [];
export function burst(pos, color, n = 14, power = 6) {
  for (let i = 0; i < n; i++) {
    const p = new THREE.Mesh(new THREE.BoxGeometry(.2, .2, .2), new THREE.MeshBasicMaterial({ color }));
    p.position.copy(pos); p.userData = { v: new THREE.Vector3(rnd(-1, 1), rnd(.2, 1.5), rnd(-1, 1)).multiplyScalar(power), life: .7, grav: true };
    scene.add(p); fx.push(p);
  }
}
export function tracer(a, b) {
  const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints([a, b]), new THREE.LineBasicMaterial({ color: 0xfff3a0 }));
  l.userData = { life: .06 }; scene.add(l); fx.push(l);
  const f = new THREE.Mesh(new THREE.SphereGeometry(.15), new THREE.MeshBasicMaterial({ color: 0xffd080 }));
  f.position.copy(a); f.userData = { life: .05 }; scene.add(f); fx.push(f);
}
export function updateFx(dt) {
  for (let i = fx.length - 1; i >= 0; i--) {
    const p = fx[i], u = p.userData; u.life -= dt;
    if (u.v) { p.position.addScaledVector(u.v, dt); if (u.grav) u.v.y -= 12 * dt; p.scale.setScalar(Math.max(u.life / .7, .01)); }
    if (u.life <= 0) { scene.remove(p); fx.splice(i, 1); }
  }
}
export function scare(pos, r = 30) { for (const n of npcs) if (!n.dead && !n.cop && n.mesh.position.distanceTo(pos) < r) n.fear = 6; }
export function knock(n, dir, power) {
  if (n.dead) return;
  crime(n.cop ? .8 : .3);
  tone(110, .15, { to: 60, vol: .25 }); noise(.1, { freq: 700, vol: .2 });
  n.knock = 1.8; n.vel.copy(dir).setY(0).normalize().multiplyScalar(power); n.vel.y = 4; scare(n.mesh.position, 15);
}
