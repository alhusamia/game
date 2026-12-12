// Rain: now and then a lightning flash (a double flicker of cold light over everything) and the thunder a few seconds later.
import * as THREE from 'three';
import { noise, rainLoop } from '../audio/sound.js';
import { S, flashK } from '../core/settings.js';
import { match, view } from '../core/state.js';
import { rain } from '../world/maps.js';
import { scene } from './scene.js';
import { chars } from '../game/characters.js';
import { worldHit } from '../world/collision.js';
const P = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);

const bolt = rain ? new THREE.AmbientLight(0xd6e0ff, 0) : null; if (bolt) { scene.add(bolt); rainLoop(); }
let next = 12 + Math.random() * 15, at = -9, rumble = 1e9;
export function stormStep() {
  if (!bolt) return;
  const t = match.time; if (t < at) { at = -9; next = t + 12 + Math.random() * 15; rumble = 1e9; }
  if (t >= rumble) { rumble = 1e9; if (S.shake) view.shake = Math.max(view.shake, .45); } // a close thunderclap shakes the view a little // a new match (no reload): time started over
  if (t >= next) { at = view.boltT = t; for (const c of chars) if (c.alive && !worldHit(P.copy(c.pos).setY(c.pos.y + 1.7), UP, 40)) c.litT = t; // the flash shows who's out in the open (ui/hud.js: on your minimap)
    next = t + 20 + Math.random() * 25; const far = 1 + Math.random() * 3; if (far < 1.8) rumble = t + far; noise(3.5, { freq: 160, to: 35, vol: .55 / far, delay: far, attack: .25 }); noise(.6, { freq: 400, to: 90, vol: .25 / far, delay: far }); } // thunder: further = later and softer
  const s = t - at, k = (s < .09 ? 1 : s > .16 && s < .26 ? .75 : 0) * flashK(); // flash, gap, second flicker
  if (k && !bolt.bg) bolt.bg = scene.backgroundIntensity; if (bolt.bg) scene.backgroundIntensity = bolt.bg * (1 + k * 2.5); if (!k) bolt.bg = 0; // the sky lights up too
  bolt.intensity = k * 3.2;
}
