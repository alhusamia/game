// Frag grenades (key 4 by default): pull the pin, overarm throw, the grenade bounces off walls and floors, the fuse runs from the throw (hold the key to cook it: the fuse runs in your hand, and goes off there after 3 s),
// then a blast that hurts everyone in sight of it (harder the closer), with fire, smoke and a scorch.
// Smoke grenade (key 5 by default, one per life): same throw, pops after a short fuse into a cloud that eyes can't see through (collision.js seen).
import * as THREE from 'three';
import { SND } from '../audio/sound.js';
import { GRENADE, SMOKE } from '../config/tuning.js';
import { S } from '../core/settings.js';
import { $, V3, clamp, rnd } from '../core/util.js';
import { match, view } from '../core/state.js';
import { chars, chest, eye, player } from './characters.js';
import { W, has } from './loadout.js';
import { k } from '../input/input.js';
import { damage } from './match.js';
import { explosion, puff, smokeCloud } from '../render/fx.js';
import { camera, scene } from '../render/scene.js';
import { makeGrenade } from '../render/viewmodel.js';
import { boxes } from '../world/builder.js';
import { fromAngles, los, smokes, worldHit } from '../world/collision.js';
import { NET, netNade } from '../net/sync.js';
import { FFA, foe } from '../config/modes.js';
import { banner } from './killstreaks.js';
import { nadeBody, nadeGone, nadeRead } from '../world/props.js';

export const nades = [];
const nv = new V3();
const R = .06; // collision radius of the grenade body
const STOCK = { frag: 'gren', semtex: 'gren', tknife: 'gren', molotov: 'gren', claymore: 'gren', smoke: 'smoke', stun: 'smoke', decoy: 'smoke', gas: 'smoke' }; const FUSE = { claymore: 90, tknife: 5, molotov: 5, semtex: 2.5, smoke: SMOKE.fuse, stun: SMOKE.fuse, gas: SMOKE.fuse, decoy: SMOKE.fuse }; // W field holding each kind's count
let FGEO, FMAT;
export function dropFlare() { // Tactical Insertion: a red flare at your feet marks your next spawn (a new one replaces the old)
  const P = player; if (W.smoke <= 0 || !P.onGround || NET.client) return; W.smoke--; P.tacIns?.mesh.removeFromParent();
  const mesh = new THREE.Mesh(FGEO ??= new THREE.CylinderGeometry(.03, .03, .22, 8).translate(0, .11, 0), FMAT ??= new THREE.MeshStandardMaterial({ color: 0xff3020, emissive: 0xff2010, emissiveIntensity: 3 }));
  mesh.position.copy(P.pos); scene.add(mesh); P.tacIns = { pos: P.pos.clone(), mesh }; SND.grenade?.('pin', P.pos); banner('INSERTION SET');
}
export function takeNade(n) { if (n.body) nadeGone(n.body); scene.remove(n.mesh); nades.splice(nades.indexOf(n), 1); } // (picked up: gone from the ground)
export function throwBack() { // E next to an enemy frag at your feet: pick it up and throw it back on what's left of its fuse
  const P = player, feet = P.pos.clone().setY(P.pos.y + .3), n = W.grenT > 0 || !P.alive ? null : nades.find(n => n.kind === 'frag' && !n.visual && n.by !== P && n.fuse > .5 && n.pos.distanceTo(feet) < 2.2);
  if (!n) return; takeNade(n);
  const d = fromAngles(P.yaw, P.pitch), o = eye(P).addScaledVector(d, .45), vel = d.clone().multiplyScalar(GRENADE.speed).add(new V3(0, GRENADE.up, 0));
  addNade(o, vel, P, false, 'frag', n.fuse); netNade(o, vel, 'frag', P, n.fuse); SND.grenade?.('spoon'); banner('THROWN BACK');
}
export function startThrow(kind = 'frag') {
  if (W[STOCK[kind]] <= 0 || W.grenT > 0 || W.switchT > 0 || W.meleeT > 0 || !player.alive) return;
  W.grenKind = kind; W.grenT = GRENADE.time; W.grenPin = W.grenOut = false; W.cook = 0; W.reloadT = 0; W.firing = false;
}
export function addNade(o, vel, by, visual = false, kind = 'frag', fuse = FUSE[kind] ?? GRENADE.fuse) { // visual: someone else's throw shown here; its damage is decided by the thrower's game and the host
  const mesh = kind === 'tknife' ? knifeMesh() : kind === 'claymore' ? clayMesh() : makeGrenade(false, kind === 'smoke' || kind === 'gas'); mesh.position.copy(o); mesh.castShadow = true; scene.add(mesh);
  const spin = new V3(rnd(-12, 12), rnd(-6, 6), rnd(-12, 12)), body = visual || ['semtex', 'tknife', 'molotov', 'claymore'].includes(kind) ? null : nadeBody(o, vel, spin); // offline: a Jolt body (null online / before Jolt is in)
  nades.push({ pos: o.clone(), vel: vel.clone(), spin, fuse, by, mesh, quiet: 0, visual, body, kind, face: vel.clone().setY(0).normalize(), armT: 1.5 }); // (face, armT: a claymore's facing and arming time)
}
// cooking a frag: dots along where it will fly (from your throwing hand, no bounces) and a ring where it lands
const ARC = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(90 * 3), 3)), new THREE.PointsMaterial({ color: 0xffffff, size: 4, sizeAttenuation: false, transparent: true, opacity: .9, depthTest: false, fog: false })); ARC.frustumCulled = false; ARC.renderOrder = 9; ARC.visible = false;
const LAND = new THREE.Mesh(new THREE.RingGeometry(.8, 1.05, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xff5a3c, transparent: true, opacity: .9, depthTest: false, fog: false })); LAND.renderOrder = 9; LAND.visible = false; scene.add(ARC, LAND);
function arcStep(on) {
  ARC.visible = LAND.visible = on; if (!on) return; const P = player, d = fromAngles(P.yaw, P.pitch), right = new V3(Math.cos(P.yaw), 0, -Math.sin(P.yaw)), p = eye(P).addScaledVector(d, .45).addScaledVector(right, .18).add(new V3(0, .05, 0)), v = d.multiplyScalar(GRENADE.speed).add(new V3(0, GRENADE.up, 0)).add(P.vel.clone().multiplyScalar(.5)), a = ARC.geometry.attributes.position, g = NET.on ? 16 : 9.81, dt = 1 / 30; let n = 0, hit = null; // (offline the grenade flies in the physics engine: Earth gravity; online the game's own 16)
  for (; n < 90 && !hit; n++) { a.setXYZ(n, p.x, p.y, p.z); const s = v.clone().multiplyScalar(dt), l = s.length(); hit = worldHit(p, s.clone().divideScalar(l), l); p.addScaledVector(s, hit ? hit.t / l : 1); v.y -= g * dt; }
  ARC.geometry.setDrawRange(1, n - 1); a.needsUpdate = true; LAND.visible = !!hit; if (hit) { LAND.position.copy(p).addScaledVector(hit.normal, .03); LAND.quaternion.setFromUnitVectors(new V3(0, 1, 0), hit.normal); }
}
const inside = p => p.y < R || boxes.some(b => p.x > b.min.x - R && p.x < b.max.x + R && p.y > b.min.y - R && p.y < b.max.y + R && p.z > b.min.z - R && p.z < b.max.z + R);
export function grenadeStep(h) {
  if (!(W.grenT > 0 && player.alive)) ARC.visible = LAND.visible = false;
  if (W.grenT > 0 && player.alive) { // the throw: pin out at 25 %, released at the hitAt share (killed mid-throw: it never leaves the hand)
    const cooking = W.grenPin && !W.grenOut && W.grenKind === 'frag' && k('Digit4'); // holding the frag key with the pin out: the throw waits, the fuse runs
    arcStep(cooking);
    if (cooking) { const c0 = W.cook; W.cook += h; const r = GRENADE.fuse - W.cook < 1 ? 4 : 2; if (Math.floor(W.cook * r) !== Math.floor(c0 * r)) SND.cook?.(r > 2); } else W.grenT = Math.max(0, W.grenT - h); const pr = 1 - W.grenT / GRENADE.time, cooked = W.cook >= GRENADE.fuse; // (cooking: a tick twice a second, four times in the last second)
    if (!W.grenPin && pr >= .22) { W.grenPin = true; SND.grenade?.('pin'); }
    if (!W.grenOut && (pr >= GRENADE.releaseAt || cooked)) {
      W.grenOut = true; W[STOCK[W.grenKind]]--; const P = player, d = fromAngles(P.yaw, P.pitch), right = new V3(Math.cos(P.yaw), 0, -Math.sin(P.yaw)), o = eye(P).addScaledVector(d, .45).addScaledVector(right, .18).add(new V3(0, .05, 0));
      const tk = W.grenKind === 'tknife', cl = W.grenKind === 'claymore', vel = cooked ? new V3() : d.clone().multiplyScalar(tk ? 28 : cl ? 3 : GRENADE.speed).add(new V3(0, tk ? .6 : cl ? 1.5 : GRENADE.up, 0)).add(P.vel.clone().multiplyScalar(.5)); // cooked too long: it goes off in your hand
      const fuse = FUSE[W.grenKind] ?? Math.max(0, GRENADE.fuse - W.cook); if (cooked) W.grenT = 0;
      addNade(o, vel, P, false, W.grenKind, fuse); netNade(o, vel, W.grenKind, P, fuse); // online: the others see the same throw
      SND.grenade?.('spoon');
    }
  }
  for (let i = nades.length - 1; i >= 0; i--) {
    const n = nades[i]; n.fuse -= h; n.quiet -= h;
    if (W.trophy > 0 && !n.visual && !NET.on && player.alive && has('trophy') && ['frag', 'semtex', 'molotov'].includes(n.kind) && n.by !== player && foe(n.by, player) && n.pos.distanceTo(chest(player)) < 5) { // Trophy System: zaps it out of the air
      W.trophy--; explosion(n.pos, .15); SND.grenade?.('pin', n.pos); banner('TROPHY'); if (n.body) nadeGone(n.body); scene.remove(n.mesh); nades.splice(i, 1); continue; }
    if (n.body) { // Jolt moved it last tick: follow it; a sharp change of velocity is a bounce (clunk)
      nadeRead(n.body, n.pos, n.mesh.quaternion, nv); const v = nv.distanceTo(n.vel); n.vel.copy(nv); n.mesh.position.copy(n.pos);
      if (v > 1.6 && n.quiet <= 0) { SND.grenade?.('bounce', n.pos, v); n.quiet = .08; }
      if (n.fuse <= 0) { nadeGone(n.body); pop(n); nades.splice(i, 1); } continue;
    }
    if (n.stuck && n.kind === 'claymore' && !n.trig && (n.armT -= h) <= 0 && chars.some(c => c.alive && foe(c, n.by) && Math.abs(c.pos.y - n.pos.y) < 1.6 && (c.pos.x - n.pos.x) ** 2 + (c.pos.z - n.pos.z) ** 2 < 6.25 && (c.pos.x - n.pos.x) * n.face.x + (c.pos.z - n.pos.z) * n.face.z > .3)) { n.trig = true; n.fuse = .2; SND.grenade?.('pin', n.pos); } // a claymore: an enemy within 2.5 m in front of it sets it off
    if (n.stuck) { if (n.on) n.pos.copy(n.on.pos).add(n.off); n.mesh.position.copy(n.pos); if (n.fuse <= 0) { pop(n); nades.splice(i, 1); } continue; } // semtex: stays where it stuck (on a person: rides along)
    if (n.kind === 'semtex') { const c = chars.find(c => c.alive && c !== n.by && chest(c).distanceTo(n.pos) < .6); if (c) { n.stuck = true; n.on = c; n.off = n.pos.clone().sub(c.pos); SND.grenade?.('bounce', n.pos, 3); if (n.by === player) banner('STUCK!'); else if (c === player) banner('SEMTEX ON YOU', true); continue; } }
    if (n.kind === 'tknife') { const end = n.pos.clone().addScaledVector(n.vel, h), c = chars.find(c => c.alive && c !== n.by && (segDist(n.pos, end, chest(c)) < .45 || segDist(n.pos, end, eye(c)) < .3)); // a thrown knife: the first person on its path this frame
      if (c) { if (!n.visual) damage(c, 200, n.by, segDist(n.pos, end, eye(c)) < .3, 'tknife', undefined, n.vel.clone().setY(0).normalize()); scene.remove(n.mesh); nades.splice(i, 1); continue; }
      n.mesh.lookAt(end); }
    n.vel.y -= 16 * h;
    for (const ax of ['x', 'y', 'z']) { // move one axis at a time; bounce off whatever it hits (floors and walls lose most of the speed)
      const old = n.pos[ax]; n.pos[ax] += n.vel[ax] * h;
      if (inside(n.pos)) { n.pos[ax] = old; const v = Math.abs(n.vel[ax]); if (n.kind === 'molotov') { n.fuse = 0; break; } // a molotov shatters on the first thing it hits
        if (n.kind === 'claymore') { n.mesh.rotation.set(0, Math.atan2(n.face.x, n.face.z), 0); n.spin.set(0, 0, 0); } // (set down upright, facing the way it was thrown)
        if (n.kind === 'semtex' || n.kind === 'tknife' || n.kind === 'claymore') { n.stuck = true; n.vel.set(0, 0, 0); SND.grenade?.('bounce', n.pos, v); break; }
        n.vel[ax] *= ax === 'y' ? -.32 : -.42; if (ax === 'y') { n.vel.x *= .6; n.vel.z *= .6; n.spin.multiplyScalar(.6); }
        if (v > 1.6 && n.quiet <= 0) { SND.grenade?.('bounce', n.pos, v); n.quiet = .08; } }
    }
    if (Math.abs(n.vel.y) < .6 && inside(n.pos.clone().setY(n.pos.y - .03))) { const f = Math.pow(.12, h); n.vel.x *= f; n.vel.z *= f; n.spin.multiplyScalar(f); } // rolling on the ground slows it
    n.mesh.position.copy(n.pos); if (n.kind !== 'tknife') { n.mesh.rotation.x += n.spin.x * h; n.mesh.rotation.y += n.spin.y * h; n.mesh.rotation.z += n.spin.z * h; }
    if (n.fuse <= 0) { pop(n); nades.splice(i, 1); }
  }
  for (let i = decoys.length - 1; i >= 0; i--) { // decoys: bursts of fake rifle fire for 10 s; enemy bots that hear it go and look
    const d = decoys[i]; d.t += h; if (d.t >= 10) { scene.remove(d.mesh); decoys.splice(i, 1); continue; }
    if ((d.next -= h) > 0) continue; SND.farShot(d.at, 'ar'); if (d.left-- > 0) d.next = rnd(.08, .13); else { d.next = rnd(.7, 1.6); d.left = Math.floor(rnd(3, 8)); }
    for (const b of chars) if (!b.isPlayer && !b.remote && b.alive && foe(b, d.by) && !b.target && b.pos.distanceTo(d.at) < 45) { b.lastSeen = d.at.clone(); b.lastSeenT = match.time; }
  }
  for (let i = burns.length - 1; i >= 0; i--) { // molotov fires: flames for FIRE.life s; anyone inside takes 10 every quarter second (the thrower's game decides it)
    const f = burns[i]; f.t += h; if (f.t >= FIRE.life) { burns.splice(i, 1); continue; }
    const fade = Math.min(1, (FIRE.life - f.t) / 1.5); for (let j = 0; j < 7; j++) { const a = rnd(0, 6.28), r = FIRE.r * Math.sqrt(Math.random()); puff(f.at.clone().add(new V3(Math.cos(a) * r, .05, Math.sin(a) * r)), j % 3 ? 0xff6a10 : 0xffd060, { size: rnd(.5, .9) * fade, grow: .8, life: rnd(.35, .6), rise: rnd(1, 2), alpha: .95 }); }
    if (Math.random() < .15) puff(f.at.clone().setY(f.at.y + 1.2), 0x2a2a2a, { size: .8, grow: 2, life: 1.6, rise: 1.5, alpha: .35 });
    if ((f.tick -= h) <= 0 && !f.visual) { f.tick = .25; for (const c of chars) if (c.alive && Math.hypot(c.pos.x - f.at.x, c.pos.z - f.at.z) < FIRE.r && c.pos.y - f.at.y < 1.5 && c.pos.y - f.at.y > -.6) damage(c, 10, f.by, false, 'molotov', f.at.clone()); }
  }
  for (let i = gases.length - 1; i >= 0; i--) { // tear gas: enemies inside lose 6 every half second and move as if stunned (doesn't block sight)
    const g = gases[i]; g.t += h; if (g.t >= GAS.life) { scene.remove(g.mesh); gases.splice(i, 1); continue; }
    if ((g.puffT -= h) <= 0) { g.puffT = .05; const a = rnd(0, 6.3), d = Math.sqrt(Math.random()) * GAS.r * Math.min(1, g.t / 1.5); puff(g.at.clone().add(new V3(Math.cos(a) * d, rnd(.2, 1.6), Math.sin(a) * d)), 0xc4d04a, { size: 1.8, grow: 1.6, life: 2.2, rise: .15, alpha: .55 }); }
    if ((g.tick -= h) <= 0 && !g.visual && g.t > 1) { g.tick = .5; for (const c of chars) if (c.alive && c !== g.by && (FFA || c.team !== g.by?.team) && Math.hypot(c.pos.x - g.at.x, c.pos.z - g.at.z) < GAS.r && c.pos.y - g.at.y < 2) { damage(c, 6, g.by, false, 'gas', g.at.clone()); if (c === player) W.stunT = Math.max(W.stunT || 0, .8); else c.stunT = Math.max(c.stunT || 0, .8); } }
  }
  for (let i = smokes.length - 1; i >= 0; i--) { // clouds: swell, hold, thin out (r is what blocks sight)
    const s = smokes[i]; s.t += h; s.r = SMOKE.radius * Math.min(1, s.t / SMOKE.grow, (SMOKE.life - s.t) / SMOKE.fade);
    if (s.sprites && (s.puffT -= h) <= 0 && s.t < SMOKE.life - SMOKE.fade) { s.puffT = .12; const a = rnd(0, 6.3), d = Math.sqrt(Math.random()) * s.r * .7; // Effekseer missing: sprite clouds
      puff(s.at.clone().add(new V3(Math.cos(a) * d, rnd(.4, 2.2), Math.sin(a) * d)), 0x8e8e8a, { size: 1.6, grow: 1.6, life: 2.6, rise: .15, alpha: .8 }); }
    if (s.t >= SMOKE.life) { scene.remove(s.mesh); smokes.splice(i, 1); }
  }
  const el = $('gcount'); if (el) { const t = (`● `.repeat(W.gren) + (W.smoke > 0 ? '◌' : '')).trim(); if (el.textContent !== t) el.textContent = t; }
}
function pop(n) { // the fuse runs out: a frag goes off; a smoke canister stays where it lies and pours out its cloud
  if (n.kind === 'tknife') { scene.remove(n.mesh); return; }
  if (n.kind === 'molotov') { scene.remove(n.mesh); const at = n.pos.clone().setY(Math.max(0, n.pos.y - .1)); explosion(at, .2); SND.grenade?.('bounce', at, 6); burns.push({ at, t: 0, by: n.by, visual: n.visual, tick: 0 }); return; } // (a knife stuck in a wall just goes)
  if (n.kind === 'stun') { stun(n); scene.remove(n.mesh); return; }
  if (n.kind === 'gas') { const at = n.pos.clone().setY(Math.max(0, n.pos.y - .05)); SND.grenade?.('hiss', at); gases.push({ at, t: 0, by: n.by, visual: n.visual, tick: 0, puffT: 0, mesh: n.mesh }); return; } // Tear Gas perk: the canister stays and pours out a thin cloud
  if (n.kind === 'decoy') { decoys.push({ at: n.pos.clone(), t: 0, by: n.by, mesh: n.mesh, next: .3, left: 4 }); return; } // (it stays where it lies)
  if (n.kind !== 'smoke') { blast(n); scene.remove(n.mesh); return; }
  const at = n.pos.clone().setY(Math.max(0, n.pos.y - .05)); SND.grenade?.('hiss', at);
  smokes.push({ at, t: 0, r: 0, mesh: n.mesh, sprites: !smokeCloud(at), puffT: 0 });
}
export const burns = [], FIRE = { r: 2.5, life: 7 }, decoys = [], gases = [], GAS = { r: 3.5, life: 9 };
const segDist = (a, b, p) => { const ab = b.clone().sub(a), t = clamp(p.clone().sub(a).dot(ab) / (ab.lengthSq() || 1), 0, 1); return a.clone().addScaledVector(ab, t).distanceTo(p); };
let CGEO, CMAT; const clayMesh = () => new THREE.Mesh(CGEO ??= new THREE.BoxGeometry(.22, .14, .05), CMAT ??= new THREE.MeshStandardMaterial({ color: 0x4a5236, roughness: .8 })); // a small olive slab on its legs
let KGEO, KMAT; const knifeMesh = () => new THREE.Mesh(KGEO ??= new THREE.BoxGeometry(.03, .012, .26), KMAT ??= new THREE.MeshStandardMaterial({ color: 0x2b2d30, metalness: .7, roughness: .35 })); // a small dark blade, lookAt lines it up with its flight
function stun(n) { // a bang and a flash, no damage: enemies in sight of it within 10 m are slowed (you're stunned by what you see here; bots only by the thrower's own copy)
  const at = n.pos.clone().setY(Math.max(.08, n.pos.y)); explosion(at, .25); SND.grenade?.('boom', at);
  for (const c of chars) {
    if (!c.alive || c === n.by || (!FFA && c.team === n.by?.team) || !(c === player || (!n.visual && c.bot && !c.remote))) continue;
    const d = chest(c).distanceTo(at); if (d > 10 || (!los(at.clone().setY(at.y + .3), eye(c)) && !los(at.clone().setY(at.y + .3), chest(c)))) continue;
    const t = 3 * (1 - d / 14); if (c === player) W.stunT = Math.max(W.stunT || 0, t); else c.stunT = Math.max(c.stunT || 0, t);
  }
}
function blast(n) {
  const at = n.pos.clone().setY(Math.max(.08, n.pos.y)); explosion(at, .8); SND.grenade?.('boom', at);
  match.stickV = n.on; // (the Sticky medal: a semtex stuck on its victim)
  for (const c of n.visual ? [] : chars) {
    if (!c.alive) continue; const d = chest(c).distanceTo(at); if (d > GRENADE.radius) continue;
    if (!los(at.clone().setY(at.y + .3), chest(c)) && !los(at.clone().setY(at.y + .3), eye(c))) continue; // a wall between you and the grenade saves you
    damage(c, Math.round(GRENADE.damage * Math.pow(1 - Math.max(0, d - GRENADE.kill) / (GRENADE.radius - GRENADE.kill), 1.2)), n.by, false, n.kind === 'claymore' || n.kind === 'semtex' ? n.kind : 'frag', at); // lethal close in, wounding out to the radius
  }
  const d = camera.position.distanceTo(at); if (S.shake && d < 30) view.shake = Math.max(view.shake, clamp(1.4 - d / 18, .15, 1.2)); // the blast shakes you
}
const smokeWarm = makeGrenade(false, true); smokeWarm.visible = false; // hidden in the scene so the match-start shader warm-up (loop.js) compiles a thrown smoke's program: a bot's first smoke hitched 84 ms
export function clearNades() { scene.add(smokeWarm); for (const n of nades) { scene.remove(n.mesh); if (n.body) nadeGone(n.body); } nades.length = 0; burns.length = 0; for (const g of gases) scene.remove(g.mesh); gases.length = 0; player.tacIns?.mesh.removeFromParent(); player.tacIns = null; for (const d of decoys) scene.remove(d.mesh); decoys.length = 0; for (const s of smokes) scene.remove(s.mesh); smokes.length = 0; }
