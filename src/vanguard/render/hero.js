// The deploy screen's enlarged print: the real operator holding the chosen class's real gun, held mid-stride at full height
// against a lit grey studio backdrop, rendered only inside the print's box on the page (#printWin) and shown in black and white
// (the contact-sheet world). A red pencil scale bar under the gun carries its real length (#scaleBar).
import * as THREE from 'three';
import { assetsReady, envTex, renderer } from './scene.js';
import { GUNS, gunsReady } from './gun-models.js';
import { botRifle, makeSoldier, poseSoldier } from './soldiers.js';

export const PAPER = 0xcfcfcd; // the sheet (CSS --paper is the same grey)
export const heroScene = new THREE.Scene();
heroScene.background = (() => { // a studio backdrop: light falling off from behind the subject toward the edges
  const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d'), r = g.createRadialGradient(150, 150, 10, 128, 128, 190);
  r.addColorStop(0, '#9a9a97'); r.addColorStop(.55, '#6c6c69'); r.addColorStop(1, '#3a3a38'); g.fillStyle = r; g.fillRect(0, 0, 256, 256);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
})();
export const heroCam = new THREE.PerspectiveCamera(26, 1, .1, 60);
heroCam.position.set(3.55, 1.12, -2.9); heroCam.lookAt(.02, .9, -.2); // three-quarter from the rifle side, far enough for the whole figure
{ // print lighting: a hard key from the camera's side, a soft fill, a rim that separates the figure from the backdrop
  const key = new THREE.DirectionalLight(0xffffff, 3.6); key.position.set(3.2, 4.6, -2.2); key.castShadow = true;
  Object.assign(key.shadow.camera, { left: -2, right: 2, top: 3, bottom: -1, near: .5, far: 15 }); key.shadow.mapSize.set(1024, 1024); key.shadow.bias = -.0004;
  const fill = new THREE.DirectionalLight(0xffffff, 1.1); fill.position.set(-2.5, 1.6, -3.2);
  const rim = new THREE.DirectionalLight(0xffffff, 2.6); rim.position.set(-1.8, 2.6, 3);
  heroScene.add(key, fill, rim, new THREE.HemisphereLight(0xffffff, 0x444444, .55));
  const floor = new THREE.Mesh(new THREE.CircleGeometry(4, 48), new THREE.ShadowMaterial({ opacity: .45 })); floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; heroScene.add(floor);
}
assetsReady.then(() => { heroScene.environment = envTex; heroScene.environmentIntensity = .35; });

let op = null, want = 'ar', gunId = null, rest = [];
const pose = { yaw: .35, pitch: .06, alive: true, target: null, aimHold: true, pos: new THREE.Vector3(), slideK: 0, onGround: true, vel: new THREE.Vector3() }; // aiming a touch high: chest up, head clear of the pack
export const heroReady = Promise.all([assetsReady, gunsReady]).then(() => {
  op = makeSoldier(0); const u = op.userData;
  for (const o of [op, u.gun, u.muzzle]) heroScene.add(o); // (made in the game scene; the print owns it)
  u.muzzle.visible = false; op.traverse(o => { if (o.isMesh) o.castShadow = true; });
  for (const [n, a] of Object.entries(u.act)) a.setEffectiveWeight(n === 'Walk' ? 1 : 0); // mid-stride, rifle up
  rest = u.bones.map(b => b.quaternion.clone()); // the bind pose: restored before every frame's pose, so nothing accumulates
  pose.mesh = op; setHero(want);
});
export function setHero(wid) { // the chosen class's primary (its real model; the code-built one if a model failed)
  want = wid; if (!op || gunId === wid) return;
  const u = op.userData; heroScene.remove(u.gun); u.gun = botRifle(wid); u.gun.castShadow = true; heroScene.add(u.gun); gunId = wid;
}
const box = new THREE.Vector4(), bb = new THREE.Box3(), v = new THREE.Vector3();
let barKey = '';
export function renderHero() { // paper everywhere, the print inside its box
  const el = document.getElementById('printWin'), r = el?.getBoundingClientRect();
  renderer.setScissorTest(false); renderer.setViewport(0, 0, innerWidth, innerHeight); renderer.autoClear = true; renderer.setClearColor(PAPER); renderer.clear();
  if (!r || r.width < 2 || r.height < 2) return;
  if (op) { const u = op.userData; op.position.set(0, 0, 0); op.rotation.set(0, pose.yaw, 0); u.bones.forEach((b, i) => b.quaternion.copy(rest[i])); u.mixer.setTime(.55); u.aimP = pose.pitch; op.updateMatrixWorld(true); poseSoldier(pose, 1 / 60); } // (aim set outright: no ease-in) // a held moment: the same frame every time
  heroCam.aspect = r.width / r.height; heroCam.updateProjectionMatrix();
  box.set(r.left, innerHeight - r.bottom, r.width, r.height);
  renderer.setViewport(box); renderer.setScissor(box); renderer.setScissorTest(true); renderer.render(heroScene, heroCam);
  renderer.setScissorTest(false); renderer.setViewport(0, 0, innerWidth, innerHeight);
  scaleBar(r);
}
function scaleBar(r) { // the gun's on-print extent, a red pencil bar just under it, labelled with its real length
  const bar = document.getElementById('scaleBar'); if (!bar) return;
  if (!op || !GUNS[gunId]) { bar.hidden = true; return; }
  bb.setFromObject(op.userData.gun); let x0 = 1e9, x1 = -1e9, y1 = -1e9;
  for (let i = 0; i < 8; i++) { v.set(i & 1 ? bb.max.x : bb.min.x, i & 2 ? bb.max.y : bb.min.y, i & 4 ? bb.max.z : bb.min.z).project(heroCam);
    const sx = (v.x + 1) / 2 * r.width, sy = (1 - v.y) / 2 * r.height; x0 = Math.min(x0, sx); x1 = Math.max(x1, sx); y1 = Math.max(y1, sy); }
  const k = `${Math.round(x0)},${Math.round(x1)},${Math.round(y1)},${gunId}`; if (k === barKey) return; barKey = k;
  bar.hidden = false; Object.assign(bar.style, { left: `${x0}px`, width: `${x1 - x0}px`, top: `${y1 + 14}px` });
  bar.querySelector('span').textContent = `${GUNS[gunId].len.toFixed(2)} m`;
}
