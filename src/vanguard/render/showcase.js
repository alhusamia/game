// The weapon pick (the deploy screen, ui/screens.js): the chosen gun on a lit turntable (render/gunsmith.js renderStand) over the map's art.
// Picking a class or a gun (ui/loadout-editor.js renderPick → showGun) spins the new one in onto the stand; it then sways slowly round its side.
import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { resetWeapon } from '../game/loadout.js';
import { renderStand, thumbFrame } from './gunsmith.js';
import { renderer } from './scene.js';

const art = new THREE.MeshBasicMaterial({ color: 0x5a5a5a, toneMapped: false }), quad = new FullScreenQuad(art), loader = new THREE.TextureLoader(); // (grey: the art at ~45 %, the gun reads over it)
let artUrl = '';
export function showcaseArt(url) { // the map's picture, cover-fitted each frame (null on the range: plain dark)
  if (url === artUrl) return; artUrl = url; art.map?.dispose(); art.map = null; art.needsUpdate = true;
  if (url) loader.load(url, tx => { if (artUrl !== url) return tx.dispose(); tx.colorSpace = THREE.SRGBColorSpace; art.map = tx; art.needsUpdate = true; });
}
export function pickShowcase() { resetWeapon(); } // the match's gun: the class's (the stand shows it: renderPick)
export function renderShowcase() {
  thumbFrame(); // (the gun chips' pictures, if still owed)
  const tx = art.map, w = innerWidth, h = innerHeight, panel = document.querySelector('#loading .pick');
  if (tx?.image) { const k = (tx.image.width / tx.image.height) / (w / h); tx.repeat.set(Math.min(1, 1 / k), Math.min(1, k)); tx.offset.set((1 - tx.repeat.x) / 2, (1 - tx.repeat.y) / 2); } // object-fit: cover
  renderer.setRenderTarget(null); renderer.toneMappingExposure = 1; renderer.autoClear = true; renderer.setClearColor(0x0d0f10, 1); renderer.clear();
  if (tx) quad.render(renderer);
  renderer.autoClear = false; renderer.clearDepth(); renderStand(panel ? panel.getBoundingClientRect().right + 24 : 0); renderer.autoClear = true;
}
