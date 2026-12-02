// Entry point: starts the frame loop.
import * as THREE from 'three';
import { city, engine, siren, waves } from './audio/ambience.js';
import { ps } from './core/state.js';
import { $ } from './core/util.js';
import { update } from './game/update.js';
import { started, tapped } from './input/input.js';
import { camera, composer, renderer } from './render/scene.js';
import { tod, updateSky } from './render/sky.js';
import { updateCity } from './world/city.js';
import './audio/sound.js';
import './config.js';
import * as cityM from './world/city.js';
import './world/collision.js';
import './actors/people.js';
import './actors/cars.js';
import './police/wanted.js';
import * as playerM from './player/player.js';
import './render/effects.js';
import './player/shooting.js';
import './ui/minimap.js';
import * as interiorM from './world/interiors.js';

// ---- main loop ----
const clock = new THREE.Clock(), view = new THREE.Vector3(60, 0, 0);
export const fwd = new THREE.Vector3(), right = new THREE.Vector3(), move = new THREE.Vector3(), camGoal = new THREE.Vector3();
renderer.setAnimationLoop(() => {
  const dt = Math.min(clock.getDelta(), .05), t = clock.elapsedTime;
  if (started && !ps.dead && $('screen').style.display === 'none') update(dt, t);
  else if (!started) { // title screen: slow orbit over the bay at golden hour
    camera.position.set(140 + Math.sin(t * .1) * 30, 30, 60); camera.lookAt(view);
    updateSky(0, view, false, false); updateCity(dt, t, tod.night);
  }
  if (!started || ps.dead || $('screen').style.display !== 'none') for (const l of [waves, city, engine, siren]) l.set(0); // silence loops while paused
  tapped.clear();
  composer.render(dt);
});
if (import.meta.env.DEV) { // dev-only console handle; the 'cb' event lets browser automation poke the game state
  window.coralBay = { ps, tod, camera, ...playerM, ...cityM, ...interiorM };
  addEventListener('cb', e => { document.body.dataset.cb = JSON.stringify(new Function('cb', e.detail)(window.coralBay) ?? null); });
}
