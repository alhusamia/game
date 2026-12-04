// Soldier models: team camo, bot rifles, procedural aiming / recoil / death poses.
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { match } from '../core/state.js';
import { V3, clamp, rnd } from '../core/util.js';
import { ANISO, STIPPLE } from './materials.js';
import { scene, soldierGLTF, std } from './scene.js';
import { CAMO, makeFlash, popFlash } from './viewmodel.js';
import { splat } from './fx.js';
import { makeWeapon } from './weapon-models.js';
import { hasReal, wearReal } from './gun-models.js';

// third-person rifle: the viewmodel rifle merged into one mesh with just 3 plain materials (tan furniture, dark parts, bare metal):
// at bot distance the finishes are invisible, and 3 draws per gun instead of ~12 matters with 12 soldiers × several render passes
const BOTMAT = { tan: std(0x8a7556, { roughness: .75 }), dark: std(0x1f2022, { metalness: .4, roughness: .55 }), metal: std(0x5a5b5d, { metalness: .8, roughness: .35 }) }, _hsl = {};
const simpleMat = mt => { if (mt.transparent) return null; mt.color.getHSL(_hsl); return _hsl.s > .2 && _hsl.h > .04 && _hsl.h < .16 ? BOTMAT.tan : _hsl.l > .2 ? BOTMAT.metal : BOTMAT.dark; };
const botGunCache = {};
export function botRifle(wid = 'ar') {
  if (hasReal(wid)) { const w = makeWeapon(wid), g = new THREE.Group(); if (wearReal(w, wid)) { for (const o of [...w.children]) if (!o.userData.att && !o.userData.real) o.removeFromParent(); // the real model, no hands / stand-ins
      w.traverse(o => { if (o.isMesh) o.castShadow = true; }); g.add(w); g.userData.len = w.userData.len; return g; } }
  if (!botGunCache[wid]) {
    const r = makeWeapon(wid), byMat = new Map(); r.updateMatrixWorld(true);
    r.traverse(o => { if (!o.isMesh || o.userData.fine) return; /* roll-mark decals: invisible at bot range */ const geo = (o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone()).applyMatrix4(o.matrixWorld); geo.deleteAttribute('uv'); /* rounded boxes are non-indexed */ const sm = simpleMat(o.material); if (!sm) return; if (!byMat.has(sm)) byMat.set(sm, []); byMat.get(sm).push(geo); });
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
// two-bone IK: bend upper/lower so the hand reaches T, elbow pushed toward the pole direction
const _S = new V3(), _E = new V3(), _H = new V3(), _d = new V3(), _p = new V3();
function reach(upper, lower, hand, T, pole) {
  upper.getWorldPosition(_S); lower.getWorldPosition(_E); hand.getWorldPosition(_H);
  const a = _S.distanceTo(_E), b = _E.distanceTo(_H), d = clamp(_S.distanceTo(T), .05, a + b - .002);
  _d.subVectors(T, _S).normalize(); _p.copy(pole).addScaledVector(_d, -pole.dot(_d)).normalize();
  const x = (a * a - b * b + d * d) / (2 * d), h = Math.sqrt(Math.max(0, a * a - x * x));
  _E.copy(_S).addScaledVector(_d, x).addScaledVector(_p, h);
  pointBone(upper, lower, _H.subVectors(_E, _S).normalize().clone()); pointBone(lower, hand, _H.subVectors(T, _E).normalize().clone());
}
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export function poseSoldier(c, dt) {
  const m = c.mesh, u = m.userData, B = u.B;
  const fwd = new V3(-Math.sin(c.yaw), 0, -Math.cos(c.yaw)), right = new V3(Math.cos(c.yaw), 0, -Math.sin(c.yaw)), up = new V3(0, 1, 0);
  if (!c.alive) { // ---- death: knees buckle, body slumps, arms go loose, then topple in the direction of the hit ----
    u.deadT += dt; const t = u.deadT;
    u.bones.forEach((b, i) => b.quaternion.copy(u.snap[i]));
    const K = u.hitK || 1, d = u.hitDir; // headshot: the body drops at once; heavy rounds knock it down faster and shove it back along the shot
    const pace = u.hitPart === 'head' ? 1.7 : 1 + Math.max(0, K - 1) * .45, tt = t * pace, k1 = smooth(0, .28, tt), k2 = smooth(.18, .75, tt);
    for (const s of ['Left', 'Right']) { rotateBoneWorld(B[s + 'UpLeg'], right, .8 * k1); rotateBoneWorld(B[s + 'Leg'], right, -1.3 * k1); }
    rotateBoneWorld(B.Spine, right, -.35 * k1); rotateBoneWorld(B.Spine2, right, -.25 * k1); rotateBoneWorld(B.Head, right, (u.hitPart === 'head' ? -.75 : -.4) * k1);
    rotateBoneWorld(B.RightArm, fwd, -.9 * k2); rotateBoneWorld(B.LeftArm, fwd, .9 * k2);
    const land = tt > .75 ? Math.exp(-(tt - .75) * 8) * Math.sin((tt - .75) * 28) * .07 : 0, fall = 1.48 * k2 - land; // a small bounce as the body hits the ground
    const push = Math.max(.08, K - .8) * .4 * (1 - Math.pow(1 - Math.min(1, t / .5), 3));
    m.rotation.set(u.death === 'back' ? fall : u.death === 'fwd' ? -fall : 0, c.yaw, u.death === 'left' ? fall : u.death === 'right' ? -fall : 0);
    m.position.set(c.pos.x + d.x * push, c.pos.y - .3 * k1 * (1 - k2) + .12 * k2, c.pos.z + d.z * push);
    if (t > .7 && !u.pooled) { u.pooled = true; const f = u.death === 'back' ? fwd.clone().negate() : u.death === 'fwd' ? fwd : u.death === 'left' ? right.clone().negate() : right; // blood pooling under the chest
      splat(new V3(m.position.x + f.x * .75, .01, m.position.z + f.z * .75), up, rnd(.9, 1.3), { grow: true, keep: 2.2 }); }
    u.gun.visible = t < .5; u.muzzle.visible = false; u.flashT = 0; // the rifle drops out of their hands; no flash left hanging in the air
    if (t > 2.8) { m.visible = false; u.gun.visible = false; }
    return;
  }
  // ---- alive: legs keep the walk/run animation; arms hold the rifle (low ready → aimed), torso follows aim pitch ----
  const aiming = (c.target && c.target.alive && match.state === 'live') || c.aimHold; // aimHold: the player in third person
  u.aimP += ((aiming ? c.pitch : -.55) - u.aimP) * Math.min(1, dt * 10);
  u.kick = Math.max(0, u.kick - dt * 12); u.hitT = Math.max(0, u.hitT - dt); u.reactT = Math.max(0, u.reactT - dt);
  const p = u.aimP + u.kick * .1, flinch = u.reactT > 0 ? 0 : u.hitT / .18 * .3;
  m.updateMatrixWorld(true);
  const sk = c.slideK || 0, air = c.onGround === false ? 1 : 0;
  if (sk > .01) { // slide: lead leg out straight, trail leg tucked, torso leaning back
    rotateBoneWorld(B.LeftUpLeg, right, 1.25 * sk); rotateBoneWorld(B.RightUpLeg, right, .7 * sk); rotateBoneWorld(B.RightLeg, right, -1.3 * sk);
    rotateBoneWorld(B.Spine, right, .45 * sk); rotateBoneWorld(B.Head, right, -.35 * sk);
  } else if (air) { for (const sd of ['Left', 'Right']) { rotateBoneWorld(B[sd + 'UpLeg'], right, .45); rotateBoneWorld(B[sd + 'Leg'], right, -.7); } } // tuck in the air
  if (u.legYaw && sk < .5) { rotateBoneWorld(B.Hips, up, -u.legYaw); rotateBoneWorld(B.Spine, up, u.legYaw * .7); rotateBoneWorld(B.Spine1, up, u.legYaw * .3); } // legs follow the movement, chest stays on the aim
  if (u.reactT > 0) { // hit: a fast jolt away from the shot (head snaps back, a leg hit buckles the knee, a side hit twists the chest), then recovery
    const s = 1 - u.reactT / .42, env = s < .14 ? s / .14 : Math.pow(1 - (s - .14) / .86, 2), k = u.hitK * env, d = u.hitDir;
    const hx = new V3().crossVectors(up, d).normalize(); // bending about this tips the body along the shot (rotateBoneWorld reuses _ax)
    if (u.hitPart === 'head') { rotateBoneWorld(B.Neck, hx, .35 * k); rotateBoneWorld(B.Head, hx, .65 * k); }
    if (u.hitPart === 'limb') { const sd = u.hitLeg; rotateBoneWorld(B[sd + 'UpLeg'], right, .3 * k); rotateBoneWorld(B[sd + 'Leg'], right, -.6 * k); m.position.y -= .07 * k; }
    rotateBoneWorld(B.Spine1, hx, .3 * k); rotateBoneWorld(B.Spine2, hx, .18 * k); rotateBoneWorld(B.Spine, up, d.dot(right) * .45 * k);
    m.position.addScaledVector(d, .1 * k); m.position.y -= .03 * k; m.updateMatrixWorld(true);
  }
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
  if (u.muzzle.visible) { u.muzzle.position.copy(u.gun.position).addScaledVector(aim, u.gun.userData.len - .08); u.muzzle.quaternion.copy(u.gun.quaternion); popFlash(u.muzzle, u.flashK, u.flashQ); }
  // support hand on the handguard, elbow down and out
  reach(B.LeftArm, B.LeftForeArm, B.LeftHand, new V3().copy(u.gun.position).addScaledVector(aim, u.gun.userData.len * .42).addScaledVector(up, -.035), new V3().addScaledVector(up, -1).addScaledVector(right, -.7));
}
export function hitReact(t, dir, part, k) { // where and how hard a soldier was hit drives the flinch, and the fall if it killed them
  const u = t.mesh?.userData; if (!u) return;
  u.hitDir.set(dir.x, 0, dir.z).normalize(); u.hitPart = part; u.hitK = clamp(k, .5, 2.2); u.hitLeg = Math.random() < .5 ? 'Left' : 'Right'; u.reactT = .42;
  if (!t.alive && u.deadT < .05) { const rel = Math.atan2(u.hitDir.x, u.hitDir.z) - t.yaw, a = Math.atan2(Math.sin(rel), Math.cos(rel)); // fall away from the shot
    u.death = Math.abs(a) < Math.PI / 4 ? 'back' : Math.abs(a) > Math.PI * .75 ? 'fwd' : a > 0 ? 'right' : 'left'; }
}
const paintCache = {}, sm = (a, b, x) => clamp((x - a) / (b - a), 0, 1);
const ARMOR = [[74, 80, 64], [138, 118, 88]]; // ranger green / coyote: solid hard-armour colours per team
function soldierPaint(m, team) { // bake once per team: pale armour plates -> solid armour colour (scuffs kept), fabric -> fine camo, red stripes -> team IFF
  if (!paintCache[team]) {
    const img = m.map.image, W = img.width, H = img.height, c = document.createElement('canvas'); c.width = W; c.height = H;
    const g = c.getContext('2d'); g.drawImage(img, 0, 0); const d = g.getImageData(0, 0, W, H), px = d.data;
    const cp = CAMO[team].image.getContext('2d').getImageData(0, 0, 512, 512).data, iff = team ? [232, 116, 42] : [59, 130, 246], sc = 512 / W * 9, arm = ARMOR[team];
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4, r = px[i] / 255, gg = px[i + 1] / 255, b = px[i + 2] / 255, l = .299 * r + .587 * gg + .114 * b;
      const plate = sm(.55, .7, l) * sm(.06, .16, r - b), red = sm(.2, .35, r - Math.max(gg, b)), k = ((((y * sc) | 0) % 512) * 512 + (((x * sc) | 0) % 512)) * 4;
      for (let ch = 0; ch < 3; ch++) {
        const cloth = cp[k + ch] * (.55 + .6 * l), hard = arm[ch] * (.55 + .7 * l);
        px[i + ch] = (cloth * (1 - plate) + hard * plate) * (1 - red) + iff[ch] * .85 * red;
      }
    }
    g.putImageData(d, 0, 0); const t = new THREE.CanvasTexture(c); t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = ANISO; paintCache[team] = t;
  }
  m.map = paintCache[team]; m.color.set(0xffffff); m.roughness = .9;
}
// ---------- kit: helmet, plate carrier, pouches — built in world space at the bind pose, merged per material, attached to bones ----------
const kitMats = {}, FACE = new THREE.MeshStandardMaterial({ color: 0x17181a, roughness: .75 }); // matte balaclava instead of the glossy sci-fi visor
function kitMat(team) {
  if (!kitMats[team]) { const cover = CAMO[team].clone(); cover.repeat.set(4, 1.1); cover.needsUpdate = true;
    kitMats[team] = { kit: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .82, bumpMap: STIPPLE, bumpScale: .6 }), cover: new THREE.MeshStandardMaterial({ map: cover, roughness: .92, bumpMap: STIPPLE, bumpScale: .5 }),
      nylon: new THREE.MeshStandardMaterial({ color: new THREE.Color().setRGB(...ARMOR[team].map(v => v / 255 * .8), THREE.SRGBColorSpace), roughness: .88, bumpMap: STIPPLE, bumpScale: .7 }),
      hard: new THREE.MeshStandardMaterial({ color: 0x232426, roughness: .55, metalness: .3 }),
      iff: new THREE.MeshStandardMaterial({ color: team ? 0xe8742a : 0x3b82f6, emissive: team ? 0x5a2200 : 0x0c2a66, roughness: .6 }) }; }
  return kitMats[team];
}
const RB = (w, h, d, r = .3) => new RoundedBoxGeometry(w, h, d, 2, Math.min(w, h, d) * r);
function attachKit(g, team, B) {
  const M = kitMat(team), parts = new Map(); g.updateMatrixWorld(true);
  const add = (bone, mat, geo, x, y, z, rx = 0, ry = 0, rz = 0) => { geo.rotateX(rx).rotateY(ry).rotateZ(rz).translate(x, y, z);
    if (mat !== M.cover) { const c = mat === M.iff ? mat.color.clone().multiplyScalar(1.6) : mat.color; geo = geo.index ? geo.toNonIndexed() : geo; const n = geo.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) c.toArray(a, i * 3); geo.setAttribute('color', new THREE.BufferAttribute(a, 3)); mat = M.kit; } // colour baked per part: one draw per bone
    const k = bone.uuid + mat.uuid;
    if (!parts.has(k)) parts.set(k, [bone, mat, []]); parts.get(k)[2].push(geo.index ? geo.toNonIndexed() : geo); };
  const hp = B.Head.getWorldPosition(new V3()), hx = hp.x, hy = hp.y + .13, hz = hp.z + .035; // helmet centre (model faces -z, right is +x)
  { const sg = new THREE.SphereGeometry(.158, 36, 14, 0, Math.PI * 2, 0, Math.PI * .55); sg.scale(1, .86, 1.1); add(B.Head, M.cover, sg, hx, hy, hz, .38); } // tilted back: rim above the eyes, low over the neck
  add(B.Head, M.hard, RB(.06, .04, .03), hx, hy + .045, hz - .16, -.5);                       // NVG mount shroud
  for (const sx of [-1, 1]) add(B.Head, M.hard, RB(.014, .026, .12), hx + sx * .155, hy - .01, hz + .015, .38); // side rails
  add(B.Head, M.nylon, RB(.085, .05, .035), hx, hy - .02, hz + .165, .5);                        // counterweight pouch
  add(B.Head, M.iff, new THREE.BoxGeometry(.05, .006, .05), hx, hy + .132, hz + .05, .3);   // IFF patch on top
  for (const sx of [-1, 1]) add(B.Head, M.nylon, RB(.016, .1, .02), hx + sx * .12, hy - .12, hz - .03, -.3); // chin straps
  const cp = B.Spine2.getWorldPosition(new V3()), cy = cp.y - .02, fz = cp.z - .245, bz = cp.z + .19;   // plate carrier
  add(B.Spine2, M.nylon, RB(.32, .34, .055), cp.x, cy, fz, .08); add(B.Spine2, M.nylon, RB(.34, .38, .06), cp.x, cy, bz, -.06);
  for (const sx of [-1, 1]) add(B.Spine2, M.nylon, RB(.055, .24, .36), cp.x + sx * .19, cy - .05, cp.z);  // cummerbund
  for (const sx of [-1, 1]) add(B.Spine2, M.nylon, RB(.06, .03, .4), cp.x + sx * .1, cy + .2, cp.z - .005); // shoulder straps
  for (let k = 0; k < 3; k++) { const x = cp.x + (k - 1) * .095; add(B.Spine2, M.nylon, RB(.085, .12, .055), x, cy - .1, fz - .05, .08); add(B.Spine2, M.hard, RB(.07, .02, .03), x, cy - .03, fz - .06); } // mag pouches + mag tops
  add(B.Spine2, M.nylon, RB(.13, .08, .04), cp.x + .02, cy + .08, fz - .045, .08);                  // admin pouch
  add(B.Spine2, M.hard, RB(.06, .13, .04), cp.x - .2, cy - .02, cp.z + .1); add(B.Spine2, M.hard, new THREE.CylinderGeometry(.005, .005, .18, 6), cp.x - .21, cy + .13, cp.z + .1); // radio + antenna
  add(B.Spine2, M.nylon, RB(.2, .26, .045), cp.x, cy, bz + .045, -.06);  // slim hydration / assault panel                                // assault pack
  add(B.Spine2, M.iff, new THREE.BoxGeometry(.07, .045, .004), cp.x, cy + .08, bz + .07);           // IFF patch on the back
  for (const [bone, mat, geos] of parts.values()) { const m = new THREE.Mesh(mergeGeometries(geos), mat); m.castShadow = true; g.add(m); bone.attach(m); }
}
function iffPatches(g, team, B) { // team IFF on the operator model: a band round each upper arm and a marker on top of the helmet (glowing faintly, readable from any side)
  const m = kitMat(team).iff, w = o => o.getWorldPosition(new V3()); g.updateMatrixWorld(true);
  const hang = (bone, geo, at, dir) => { const p = new THREE.Mesh(geo, m); p.position.copy(at); if (dir) p.quaternion.setFromUnitVectors(new V3(0, 1, 0), dir); p.updateMatrixWorld(); bone.attach(p); };
  for (const s of ['Left', 'Right']) { const a = w(B[s + 'Arm']), e = w(B[s + 'ForeArm']); hang(B[s + 'Arm'], new THREE.CylinderGeometry(.092, .092, .06, 16, 1, true), a.clone().lerp(e, .38), e.clone().sub(a).normalize()); }
  const top = g.getObjectByName('mixamorigHeadTop_End'), h = w(B.Head); hang(B.Head, new THREE.BoxGeometry(.07, .02, .05), (top ? w(top) : h.clone().add(new V3(0, .2, 0))).add(new V3(0, .05, .02)));
}
export function makeSoldier(team) {
  const g = SkeletonUtils.clone(soldierGLTF.scene), mats = [];
  g.traverse(o => { if (!o.isMesh) return; o.castShadow = true; o.receiveShadow = true; if (o.isSkinnedMesh) { g.updateMatrixWorld(true); const ws = o.getWorldScale(new V3()).x; o.boundingSphere = new THREE.Sphere(o.worldToLocal(new V3(0, .95, 0)), 1.25 / ws); } // explicit bounds (whole body, any pose) in the mesh's own scale: off-screen soldiers are skipped
    if (o.material.name === 'Operator') { o.material = o.material.clone(); o.material.color.set(team ? 0xf2d3a6 : 0xb4c6b6); mats.push(o.material); return; } // team tint (warm sand / cool green) + IFF bands say which side
    if (o.material.name === 'Vanguard_VisorMat') { o.material = FACE; return; } o.material = o.material.clone(); soldierPaint(o.material, team); mats.push(o.material); });
  const bone = n => g.getObjectByName('mixamorig' + n) || g.getObjectByName('mixamorig:' + n);
  const B = Object.fromEntries(['Hips', 'Spine', 'Spine1', 'Spine2', 'Neck', 'Head', 'RightArm', 'RightForeArm', 'RightHand', 'LeftArm', 'LeftForeArm', 'LeftHand',
    'RightUpLeg', 'RightLeg', 'LeftUpLeg', 'LeftLeg'].map(n => [n, bone(n)]));
  if (g.getObjectByName('Operator')) iffPatches(g, team, B); else attachKit(g, team, B); // the operator model wears its own gear
  const bones = []; g.traverse(o => { if (o.isBone) bones.push(o); });
  const mixer = new THREE.AnimationMixer(g), act = {};
  for (const n of ['Idle', 'Walk', 'Run']) { act[n] = mixer.clipAction(soldierGLTF.animations.find(a => a.name === n)); act[n].play(); act[n].setEffectiveWeight(n === 'Idle' ? 1 : 0); }
  const gun = botRifle(), muzzle = makeFlash(.55); scene.add(gun, muzzle);
  g.rotation.order = 'YXZ';
  g.userData = { mixer, act, mats, B, bones, gun, muzzle, flashT: 0, flashK: 1, flashQ: false, kick: 0, hitT: 0, aimP: -.5, deadT: 0, death: 'back', snap: null,
    reactT: 0, hitDir: new V3(0, 0, 1), hitK: 1, hitPart: 'body', hitLeg: 'Left', pooled: false };
  scene.add(g); return g;
}
