// Tracers, bullet decals, particles, shell casings, damage numbers, hit markers.
import * as THREE from 'three';
import { SND } from '../audio/sound.js';
import { match, view } from '../core/state.js';
import { $, V3, angDiff, rnd } from '../core/util.js';
import { player } from '../game/characters.js';
import { rifle } from '../game/loadout.js';
import { scene, std } from './scene.js';
import { flashTex, vmScene } from './viewmodel.js';

// =====================================================================
// FX: tracers, decals, particles, shells, damage numbers, hitmarkers
// =====================================================================
// tracers: a short glowing streak that flicks from the muzzle to the hit point (~650 m/s), not a lingering line
const tracerMat = new THREE.MeshBasicMaterial({ color: 0xffd98a, transparent: true, opacity: .7, blending: THREE.AdditiveBlending, depthWrite: false });
const tracerGeo = new THREE.CylinderGeometry(.005, .005, 1, 5, 1, true);
export const tracers = Array.from({ length: 32 }, () => { const m = new THREE.Mesh(tracerGeo, tracerMat); m.visible = false; m.frustumCulled = false; scene.add(m); m.userData = { a: new V3(), d: new V3(), len: 0, at: 0 }; return m; });
let tracerI = 0;
const _up = new V3(0, 1, 0);
export function tracer(a, b) { const m = tracers[tracerI++ % 32], u = m.userData; u.a.copy(a); u.d.subVectors(b, a); u.len = u.d.length(); u.d.divideScalar(u.len || 1); u.at = 0; m.quaternion.setFromUnitVectors(_up, u.d); m.visible = true; }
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
const sparkPool = Array.from({ length: 16 }, () => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: flashTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, color: 0xffd28a })); s.visible = false; scene.add(s); s.userData.life = 0; return s; });
let sparkI = 0;
export function spark(p, size = .25, life = .05) { const s = sparkPool[sparkI++ % 16]; s.position.copy(p); s.scale.setScalar(size * rnd(.7, 1.2)); s.material.rotation = rnd(0, 6); s.userData.life = life; s.visible = true; }
// ---------- explosions: flash, fireball, smoke column, dust ring, debris + embers, shockwave, scorch mark ----------
const fires = Array.from({ length: 96 }, () => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: puffTex, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false })); s.visible = false; scene.add(s);
  s.userData = { v: new V3(), life: 0, max: 1, size: 1 }; return s; });
let fireI = 0;
const later = []; // delayed spawns: [seconds left, fn]
const ringMat = new THREE.MeshBasicMaterial({ color: 0xffe6c0, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
const rings = Array.from({ length: 6 }, () => { const m = new THREE.Mesh(new THREE.RingGeometry(.92, 1, 48).rotateX(-Math.PI / 2), ringMat.clone()); m.visible = false; scene.add(m); m.userData = { life: 0, k: 1 }; return m; });
let ringI = 0;
const scorchTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d');
  for (let i = 0; i < 26; i++) { const px = 64 + rnd(-26, 26), py = 64 + rnd(-26, 26), r = rnd(12, 40), g = x.createRadialGradient(px, py, 0, px, py, r); g.addColorStop(0, 'rgba(12,10,8,.5)'); g.addColorStop(1, 'rgba(12,10,8,0)'); x.fillStyle = g; x.fillRect(0, 0, 128, 128); }
  return new THREE.CanvasTexture(c); })();
const scorches = Array.from({ length: 12 }, () => { const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: scorchTex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3 })); m.visible = false; scene.add(m); m.userData.born = 0; return m; });
let scorchI = 0;
const debrisMat = new THREE.MeshStandardMaterial({ color: 0x5a5650, roughness: 1 }), emberMat = new THREE.MeshBasicMaterial({ color: 0xffa040 });
const rndDir = () => new V3(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).normalize();
export function explosion(at, k = 1) {
  const g = at.clone(); g.y = Math.max(.05, g.y);
  spark(g.clone().setY(g.y + .9 * k), 7 * k, .12); spark(g.clone().setY(g.y + .5 * k), 4 * k, .2);               // blinding core flash
  for (let i = 0; i < 16; i++) { const s = fires[fireI++ % fires.length], u = s.userData, d = rndDir(); d.y = Math.abs(d.y) * .8 + .2; // fireball
    s.position.copy(g).addScaledVector(d, rnd(.1, .8) * k).y += .5 * k; u.v.copy(d).multiplyScalar(rnd(2, 5) * k); u.life = u.max = rnd(.45, 1.05); u.size = rnd(1.1, 2.1) * k; s.material.rotation = rnd(0, 6); s.visible = true; }
  for (let i = 0; i < 14; i++) later.push([rnd(.05, .7), () => { const c = new THREE.Color().setHSL(.07, .08, rnd(.12, .22)); // smoke column
    puff(g.clone().add(new V3(rnd(-1, 1) * k, rnd(.4, 2.6) * k, rnd(-1, 1) * k)), c, { size: rnd(1, 1.6) * k, grow: 2.6, life: rnd(3.5, 6.5), rise: rnd(.9, 1.9) * k, alpha: .78, v: new V3(rnd(-.6, .6), 0, rnd(-.6, .6)) }); }]);
  for (let i = 0; i < 18; i++) { const a = i / 18 * Math.PI * 2, d = new V3(Math.cos(a), 0, Math.sin(a)); // dust ring rolling outward along the ground
    puff(g.clone().addScaledVector(d, .9 * k).setY(.3), 0x9d968a, { size: .7 * k, grow: 3, life: rnd(1.3, 2.2), rise: .25, alpha: .5, v: d.multiplyScalar(rnd(6, 9) * k) }); }
  for (let i = 0; i < 26; i++) { const m = parts[partI++ % parts.length], u = m.userData, ember = i >= 18; // debris chunks + glowing embers
    m.material = ember ? emberMat : debrisMat; m.position.copy(g).y += .3; m.scale.setScalar(ember ? .8 : rnd(2, 4.5) * k); m.rotation.set(rnd(0, 6), rnd(0, 6), 0);
    u.v.set(rnd(-1, 1), rnd(.6, 1.6), rnd(-1, 1)).normalize().multiplyScalar(rnd(6, 13) * k); u.life = u.max = ember ? rnd(.8, 1.6) : rnd(1.8, 3); u.shrink = ember ? .985 : .999; m.visible = true; }
  const r = rings[ringI++ % rings.length]; r.position.copy(g).setY(.08); r.userData.life = .4; r.userData.k = k; r.visible = true;
  const sc = scorches[scorchI++ % scorches.length]; sc.position.copy(g).setY(.012); sc.scale.setScalar(5.5 * k); sc.rotation.y = rnd(0, 6); sc.material.opacity = 1; sc.userData.born = match.time; sc.visible = true;
}
export function clearFx() { // a new match starts clean: no old bullet holes, scorches, smoke or streaks
  for (const list of [tracers, puffs, sparkPool, fires, rings, scorches, decals, parts, shells]) for (const o of list) o.visible = false; later.length = 0;
}
export function updateFx(dt) {
  for (const m of tracers) if (m.visible) { const u = m.userData; u.at += dt * 650; const head = Math.min(u.at, u.len), tail = Math.max(0, head - 1.6);
    if (tail >= u.len) { m.visible = false; continue; } m.position.copy(u.a).addScaledVector(u.d, (head + tail) / 2); m.scale.set(1, Math.max(.01, head - tail), 1); }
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
const partGeo = new THREE.BoxGeometry(.05, .05, .05), partMats = {};
export const parts = Array.from({ length: 256 }, () => { const m = new THREE.Mesh(partGeo); m.visible = false; scene.add(m); m.userData = { v: new V3(), life: 0, max: 1 }; return m; });
let partI = 0;
const FXC = { concrete: [0xb8b4aa, 8, 2.5], metal: [0xffc860, 9, 5], wood: [0x8a6440, 7, 3], flesh: [0xa01822, 10, 2] };
export function burst(p, n, surf) {
  const [col, count, speed] = FXC[surf] || FXC.concrete, mat = partMats[col] ||= new THREE.MeshBasicMaterial({ color: col });
  for (let i = 0; i < count; i++) {
    const m = parts[partI++ % 256]; m.material = mat; m.position.copy(p); m.visible = true; m.scale.setScalar(surf === 'flesh' ? 1.6 : 1);
    m.userData.v.set(rnd(-1, 1), rnd(-.2, 1.2), rnd(-1, 1)).multiplyScalar(speed); if (n) m.userData.v.addScaledVector(n, speed * .8);
    m.userData.life = m.userData.max = rnd(.25, .5); m.userData.shrink = .97;
  }
  const out = n ? n.clone().multiplyScalar(.7) : new V3();
  if (surf === 'flesh') { puff(p, 0x5a0808, { size: .22, grow: 2, life: .35, rise: .1, alpha: .75 }); return; }
  if (surf === 'metal') { spark(p, .35); puff(p, 0x55524e, { size: .12, grow: 2.5, life: .6, rise: .35, alpha: .35, v: out }); return; }
  const dc = surf === 'wood' ? 0x7a6248 : 0xa39c90; spark(p, .14);
  puff(p, dc, { size: .18, grow: 3, life: .9, rise: .25, alpha: .55, v: out }); puff(p.clone().addScaledVector(out, .15), dc, { size: .12, grow: 2.5, life: .6, rise: .15, alpha: .4, v: out.clone().multiplyScalar(1.6) });
}
export const shells = Array.from({ length: 32 }, () => { const m = new THREE.Mesh(new THREE.CylinderGeometry(.006, .006, .03, 6), std(0xc8a040, { metalness: .8, roughness: .3 })); m.visible = false; vmScene.add(m); m.userData = { v: new V3(), life: 0 }; return m; });
let shellI = 0;
export function shell() { const s = shells[shellI++ % 32], p = new V3(.02, .03, .02); rifle.localToWorld(p); s.position.copy(p); s.userData.v.set(rnd(.8, 1.3), rnd(.6, 1), rnd(-.2, .2)); s.userData.life = .4; s.visible = true; }
export const numPool = [];
export function dmgNumber(p, n, head, killed) {
  const el = numPool.find(e => e.life <= 0) || (() => { const e = { el: document.createElement('div'), life: 0 }; $('nums').append(e.el); numPool.push(e); return e; })();
  el.el.textContent = n; el.el.style.color = killed ? '#EF4444' : head ? '#F5A623' : '#F2F3F5'; el.el.style.fontSize = head ? '19px' : '15px';
  el.p = p.clone(); el.life = .6;
}

export function hitmarker(kind) { const h = $('hitm'); h.className = kind; view.hitT = .12; SND.hit(kind); }

export function showDmgDir(by) { const ang = angDiff(Math.atan2(-(by.pos.x - player.pos.x), -(by.pos.z - player.pos.z)), player.yaw); $('dmgDir').style.transform = `rotate(${-ang}rad)`; view.dirT = 1; }
