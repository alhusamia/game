// A small flock circling high over the outdoor maps by day; gunfire scatters it up and away, and it drifts back in a lull.
import * as THREE from 'three';
import { S } from '../core/settings.js';
import { match, view } from '../core/state.js';
import { chars } from '../game/characters.js';
import { MAP } from '../world/maps.js';
import { scene } from './scene.js';

const geo = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([0, 0, -.12, -.38, .12, .04, 0, 0, .1, 0, 0, -.12, 0, 0, .1, .38, .12, .04], 3)); // two wings meeting at the body; scale.y flaps them
const mat = new THREE.MeshBasicMaterial({ color: 0x23262b, side: THREE.DoubleSide, fog: true });
const flock = !MAP.indoor && !S.night ? Array.from({ length: 9 }, (_, i) => { const m = new THREE.Mesh(geo, mat); m.userData = { off: new THREE.Vector3((i % 3 - 1) * 2.4 + Math.random(), Math.random() * 2, (Math.floor(i / 3) - 1) * 2.4 + Math.random()), ph: Math.random() * 6 }; m.scale.set(1.8, 1, 1.8); m.frustumCulled = false; scene.add(m); return m; }) : [];
let a = 0, scare = 0;
export function birdsStep(dt) {
  if (!flock.length) return;
  if (chars.some(c => match.time - (c.firedT ?? -9) < .2) || [view.boomT, (view.boltT ?? -9) + 1.5].some(b => (g => g >= 0 && g < .35)(match.time - (b ?? -9)))) scare = Math.min(1, scare + dt * 3); else scare = Math.max(0, scare - dt / 8); // shots, blasts and thunder (1.5 s after a flash): flee within a second; back ~8 s after the last
  const R = 45 + scare * 70, h = 30 + scare * 30; a += dt * (7 + scare * 9) / R;
  for (const m of flock) { const u = m.userData; m.position.set(Math.cos(a) * R + u.off.x, h + u.off.y, Math.sin(a) * R + u.off.z); m.rotation.y = Math.PI - a; m.scale.y = Math.sin(match.time * (9 + scare * 6) + u.ph) * (scare > .05 ? 1.8 : 1); }
}
