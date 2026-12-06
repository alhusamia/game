// The loadout editor's gunsmith: the class's gun, built exactly as the game builds it (makeWeapon + the real model, with every chosen
// attachment fitted), turning slowly on the right of the screen; hovering an option fits it live. Also renders one picture per gun for the
// weapon cards (thumbs), drawn on the main canvas at the start of a menu frame and copied out before that frame's own render.
import * as THREE from 'three';
import { validAtt } from '../config/weapons.js';
import { makeWeapon } from './weapon-models.js';
import { gunsReady, wearReal, wearSkin } from './gun-models.js';
import { assetsReady, envTex, renderer } from './scene.js';

const BG = 0x0d0f10, CARD = 0x16191b; // = the menu's --m-bg / --m-bg-2
export const smithScene = new THREE.Scene();
const cam = new THREE.PerspectiveCamera(22, 1, .05, 50), thumbCam = new THREE.PerspectiveCamera(22, 2.5, .05, 50), holder = new THREE.Group();
cam.position.set(3.7, .5, 0); cam.lookAt(0, -.02, 0); thumbCam.position.set(1.18, .12, 0); thumbCam.lookAt(0, 0, 0); // the gun's right (ejection-port) side, muzzle to the right
{
  const key = new THREE.DirectionalLight(0xfff2e2, 3.4); key.position.set(3, 3, -1.5);
  const rim = new THREE.DirectionalLight(0xbcd0ff, 2.6); rim.position.set(-2.5, 1.5, 2.5);
  const under = new THREE.DirectionalLight(0xffffff, .6); under.position.set(1, -2, 0);
  smithScene.add(key, rim, under, new THREE.HemisphereLight(0xd8dde2, 0x202020, .5), holder);
}
assetsReady.then(() => { smithScene.environment = envTex; smithScene.environmentIntensity = .7; });

// a gun as the game builds it, centred, 1 m long (every gun fills the same frame), hands left off
export function gunModel(id, att = {}, skin = '') {
  const w = makeWeapon(id, validAtt(id, att)); wearReal(w, id); wearSkin(w, id, skin); w.traverse(o => { if (o.userData.hand) o.visible = false; });
  const b = new THREE.Box3(); w.updateMatrixWorld(true); w.traverseVisible(o => { if (o.isMesh && o.material.visible !== false) b.expandByObject(o, true); }); const g = new THREE.Group(); // (attachments included: a suppressor stays in frame)
  w.position.copy(b.getCenter(new THREE.Vector3())).negate(); g.add(w); g.scale.setScalar(1 / (b.max.z - b.min.z)); return g;
}
let cur = null, curKey = '';
export function showGun(id, att = {}, skin = '') { // (rebuilt only when the gun, its attachments or skin change)
  const k = id + JSON.stringify(att) + skin; if (k === curKey) return; curKey = k;
  if (cur) holder.remove(cur); cur = gunModel(id, att, skin); holder.add(cur);
}
export function renderSmith() { // the drawer covers the left; the gun turns in the space on the right
  const t = performance.now() / 1000, w = innerWidth, h = innerHeight; holder.rotation.set(0, Math.sin(t * .45) * .38, Math.sin(t * .3) * .03);
  smithScene.background = new THREE.Color(BG); cam.aspect = w / h; cam.setViewOffset(w, h, -w * .21 * Math.min(1, (w / h - 1) / .78), -h * .04, w, h);
  renderer.render(smithScene, cam);
}

// weapon-card pictures: id → JPEG data URL
export const thumbs = {};
let want = null, done; export const thumbsReady = new Promise(r => { done = r; });
export function requestThumbs(ids) { gunsReady.then(() => { want = ids; }); }
export function thumbFrame() { // called at the start of a menu frame: draw each gun into a corner of the canvas, copy it out; the frame's render then paints over it
  if (!want) return; const ids = want; want = null;
  const W = 320, H = 128, px = renderer.getPixelRatio(), cv = Object.assign(document.createElement('canvas'), { width: W, height: H }), ctx = cv.getContext('2d'), src = renderer.domElement;
  const keep = cur; if (keep) keep.visible = false; holder.rotation.set(0, 0, 0); smithScene.background = new THREE.Color(CARD);
  renderer.setViewport(0, 0, W, H); renderer.setScissor(0, 0, W, H); renderer.setScissorTest(true);
  for (const id of ids) { if (thumbs[id]) continue; const g = gunModel(id); holder.add(g); renderer.render(smithScene, thumbCam); holder.remove(g);
    ctx.drawImage(src, 0, src.height - H * px, W * px, H * px, 0, 0, W, H); thumbs[id] = cv.toDataURL('image/jpeg', .85); }
  renderer.setScissorTest(false); renderer.setViewport(0, 0, innerWidth, innerHeight); if (keep) keep.visible = true; done();
}
