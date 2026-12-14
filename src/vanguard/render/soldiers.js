// Soldier models: the operator model with team tint + IFF, bot rifles, procedural aiming / recoil / death poses.
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as THREE from 'three';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { match } from '../core/state.js';
import { V3, clamp, rnd } from '../core/util.js';
import { scene, soldierClips, soldierGLTF, std } from './scene.js';
import { makeFlash, popFlash } from './viewmodel.js';
import { splat } from './fx.js';
import { makeWeapon } from './weapon-models.js';
import { hasReal, wearReal } from './gun-models.js';
import { physWorld } from '../world/props.js';
import { buildRagdoll, dropRagdoll } from '../world/ragdoll.js';
import { torch } from '../world/maps.js';
import { player } from '../game/characters.js';
import { NET } from '../net/net.js';
import { foe } from '../config/modes.js';
const LAMP = new THREE.SpriteMaterial({ color: 0xfff1d6, map: (() => { const c = document.createElement('canvas'); c.width = c.height = 32; const x = c.getContext('2d'), g = x.createRadialGradient(16, 16, 0, 16, 16, 16); g.addColorStop(0, '#fff'); g.addColorStop(.25, 'rgba(255,255,255,.6)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 32, 32); return new THREE.CanvasTexture(c); })(), blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
const GLINT = Object.assign(LAMP.clone(), { color: new THREE.Color(0xfff8e0), sizeAttenuation: false }); // an enemy scope aimed at you: a screen-sized flash so a far sniper still shows

// third-person rifle: the viewmodel rifle merged into one mesh with just 3 plain materials (tan furniture, dark parts, bare metal):
// at bot distance the finishes are invisible, and 3 draws per gun instead of ~12 matters with 12 soldiers × several render passes
const BOTMAT = { tan: std(0x8a7556, { roughness: .75 }), dark: std(0x1f2022, { metalness: .4, roughness: .55 }), metal: std(0x5a5b5d, { metalness: .8, roughness: .35 }) }, _hsl = {};
const simpleMat = mt => { if (mt.transparent) return null; mt.color.getHSL(_hsl); return _hsl.s > .2 && _hsl.h > .04 && _hsl.h < .16 ? BOTMAT.tan : _hsl.l > .2 ? BOTMAT.metal : BOTMAT.dark; };
const botGunCache = {};
export function botRifle(wid = 'ar', att = {}) { // att: the attachments to fit (the real model only: the merged code-built stand-in is cached plain)
  if (hasReal(wid)) { const w = makeWeapon(wid, att), g = new THREE.Group(); if (wearReal(w, wid)) { for (const o of [...w.children]) if (!o.userData.att && !o.userData.real) o.removeFromParent(); // the real model, no hands / stand-ins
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
  if (u.rag && (c.alive || u.deadT < u.ragAt)) endRag(u); // up again (respawn), or the killcam rewound the fall
  const fwd = new V3(-Math.sin(c.yaw), 0, -Math.cos(c.yaw)), right = new V3(Math.cos(c.yaw), 0, -Math.sin(c.yaw)), up = new V3(0, 1, 0);
  if (!c.alive) { // ---- death: knees buckle, body slumps, arms go loose, then topple in the direction of the hit ----
    if (!u.snap) { m.visible = false; u.gun.visible = false; return; } // dead without a recorded fall (online, before the host's first word): not drawn
    u.deadT += dt; const t = u.deadT;
    u.bones.forEach((b, i) => b.quaternion.copy(u.snap[i]));
    if (u.rag || (t >= .03 && t < 2.8 && physWorld() && startRag(c, u))) { ragPose(c, u, t); return; } // Jolt in: a real ragdoll; until then, the scripted fall below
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
    u.gun.visible = t < .5; u.muzzle.visible = false; u.flashT = 0; if (u.lamp) u.lamp.visible = false; if (u.glint) u.glint.visible = false; // the rifle drops out of their hands; no flash left hanging in the air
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
  u.ready = (u.ready ?? 1) + ((aiming ? 0 : 1) - (u.ready ?? 1)) * Math.min(1, dt * 10); const ready = u.ready, tp = p + (.1 - p) * ready; // aiming: the chest follows the aim; at low ready it stands a little taller and only the rifle dips (bending with it read as a hunch)
  rotateBoneWorld(B.Spine1, right, tp * .35 + flinch); rotateBoneWorld(B.Spine2, right, tp * .35); rotateBoneWorld(B.Neck, right, .18 * ready); // (head up)
  const aim = new V3(-Math.sin(c.yaw) * Math.cos(u.aimP), Math.sin(u.aimP), -Math.cos(c.yaw) * Math.cos(u.aimP));
  const mix = (a, b, cc) => new V3().addScaledVector(aim, a).addScaledVector(up, b).addScaledVector(right, cc).normalize();
  pointBone(B.RightArm, B.RightForeArm, mix(.25, -.75, .35)); pointBone(B.RightForeArm, B.RightHand, mix(.75, .25, -.55));
  pointBone(B.LeftArm, B.LeftForeArm, mix(.6, -.5, -.3)); pointBone(B.LeftForeArm, B.LeftHand, mix(.9, .15, .35));
  // rifle: grip in the right hand, barrel along the aim, pulled back on each shot
  B.RightHand.getWorldPosition(_va);
  u.gun.visible = true; u.gun.quaternion.setFromUnitVectors(new V3(0, 0, -1), aim);
  u.gun.position.copy(_va).addScaledVector(aim, .02 - u.kick * .05).addScaledVector(up, .06);
  u.flashT -= dt; u.muzzle.visible = u.flashT > 0;
  if (torch && c.name && !c.isPlayer) { u.lamp ??= scene.add(new THREE.Sprite(LAMP)).children.at(-1); u.lamp.visible = true; u.lamp.scale.setScalar(.6); u.lamp.position.copy(u.gun.position).addScaledVector(aim, u.gun.userData.len); } // Night: their flashlights glow too (they see yours); c.name: only real soldiers, not the menu operator or the podium poses
  const gl = c.name && !c.isPlayer && (c.wid === 'dmr' || c.wid === 'sr') && (NET.client ? foe(c, player) && player.alive && _ax.copy(aim).setY(0).normalize().dot(_vb.subVectors(player.pos, c.pos).setY(0).normalize()) > .995 : c.target?.isPlayer) && Math.sin(match.time * 5) > -.2; // scope glint: a bot sniper on you flashes, blinking so it reads as a lens, not a lamp · on a friend's game (no bot AI there) the scope pointing at you within ~6°
  if (gl || u.glint) { u.glint ??= scene.add(new THREE.Sprite(GLINT)).children.at(-1); u.glint.visible = !!gl; u.glint.scale.setScalar(.055); u.glint.position.copy(u.gun.position).addScaledVector(aim, u.gun.userData.len * .45).addScaledVector(up, .07); }
  if (u.muzzle.visible) { u.muzzle.position.copy(u.gun.position).addScaledVector(aim, u.gun.userData.len - .08); u.muzzle.quaternion.copy(u.gun.quaternion); popFlash(u.muzzle, u.flashK, u.flashQ); }
  // support hand on the handguard, elbow down and out
  reach(B.LeftArm, B.LeftForeArm, B.LeftHand, new V3().copy(u.gun.position).addScaledVector(aim, u.gun.userData.len * .42).addScaledVector(up, -.035), new V3().addScaledVector(up, -1).addScaledVector(right, -.7));
}
// ---------- ragdoll deaths (Jolt, world/ragdoll.js): the body built from the pose at the moment of death, pushed along the killing shot,
// the skeleton's bones following the bodies until the corpse fades ----------
const DRIVE = [['Hips', 'pelvis'], ['Spine1', 'chest'], ['Head', 'head'], ['LeftArm', 'armL'], ['LeftForeArm', 'foreL'], ['RightArm', 'armR'], ['RightForeArm', 'foreR'],
  ['LeftUpLeg', 'thighL'], ['LeftLeg', 'shinL'], ['RightUpLeg', 'thighR'], ['RightLeg', 'shinR']]; // parents before children
const _rp = [], _rq = [], _bq = new THREE.Quaternion(), _wq = new THREE.Quaternion(), _wp = new V3();
function startRag(c, u) {
  const w = physWorld(), B = u.B, m = c.mesh; m.position.copy(c.pos); m.rotation.set(0, c.yaw, 0); m.updateMatrixWorld(true);
  const at = b => b.getWorldPosition(new V3()).toArray(), P = { hips: at(B.Hips), spine: at(B.Spine1), neck: at(B.Neck), head: at(B.Head) };
  P.top = B.HeadTop_End ? at(B.HeadTop_End) : [P.head[0], P.head[1] + .2, P.head[2]];
  for (const [s, S] of [['L', 'Left'], ['R', 'Right']]) Object.assign(P, { ['arm' + s]: at(B[S + 'Arm']), ['fore' + s]: at(B[S + 'ForeArm']), ['hand' + s]: at(B[S + 'Hand']),
    ['up' + s]: at(B[S + 'UpLeg']), ['leg' + s]: at(B[S + 'Leg']), ['foot' + s]: at(B[S + 'Foot']) });
  const rag = buildRagdoll(w, P, [Math.cos(c.yaw), 0, -Math.sin(c.yaw)]);
  rag.drive = DRIVE.map(([bn, pn]) => { const bone = B[bn], body = rag.parts[pn]; w.read(body, _rp, _rq); const inv = new THREE.Quaternion().fromArray(_rq).invert();
    return { bone, body, offQ: inv.clone().multiply(bone.getWorldQuaternion(new THREE.Quaternion())), offP: bone.getWorldPosition(new V3()).sub(new V3().fromArray(_rp)).applyQuaternion(inv) }; });
  const K = u.hitK || 1, d = u.hitDir, head = u.hitPart === 'head', part = head ? 'head' : u.hitPart === 'limb' ? (Math.random() < .5 ? 'thighL' : 'thighR') : 'chest';
  const f = (head ? 16 : u.hitPart === 'limb' ? 22 : 38) * K, hit = P[head ? 'head' : part === 'chest' ? 'neck' : 'up' + part.slice(-1)]; // a little high on the chest: the shoulders go first
  w.push(rag.parts[part], [d.x * f, f * .12, d.z * f], hit);
  if (u.hitPart === 'blast') { const c = (K - 1) / 1.2, s = 1.8 + 1.4 * c, v = [d.x * s, 1 + 1.2 * c, d.z * s]; for (const b of Object.values(rag.parts)) w.nudge(b, v); } // a blast throws the whole body (up to ~3 m/s out, 2 up: a couple of metres, not a movie launch)
  if (c.vel) { const v = [c.vel.x, Math.min(0, c.vel.y ?? 0), c.vel.z]; for (const b of Object.values(rag.parts)) w.nudge(b, v); } // a runner keeps going as they fall
  u.rag = rag; u.ragAt = u.deadT; return rag;
}
function ragPose(c, u, t) {
  const w = physWorld(), m = c.mesh, rag = u.rag; w.read(rag.parts.pelvis, _rp, _rq);
  m.position.set(_rp[0], c.pos.y, _rp[2]); m.rotation.set(0, c.yaw, 0); m.updateMatrixWorld(true); // the model follows the pelvis (its culling bounds stay round the body)
  for (const { bone, body, offQ, offP } of rag.drive) {
    w.read(body, _rp, _rq); _bq.fromArray(_rq); _wq.copy(_bq).multiply(offQ); _wp.copy(offP).applyQuaternion(_bq).add(_va.fromArray(_rp));
    bone.quaternion.copy(bone.parent.getWorldQuaternion(_qa).invert().multiply(_wq)); if (bone === u.B.Hips) bone.position.copy(bone.parent.worldToLocal(_wp));
    bone.updateMatrixWorld(true);
  }
  if (t > .7 && !u.pooled) { u.pooled = true; w.read(rag.parts.chest, _rp, _rq); splat(new V3(_rp[0], .01, _rp[2]), new V3(0, 1, 0), rnd(.9, 1.3), { grow: true, keep: 2.2 }); } // blood pooling under the chest
  u.gun.visible = t < .5; u.muzzle.visible = false; u.flashT = 0;
  if (t > 2.8) { m.visible = false; u.gun.visible = false; endRag(u); }
}
function endRag(u) { const w = physWorld(); if (w) dropRagdoll(w, u.rag); u.rag = null; }
let clips = null; // the soldier's clips, shared by every soldier
function soldierClipSet() {
  if (clips) return clips;
  clips = Object.fromEntries(['Idle', 'Walk', 'Run'].map(n => [n, soldierClips.find(a => a.name === n)]));
  for (const n of ['Walk', 'Run']) clips[n + 'B'] = clips[n].clone(); // walking backwards: the same cycle played in reverse
  return clips;
}
export function hitReact(t, dir, part, k) { // where and how hard a soldier was hit drives the flinch, and the fall if it killed them
  const u = t.mesh?.userData; if (!u) return;
  u.hitDir.set(dir.x, 0, dir.z).normalize(); u.hitPart = part; u.hitK = clamp(k, .5, 2.2); u.hitLeg = Math.random() < .5 ? 'Left' : 'Right'; u.reactT = .42;
}
const IFF = [0, 1].map(team => new THREE.MeshStandardMaterial({ color: team ? 0xe8742a : 0x3b82f6, emissive: team ? 0x5a2200 : 0x0c2a66, roughness: .6 })); // team colour patches
function iffPatches(g, team, B, band = .07) { // team IFF on the operator model: a band round each upper arm and a marker on top of the helmet (glowing faintly, readable from any side)
  const m = IFF[team], w = o => o.getWorldPosition(new V3()); g.updateMatrixWorld(true);
  const hang = (bone, geo, at, dir) => { const p = new THREE.Mesh(geo, m); p.position.copy(at); if (dir) p.quaternion.setFromUnitVectors(new V3(0, 1, 0), dir); p.updateMatrixWorld(); bone.attach(p); };
  for (const s of ['Left', 'Right']) { const a = w(B[s + 'Arm']), e = w(B[s + 'ForeArm']); hang(B[s + 'Arm'], new THREE.CylinderGeometry(band, band, .06, 16, 1, true), a.clone().lerp(e, .38), e.clone().sub(a).normalize()); }
  const top = g.getObjectByName('mixamorigHeadTop_End'), h = w(B.Head); hang(B.Head, new THREE.BoxGeometry(.07, .02, .05), (top ? w(top) : h.clone().add(new V3(0, .2, 0))).add(new V3(0, .05, .02)));
}
export function retint(g, team) { // Infected: a soldier changes sides
  for (const m of g.userData.mats) m.color.set(team ? 0xf2d3a6 : 0xb4c6b6); g.traverse(o => { if (o.material === IFF[1 - team]) o.material = IFF[team]; }); g.userData.team = team;
}
export function makeSoldier(team) {
  const C = soldierClipSet(), g = SkeletonUtils.clone(soldierGLTF.scene), mats = [];
  g.traverse(o => { if (!o.isMesh) return; o.castShadow = true; o.receiveShadow = true; if (o.isSkinnedMesh) { g.updateMatrixWorld(true); const ws = o.getWorldScale(new V3()).x; o.boundingSphere = new THREE.Sphere(o.worldToLocal(new V3(0, .95, 0)), 1.25 / ws); } // explicit bounds (whole body, any pose) in the mesh's own scale: off-screen soldiers are skipped
    o.material = o.material.clone(); o.material.color.set(team ? 0xf2d3a6 : 0xb4c6b6); mats.push(o.material); }); // team tint (warm sand / cool green) + IFF bands say which side
  const bone = n => g.getObjectByName('mixamorig' + n) || g.getObjectByName('mixamorig:' + n);
  const B = Object.fromEntries(['Hips', 'Spine', 'Spine1', 'Spine2', 'Neck', 'Head', 'RightArm', 'RightForeArm', 'RightHand', 'LeftArm', 'LeftForeArm', 'LeftHand',
    'RightUpLeg', 'RightLeg', 'LeftUpLeg', 'LeftLeg', 'RightFoot', 'LeftFoot', 'HeadTop_End'].map(n => [n, bone(n)]));
  iffPatches(g, team, B);
  const bones = []; g.traverse(o => { if (o.isBone) bones.push(o); });
  const mixer = new THREE.AnimationMixer(g), act = {};
  for (const n of ['Idle', 'Walk', 'Run', 'WalkB', 'RunB']) { act[n] = mixer.clipAction(C[n]); act[n].play(); act[n].setEffectiveWeight(n === 'Idle' ? 1 : 0); } // (the B clips: their own actions so backwards can cross-fade with forwards)
  const gun = botRifle(), muzzle = makeFlash(.55); scene.add(gun, muzzle);
  g.rotation.order = 'YXZ';
  g.userData = { team, mixer, act, mats, B, bones, gun, muzzle, flashT: 0, flashK: 1, flashQ: false, kick: 0, hitT: 0, aimP: -.5, deadT: 0, death: 'back', snap: null,
    reactT: 0, hitDir: new V3(0, 0, 1), hitK: 1, hitPart: 'body', hitLeg: 'Left', pooled: false };
  scene.add(g); return g;
}
