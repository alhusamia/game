// Keyboard / mouse input and pointer lock.
import { ps } from '../core/state.js';
import { $, clamp } from '../core/util.js';
import { respawn } from '../game/update.js';
import { renderer } from '../render/scene.js';

// ---- input ----
export const keys = new Set(), tapped = new Set();
export const k = (...c) => c.some(x => keys.has(x)), tap = (...c) => c.some(x => tapped.has(x));
addEventListener('keydown', e => { if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault(); keys.add(e.code); if (!e.repeat) tapped.add(e.code); });
addEventListener('keyup', e => keys.delete(e.code));
addEventListener('blur', () => keys.clear());
const locked = () => document.pointerLockElement === renderer.domElement;
const lock = () => renderer.domElement.requestPointerLock?.();
$('play').onclick = () => {
  if (ps.dead) respawn();
  $('screen').style.display = 'none'; lock(); started = true;
};
renderer.domElement.addEventListener('mousedown', e => { if (!locked()) return lock(); if (e.button === 0) ps.firing = true; });
addEventListener('mouseup', e => { if (e.button === 0) ps.firing = false; });
addEventListener('mousemove', e => {
  if (!locked()) return;
  ps.yaw -= e.movementX * .0025; ps.pitch = clamp(ps.pitch - e.movementY * .0025, -1.1, .6);
});
document.addEventListener('pointerlockchange', () => {
  if (!locked() && started && !ps.dead) { $('sub').textContent = 'Paused'; $('play').textContent = 'Resume'; $('screen').style.display = 'grid'; }
});
export let started = false;
