// The weapon pick (the deploy screen, ui/screens.js): the chosen class's gun in your own hands, held exactly as in the match, over the map's art.
// Picking a class draws the new gun up, then turns it over (the game's inspect, render/reload-anim.js); it idles with a slow breath in between.
import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { SND } from '../audio/sound.js';
import { G, POSE, W, resetWeapon, rifle } from '../game/loadout.js';
import { MAP } from '../world/maps.js';
import { poseArms } from './arms.js';
import { syncReal } from './gun-models.js';
import { INSPECT, inspectAnim, inspectKind, reloadAnim, switchAnim } from './reload-anim.js';
import { renderer } from './scene.js';
import { vm, vmCam, vmScene } from './viewmodel.js';

const art = new THREE.MeshBasicMaterial({ color: 0x5a5a5a, toneMapped: false }), quad = new FullScreenQuad(art), loader = new THREE.TextureLoader(); // (grey: the art at ~45 %, the gun reads over it)
let artUrl = '', t = 0, nextInspect = 0;
export function showcaseArt(url) { // the map's picture, cover-fitted each frame (null on the range: plain dark)
  if (url === artUrl) return; artUrl = url; art.map?.dispose(); art.map = null; art.needsUpdate = true;
  if (url) loader.load(url, tx => { if (artUrl !== url) return tx.dispose(); tx.colorSpace = THREE.SRGBColorSpace; art.map = tx; art.needsUpdate = true; });
}
export function pickShowcase() { resetWeapon(); t = 0; nextInspect = W.switchDur / 2 + 1; } // (a second at rest first) // the class's gun, drawn up (resetWeapon's spawn draw); the inspect follows it
export function renderShowcase(dt) {
  t += dt; if (!rifle.userData.pose) return; // (no gun equipped yet)
  if (W.switchT > 0) W.switchT = Math.max(0, W.switchT - dt);
  if (W.inspectT > 0) { const I = INSPECT[inspectKind(G)], was = W.inspectT / I.dur; if ((W.inspectT += dt) >= I.dur) W.inspectT = 0; else for (const [at, ph] of I.sounds) if (was < at && W.inspectT / I.dur >= at) SND.handle(G.id, ph); }
  else if (t >= nextInspect && W.switchT <= 0) { W.inspectT = 1e-6; nextInspect = t + INSPECT[inspectKind(G)].dur + 6; } // and again every ~6 s
  const b = Math.sin(t * 1.3), hr = rifle.userData.hipRot || [0, 0, 0], o = [0, 0, 0, 0, 0, 0];
  for (const a of [reloadAnim(rifle, G, W), switchAnim(rifle, G, W), inspectAnim(rifle, G, W)]) for (let i = 0; i < 6; i++) o[i] += a[i];
  rifle.position.set(POSE.hip[0] + o[0], POSE.hip[1] + o[1] + b * .003, POSE.hip[2] + o[2]); // breathing: 3 mm
  rifle.rotation.set(hr[0] + o[3] + b * .006, hr[1] + o[4], hr[2] + o[5]); syncReal(rifle);
  vm.position.x = (rifle.userData.stockX || 0) * (innerWidth / innerHeight / 1.6 - 1); // as the match: other screen shapes slide the hold so the butt stays put
  vm.updateMatrixWorld(true); poseArms(rifle, { pistol: G.id === 'pistol', near: G.id === 'pistol' });
  const tx = art.map, w = innerWidth, h = innerHeight;
  if (tx?.image) { const k = (tx.image.width / tx.image.height) / (w / h); tx.repeat.set(Math.min(1, 1 / k), Math.min(1, k)); tx.offset.set((1 - tx.repeat.x) / 2, (1 - tx.repeat.y) / 2); } // object-fit: cover
  renderer.setRenderTarget(null); renderer.toneMappingExposure = MAP.light.vmExp ?? MAP.light.exp; renderer.autoClear = true; renderer.setClearColor(0x0d0f10, 1); renderer.clear();
  if (tx) quad.render(renderer);
  vmCam.aspect = w / h; vmCam.updateProjectionMatrix();
  renderer.autoClear = false; renderer.clearDepth(); renderer.render(vmScene, vmCam); renderer.autoClear = true;
}
