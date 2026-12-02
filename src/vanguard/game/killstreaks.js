// UAV, care package, airstrike, chopper gunner (+ bot streaks).
import * as THREE from 'three';
import { SND, noise, tone } from '../audio/sound.js';
import { KSR, STREAKS } from '../config/loadouts.js';
import { foe } from '../config/modes.js';
import { S } from '../core/settings.js';
import { match, view } from '../core/state.js';
import { $, DEG, V3, clamp, pick, rnd } from '../core/util.js';
import { chars, chest, player } from './characters.js';
import { MYSTREAKS, W } from './loadout.js';
import { damage } from './match.js';
import { lock } from '../input/input.js';
import { burst, decal, hitmarker, tracer } from '../render/fx.js';
import { TEX } from '../render/materials.js';
import { camera, flashLight, scene, std } from '../render/scene.js';
import { flashTex } from '../render/viewmodel.js';
import { mmBg } from '../ui/hud.js';
import { coneDir, fromAngles, resolveShot } from '../world/collision.js';

// ---------- killstreaks: UAV, care package, airstrike, chopper gunner (+ bot UAVs and airstrikes) ----------
export const KS = { inv: {}, uav: [0, 0], chopper: null, selecting: false, crates: [], drops: [], bombs: [] };

export const booms = Array.from({ length: 6 }, () => { const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: flashTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, color: 0xffb060 })); sp.visible = false; scene.add(sp); sp.userData.life = 0; return sp; });
let boomI = 0;
export function banner(text, enemy = false) { const b = $('banner'); b.textContent = text; b.className = enemy ? 'enemy' : ''; void b.offsetWidth; b.classList.add('show'); }
export function resetStreaks() {
  for (const cr of KS.crates) scene.remove(cr.mesh); for (const d of KS.drops) scene.remove(d);
  Object.assign(KS, { inv: {}, uav: [0, 0], chopper: null, selecting: false, crates: [], drops: [], bombs: [] });
  $('airmap').classList.add('hidden'); $('chopperHud').style.display = 'none';
}
export function callUAV(team, by) {
  KS.uav[team] = match.time + KSR.uavTime; SND.uav();
  if (team === 0) banner(by.isPlayer ? 'UAV ONLINE' : `UAV ONLINE · ${by.name.toUpperCase()}`); else banner('ENEMY UAV ONLINE', true);
}
export function activateStreak(id) {
  if (KS.selecting || (id === 'chopper' && KS.chopper)) return;
  if (id === 'uav') callUAV(0, player);
  else if (id === 'care') { dropCrate(player.pos.clone().add(new V3(-Math.sin(player.yaw) * 2, 0, -Math.cos(player.yaw) * 2))); banner('CARE PACKAGE INBOUND'); }
  else if (id === 'air') { KS.selecting = true; W.firing = false; document.exitPointerLock?.(); $('airmap').classList.remove('hidden'); drawAirMap(); }
  else if (id === 'chopper') startChopper();
  if (id !== 'air') KS.inv[id]--; // the airstrike is spent only once a target is chosen
}
function dropCrate(pos) {
  const m = new THREE.Group(), wood = new THREE.MeshStandardMaterial({ ...TEX.wood, color: 0x9a8a6a, roughness: 1 });
  const b = new THREE.Mesh(new THREE.BoxGeometry(1.1, .8, 1.1), wood); b.position.y = .4; b.castShadow = true; m.add(b);
  for (const z of [-.3, .3]) { const st = new THREE.Mesh(new THREE.BoxGeometry(1.14, .82, .08), std(0xc9a227, { emissive: 0x3a2a00 })); st.position.set(0, .4, z); m.add(st); }
  m.position.set(clamp(pos.x, -38, 38), 25, clamp(pos.z, -28, 28)); scene.add(m);
  KS.crates.push({ mesh: m, t: KSR.careDelay, landed: false, y: Math.max(0, pos.y) });
  tone(140, 1.6, { to: 90, type: 'sawtooth', vol: .05 });
}
export function openCrate(i) {
  const r = Math.random(), id = r < .5 ? 'uav' : r < .8 ? 'air' : 'chopper';
  KS.inv[id] = (KS.inv[id] || 0) + 1; scene.remove(KS.crates[i].mesh); KS.crates.splice(i, 1);
  const key = MYSTREAKS.indexOf(id); banner(`${STREAKS[id].name.toUpperCase()} ${key >= 0 ? `· PRESS ${4 + key}` : '· ACTIVATES NOW'}`); SND.ready();
  if (key < 0) { KS.inv[id]--; activateStreak(id); KS.inv[id] = Math.max(0, KS.inv[id] || 0); if (id === 'air') KS.inv[id] = 1; } // not in this class: use it right away
}
// airstrike target picker: a large top-down map; bombs land 6 m apart along the direction you face
function airToWorld(e) { const r = $('airCanvas').getBoundingClientRect(); return new V3((e.clientX - r.left) / r.width * 80 - 40, 0, (e.clientY - r.top) / r.height * 60 - 30); }
function drawAirMap(hover) {
  const x = $('airCanvas').getContext('2d'); x.imageSmoothingEnabled = false; x.drawImage(mmBg, 0, 0, 480, 360);
  for (const c of chars) if (c.alive && (!foe(c, player) || KS.uav[0] > match.time)) { x.fillStyle = c.isPlayer ? '#F2F3F5' : foe(c, player) ? '#EF4444' : '#4F9DFF'; x.beginPath(); x.arc((c.pos.x + 40) * 6, (c.pos.z + 30) * 6, c.isPlayer ? 6 : 4, 0, 7); x.fill(); }
  if (hover) { const f = new V3(-Math.sin(player.yaw), 0, -Math.cos(player.yaw)); x.strokeStyle = '#F5A623'; x.lineWidth = 2;
    for (const k of [-1, 0, 1]) { const p = hover.clone().addScaledVector(f, k * 6); x.beginPath(); x.arc((p.x + 40) * 6, (p.z + 30) * 6, KSR.airRadius * 6, 0, 7); x.stroke(); } }
}
$('airCanvas').addEventListener('mousemove', e => drawAirMap(airToWorld(e)));
$('airCanvas').addEventListener('click', e => {
  const t = airToWorld(e), f = new V3(-Math.sin(player.yaw), 0, -Math.cos(player.yaw));
  [-1, 0, 1].forEach((k, i) => KS.bombs.push({ pos: t.clone().addScaledVector(f, k * 6), t: KSR.airDelay + i * .25, by: player }));
  KS.inv.air--; KS.selecting = false; $('airmap').classList.add('hidden'); banner('AIRSTRIKE INBOUND'); SND.jets(); lock();
});
addEventListener('keydown', e => { if (e.code === 'Escape' && KS.selecting) { KS.selecting = false; $('airmap').classList.add('hidden'); match.paused = true; $('pause').classList.remove('hidden'); } });
export function botAirstrike(by) {
  const foes = chars.filter(c => c.alive && foe(c, by)); if (!foes.length) return;
  const t = pick(foes).pos.clone(), a = rnd(0, Math.PI * 2), f = new V3(Math.cos(a), 0, Math.sin(a));
  [-1, 0, 1].forEach((k, i) => KS.bombs.push({ pos: t.clone().addScaledVector(f, k * 6), t: KSR.airDelay + .8 + i * .25, by }));
  banner(by.team === 0 ? `AIRSTRIKE INBOUND · ${by.name.toUpperCase()}` : 'ENEMY AIRSTRIKE INBOUND', by.team === 1); SND.jets();
}
function explode(pos, by) {
  for (const c of chars) {
    if (!c.alive || !foe(c, by)) continue;
    const d = chest(c).distanceTo(pos.clone().setY(1)); if (d < KSR.airRadius) damage(c, KSR.airDamage * (1 - d / KSR.airRadius * .7), by, false, 'air');
  }
  const sp = booms[boomI++ % booms.length]; sp.position.copy(pos).setY(1.6); sp.scale.setScalar(9); sp.visible = true; sp.userData.life = .45;
  for (let i = 0; i < 3; i++) burst(pos.clone().setY(.5), new V3(0, 1, 0), i ? 'concrete' : 'metal');
  flashLight.position.copy(pos).setY(3); flashLight.intensity = 60;
  const dist = pos.distanceTo(camera.position); SND.boom(dist); if (S.shake) view.shake = Math.max(view.shake, clamp(3 - dist / 12, 0, 3));
}
function startChopper() {
  KS.chopper = { t: KSR.chopperTime, ang: Math.atan2(player.pos.z, player.pos.x), yaw: player.yaw, pitch: -.75, fireCd: 0, ammo: KSR.chopperAmmo };
  W.firing = false; W.adsHeld = false; banner('CHOPPER GUNNER ONLINE'); SND.jets();
  if (view.playerBody) { player.mesh = view.playerBody; view.playerBody.visible = true; view.playerBody.userData.gun.visible = true; view.playerBody.userData.deadT = 0; view.playerBody.rotation.set(0, player.yaw, 0); }
  $('chopperHud').style.display = 'block';
}
export function endChopper() {
  KS.chopper = null; $('chopperHud').style.display = 'none';
  if (player.alive && view.playerBody) { view.playerBody.visible = false; view.playerBody.userData.gun.visible = false; player.mesh = null; }
}
function chopperFire() {
  const c = KS.chopper, o = camera.position.clone(), dir = coneDir(fromAngles(c.yaw, c.pitch), 1.4 * DEG / 2), hit = resolveShot(o, dir, player, 160);
  c.ammo--;
  if (hit.target && foe(hit.target, player)) { const head = hit.part === 'head', k = damage(hit.target, head ? 70 : KSR.chopperDmg, player, head, 'chopper'); hitmarker(k ? 'kill' : head ? 'head' : 'body'); burst(hit.point, null, 'flesh'); }
  else if (hit.normal) { burst(hit.point, hit.normal, hit.surf); decal(hit.point, hit.normal); }
  if (c.ammo % 2) tracer(o.clone().add(new V3(0, -1.2, 0)), hit.point);
  SND.minigun(); if (S.shake) view.shake = Math.max(view.shake, .25);
}
export function streakStep(h) {
  for (let i = KS.bombs.length - 1; i >= 0; i--) { const b = KS.bombs[i]; if ((b.t -= h) <= 0) { explode(b.pos, b.by); KS.bombs.splice(i, 1); } }
  for (const cr of KS.crates) if (!cr.landed) { cr.t -= h; cr.mesh.position.y = cr.y + Math.max(0, cr.t / KSR.careDelay) * 25; cr.mesh.rotation.y += h * .6; if (cr.t <= 0) { cr.landed = true; noise(.3, { freq: 600, to: 120, vol: .3 }); } }
  for (const d of KS.drops) d.rotation.y += h * 2;
  const c = KS.chopper; if (!c) return;
  c.t -= h; c.ang += h * .22; c.fireCd -= h;
  if (match.state === 'live' && W.firing && c.fireCd <= 0 && c.ammo > 0) { chopperFire(); c.fireCd += 60 / KSR.chopperRpm; }
  if (c.t <= 0 || c.ammo <= 0 || match.state !== 'live') endChopper();
}
