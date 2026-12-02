// Soldier models: team camo, bot rifles, procedural aiming / recoil / death poses.
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as THREE from 'three';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { match } from '../core/state.js';
import { V3, clamp, rnd } from '../core/util.js';
import { ANISO } from './materials.js';
import { scene, soldierGLTF } from './scene.js';
import { CAMO, flash } from './viewmodel.js';
import { makeWeapon } from './weapon-models.js';

// third-person rifle: the viewmodel rifle merged into one mesh (one draw per material) so 11 soldiers stay cheap to draw
const botGunCache = {};
export function botRifle(wid = 'ar') {
  if (!botGunCache[wid]) {
    const r = makeWeapon(wid), byMat = new Map(); r.updateMatrixWorld(true);
    r.traverse(o => { if (!o.isMesh || o.userData.fine) return; /* roll-mark decals: invisible at bot range */ const geo = (o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone()).applyMatrix4(o.matrixWorld); geo.deleteAttribute('uv'); /* rounded boxes are non-indexed */ if (!byMat.has(o.material)) byMat.set(o.material, []); byMat.get(o.material).push(geo); });
    botGunCache[wid] = { geo: mergeGeometries([...byMat.values()].map(l => mergeGeometries(l)), true), mats: [...byMat.keys()], len: r.userData.len };
  }
  const c = botGunCache[wid], m = new THREE.Mesh(c.geo, c.mats); m.castShadow = true; m.userData.len = c.len; return m;
}
// ---------- procedural skeleton posing (the model ships with idle / walk / run only) ----------
const _qa = new THREE.Quaternion(), _qb = new THREE.Quaternion(), _va = new V3(), _vb = new V3(), _ax = new V3();
function rotateBoneWorld(bone, axisW, angle) { // rotate a bone around a world-space axis, keeping the rest of the chain attached
  if (!bone || !angle) return;
  bone.parent.getWorldQuaternion(_qb);
  _ax.copy(axisW).applyQuaternion(_qb.invert()).normalize();
  bone.quaternion.premultiply(_qa.setFromAxisAngle(_ax, angle));
}
function pointBone(bone, child, dirW, w = 1) { // swing a bone so it points (from its joint to its child) along dirW
  if (!bone || !child) return;
  bone.getWorldPosition(_va); child.getWorldPosition(_vb); _vb.sub(_va).normalize();
  const d = clamp(_vb.dot(dirW), -1, 1); _ax.crossVectors(_vb, dirW); if (_ax.lengthSq() < 1e-8) return;
  rotateBoneWorld(bone, _ax.normalize().clone(), Math.acos(d) * w);
}
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export function poseSoldier(c, dt) {
  const m = c.mesh, u = m.userData, B = u.B;
  const fwd = new V3(-Math.sin(c.yaw), 0, -Math.cos(c.yaw)), right = new V3(Math.cos(c.yaw), 0, -Math.sin(c.yaw)), up = new V3(0, 1, 0);
  if (!c.alive) { // ---- death: knees buckle, body slumps, arms go loose, then topple in the direction of the hit ----
    u.deadT += dt; const t = u.deadT;
    u.bones.forEach((b, i) => b.quaternion.copy(u.snap[i]));
    const k1 = smooth(0, .28, t), k2 = smooth(.18, .75, t);
    for (const s of ['Left', 'Right']) { rotateBoneWorld(B[s + 'UpLeg'], right, .8 * k1); rotateBoneWorld(B[s + 'Leg'], right, -1.3 * k1); }
    rotateBoneWorld(B.Spine, right, -.35 * k1); rotateBoneWorld(B.Spine2, right, -.25 * k1); rotateBoneWorld(B.Head, right, -.4 * k1);
    rotateBoneWorld(B.RightArm, fwd, -.9 * k2); rotateBoneWorld(B.LeftArm, fwd, .9 * k2);
    const fall = 1.48 * k2;
    m.rotation.set(u.death === 'back' ? fall : u.death === 'fwd' ? -fall : 0, c.yaw, u.death === 'left' ? fall : u.death === 'right' ? -fall : 0);
    m.position.set(c.pos.x, c.pos.y - .3 * k1 * (1 - k2) + .12 * k2, c.pos.z);
    u.gun.visible = t < .5; // the rifle drops out of their hands
    if (t > 2.8) { m.visible = false; u.gun.visible = false; }
    return;
  }
  // ---- alive: legs keep the walk/run animation; arms hold the rifle (low ready → aimed), torso follows aim pitch ----
  const aiming = c.target && c.target.alive && match.state === 'live';
  u.aimP += ((aiming ? c.pitch : -.55) - u.aimP) * Math.min(1, dt * 10);
  u.kick = Math.max(0, u.kick - dt * 12); u.hitT = Math.max(0, u.hitT - dt);
  const p = u.aimP + u.kick * .1, flinch = u.hitT / .18 * .3;
  m.updateMatrixWorld(true);
  rotateBoneWorld(B.Spine1, right, p * .35 + flinch); rotateBoneWorld(B.Spine2, right, p * .35);
  const aim = new V3(-Math.sin(c.yaw) * Math.cos(u.aimP), Math.sin(u.aimP), -Math.cos(c.yaw) * Math.cos(u.aimP));
  const mix = (a, b, cc) => new V3().addScaledVector(aim, a).addScaledVector(up, b).addScaledVector(right, cc).normalize();
  pointBone(B.RightArm, B.RightForeArm, mix(.25, -.75, .35)); pointBone(B.RightForeArm, B.RightHand, mix(.75, .25, -.55));
  pointBone(B.LeftArm, B.LeftForeArm, mix(.6, -.5, -.3)); pointBone(B.LeftForeArm, B.LeftHand, mix(.9, .15, .35));
  // rifle: grip in the right hand, barrel along the aim, pulled back on each shot
  B.RightHand.getWorldPosition(_va);
  u.gun.visible = true; u.gun.quaternion.setFromUnitVectors(new V3(0, 0, -1), aim);
  u.gun.position.copy(_va).addScaledVector(aim, .02 - u.kick * .05).addScaledVector(up, .06);
  u.flashT -= dt; u.muzzle.visible = u.flashT > 0;
  if (u.muzzle.visible) { u.muzzle.position.copy(u.gun.position).addScaledVector(aim, u.gun.userData.len - .08); u.muzzle.material.rotation = rnd(0, 6); }
}
const paintCache = {}, TONE = [.8, .84, .76], sm = (a, b, x) => clamp((x - a) / (b - a), 0, 1);
function soldierPaint(m, team) { // bake once per team: pale armour plates -> camo (chips/scuffs kept), red stripes -> team IFF colour, fabric toned down
  if (!paintCache[team]) {
    const img = m.map.image, W = img.width, H = img.height, c = document.createElement('canvas'); c.width = W; c.height = H;
    const g = c.getContext('2d'); g.drawImage(img, 0, 0); const d = g.getImageData(0, 0, W, H), px = d.data;
    const cp = CAMO[team].image.getContext('2d').getImageData(0, 0, 512, 512).data, iff = team ? [232, 116, 42] : [59, 130, 246], sc = 512 / W * 5;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4, r = px[i] / 255, gg = px[i + 1] / 255, b = px[i + 2] / 255, l = .299 * r + .587 * gg + .114 * b;
      const plate = sm(.55, .7, l) * sm(.06, .16, r - b), red = sm(.2, .35, r - Math.max(gg, b)), k = ((((y * sc) | 0) % 512) * 512 + (((x * sc) | 0) % 512)) * 4, lit = .62 + .45 * l;
      for (let ch = 0; ch < 3; ch++) {
        const cloth = px[i + ch] * TONE[ch], camo = cp[k + ch] * lit;
        px[i + ch] = (cloth * (1 - plate) + camo * plate) * (1 - red) + iff[ch] * .85 * red;
      }
    }
    g.putImageData(d, 0, 0); const t = new THREE.CanvasTexture(c); t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = ANISO; paintCache[team] = t;
  }
  m.map = paintCache[team]; m.color.set(0xffffff); m.roughness = .88;
}
export function makeSoldier(team) {
  const g = SkeletonUtils.clone(soldierGLTF.scene), mats = [];
  g.traverse(o => { if (!o.isMesh) return; o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false;
    o.material = o.material.clone(); if (o.material.name !== 'Vanguard_VisorMat') { soldierPaint(o.material, team); mats.push(o.material); } });
  const bone = n => g.getObjectByName('mixamorig' + n) || g.getObjectByName('mixamorig:' + n);
  const B = Object.fromEntries(['Hips', 'Spine', 'Spine1', 'Spine2', 'Neck', 'Head', 'RightArm', 'RightForeArm', 'RightHand', 'LeftArm', 'LeftForeArm', 'LeftHand',
    'RightUpLeg', 'RightLeg', 'LeftUpLeg', 'LeftLeg'].map(n => [n, bone(n)]));
  const bones = []; g.traverse(o => { if (o.isBone) bones.push(o); });
  const mixer = new THREE.AnimationMixer(g), act = {};
  for (const n of ['Idle', 'Walk', 'Run']) { act[n] = mixer.clipAction(soldierGLTF.animations.find(a => a.name === n)); act[n].play(); act[n].setEffectiveWeight(n === 'Idle' ? 1 : 0); }
  const gun = botRifle(), muzzle = new THREE.Sprite(flash.material); muzzle.visible = false; muzzle.scale.setScalar(.35); scene.add(gun, muzzle);
  g.rotation.order = 'YXZ';
  g.userData = { mixer, act, mats, B, bones, gun, muzzle, flashT: 0, kick: 0, hitT: 0, aimP: -.5, deadT: 0, death: 'back', snap: null };
  scene.add(g); return g;
}
