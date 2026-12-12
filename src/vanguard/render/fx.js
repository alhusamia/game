// Tracers, bullet decals, particles, shell casings, damage numbers, hit markers.
import * as THREE from 'three';
import { SND } from '../audio/sound.js';
import { match, view } from '../core/state.js';
import { S } from '../core/settings.js';
import { $, V3, clamp, rnd } from '../core/util.js';
import { rifle } from '../game/loadout.js';
import { scene, std } from './scene.js';
import { flashTex, vmScene } from './viewmodel.js';
import { worldHit } from '../world/collision.js';
import { blastProps } from '../world/props.js';
import { EFFECTS, efkClear, efkPlay } from './efk.js';
EFFECTS.explosion = 'explosion.efk'; Object.assign(EFFECTS, { impactConcrete: 'impactConcrete.efk', impactMetal: 'impactMetal.efk', impactWood: 'impactWood.efk', smoke: 'smoke.efk' }); // flash, fireball, flames, smoke column, dust ring, shockwave, sparks (tools/fx/make-fx.mjs)

// =====================================================================
// FX: tracers, decals, particles, shells, damage numbers, hitmarkers
// =====================================================================
// how each gun's shot looks: flash size, casing [radius, length, colour] and when it leaves the gun (share of the cycle: bolt / pump),
// viewmodel recoil [back m, rise °, roll °], a tracer every n rounds, a vapour trail along the path (full-power rifle rounds)
export const GFX = {
  pistol: { flash: .75, casing: [.0049, .019], eject: 0, kick: [.032, 5, 3], tracer: 3 },
  smg: { flash: .8, casing: [.0049, .019], eject: 0, kick: [.016, 1.5, 1.2], tracer: 3 },
  smg2: { flash: .9, casing: [.006, .023], eject: 0, kick: [.02, 1.8, 1.5], tracer: 3 },
  ar: { flash: 1, casing: [.0032, .045], eject: 0, kick: [.024, 2.2, 1], tracer: 3 },
  br: { flash: 1.2, casing: [.0042, .051], eject: 0, kick: [.032, 3, 1.4], tracer: 3 },
  lmg: { flash: 1.15, casing: [.0042, .051], eject: 0, kick: [.026, 2.2, 1.2], tracer: 2 },
  dmr: { flash: 1.3, casing: [.0042, .051], eject: 0, kick: [.045, 4.5, 1.6], tracer: 1, trail: true },
  sr: { flash: 1.5, casing: [.0046, .064], eject: .42, kick: [.06, 6, 2], tracer: 1, trail: true },
  sg: { flash: 1.7, casing: [.0105, .065, 0x9a2020], eject: .3, kick: [.07, 7, 2.5], tracer: 0, pellets: 3 },
};
// tracers: a hot core inside a soft glow, flying at ~900 m/s. The streak covers the distance flown in one frame, so even at close
// range one frame shows the whole path from the muzzle to the hit
const tracerCore = new THREE.MeshBasicMaterial({ color: 0xfff1c4, transparent: true, opacity: .95, blending: THREE.AdditiveBlending, depthWrite: false });
const tracerGlow = new THREE.MeshBasicMaterial({ color: 0xff8a2a, transparent: true, opacity: .22, blending: THREE.AdditiveBlending, depthWrite: false });
const tracerGeo = new THREE.CylinderGeometry(.0045, .0045, 1, 5, 1, true), glowGeo = new THREE.CylinderGeometry(.018, .018, 1, 6, 1, true);
export const tracers = Array.from({ length: 32 }, () => { const m = new THREE.Mesh(tracerGeo, tracerCore), g = new THREE.Mesh(glowGeo, tracerGlow); g.frustumCulled = false; m.add(g);
  m.visible = false; m.frustumCulled = false; scene.add(m); m.userData = { a: new V3(), d: new V3(), len: 0, at: 0 }; return m; });
let tracerI = 0;
const _up = new V3(0, 1, 0);
// (the streak starts a little out of the barrel: right at the eye its glow would fill the view)
const TRC = { red: [0xff6a5a, 0xff1a1a], green: [0x7dff6a, 0x1aff3a], blue: [0x6ab4ff, 0x1a6aff], violet: [0xc77dff, 0xa01aff] }, myCore = tracerCore.clone(), myGlow = tracerGlow.clone(); myGlow.opacity = .4; // Settings → Your tracers
export function tracer(a, b, mine) { const m = tracers[tracerI++ % 32], u = m.userData, c = mine && TRC[S.tracerCol]; if (c) { myCore.color.setHex(c[0]); myGlow.color.setHex(c[1]); } m.material = c ? myCore : tracerCore; m.children[0].material = c ? myGlow : tracerGlow; u.d.subVectors(b, a); u.len = u.d.length(); u.d.divideScalar(u.len || 1); const s = Math.min(1.2, u.len * .3); u.a.copy(a).addScaledVector(u.d, s); u.len -= s; u.at = 0; m.quaternion.setFromUnitVectors(_up, u.d); m.visible = true; }
// vapour trail: the faint wake a heavy rifle round leaves in the air, lingering a moment along the whole path
const trailMat = new THREE.MeshBasicMaterial({ color: 0xe8e4dc, transparent: true, depthWrite: false });
export const trails = Array.from({ length: 6 }, () => { const m = new THREE.Mesh(new THREE.CylinderGeometry(.01, .01, 1, 6, 1, true), trailMat.clone()); m.visible = false; m.frustumCulled = false; scene.add(m); m.userData.life = 0; return m; });
let trailI = 0;
export function trail(a, b) { const m = trails[trailI++ % trails.length], d = new V3().subVectors(b, a), len = d.length(); if (len < 1) return;
  m.position.copy(a).addScaledVector(d, .5); m.quaternion.setFromUnitVectors(_up, d.normalize()); m.scale.set(1, len, 1); m.userData.life = .7; m.visible = true; }
// ricochet sparks: hot streaks thrown off along the reflected path, stretched by their speed
const streakMat = new THREE.MeshBasicMaterial({ color: 0xffc070, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
export const streaks = Array.from({ length: 64 }, () => { const m = new THREE.Mesh(new THREE.CylinderGeometry(.004, .004, 1, 4, 1, true), streakMat); m.visible = false; m.frustumCulled = false; scene.add(m); m.userData = { v: new V3(), life: 0 }; return m; });
let streakI = 0;
export function ricochet(p, n, d, count, speed) {
  const r = d.clone().addScaledVector(n, -2 * d.dot(n));
  for (let i = 0; i < count; i++) { const m = streaks[streakI++ % streaks.length], v = m.userData.v.copy(r).multiplyScalar(rnd(.4, 1)).add(rndDir().multiplyScalar(.45)).normalize().multiplyScalar(speed * rnd(.5, 1.1));
    if (v.dot(n) < 0) v.addScaledVector(n, -2 * v.dot(n)); m.position.copy(p).addScaledVector(n, .02); m.userData.life = rnd(.1, .26); m.visible = true; }
}
// soft puffs: muzzle smoke, impact dust, blood mist, slide / landing dust — expand, drift, fade
const puffTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d');
  for (let i = 0; i < 7; i++) { const px = 32 + rnd(-9, 9), py = 32 + rnd(-9, 9), r = rnd(14, 24), g = x.createRadialGradient(px, py, 0, px, py, r); g.addColorStop(0, 'rgba(255,255,255,.35)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); }
  return new THREE.CanvasTexture(c); })();
export const puffs = Array.from({ length: 256 }, () => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: puffTex, transparent: true, depthWrite: false })); s.visible = false; scene.add(s);
  s.userData = { v: new V3(), life: 0, max: 1, size: 1, grow: 1, alpha: .5, rise: 0 }; return s; });
let puffI = 0;
export function puff(p, color, { size = .3, grow = 1.5, life = .8, rise = .3, alpha = .5, v = null } = {}) {
  const s = puffs[puffI++ % puffs.length], u = s.userData; s.position.copy(p); s.material.color.set(color); s.material.rotation = rnd(0, 6.3);
  Object.assign(u, { life, max: life, size, grow, alpha, rise }); u.v.set(rnd(-.15, .15), 0, rnd(-.15, .15)); if (v) u.v.add(v); s.visible = true;
}
const sparkPool = Array.from({ length: 16 }, () => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: flashTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, color: 0xffd28a })); s.renderOrder = 2; s.visible = false; scene.add(s); s.userData.life = 0; return s; }); // (after the blood mist: drawn under it, a helmet spark was hidden)
let sparkI = 0;
export function spark(p, size = .25, life = .05) { const s = sparkPool[sparkI++ % 16]; s.position.copy(p); s.scale.setScalar(size * rnd(.7, 1.2)); s.material.rotation = rnd(0, 6); s.userData.life = life; s.visible = true; }
// ---------- explosions: flash, fireball, smoke column, dust ring, debris + embers, shockwave, scorch mark ----------
const fires = Array.from({ length: 96 }, () => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: puffTex, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false })); s.visible = false; scene.add(s);
  s.userData = { v: new V3(), life: 0, max: 1, size: 1 }; return s; });
let fireI = 0;
const later = []; // delayed spawns: [seconds left, fn]
function rndDir() { return new V3(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).normalize(); }
const ringMat = new THREE.MeshBasicMaterial({ color: 0xffe6c0, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
const rings = Array.from({ length: 6 }, () => { const m = new THREE.Mesh(new THREE.RingGeometry(.92, 1, 48).rotateX(-Math.PI / 2), ringMat.clone()); m.visible = false; scene.add(m); m.userData = { life: 0, k: 1 }; return m; });
let ringI = 0;
const scorchTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d');
  for (let i = 0; i < 26; i++) { const px = 64 + rnd(-26, 26), py = 64 + rnd(-26, 26), r = rnd(12, 40), g = x.createRadialGradient(px, py, 0, px, py, r); g.addColorStop(0, 'rgba(12,10,8,.5)'); g.addColorStop(1, 'rgba(12,10,8,0)'); x.fillStyle = g; x.fillRect(0, 0, 128, 128); }
  return new THREE.CanvasTexture(c); })();
const scorches = Array.from({ length: 12 }, () => { const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: scorchTex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3 })); m.visible = false; scene.add(m); m.userData.born = 0; return m; });
let scorchI = 0;
const debrisMat = new THREE.MeshStandardMaterial({ color: 0x5a5650, roughness: 1 }), emberMat = new THREE.MeshBasicMaterial({ color: 0xffa040 });
export function explosion(at, k = 1) { view.boomT = match.time; // (render/birds.js: the birds flee)
  const g = at.clone(); g.y = Math.max(.05, g.y);
  if (!efkPlay('explosion', g, k)) { // Effekseer not loaded (yet): the sprite version
    spark(g.clone().setY(g.y + .9 * k), 7 * k, .12); spark(g.clone().setY(g.y + .5 * k), 4 * k, .2);               // blinding core flash
    for (let i = 0; i < 16; i++) { const s = fires[fireI++ % fires.length], u = s.userData, d = rndDir(); d.y = Math.abs(d.y) * .8 + .2; // fireball
      s.position.copy(g).addScaledVector(d, rnd(.1, .8) * k).y += .5 * k; u.v.copy(d).multiplyScalar(rnd(2, 5) * k); u.life = u.max = rnd(.45, 1.05); u.size = rnd(1.1, 2.1) * k; s.material.rotation = rnd(0, 6); s.visible = true; }
    for (let i = 0; i < 14; i++) later.push([rnd(.05, .7), () => { const c = new THREE.Color().setHSL(.07, .08, rnd(.12, .22)); // smoke column
      puff(g.clone().add(new V3(rnd(-1, 1) * k, rnd(.4, 2.6) * k, rnd(-1, 1) * k)), c, { size: rnd(1, 1.6) * k, grow: 2.6, life: rnd(3.5, 6.5), rise: rnd(.9, 1.9) * k, alpha: .78, v: new V3(rnd(-.6, .6), 0, rnd(-.6, .6)) }); }]);
    for (let i = 0; i < 18; i++) { const a = i / 18 * Math.PI * 2, d = new V3(Math.cos(a), 0, Math.sin(a)); // dust ring rolling outward along the ground
      puff(g.clone().addScaledVector(d, .9 * k).setY(.3), 0x9d968a, { size: .7 * k, grow: 3, life: rnd(1.3, 2.2), rise: .25, alpha: .5, v: d.multiplyScalar(rnd(6, 9) * k) }); }
    const r = rings[ringI++ % rings.length]; r.position.copy(g).setY(.08); r.userData.life = .4; r.userData.k = k; r.visible = true;
  }
  for (let i = blastProps(g, k) ? 12 : 0; i < 26; i++) { const m = parts[partI++ % parts.length], u = m.userData, ember = i >= 18; // debris chunks (fewer when real rubble flies) + glowing embers
    m.material = ember ? emberMat : debrisMat; m.position.copy(g).y += .3; m.scale.setScalar(ember ? .8 : rnd(2, 4.5) * k); m.rotation.set(rnd(0, 6), rnd(0, 6), 0);
    u.v.set(rnd(-1, 1), rnd(.6, 1.6), rnd(-1, 1)).normalize().multiplyScalar(rnd(6, 13) * k); u.life = u.max = ember ? rnd(.8, 1.6) : rnd(1.8, 3); u.shrink = ember ? .985 : .999; m.visible = true; }
  const sc = scorches[scorchI++ % scorches.length]; sc.position.copy(g).setY(.012); sc.scale.setScalar(5.5 * k); sc.rotation.y = rnd(0, 6); sc.material.opacity = 1; sc.userData.born = match.time; sc.visible = true;
}
export const smokeCloud = at => efkPlay('smoke', at); // smoke grenade cloud (~15 s); false: not loaded, grenades.js puffs sprites instead
export function clearFx() { // a new match starts clean: no old bullet holes, scorches, smoke or streaks
  for (const list of [tracers, trails, streaks, puffs, sparkPool, fires, rings, scorches, decals, splats, parts, shells]) for (const o of list) o.visible = false; later.length = 0; efkClear();
}
export function updateFx(dt) {
  if (dt > 0) for (const m of tracers) if (m.visible) { const u = m.userData, L = Math.max(3, dt * 900 * 1.1); u.at += dt * 900; const head = Math.min(u.at, u.len), tail = Math.max(0, u.at - L);
    if (tail >= u.len) { m.visible = false; continue; } m.position.copy(u.a).addScaledVector(u.d, (head + tail) / 2); m.scale.set(1, Math.max(.01, head - tail), 1); }
  // (tracers above skip dt 0: a paused or frozen frame keeps the streak where it is)
  for (const m of trails) if (m.visible) { const u = m.userData; u.life -= dt; if (u.life <= 0) { m.visible = false; continue; } const t = 1 - u.life / .7; m.material.opacity = .2 * (1 - t) * Math.min(1, t * 10 + .3); m.scale.x = m.scale.z = 1 + t * 2; }
  for (const m of streaks) if (m.visible) { const u = m.userData; u.life -= dt; if (u.life <= 0) { m.visible = false; continue; } u.v.y -= 9.8 * dt; m.position.addScaledVector(u.v, dt);
    const sp = u.v.length(); m.quaternion.setFromUnitVectors(_up, _tmp.copy(u.v).divideScalar(sp || 1)); m.scale.set(1, Math.max(.02, sp * .022), 1); }
  for (const m of splats) if (m.visible) { const u = m.userData; if (u.grow) { u.k = Math.min(1, u.k + dt / 2.5); m.scale.setScalar(u.size * (.25 + .75 * Math.sqrt(u.k))); }
    const a = match.time - u.born; if (a > u.keep) { m.material.opacity = Math.max(0, .9 - (a - u.keep)); if (m.material.opacity <= 0) m.visible = false; } }
  for (let i = later.length - 1; i >= 0; i--) if ((later[i][0] -= dt) <= 0) { later[i][1](); later.splice(i, 1); }
  for (const s of puffs) if (s.visible) { const u = s.userData; u.life -= dt; if (u.life <= 0) { s.visible = false; continue; }
    const t = 1 - u.life / u.max; s.position.addScaledVector(u.v, dt); s.position.y += u.rise * dt; u.v.multiplyScalar(Math.pow(.15, dt));
    s.scale.setScalar(u.size * (1 + u.grow * Math.sqrt(t))); s.material.opacity = u.alpha * Math.min(1, t * 8) * Math.pow(1 - t, 1.6); }
  for (const s of fires) if (s.visible) { const u = s.userData; u.life -= dt; if (u.life <= 0) { s.visible = false; continue; }
    const t = 1 - u.life / u.max; s.position.addScaledVector(u.v, dt); s.position.y += 1.2 * dt; u.v.multiplyScalar(Math.pow(.04, dt)); // white-hot → orange → dull red
    s.material.color.setRGB(1, t < .2 ? .95 - t * 1.5 : .65 - t * .5, t < .2 ? .7 - t * 3 : .12 * (1 - t)); s.scale.setScalar(u.size * (1 + 1.4 * Math.sqrt(t))); s.material.opacity = Math.pow(1 - t, 1.3); }
  for (const r of rings) if (r.visible) { const u = r.userData; u.life -= dt; if (u.life <= 0) { r.visible = false; continue; } const t = 1 - u.life / .4; r.scale.setScalar(u.k * (.6 + 9 * t)); r.material.opacity = .55 * (1 - t) * (1 - t); }
  for (const sc of scorches) if (sc.visible) { const a = match.time - sc.userData.born; if (a > 25) { sc.material.opacity = Math.max(0, 1 - (a - 25) / 3); if (sc.material.opacity <= 0) sc.visible = false; } }
  for (const s of sparkPool) if (s.visible && (s.userData.life -= dt) <= 0) s.visible = false;
}
const decalTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 32; const x = c.getContext('2d'); const g = x.createRadialGradient(16, 16, 0, 16, 16, 16);
  g.addColorStop(0, 'rgba(10,10,10,.95)'); g.addColorStop(.35, 'rgba(25,25,25,.7)'); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(0, 0, 32, 32); return new THREE.CanvasTexture(c); })();
export const decals = Array.from({ length: 64 }, () => { const m = new THREE.Mesh(new THREE.PlaneGeometry(.14, .14), new THREE.MeshBasicMaterial({ map: decalTex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
  m.visible = false; scene.add(m); m.userData.born = 0; return m; });
let decalI = 0;
export function decal(p, n) { const m = decals[decalI++ % 64]; m.position.copy(p).addScaledVector(n, .01); m.lookAt(p.clone().add(n)); m.rotation.z = rnd(0, 6); m.visible = true; m.material.opacity = 1; m.userData.born = match.time; }
// blood: an irregular splat (spray on walls, a pool under a body)
const blotTex = rgb => { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d');
  for (let i = 0; i < 22; i++) { const r = i < 5 ? rnd(8, 14) : rnd(1.5, 5), a = rnd(0, 6.3), d = i < 5 ? rnd(0, 8) : rnd(10, 28), px = 32 + Math.cos(a) * d, py = 32 + Math.sin(a) * d;
    x.fillStyle = `rgba(${rgb()},${rnd(.75, .95)})`; x.beginPath(); x.arc(px, py, r, 0, 7); x.fill(); }
  return new THREE.CanvasTexture(c); };
const splatTex = blotTex(() => `${rnd(70, 105) | 0},6,6`), paintTex = blotTex(() => '255,255,255'); // (paint: white, tinted per splat)
const PAINT = [0xff2d95, 0x29e04a, 0x2db7ff, 0xffd21f, 0xa64dff, 0xff7a1a], paintMats = PAINT.map(c => new THREE.MeshBasicMaterial({ color: c })); // Paintball (Play option)
const paintI = () => match.paint ? Math.floor(rnd(0, PAINT.length)) : -1;
export const splats = Array.from({ length: 24 }, () => { const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: splatTex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
  m.visible = false; scene.add(m); m.userData = { born: 0, keep: 18, size: 1, k: 1, grow: false }; return m; });
let splatI = 0;
export function splat(p, n, size, { grow = false, keep = 18, pi = paintI() } = {}) { if (S.blood === false) return; // Settings → Blood off
  const m = splats[splatI++ % splats.length], u = m.userData; m.material.map = pi < 0 ? splatTex : paintTex; m.material.color.setHex(pi < 0 ? 0xffffff : PAINT[pi]); m.position.copy(p).addScaledVector(n, .012); m.lookAt(_tmp.copy(p).add(n)); m.rotation.z = rnd(0, 6.3);
  Object.assign(u, { born: match.time, keep, size, k: grow ? 0 : 1, grow }); m.scale.setScalar(grow ? size * .25 : size); m.material.opacity = .9; m.visible = true; }
const _tmp = new V3(), bloodMat = new THREE.MeshBasicMaterial({ color: 0x5e0b0b });
export function blood(p, d, k = 1, head = false) { // a hit: mist and droplets thrown on along the shot, a little spatter back toward the shooter, a splash on the wall behind
  if (S.blood === false) return; // Settings → Blood off
  const m = head ? 1.35 : 1, pi = paintI(), pc = c => pi < 0 ? c : PAINT[pi]; if (head) spark(_tmp.copy(p).addScaledVector(d, -.05), .34, .08); // a head hit glances off the helmet: a hot spark with the dink (audio/sound.js hit)
  for (let i = 0; i < 2 + Math.round(k * 1.5); i++) puff(_tmp.copy(p).addScaledVector(d, rnd(.04, .3)), pc(i % 2 ? 0x7c1010 : 0x4c0707), { size: rnd(.13, .22) * k * m, grow: 2.8, life: rnd(.5, .9), rise: -.1, alpha: .72, v: d.clone().multiplyScalar(rnd(1, 2.6) * k) });
  for (let i = 0; i < 2; i++) puff(_tmp.copy(p).addScaledVector(d, -.06), pc(i ? 0x6e0c0c : 0x8a1414), { size: rnd(.12, .18) * k * m, grow: 2.6, life: rnd(.45, .75), rise: -.05, alpha: .85, v: d.clone().multiplyScalar(-rnd(.4, .9)).add(new V3(rnd(-.3, .3), rnd(0, .3), rnd(-.3, .3))) }); // the side you see
  for (let i = 0; i < Math.round(6 * k * m); i++) { const q = parts[partI++ % parts.length], u = q.userData; q.material = pi < 0 ? bloodMat : paintMats[pi]; q.position.copy(p); q.scale.setScalar(rnd(.2, .38)); q.visible = true;
    u.v.copy(d).multiplyScalar(rnd(1.2, 3.8) * k).add(new V3(rnd(-.9, .9), rnd(-.3, 1.1), rnd(-.9, .9))); u.life = u.max = rnd(.35, .7); u.shrink = .985; }
  const w = worldHit(p, d, 2.4); if (w?.normal) splat(_tmp.copy(p).addScaledVector(d, w.t), w.normal, rnd(.25, .42) * k * m, { pi });
}
const partGeo = new THREE.BoxGeometry(.05, .05, .05), partMats = {};
export const parts = Array.from({ length: 256 }, () => { const m = new THREE.Mesh(partGeo); m.visible = false; scene.add(m); m.userData = { v: new V3(), life: 0, max: 1 }; return m; });
let partI = 0;
const FXC = { concrete: [0xb8b4aa, 8, 2.5], metal: [0xffc860, 9, 5], wood: [0x8a6440, 7, 3], flesh: [0xa01822, 10, 2] };
export function burst(p, n, surf, d) { // d: the bullet's direction (ricochet sparks fly off along its reflection)
  const pi = surf === 'flesh' ? paintI() : -1, [col, count, speed] = pi < 0 ? FXC[surf] || FXC.concrete : [PAINT[pi], ...FXC.flesh.slice(1)], mat = partMats[col] ||= new THREE.MeshBasicMaterial({ color: col });
  for (let i = 0; i < count; i++) {
    const m = parts[partI++ % 256]; m.material = mat; m.position.copy(p); m.visible = true; m.scale.setScalar(surf === 'flesh' ? 1.6 : 1);
    m.userData.v.set(rnd(-1, 1), rnd(-.2, 1.2), rnd(-1, 1)).multiplyScalar(speed); if (n) m.userData.v.addScaledVector(n, speed * .8);
    m.userData.life = m.userData.max = rnd(.25, .5); m.userData.shrink = .97;
  }
  const out = n ? n.clone().multiplyScalar(.7) : new V3();
  if (surf === 'flesh') { puff(p, pi < 0 ? 0x5a0808 : PAINT[pi], { size: .22, grow: 2, life: .35, rise: .1, alpha: .75 }); return; }
  if (d && n && surf !== 'wood' && surf !== 'glass') ricochet(p, n, d, surf === 'metal' ? 7 : Math.random() < .6 ? 3 : 0, surf === 'metal' ? 15 : 10);
  if (efkPlay(surf === 'metal' ? 'impactMetal' : surf === 'wood' ? 'impactWood' : 'impactConcrete', p, 1, n || _up)) return; // Effekseer: flash, dust / sparks / splinters (the sprite puffs below are the fallback)
  if (surf === 'metal') { spark(p, .35); puff(p, 0x55524e, { size: .12, grow: 2.5, life: .6, rise: .35, alpha: .35, v: out }); return; }
  const dc = surf === 'wood' ? 0x7a6248 : 0xa39c90; spark(p, .14);
  puff(p, dc, { size: .18, grow: 3, life: .9, rise: .25, alpha: .55, v: out }); puff(p.clone().addScaledVector(out, .15), dc, { size: .12, grow: 2.5, life: .6, rise: .15, alpha: .4, v: out.clone().multiplyScalar(1.6) });
}
// casings: real proportions per cartridge (9 mm stubby, 5.56 long and thin, 12-gauge red hull), flicked out of the port to the right,
// up and back, tumbling end over end under gravity
const brass = std(0xcaa244, { metalness: .9, roughness: .25 }), hullMats = {}, casingGeo = {};
export const shells = Array.from({ length: 32 }, () => { const m = new THREE.Mesh(undefined, brass); m.visible = false; m.frustumCulled = false; vmScene.add(m); m.userData = { v: new V3(), w: new V3(), life: 0 }; return m; });
let shellI = 0;
export function shell(gf = GFX.ar) {
  const [r, l, col] = gf.casing, s = shells[shellI++ % 32], u = s.userData, p = new V3(.022, .035, .02);
  s.geometry = casingGeo[r + ':' + l] ||= new THREE.CylinderGeometry(r, r * .97, l, 10); s.material = col ? hullMats[col] ||= std(col, { roughness: .6 }) : brass;
  rifle.localToWorld(p); s.position.copy(p); s.rotation.set(rnd(0, 6), 0, Math.PI / 2);
  u.v.set(rnd(1.4, 2.1), rnd(1, 1.6), rnd(.2, .7)).applyQuaternion(rifle.quaternion).multiplyScalar(col ? .7 : 1); u.w.set(rnd(-30, 30), rnd(-10, 10), rnd(-30, 30)).multiplyScalar(col ? .4 : 1);
  u.life = .6; s.visible = true;
}
export const numPool = [];
export function dmgNumber(p, n, head, killed) {
  if (!S.dmgNums) return; // Settings: off
  if (S.dmgSum && lastNum?.life > .15 && lastNum.p.distanceTo(p) < 1.2) { n = lastNum.sum += n; lastNum.el.textContent = n; lastNum.el.style.color = killed ? '#EF4444' : head ? '#F5A623' : lastNum.el.style.color; lastNum.p.copy(p); lastNum.life = .6; return; } // Settings → add up: a hit near the last number while it's still up joins it
  const el = numPool.find(e => e.life <= 0) || (() => { const e = { el: document.createElement('div'), life: 0 }; $('nums').append(e.el); numPool.push(e); return e; })();
  el.el.textContent = n; el.el.style.color = killed ? '#EF4444' : head ? '#F5A623' : '#F2F3F5'; el.el.style.fontSize = (head ? 19 : 15) * (S.dmgSize ?? 100) / 100 + 'px'; // (Settings → Damage number size)
  el.p = p.clone(); el.life = .6; el.sum = n; lastNum = el;
}
let lastNum = null;

export function hitmarker(kind) { const h = $('hitm'); h.className = kind; view.hitT = kind === 'headkill' ? .22 : .12; SND.hit(kind);
  if (kind === 'headkill') { const p = $('hsPop'); p.classList.remove('show'); void p.offsetWidth; p.classList.add('show'); } } // headkill: a kill by headshot that no bullet cam shows (online, the killcam off, a second kill)

// damage arrows: up to 4 at once, each pinned to the spot its hit came from (not where the shooter goes next), turning as you turn; a bigger hit, a bigger arrow
export const DIRS = [];
export function showDmgDir(by, amount = 20) {
  const x = by.pos.x, z = by.pos.z, d = DIRS.find(o => Math.hypot(o.x - x, o.z - z) < 2) || (DIRS.length < 4 ? DIRS[DIRS.push({}) - 1] : DIRS.reduce((a, b) => a.t < b.t ? a : b));
  Object.assign(d, { x, z, t: 1.6, k: clamp(.75 + amount / 60, .75, 1.3) });
}
