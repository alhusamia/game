// Real gun models (Sketchfab, CC BY — authors credited on the deploy screen), loaded once and fitted onto each weapon's rig:
// turned barrel-forward, scaled to real length, placed by its own measured muzzle and bore, moving parts (magazine, bolt / slide) mapped.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { A } from './scene.js';

// rot: Euler (x, y, z) that turns the model barrel-forward (-z) and top-up (+y); len: real overall length (m);
// hide: parts that aren't the gun (display props, scopes we replace); mag / ch: the node or bone that is the magazine / bolt-charging handle;
// grip / fore: where the firing hand holds the pistol grip and the support hand the handguard, [y, z] gun-local (m), measured off the model's side profile; pitch: tilt that levels the iron sights (rad); top: how far the sight line sits below the model's highest point (m) — the model is placed so that line is the rig's sight line
export const GUNS = {
  ar: { file: 'ar', rot: [0, 0, 0], len: .9, hide: ['acog', 'gps', 'belt', 'bullets'], mag: 'magazine', ch: 'bolt_carrier', top: .006, pitch: .05, grip: [-.12, -.05], fore: [-.005, -.42] },
  br: { file: 'br', rot: [0, Math.PI / 2, 0], barrel: 'Barrel_Low', len: .99, hide: ['BulletCapsule_Low', 'BulletTip_Low', 'BulletCapsule_Low001', 'BulletTip_Low001'], mag: 'Magazine_Low', ch: 'Charge_Low', top: .012, grip: [-.14, .14], fore: [-.025, -.27], nudge: [.015, -.02, -.01] }, // nudge: per-gun hip offset on top of the shared grip spot (its big stock)
  smg: { file: 'smg', rot: [0, Math.PI, 0], len: .7, hide: ['part_pile', 'Plane'], top: .01, grip: [-.1, .25], fore: [-.07, -.01] },
  smg2: { file: 'smg2', rot: [0, Math.PI, 0], len: .63, hide: ['frontGrip_low', 'tape_low', 'cable_low', 'light_low'], mag: 'mag_low', ch: 'handle_low', top: .016, grip: [-.075, .1], fore: [-.04, -.14], adsZ: -.27 }, // Kriss Vector style; its foregrip and weapon light hidden (the game's attachments go on instead)
  lmg: { file: 'lmg', rot: [0, Math.PI, 0], len: 1.04, hide: [], top: .03, optic: true, grip: [-.1, .12], fore: [-.085, -.4] }, // optic: a magnified sight on the model — aiming looks through it (scope view)
  dmr: { file: 'dmr', rot: [0, Math.PI / 2, 0], len: 1.1, hide: ['Lamp', 'Camera'], mag: 'mag_05', ch: 'charginghandle_01', top: .012, keepScope: true, rail: .052, grip: [-.12, 0], fore: [-.025, -.42] }, // no scope on the model: the game's scope stays, the rifle sits under it
  sr: { file: 'sr', rot: [0, Math.PI, 0], len: 1.3, hide: ['night', 'body_silent1_ingame', 'case_ingame', 'case_ingame001', 'case_ingame002', 'case_ingame003', 'case_ingame004', 'case_ingame005', 'bullet_ingame', 'bullet_ingame001', 'bullet_ingame002', 'bullet_ingame003', 'bullet_ingame004', 'bullet_ingame005'], mag: 'body_magazine2_ingame', ch: 'body_stick1_ingame', top: .03, grip: [-.08, .05], fore: [-.03, -.33], nudge: [.012, 0, 0] }, // its suppressor and night-vision clip-on hidden (the game adds its own suppressor)
  sg: { file: 'sg', rot: [0, Math.PI / 2, 0], len: 1.0, hide: [], top: .004, grip: [-.065, .14], fore: [-.035, -.2] },
  pistol: { file: 'pistol', rot: [0, -Math.PI / 2, 0], len: .216, hide: [], ch: 'joint_slide_02', top: .003 },
};
const loaded = {};
export const gunsReady = Promise.all(Object.entries(GUNS).map(([id, c]) => new GLTFLoader().loadAsync(A[`models/guns/${c.file}/scene.gltf`]).then(g => { loaded[id] = g.scene; }).catch(() => {})));
export const hasReal = id => !!loaded[id];
export const realOptic = id => !!(GUNS[id]?.optic && loaded[id]);
const _b = new THREE.Box3(), _s = new THREE.Vector3();
function barrelFix(b, root) { // the barrel mesh's long axis (principal component of its vertices) → turn that onto -z
  root.updateMatrixWorld(true); const inv = root.matrixWorld.clone().invert(), pts = [], v = new THREE.Vector3(), m = new THREE.Vector3();
  b.traverse(o => { if (!o.isMesh) return; const p = o.geometry.attributes.position; for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld).applyMatrix4(inv); pts.push(v.clone()); m.add(v); } });
  m.divideScalar(pts.length); let d = new THREE.Vector3(0, 0, -1);
  for (let it = 0; it < 30; it++) { const n = new THREE.Vector3(); for (const p of pts) { const q = p.clone().sub(m); n.addScaledVector(q, q.dot(d)); } d = n.normalize(); } // power iteration
  if (d.z > 0) d.negate(); return new THREE.Quaternion().setFromUnitVectors(d, new THREE.Vector3(0, 0, -1));
}
const shown = (o, top) => { for (let p = o; p && p !== top; p = p.parent) if (!p.visible) return false; return true; }; // hidden parents hide their meshes too
// a fitted copy: barrel along -z, muzzle end at the rig's muzzle (gun-local z), sight line on the rig's sight line, real length; returns { root, mag, ch } (mag / ch: the moving parts, if any)
export function realGun(id, muzzle, sightY) {
  const c = GUNS[id], src = loaded[id]; if (!src) return null;
  const model = SkeletonUtils.clone(src), root = new THREE.Group(), roll = new THREE.Group(), turn = new THREE.Group(); turn.add(model); roll.add(turn); root.add(roll); turn.rotation.set(...c.rot);
  model.traverse(o => { if (c.hide.some(h => o.name === h || o.name.startsWith(h + '_'))) o.visible = false; if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false; } });
  roll.rotation.x = c.pitch ?? 0; // pitch: rear and front sights level (negative lifts the rear)
  if (c.barrel) roll.quaternion.copy(barrelFix(model.getObjectByName(c.barrel), root)); // a gun aimed off-axis in its file: line its barrel up with -z
  root.updateMatrixWorld(true); _b.makeEmpty(); model.traverse(o => { if (o.isMesh && shown(o, model)) _b.expandByObject(o, true); }); _b.getSize(_s);
  const k = c.len / _s.z; turn.scale.setScalar(k); root.updateMatrixWorld(true); _b.makeEmpty(); model.traverse(o => { if (o.isMesh && shown(o, model)) _b.expandByObject(o, true); });
  roll.position.set(-(_b.min.x + _b.max.x) / 2 + muzzle.x, sightY - (_b.max.y - c.top), muzzle.z - _b.min.z); // muzzle end on the rig's muzzle, centred on the bore
  if (c.barrel) { root.updateMatrixWorld(true); const bb = new THREE.Box3().setFromObject(model.getObjectByName(c.barrel)); roll.position.x += muzzle.x - (bb.min.x + bb.max.x) / 2; } // centred on its barrel, not its (lopsided) outline
  const find = n => n && model.getObjectByName(n);
  return { root, mag: find(c.mag), ch: find(c.ch), size: _s.clone().multiplyScalar(k) };
}

// a code-built gun wearing the real model: its own meshes go, except attachments (suppressor, optics, grips; the DMR's scope), hands and flash;
// the magazine / bolt groups stay as invisible stand-ins the reload animations move, and syncReal() moves the real parts with them
const GRIP_AT = [.3, -.195, -.43], HIP_ROT = [.05, .17, -.07]; // camera space, hip carry: the firing hand in the lower right corner, close, so the gun shows from the grip forward and the stock is off-screen
const SPRINT_AT = [.12, -.23, -.52]; // sprint: the grip carried in, lower and further out (both hands stay in view)
const _inv = new THREE.Matrix4(), _v = new THREE.Vector3();
export function gunBox(w) { // the gun's box in its own space (muzzle toward −z, the stock's rear is the +z face), from its vertices (some models' stored bounds are far too big); the real model if it wears one
  const b = new THREE.Box3(); w.updateMatrixWorld(true); _inv.copy(w.matrixWorld).invert();
  (w.userData.real?.root || w).traverseVisible(o => { if (!o.isMesh || o.material.visible === false) return; const a = o.geometry.attributes.position;
    for (let i = 0; i < a.count; i += 2) b.expandByPoint(o.getVertexPosition(i, _v).applyMatrix4(o.matrixWorld).applyMatrix4(_inv)); }); // (skinned models: where the vertex is drawn)
  return b;
}
function stockX(w) { // camera-space x of the butt's top rear (on the gun's centreline) at the hip pose
  const b = gunBox(w), p = new THREE.Vector3(0, b.max.y, b.max.z).applyEuler(new THREE.Euler(...w.userData.hipRot)); return p.x + w.userData.pose.hip[0];
}
const ghost = o => o.traverse(m => { if (m.isMesh) { m.material = m.material.clone(); m.material.visible = false; } });
export function wearReal(w, id) {
  const u = w.userData, c = GUNS[id]; if (!c || !loaded[id]) return false; // no real model for this gun (yet): keep the code-built one
  const r = realGun(id, new THREE.Vector3(0, u.muzzle.y, u.bareZ ?? u.muzzle.z), c.rail ?? u.sightY); if (!r) return false;
  for (const o of [...w.children]) { const a = o.userData.att;
    if (o === u.mag || o === u.ch) ghost(o); else if (!(a === 'att' || (a === 'scope' && c.keepScope) || o.userData.hand || o.userData.keep)) o.removeFromParent(); }
  r.root.userData.real = true; w.add(r.root); w.updateMatrixWorld(true); u.real = r;
  for (const [k, at] of [[0, c.grip], [1, c.fore]]) if (at) { u.glove[k] = [u.glove[k][0], ...at]; const h = w.children.find(o => o.userData.hand && (k ? o === u.lhand : o !== u.lhand)); h?.position.set(...u.glove[k]); } // the hands go where this model's grip and handguard are
  if (c.grip && id !== 'pistol') { u.pose = { ...u.pose, hip: GRIP_AT.map((g, i) => g + (c.nudge?.[i] || 0) - u.glove[0][i]), sprint: SPRINT_AT.map((g, i) => g - u.glove[0][i]) }; u.hipRot = HIP_ROT; u.stockX = stockX(w); } // stockX: where the butt sits across the view (render/loop.js keeps it put at any screen shape) // every long gun carried the same way: its pistol grip at one spot low on the right
  if (c.adsZ) u.pose = { ...u.pose, ads: [u.pose.ads[0], u.pose.ads[1], c.adsZ] }; // aiming: how far ahead of the eye the gun sits (a short gun's stock must end up behind the eye, at the shoulder)
  for (const k of ['mag', 'ch']) if (r[k] && u[k]) r[k + 'Rest'] = { proxy: u[k].position.clone(), part: r[k].position.clone() };
  return true;
}
const _m = new THREE.Matrix4(), _p = new THREE.Vector3(), _q = new THREE.Vector3();
export function syncReal(w) { // the real magazine / bolt follow their stand-ins (bones are shrunk away when the stand-in is hidden)
  const u = w.userData, r = u.real; if (!r) return;
  for (const k of ['mag', 'ch']) { const part = r[k], proxy = u[k], rest = r[k + 'Rest']; if (!part || !proxy || !rest) continue;
    w.updateWorldMatrix(true, false); part.parent.updateWorldMatrix(true, false); _m.copy(part.parent.matrixWorld).invert().multiply(w.matrixWorld);
    _p.copy(rest.proxy).applyMatrix4(_m); _q.copy(proxy.position).applyMatrix4(_m); part.position.copy(rest.part).add(_q.sub(_p));
    if (part.isBone) part.scale.setScalar(proxy.visible ? 1 : 1e-4); else part.visible = proxy.visible; }
}
