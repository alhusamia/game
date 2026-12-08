// First-person layer: separate scene/camera, gloved hands, muzzle flash.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { V3, rnd } from '../core/util.js';
import { flashK } from '../core/settings.js';
import { STIPPLE } from './materials.js';
import { assetsReady, envTex } from './scene.js';
import { makeWeapon } from './weapon-models.js';
import { wearReal, wearSkin } from './gun-models.js';
import { arms } from './arms.js';

// viewmodel layer (separate camera → never clips into walls)
export const vmScene = new THREE.Scene();
assetsReady.then(() => { vmScene.environment = envTex; vmScene.environmentIntensity = .7; }); // sky reflections on the gun
export const vmCam = new THREE.PerspectiveCamera(55, innerWidth / innerHeight, .01, 10);
vmScene.add(new THREE.HemisphereLight(0xe0e8f4, 0x60584c, 1.4), new THREE.AmbientLight(0x9aa3b0, .4));
const vmSun = new THREE.DirectionalLight(0xffe2c0, 2.1); vmSun.position.set(-1, 2, 1); vmScene.add(vmSun);
{ const rim = new THREE.DirectionalLight(0xdfe8ff, 1.4); rim.position.set(1.5, 1, -2); vmScene.add(rim); }
export const vm = new THREE.Group(); vmScene.add(vm);
const glove = new THREE.MeshStandardMaterial({ color: 0x1e1f1d, roughness: .8, bumpMap: STIPPLE, bumpScale: .8 }), knuckle = new THREE.MeshStandardMaterial({ color: 0x1a1a1a, roughness: .55 });
// woodland-style camo, painted once per palette (used on sleeves and on the soldier models)
function camoTex(cols) {
  const c = document.createElement('canvas'); c.width = c.height = 512; const g = c.getContext('2d'); g.fillStyle = cols[0]; g.fillRect(0, 0, 512, 512);
  for (let l = 1; l < cols.length; l++) { g.fillStyle = cols[l];
    for (let k = 0; k < 26 - l * 4; k++) { const x = rnd(0, 512), y = rnd(0, 512), r = rnd(18, 46) / (l * .5 + .6); g.beginPath();
      for (let a = 0; a < 6.28; a += .5) { const rr = r * rnd(.55, 1.25); g.lineTo(x + Math.cos(a) * rr * 1.5, y + Math.sin(a) * rr); }
      g.closePath(); for (const [dx, dy] of [[0, 0], [512, 0], [-512, 0], [0, 512], [0, -512]]) { g.save(); g.translate(dx, dy); g.fill(); g.restore(); } } }
  const d = g.getImageData(0, 0, 512, 512); for (let i = 0; i < d.data.length; i += 4) { const n = (Math.random() - .5) * 18; d.data[i] += n; d.data[i + 1] += n; d.data[i + 2] += n; } g.putImageData(d, 0, 0); // fabric weave noise
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}
export const CAMO = [camoTex(['#5d6150', '#3f4537', '#7a7660', '#2a2c25']), camoTex(['#a48f6b', '#7c6a4f', '#c3b18c', '#57493a'])]; // friendly woodland / enemy desert
const sleeve = new THREE.MeshStandardMaterial({ map: CAMO[0], roughness: .9, bumpMap: STIPPLE, bumpScale: .6 });
function limb(a, b, r0, r1, mat) { // tapered cylinder from point a to point b
  const d = new V3(...b).sub(new V3(...a)), m = new THREE.Mesh(new THREE.CylinderGeometry(r1, r0, d.length(), 14), mat);
  m.position.set(...a).addScaledVector(d, .5); m.quaternion.setFromUnitVectors(new V3(0, 1, 0), d.normalize()); return m;
}
function makeHand(left, [x, y, z], wid) { // grip hand (right) wraps a vertical grip; support hand (left) cups the handguard from below
  const h = new THREE.Group(), RB = (w, hh, d) => new RoundedBoxGeometry(w, hh, d, 2, Math.min(w, hh, d) * .45), M = (geo, mat, px, py, pz, rx = 0, ry = 0, rz = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(px, py, pz); m.rotation.set(rx, ry, rz); h.add(m); return m; };
  if (!left) {
    M(RB(.026, .085, .07), glove, .027, -.005, .012, -.3);                                    // palm on the grip's right side
    for (let f = 0; f < 4; f++) { const fy = .022 - f * .021; M(RB(.05, .019, .022), glove, .004, fy, -.046 + f * .006, -.3); M(RB(.012, .016, .016), knuckle, .029, fy + .002, -.04 + f * .006, -.3); } // fingers round the front
    M(RB(.018, .02, .05), glove, -.022, .03, .005, -.6, 0, .3);                              // thumb over the top
    h.add(limb([.03, -.04, .05], [.07, -.16, .26], .033, .03, glove), limb([.06, -.12, .2], [.16, -.36, .62], .045, .04, sleeve));
  } else {
    M(RB(.07, .026, .085), glove, -.004, .012, 0);                                          // palm under the handguard
    for (let f = 0; f < 4; f++) M(RB(.016, .05, .02), glove, -.022, .038, -.033 + f * .022, 0, 0, -.12); // fingers up the left side
    M(RB(.014, .04, .045), glove, .042, .032, .01, 0, 0, .12);                                 // thumb on the right side
    h.add(limb([-.01, .0, .04], [-.06, -.1, .18], .032, .03, glove), limb([-.05, -.08, .15], [-.2, -.35, .5], .045, .04, sleeve));
  }
  h.position.set(x, y, z); if (wid === 'pistol') h.scale.setScalar(.9); return h;
}
export const flashTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d');
  const g = x.createRadialGradient(0, 0, 0, 0, 0, 32); g.addColorStop(0, 'rgba(255,250,220,1)'); g.addColorStop(.25, 'rgba(255,190,90,.9)'); g.addColorStop(1, 'rgba(255,120,30,0)'); // (centred on the origin: the gradient is placed in the translated space it is filled in; at 32,32 it sat off the corner and every spark / flash star drew nearly blank)
  x.fillStyle = g; x.translate(32, 32); for (let i = 0; i < 6; i++) { x.rotate(Math.PI / 3); x.fillRect(-3, 0, 6, 32); } x.beginPath(); x.arc(0, 0, 14, 0, 7); x.fill();
  return new THREE.CanvasTexture(c); })();
// side flame: a ragged tongue of fire, bright at the muzzle and thinning toward the tip (texture base = muzzle)
const flameTex = (() => { const c = document.createElement('canvas'); c.width = 64; c.height = 128; const x = c.getContext('2d');
  for (let i = 0; i < 46; i++) { const t = Math.pow(Math.random(), 1.4), y = 124 - t * 112, w = (1 - t) * 20 * rnd(.55, 1.2) + 3, cx = 32 + rnd(-5, 5) * t, g = x.createRadialGradient(cx, y, 0, cx, y, w);
    g.addColorStop(0, `rgba(255,${235 - t * 100 | 0},${180 - t * 160 | 0},${.55 - t * .35})`); g.addColorStop(1, 'rgba(255,110,20,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 128); }
  return new THREE.CanvasTexture(c); })();
const flameGeo = new THREE.PlaneGeometry(.42, 1).translate(0, .5, 0).rotateX(-Math.PI / 2); // lies along -z: the barrel's axis
export function makeFlash(len) { // muzzle flash: a front star + two crossed side flames; len = flame length (m)
  const g = new THREE.Group(), front = new THREE.Sprite(new THREE.SpriteMaterial({ map: flashTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
  const fm = new THREE.MeshBasicMaterial({ map: flameTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, side: THREE.DoubleSide }), side = new THREE.Group();
  for (let i = 0; i < 2; i++) { const p = new THREE.Mesh(flameGeo, fm); p.rotation.z = i * Math.PI / 2; p.frustumCulled = false; side.add(p); }
  g.add(front, side); g.userData = { front, side, len }; g.visible = false; return g;
}
export function popFlash(f, k = 1, quiet = false) { // each shot's flash is a little different; suppressed: a dim glow, no flame
  const { front, side, len } = f.userData, fk = flashK(); f.visible = fk > 0; f.scale.setScalar(1); side.children[0].material.opacity = fk; // (the two side flames share one material)
  front.material.rotation = rnd(0, 6.3); front.scale.setScalar(len * .8 * k * rnd(.8, 1.15) * (quiet ? .3 : 1)); front.material.opacity = (quiet ? .45 : 1) * fk;
  side.visible = !quiet; side.rotation.z = rnd(0, 6.3); const w = len * k * rnd(.7, 1.05); side.scale.set(w, w, len * k * rnd(.75, 1.3));
}
export const flash = makeFlash(.22);
export const vmFlashLight = new THREE.PointLight(0xffb060, 0, 1.4, 2); vmScene.add(vmFlashLight); // the shot lights up the gun and gloves for a frame (always in the scene: adding a light recompiles shaders)
// frag grenade (M67-style): olive egg-shaped body, fuse head, spoon down the side, pin ring (first person only)
const nadeBody = new THREE.MeshStandardMaterial({ color: 0x4a5236, roughness: .62, metalness: .2, bumpMap: STIPPLE, bumpScale: .4 }), nadeMetal = new THREE.MeshStandardMaterial({ color: 0x8d8f8a, metalness: .85, roughness: .35 });
const nadeGeo = new THREE.LatheGeometry([[0, -.045], [.022, -.043], [.031, -.03], [.033, -.005], [.031, .018], [.024, .032], [.012, .038], [0, .038]].map(([x, y]) => new THREE.Vector2(x, y)), 20);
const nadeGeo2 = { fuze: new THREE.CylinderGeometry(.009, .011, .022, 12), spoon: new THREE.BoxGeometry(.012, .078, .004), ring: new THREE.TorusGeometry(.013, .0022, 6, 18) }; // shared by every grenade thrown
const smokeBody = new THREE.MeshStandardMaterial({ color: 0x3f443d, roughness: .55, metalness: .3, bumpMap: STIPPLE, bumpScale: .2 }), smokeGeo = new THREE.CylinderGeometry(.026, .026, .084, 18).translate(0, -.004, 0);
export function setNadeKind(g, smoke) { const b = g.userData.body; b.geometry = smoke ? smokeGeo : nadeGeo; b.material = smoke ? smokeBody : nadeBody; } // smoke: a grey canister, same fuze and spoon
export function makeGrenade(withPin = false, smoke = false) {
  const g = new THREE.Group(), m = (geo, mat, x, y, z, rx = 0, ry = 0) => { const o = new THREE.Mesh(geo, mat); o.position.set(x, y, z); o.rotation.set(rx, ry, 0); o.castShadow = true; g.add(o); return o; };
  g.userData.body = m(nadeGeo, nadeBody, 0, 0, 0); setNadeKind(g, smoke); m(nadeGeo2.fuze, nadeMetal, 0, .047, 0); m(nadeGeo2.spoon, nadeMetal, 0, .02, .031, -.22);
  if (withPin) g.userData.ring = m(nadeGeo2.ring, nadeMetal, .024, .052, 0, 0, Math.PI / 2);
  return g;
}
const RB = (w, h, d) => new RoundedBoxGeometry(w, h, d, 2, Math.min(w, h, d) * .45);
function fist(a) { // gloved fist + wrist + forearm in the sleeve, at the group's origin (shared by the knife and grenade arms)
  const add = (geo, mat, x, y, z, rx = 0, ry = 0, rz = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); a.add(m); };
  add(RB(.058, .07, .05), glove, .006, -.004, .002); for (let f = 0; f < 4; f++) add(RB(.022, .018, .052), knuckle, -.024, .022 - f * .016, .002);
  add(RB(.02, .024, .045), glove, .006, .03, -.012, .5, 0, -.4);
  a.add(limb([.012, -.012, .02], [.035, -.045, .1], .034, .04, glove), limb([.028, -.035, .075], [.17, -.27, .52], .046, .056, sleeve));
  for (const o of a.children) if (!o.userData.item) o.userData.fist = true; // stand-ins: hidden once the real arms hold the item (render/arms.js)
}
// the frag sits in the palm, fingers loosely round it (render/arms.js holds it)
export const grenadeArm = (() => { const a = new THREE.Group(), n = makeGrenade(true); n.position.set(-.006, .045, -.03); n.userData.item = true; a.add(n); a.userData.nade = n; a.userData.holdAt = [.022, .03, -.03]; a.userData.curl = .8; fist(a); a.visible = false; vm.add(a); return a; })();
// combat knife in a gloved fist + forearm, for melee. Camera space: the fist at the group's origin, the blade along -z, edge down
export const knifeArm = (() => {
  const a = new THREE.Group(), add = (geo, mat, x, y, z, rx = 0, ry = 0, rz = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); a.add(m); return m; };
  const steel = new THREE.MeshStandardMaterial({ color: 0x9aa0a6, metalness: .95, roughness: .22 }), dark = new THREE.MeshStandardMaterial({ color: 0x2a2b2d, metalness: .6, roughness: .45 }), grip = new THREE.MeshStandardMaterial({ color: 0x1b1c1b, roughness: .85, bumpMap: STIPPLE, bumpScale: .7 });
  const blade = new THREE.Shape(); blade.moveTo(0, .012); blade.lineTo(.13, .012); blade.quadraticCurveTo(.165, .01, .18, -.001); blade.quadraticCurveTo(.15, -.012, .11, -.014); blade.lineTo(0, -.014); blade.closePath(); // clip point: straight spine, curved belly up to the tip
  const bg = new THREE.ExtrudeGeometry(blade, { depth: .0035, bevelEnabled: true, bevelThickness: .0012, bevelSize: .0018, bevelSegments: 1 }).translate(0, 0, -.00175).rotateY(Math.PI / 2);
  add(bg, steel, 0, 0, -.06); add(new THREE.BoxGeometry(.0012, .006, .12), dark, .0026, .006, -.12); // blade + fuller
  add(new THREE.BoxGeometry(.012, .044, .01), dark, 0, -.002, -.055); // guard
  add(RB(.022, .03, .11), grip, 0, -.001, 0); add(RB(.024, .026, .012), dark, 0, -.001, .058); // grip + pommel
  for (const o of a.children) o.userData.item = true; a.userData.holdAt = [0, 0, .025]; fist(a); // held near the pommel // the fist wrapped round the grip, wrist, forearm
  a.visible = false; vm.add(a); return a;
})();
export function attachFlash(w) { flash.position.copy(w.userData.muzzle); flash.position.z -= .01; w.add(flash); } // the one muzzle flash, moved onto whichever gun is out
export const SHELL = new THREE.Vector3(0, .032, -.01); // a shotgun shell in the support hand's fingers while loading (hand space)
export function buildViewmodel(g) { // the equipped gun + gloved hands + muzzle flash
  const w = makeWeapon(g.id, g.att);
  w.userData.glove.forEach((p, i) => { const h = makeHand(i === 1, p, g.id); h.userData.hand = true; w.add(h); if (i) { w.userData.lhand = h; h.visible = g.id !== 'pistol'; } if (arms.root) h.traverse(o => { if (o.isMesh) o.visible = false; }); }); // real arms (render/arms.js): the code-built hands only mark where the hands go // support hand: its own object, it does the reloads (the pistol's only shows up to reload)
  if (g.id === 'sg') { const s = new THREE.Mesh(new THREE.CylinderGeometry(.0105, .0105, .066, 14), new THREE.MeshStandardMaterial({ color: 0x9a2020, roughness: .6 })); // a shell in the fingers while loading
    s.rotation.x = Math.PI / 2; s.position.copy(SHELL); s.visible = false; w.userData.lhand.add(s); w.userData.handShell = s;
    const head = new THREE.Mesh(new THREE.CylinderGeometry(.0112, .0112, .014, 14), new THREE.MeshStandardMaterial({ color: 0xb08d3e, metalness: .8, roughness: .35 })); head.position.y = .027; s.add(head); } // brass head at the back (the nose goes in first)
  attachFlash(w); flash.userData.keep = true;
  if (wearReal(w, g.id)) { wearSkin(w, g.id, g.skin); attachFlash(w); return w; } // (again: the muzzle moved onto the real barrel's end) // a real model (render/gun-models.js): nothing left to merge
  // one draw per material for every part that doesn't move on its own (~70 draws → ~15); the magazine / pump, bolt / slide stay separate
  const keep = new Set([w.userData.mag, w.userData.ch, flash, w.userData.lhand].filter(Boolean)), byMat = new Map(), parts = [];
  w.updateMatrixWorld(true); const inv = w.matrixWorld.clone().invert();
  w.traverse(o => { if (!o.isMesh) return; for (let p = o; p && p !== w; p = p.parent) if (keep.has(p)) return;
    const geo = (o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone()).applyMatrix4(inv.clone().multiply(o.matrixWorld));
    if (!byMat.has(o.material)) byMat.set(o.material, []); byMat.get(o.material).push(geo); parts.push(o); });
  const merged = [...byMat].map(([mat, geos]) => [mat, mergeGeometries(geos)]);
  if (merged.every(([, g]) => g)) { for (const o of parts) o.removeFromParent(); for (const [mat, g] of merged) w.add(new THREE.Mesh(g, mat)); } // (if any merge fails, keep the parts as they are)
  return w;
}
