// The menu's full-screen backdrop: a soldier (the two looks take turns, one per visit to the menu) holding the chosen class's real gun (the same held mid-stride pose as before),
// standing on a 12 m disc of the maps' concrete under one shadowed spot key and a cool rim, the edges falling into near-black fog.
// The camera drifts ±4° round the figure over 20 s; the figure sits right of centre so the menu's stack reads on the left.
import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { scan } from './materials.js';
import { assetsReady, envTex, renderer } from './scene.js';
import { gunsReady, wearSkin } from './gun-models.js';
import { renderSmith, thumbFrame } from './gunsmith.js';
import { botRifle, makeSoldier, poseSoldier } from './soldiers.js';

const BG = 0x0d0f10; // = the menu's --m-bg
export const heroScene = new THREE.Scene();
heroScene.background = new THREE.Color(BG); heroScene.fog = new THREE.Fog(BG, 6.6, 11.5);
export const heroCam = new THREE.PerspectiveCamera(26, 1, .1, 60);
const T = new THREE.Vector3(.02, .8, -.2), BASE = Math.atan2(3.53, -2.7), DIST = 6.2, RISE = .42, DRIFT = 4 * Math.PI / 180, LOOP = 20; // camera: three-quarter from the rifle side (as the old print)
{
  const key = new THREE.SpotLight(0xfff0dc, 120, 16, .5, .6, 2); key.position.set(2.6, 5.2, -2.2); key.target.position.copy(T); key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024); key.shadow.bias = -.0004; key.shadow.camera.near = 1; key.shadow.camera.far = 12;
  const rim = new THREE.DirectionalLight(0xbcd0ff, 3.2); rim.position.set(-1.8, 2.6, 3);
  heroScene.add(key, key.target, rim, new THREE.HemisphereLight(0xc8d0d8, 0x101010, .15));
  const m = scan('worn_concrete_floor', 3), floor = new THREE.Mesh(new THREE.CircleGeometry(6, 64), new THREE.MeshStandardMaterial({ ...m, color: 0x4c4a47, roughness: .9 })); // 12 m, 4 m per texture repeat (as the maps' floors)
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; heroScene.add(floor);
}
assetsReady.then(() => { heroScene.environment = envTex; heroScene.environmentIntensity = .12; });

let op = null, want = 'ar', wantSkin = '', gunId = null, rest = [], looks = [], lastT = -1e9;
const pose = { yaw: .35, pitch: .06, alive: true, target: null, aimHold: true, pos: new THREE.Vector3(), slideK: 0, onGround: true, vel: new THREE.Vector3() }; // aiming a touch high: chest up, head clear of the pack
export const heroReady = Promise.all([assetsReady, gunsReady]).then(() => {
  looks = ['op', 'swat'].map(id => { const m = makeSoldier(0, id), u = m.userData; // both looks, one shown at a time; they share one gun
    heroScene.add(m, u.muzzle); u.gun.removeFromParent(); u.muzzle.visible = false; m.visible = false; m.traverse(o => { if (o.isMesh) o.castShadow = true; }); // (made in the game scene; the backdrop owns them)
    for (const [n, a] of Object.entries(u.act)) a.setEffectiveWeight(n === 'Walk' ? 1 : 0); // mid-stride, rifle up
    return { m, rest: u.bones.map(b => b.quaternion.clone()) }; }); // the bind pose: restored before every frame's pose, so nothing accumulates
  showLook(Math.random() < .5 ? 0 : 1); setHero(want, wantSkin);
});
function showLook(i) { // the menu alternates the soldier's look each time it opens
  const gun = op?.userData.gun; if (op) op.visible = false;
  ({ m: op, rest } = looks[i]); op.visible = true; pose.mesh = op; if (gun) op.userData.gun = gun;
}
export function setHero(wid, skin = '') { // the chosen class's primary in its skin (its real model; the code-built one if a model failed)
  want = wid; wantSkin = skin; if (!op || gunId === wid + skin) return;
  const u = op.userData; heroScene.remove(u.gun); u.gun = wearSkin(botRifle(wid), wid, skin); u.gun.castShadow = true; heroScene.add(u.gun); gunId = wid + skin;
}
// windows wider than 1920 px: the backdrop renders at half resolution into a target, then is drawn up to the screen (tone mapped there)
let rt = null, shift = .19; const quad = new FullScreenQuad(new THREE.MeshBasicMaterial()), sz = new THREE.Vector2();
export function renderHero() {
  const now = performance.now(); if (op && now - lastT > 1000) showLook(looks[0].m === op ? 1 : 0); lastT = now; // back on the menu after a match: the other look
  thumbFrame(); renderer.setScissorTest(false); renderer.setViewport(0, 0, innerWidth, innerHeight); renderer.autoClear = true;
  if (!document.getElementById('loadout').classList.contains('hidden')) return renderSmith(); // the loadout editor: the gunsmith instead of the operator
  if (op) { const u = op.userData; op.position.set(0, 0, 0); op.rotation.set(0, pose.yaw, 0); u.bones.forEach((b, i) => b.quaternion.copy(rest[i])); u.mixer.setTime(.55); u.aimP = pose.pitch; op.updateMatrixWorld(true); poseSoldier(pose, 1 / 60); } // (aim set outright: no ease-in) // a held moment: the same frame every time
  const a = BASE + DRIFT * Math.sin(performance.now() / 1000 * 2 * Math.PI / LOOP);
  heroCam.position.set(T.x + Math.sin(a) * DIST, T.y + RISE, T.z + Math.cos(a) * DIST); heroCam.lookAt(T);
  const w = innerWidth, h = innerHeight, open = document.querySelector('.m-panel:not([hidden])') ? 1 : 0; shift += ((open ? .3 : .19) - shift) * .12; // figure right of centre; further right while a panel is open beside the stack
  heroCam.aspect = w / h; heroCam.setViewOffset(w, h, -w * shift * Math.min(1, (w / h - 1) / .78), 0, w, h); // (less on a narrow window)
  if (w <= 1920) { renderer.render(heroScene, heroCam); return; }
  renderer.getDrawingBufferSize(sz).multiplyScalar(.5).floor();
  if (!rt || rt.width !== sz.x || rt.height !== sz.y) { rt?.dispose(); rt = new THREE.WebGLRenderTarget(sz.x, sz.y, { type: THREE.HalfFloatType, samples: 4 }); quad.material.map = rt.texture; quad.material.needsUpdate = true; }
  renderer.setRenderTarget(rt); renderer.render(heroScene, heroCam); renderer.setRenderTarget(null); quad.render(renderer);
}
