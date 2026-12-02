// Entry point: starts the frame loop.
import * as THREE from 'three';
import { city, engine, siren, waves } from './audio/ambience.js';
import { ps } from './core/state.js';
import { $ } from './core/util.js';
import { update } from './game/update.js';
import { started, tapped } from './input/input.js';
import { camera, renderer, scene } from './render/scene.js';
import './audio/sound.js';
import './config.js';
import './world/city.js';
import './world/collision.js';
import './actors/people.js';
import './actors/cars.js';
import './police/wanted.js';
import './player/player.js';
import './render/effects.js';
import './player/shooting.js';
import './ui/minimap.js';

// ---- main loop ----
const clock = new THREE.Clock();
export const fwd = new THREE.Vector3(), right = new THREE.Vector3(), move = new THREE.Vector3(), camGoal = new THREE.Vector3();
renderer.setAnimationLoop(() => {
  const dt = Math.min(clock.getDelta(), .05), t = clock.elapsedTime;
  if (started && !ps.dead && $('screen').style.display === 'none') update(dt, t);
  else if (!started) { camera.position.set(140 + Math.sin(t * .1) * 30, 30, 60); camera.lookAt(60, 0, 0); }
  if (!started || ps.dead || $('screen').style.display !== 'none') for (const l of [waves, city, engine, siren]) l.set(0); // silence loops while paused
  tapped.clear();
  renderer.render(scene, camera);
});
