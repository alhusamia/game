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
// tracers: a short glowing streak that travels from the muzzle to the hit point (~380 m/s), not an instant line
const tracerMat = new THREE.MeshBasicMaterial({ color: 0xffd98a, transparent: true, opacity: .85, blending: THREE.AdditiveBlending, depthWrite: false });
const tracerGeo = new THREE.CylinderGeometry(.007, .007, 1, 5, 1, true);
export const tracers = Array.from({ length: 32 }, () => { const m = new THREE.Mesh(tracerGeo, tracerMat); m.visible = false; m.frustumCulled = false; scene.add(m); m.userData = { a: new V3(), d: new V3(), len: 0, at: 0 }; return m; });
let tracerI = 0;
const _up = new V3(0, 1, 0);
export function tracer(a, b) { const m = tracers[tracerI++ % 32], u = m.userData; u.a.copy(a); u.d.subVectors(b, a); u.len = u.d.length(); u.d.divideScalar(u.len || 1); u.at = 0; m.quaternion.setFromUnitVectors(_up, u.d); m.visible = true; }
// soft puffs: muzzle smoke, impact dust, blood mist, slide / landing dust — expand, drift, fade
const puffTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d');
  for (let i = 0; i < 7; i++) { const px = 32 + rnd(-9, 9), py = 32 + rnd(-9, 9), r = rnd(14, 24), g = x.createRadialGradient(px, py, 0, px, py, r); g.addColorStop(0, 'rgba(255,255,255,.35)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); }
  return new THREE.CanvasTexture(c); })();
export const puffs = Array.from({ length: 128 }, () => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: puffTex, transparent: true, depthWrite: false })); s.visible = false; scene.add(s);
  s.userData = { v: new V3(), life: 0, max: 1, size: 1, grow: 1, alpha: .5, rise: 0 }; return s; });
let puffI = 0;
export function puff(p, color, { size = .3, grow = 1.5, life = .8, rise = .3, alpha = .5, v = null } = {}) {
  const s = puffs[puffI++ % puffs.length], u = s.userData; s.position.copy(p); s.material.color.set(color); s.material.rotation = rnd(0, 6.3);
  Object.assign(u, { life, max: life, size, grow, alpha, rise }); u.v.set(rnd(-.15, .15), 0, rnd(-.15, .15)); if (v) u.v.add(v); s.visible = true;
}
const sparkPool = Array.from({ length: 16 }, () => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: flashTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, color: 0xffd28a })); s.visible = false; scene.add(s); s.userData.life = 0; return s; });
let sparkI = 0;
export function spark(p, size = .25) { const s = sparkPool[sparkI++ % 16]; s.position.copy(p); s.scale.setScalar(size * rnd(.7, 1.2)); s.material.rotation = rnd(0, 6); s.userData.life = .05; s.visible = true; }
export function updateFx(dt) {
  for (const m of tracers) if (m.visible) { const u = m.userData; u.at += dt * 380; const head = Math.min(u.at, u.len), tail = Math.max(0, head - 3);
    if (tail >= u.len) { m.visible = false; continue; } m.position.copy(u.a).addScaledVector(u.d, (head + tail) / 2); m.scale.set(1, Math.max(.01, head - tail), 1); }
  for (const s of puffs) if (s.visible) { const u = s.userData; u.life -= dt; if (u.life <= 0) { s.visible = false; continue; }
    const t = 1 - u.life / u.max; s.position.addScaledVector(u.v, dt); s.position.y += u.rise * dt; u.v.multiplyScalar(Math.pow(.15, dt));
    s.scale.setScalar(u.size * (1 + u.grow * Math.sqrt(t))); s.material.opacity = u.alpha * (1 - t) * (1 - t); }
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
    m.userData.life = m.userData.max = rnd(.25, .5);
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
