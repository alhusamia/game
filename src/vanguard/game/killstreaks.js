// UAV, care package, mortar, airstrike, sentry, guided missile, chopper gunner, carpet bomber (+ bot streaks).
import { keyOf } from '../config/keys.js';
import * as THREE from 'three';
import { SND, noise, tone } from '../audio/sound.js';
import { KSR, STREAKS } from '../config/loadouts.js';
import { FFA, MODE, foe } from '../config/modes.js';
import { S, flashK } from '../core/settings.js';
import { match, view } from '../core/state.js';
import { $, DEG, V3, clamp, pick, rnd } from '../core/util.js';
import { chars, chest, player } from './characters.js';
import { MYSTREAKS, W, ggNext, has } from './loadout.js';
import { damage, endMatch } from './match.js';
import { lock } from '../input/input.js';
import { burst, decal, explosion, hitmarker, puff, tracer } from '../render/fx.js';
import { TEX } from '../render/materials.js';
import { camera, flashLight, scene, std } from '../render/scene.js';
import { flashTex } from '../render/viewmodel.js';
import { mmBg } from '../ui/hud.js';
import { BOUNDS } from '../world/builder.js';
import { blocked, coneDir, fromAngles, los, resolveShot, worldHit } from '../world/collision.js';
import { NET, send } from '../net/net.js';
import { queue } from '../net/sync.js';

// ---------- killstreaks: UAV, care package, airstrike, chopper gunner (+ bot UAVs and airstrikes) ----------
export const KS = { inv: {}, uav: [0, 0], cuav: [0, 0], chopper: null, missile: null, selecting: false, crates: [], drops: [], bombs: [], sentries: [] };
export const remote = () => KS.chopper || KS.missile;
export function closePicker() { if (!KS.selecting) return; KS.selecting = false; $('airmap').classList.add('hidden'); } // the strike map never outlives your life or the match // the player is flying something: body stands still, camera is elsewhere
const PICK = { air: 'Precision Airstrike', mortar: 'Mortar Barrage', bomber: 'Carpet Bomber' }; // streaks aimed on the map

export function banner(text, enemy = false) { const b = $('banner'); b.dataset.t = performance.now(); b.textContent = text; b.className = enemy ? 'enemy' : ''; void b.offsetWidth; b.classList.add('show'); }
export function scorePop(text) { // "+100 Kill" under the crosshair: rises and fades; up to 3 stack
  const el = document.createElement('div'); el.textContent = text; $('pops').prepend(el); while ($('pops').children.length > 3) $('pops').lastChild.remove(); setTimeout(() => el.remove(), 1400); }
export function resetStreaks() {
  for (const cr of KS.crates) scene.remove(cr.mesh); for (const d of KS.drops) scene.remove(d); for (const t of KS.sentries) scene.remove(t.mesh);
  scene.add(crateWarm);
  crateN = 0; Object.assign(KS, { inv: {}, uav: [0, 0], cuav: [0, 0], chopper: null, missile: null, selecting: false, crates: [], drops: [], bombs: [], sentries: [] });
  $('airmap').classList.add('hidden'); $('chopperHud').style.display = 'none';
}
export function callUAV(team, by) {
  KS.uav[team] = match.time + KSR.uavTime; SND.uav();
  if (team === player.team) banner(by.isPlayer ? 'UAV ONLINE' : `UAV ONLINE · ${by.name.toUpperCase()}`); else banner('ENEMY UAV ONLINE', true);
  queue({ t: 'ks', k: 'uav', tm: team, by: by.nid }); // (online: the host turns it on for everyone)
}
const used = id => { (match.ksUsed ||= {})[id] = (match.ksUsed[id] || 0) + 1; }; // the streaks you called this match (results, Records)
export const jammed = team => KS.cuav[1 - team] > match.time; // an enemy Counter-UAV: no minimap, no UAV
export function callCUAV(team, by) {
  KS.cuav[team] = match.time + KSR.cuavTime; SND.uav();
  if (team === player.team) banner(by.isPlayer ? 'COUNTER-UAV ONLINE' : `COUNTER-UAV ONLINE · ${by.name.toUpperCase()}`); else banner('ENEMY COUNTER-UAV · MINIMAP JAMMED', true);
  queue({ t: 'ks', k: 'cuav', tm: team, by: by.nid }); // (online: the host turns it on for everyone)
}
export function activateStreak(id) {
  if (KS.selecting || ((id === 'chopper' || id === 'missile') && remote()) || (id === 'final' && NET.on)) return;
  if (id === 'uav') { if (NET.client) send({ t: 'ks', k: 'uav' }); else callUAV(player.team, player); }
  else if (id === 'cuav') { if (NET.client) send({ t: 'ks', k: 'cuav' }); else callCUAV(player.team, player); }
  else if (id === 'final') { banner('FINAL STRIKE'); view.hurtT = 2; for (let i = 0; i < 4; i++) setTimeout(() => SND.boom(8 + i * 10), i * 250); for (const c of chars) if (c.alive && foe(c, player)) damage(c, 9999, player, false, 'final'); // every enemy, then the match is yours
    if (FFA) player.kills = Math.max(player.kills, MODE.limit); else match.score[player.team] = Math.max(MODE.limit, match.score[1 - player.team] + 1); endMatch(); }
  else if (id === 'jugg') { if (player.jugg) return; player.jugg = true; ggNext('lmg'); banner('JUGGERNAUT'); SND.levelUp?.(); if (NET.client) send({ t: 'ks', k: 'jugg' }); } // (online: the host, which decides damage, marks you armored)
  else if (id === 'care') { let pos = player.pos.clone().add(new V3(-Math.sin(player.yaw) * 2, 0, -Math.cos(player.yaw) * 2)); if (blocked(new V3(pos.x, 0, pos.z), 1)) pos = player.pos.clone(); dropCrate(pos, player); banner('CARE PACKAGE INBOUND'); }
  else if (PICK[id]) { KS.selecting = id; W.firing = false; document.exitPointerLock?.(); $('airTitle').textContent = `${PICK[id]} · choose the target`; $('airHelp').textContent = { air: 'Click a spot. 3 bombs land in a line along the direction you are facing.', mortar: 'Click a spot. 8 shells land scattered around it.', bomber: 'Click a spot. 10 bombs fall in a line through it, along the direction you are facing.' }[id] + ' Esc cancels.'; $('airmap').classList.remove('hidden'); drawAirMap(); }
  else if (id === 'sentry') { const [pos, yaw] = sentrySpot(); if (NET.client) send({ t: 'ks', k: 'sentry', p: [pos.x, pos.y, pos.z].map(r3), y: r3(yaw) }); else placeSentry(player, pos, yaw); } // (online: the host runs every sentry)
  else if (id === 'missile' || id === 'chopper') { id === 'missile' ? startMissile() : startChopper(); if (NET.client) send({ t: 'ks', k: 'call', id }); else queue({ t: 'ks', k: 'call', id, by: player.nid }); } // flown on your own game; everyone else gets the warning
  if (!PICK[id]) { KS.inv[id]--; used(id); } // map-aimed streaks are spent only once a target is chosen
}
const crateGeo = { box: new THREE.BoxGeometry(1.1, .8, 1.1), strap: new THREE.BoxGeometry(1.14, .82, .08) }; const crateMat = { wood: new THREE.MeshStandardMaterial({ ...TEX.wood, color: 0x9a8a6a, roughness: 1 }), strap: std(0xc9a227, { emissive: 0x3a2a00 }) }; // shared by every crate (one per drop leaked GPU memory)
function crateMesh() {
  const m = new THREE.Group(), b = new THREE.Mesh(crateGeo.box, crateMat.wood); b.position.y = .4; b.castShadow = true; m.add(b);
  for (const z of [-.3, .3]) { const st = new THREE.Mesh(crateGeo.strap, crateMat.strap); st.position.set(0, .4, z); m.add(st); }
  return m;
}
const crateWarm = crateMesh(); crateWarm.visible = false; // kept hidden in the scene so the match-start shader warm-up (loop.js) compiles the crate's program: first drop hitched 2.6 s
let crateN = 0;
export function dropCrate(pos, owner, id = `${owner.nid ?? 0}.${++crateN}`) { // owner: the only one who can open it (online, everyone sees it fall)
  if (KS.crates.some(c => c.id === id)) return; // (online: your own crate, echoed back by the host)
  const m = crateMesh();
  m.position.set(clamp(pos.x, -BOUNDS.w / 2 + 2, BOUNDS.w / 2 - 2), 25, clamp(pos.z, -BOUNDS.d / 2 + 2, BOUNDS.d / 2 - 2)); scene.add(m);
  KS.crates.push({ id, owner, mesh: m, t: KSR.careDelay, landed: false, y: Math.max(0, pos.y) });
  tone(140, 1.6, { to: 90, type: 'sawtooth', vol: .05 });
  const msg = { t: 'ks', k: 'crate', id, by: owner.nid, p: [pos.x, pos.y, pos.z].map(r3) }; if (NET.client) { if (owner.isPlayer) send(msg); } else queue(msg);
}
const r3 = x => Math.round(x * 1000) / 1000;
const removeCrate = cr => { scene.remove(cr.mesh); KS.crates.splice(KS.crates.indexOf(cr), 1); };
export function openCrate(i) {
  const r = Math.random(), id = NET.on ? (r < .45 ? 'uav' : r < .75 ? 'mortar' : 'air') : r < .3 ? 'uav' : r < .5 ? 'mortar' : r < .65 ? 'sentry' : r < .8 ? 'air' : r < .9 ? 'missile' : 'chopper'; // (online: what works online)
  const cr = KS.crates[i]; KS.inv[id] = (KS.inv[id] || 0) + 1; removeCrate(cr);
  const msg = { t: 'ks', k: 'open', id: cr.id }; if (NET.client) send(msg); else queue(msg);
  const key = MYSTREAKS.indexOf(id); banner(`${STREAKS[id].name.toUpperCase()} ${key >= 0 ? `· PRESS ${4 + key}` : '· ACTIVATES NOW'}`); SND.ready();
  if (key < 0) { KS.inv[id]--; activateStreak(id); KS.inv[id] = Math.max(0, KS.inv[id] || 0); if (PICK[id]) KS.inv[id] = 1; } // not in this class: use it right away
}
// airstrike target picker: a large top-down map; bombs land 6 m apart along the direction you face
function airToWorld(e) { const r = $('airCanvas').getBoundingClientRect(); return new V3((e.clientX - r.left) / r.width * BOUNDS.w - BOUNDS.w / 2, 0, (e.clientY - r.top) / r.height * BOUNDS.d - BOUNDS.d / 2); }
const ax = x => (x + BOUNDS.w / 2) * 480 / BOUNDS.w, az = z => (z + BOUNDS.d / 2) * 480 / BOUNDS.w; // world → air-map pixels (480 × 360, maps are 4:3)
function drawAirMap(hover) {
  const x = $('airCanvas').getContext('2d'); x.imageSmoothingEnabled = false; x.drawImage(mmBg, 0, 0, 480, 360);
  for (const c of chars) if (c.alive && (!foe(c, player) || (KS.uav[player.team] > match.time && !jammed(player.team)))) { x.fillStyle = c.isPlayer ? '#F2F3F5' : foe(c, player) ? '#EF4444' : '#4F9DFF'; x.beginPath(); x.arc(ax(c.pos.x), az(c.pos.z), c.isPlayer ? 6 : 4, 0, 7); x.fill(); }
  if (hover) { x.strokeStyle = '#F5A623'; x.lineWidth = 2; const ring = (p, r) => { x.beginPath(); x.arc(ax(p.x), az(p.z), r * 480 / BOUNDS.w, 0, 7); x.stroke(); };
    for (const b of strikePlan(KS.selecting, hover)) ring(b.pos, KS.selecting === 'mortar' ? .8 : b.r);
    if (KS.selecting === 'mortar') { x.setLineDash([6, 5]); ring(hover, KSR.mortarSpread + KSR.mortarRadius); x.setLineDash([]); } }
}
$('airCanvas').addEventListener('mousemove', e => drawAirMap(airToWorld(e)));
// where each bomb / shell of a map-aimed streak lands (the hover preview uses the same plan, minus the mortar's randomness)
function strikePlan(id, t, f = new V3(-Math.sin(player.yaw), 0, -Math.cos(player.yaw)), by = player, delay = 0) {
  if (id === 'mortar') return Array.from({ length: KSR.mortarCount }, (_, i) => { const a = rnd(0, 6.3), d = Math.sqrt(Math.random()) * KSR.mortarSpread;
    return { pos: t.clone().add(new V3(Math.cos(a) * d, 0, Math.sin(a) * d)), t: 2.6 + delay + i * rnd(.25, .5), by, r: KSR.mortarRadius, dmg: KSR.mortarDamage, k: .85, src: 'mortar', whistle: true }; });
  if (id === 'bomber') return Array.from({ length: KSR.bomberCount }, (_, i) => { const o = (i - (KSR.bomberCount - 1) / 2) * KSR.bomberGap;
    return { pos: t.clone().addScaledVector(f, o), t: KSR.airDelay + delay + i * .14, by, r: KSR.bomberRadius, dmg: KSR.bomberDamage, k: 1.05, src: 'bomber' }; });
  return [-1, 0, 1].map((k, i) => ({ pos: t.clone().addScaledVector(f, k * 6), t: KSR.airDelay + delay + i * .25, by, r: KSR.airRadius, dmg: KSR.airDamage, k: 1.2, src: 'air' }));
}
$('airCanvas').addEventListener('click', e => {
  const id = KS.selecting, at = airToWorld(e), f = new V3(-Math.sin(player.yaw), 0, -Math.cos(player.yaw));
  if (NET.client) send({ t: 'ks', k: 'strike', id, p: [r3(at.x), r3(at.z)], f: [r3(f.x), r3(f.z)] }); else strike(id, at, f, player); // (a friend's strike: the host drops it, and does the damage)
  KS.inv[id]--; used(id); KS.selecting = false; $('airmap').classList.add('hidden'); banner({ air: 'AIRSTRIKE INBOUND', mortar: 'MORTARS INBOUND', bomber: 'CARPET BOMBER INBOUND' }[id]); id === 'mortar' ? tone(300, .5, { to: 200, type: 'square', vol: .05 }) : SND.jets(); lock();
});
addEventListener('keydown', e => { if (e.code === 'Escape' && KS.selecting) { closePicker(); lock(); } }); // Esc only cancels the strike (the streak is kept), no pause
export function botAirstrike(by, id = 'air') {
  const foes = chars.filter(c => c.alive && foe(c, by)); if (!foes.length) return;
  const t = pick(foes).pos.clone(), a = rnd(0, Math.PI * 2); strike(id, t, new V3(Math.cos(a), 0, Math.sin(a)), by, .8);
  strikeBanner(id, by);
}
const strikeBanner = (id, by) => { const what = { mortar: 'MORTARS', bomber: 'CARPET BOMBER' }[id] || 'AIRSTRIKE'; banner(by.team === player.team ? `${what} INBOUND · ${by.name.toUpperCase()}` : `ENEMY ${what} INBOUND`, by.team !== player.team); if (id !== 'mortar') SND.jets(); };
function strike(id, t, f, by, delay = 0) { // the host (or offline): the bombs fall here and do damage; friends get the same bombs to watch
  const plan = strikePlan(id, t, f, by, delay); KS.bombs.push(...plan);
  queue({ t: 'ks', k: 'bombs', id, by: by.nid, b: plan.map(b => [r3(b.pos.x), r3(b.pos.z), r3(b.t)]) });
}
const MISSILE = { r: KSR.missileRadius, dmg: KSR.missileDamage, k: 1.5, src: 'missile' };
const callBanner = (id, by) => { const n = STREAKS[id].name.toUpperCase(); banner(foe(by, player) ? `ENEMY ${n}` : `${n} · ${by.name.toUpperCase()}`, foe(by, player)); };
// ---------- online: a friend's request on the host, the host's word on a friend's game (net/sync.js) ----------
const fin = (a, n) => Array.isArray(a) && a.length === n && a.every(Number.isFinite);
export function ksHost(m, c) { // host: a friend used a streak (their game counted it from the host's kills)
  if (!c || !c.alive) return;
  const sid = { strike: m.id, call: m.id, crate: 'care' }[m.k] ?? m.k; // which streak this is (missile: its impact)
  if (STREAKS[sid] && (c.best ?? 0) < STREAKS[sid].kills - 1) { if (!(c.kc > 0 && ['uav', 'mortar', 'air'].includes(sid))) return; c.kc--; } // shortcut: checks the friend reached that streak once this match (-1: Hardline) or opened a crate, not how many times they used it
  if (m.k === 'uav') callUAV(c.team, c);
  else if (m.k === 'cuav') callCUAV(c.team, c);
  else if (m.k === 'jugg') c.jugg = true;
  else if (m.k === 'strike' && PICK[m.id] && fin(m.p, 2) && fin(m.f, 2)) { const t = new V3(clamp(m.p[0], -BOUNDS.w / 2, BOUNDS.w / 2), 0, clamp(m.p[1], -BOUNDS.d / 2, BOUNDS.d / 2)); strike(m.id, t, new V3(m.f[0], 0, m.f[1]).normalize(), c); strikeBanner(m.id, c); }
  else if (m.k === 'crate' && fin(m.p, 3) && typeof m.id === 'string') dropCrate(new V3(...m.p), c, m.id.slice(0, 16));
  else if (m.k === 'sentry' && fin(m.p, 3) && Number.isFinite(m.y) && c.pos.distanceTo(new V3(...m.p)) < 4) placeSentry(c, new V3(...m.p), m.y);
  else if (m.k === 'missile' && fin(m.p, 3)) { const at = new V3(clamp(m.p[0], -BOUNDS.w / 2, BOUNDS.w / 2), clamp(m.p[1], 0, 100), clamp(m.p[2], -BOUNDS.d / 2, BOUNDS.d / 2)); explode(at, c, MISSILE); queue({ t: 'ks', k: 'boom', p: [at.x, at.y, at.z].map(r3), by: c.nid }); }
  else if (m.k === 'call' && (m.id === 'missile' || m.id === 'chopper')) { callBanner(m.id, c); queue({ t: 'ks', k: 'call', id: m.id, by: c.nid }); }
  else if (m.k === 'open') { const cr = KS.crates.find(x => x.id === m.id && x.owner === c); if (cr) { removeCrate(cr); c.kc = (c.kc || 0) + 1; queue({ t: 'ks', k: 'open', id: cr.id }); } } // kc: a crate's streak the friend may now use
}
export function ksEvent(ev, byNid) { // a friend: what the host started
  const by = byNid(ev.by);
  if (ev.k === 'uav' && by && (ev.tm === 0 || ev.tm === 1)) callUAV(ev.tm, by);
  else if (ev.k === 'cuav' && by && (ev.tm === 0 || ev.tm === 1)) callCUAV(ev.tm, by);
  else if (ev.k === 'bombs' && by && PICK[ev.id] && Array.isArray(ev.b)) { // to watch only: the host's bombs do the damage
    for (const b of ev.b) if (fin(b, 3)) KS.bombs.push({ ...strikePlan(ev.id, new V3(b[0], 0, b[1]), undefined, by)[0], pos: new V3(b[0], 0, b[1]), t: b[2], vis: true });
    if (by !== player) strikeBanner(ev.id, by); }
  else if (ev.k === 'crate' && by && fin(ev.p, 3)) dropCrate(new V3(...ev.p), by, String(ev.id));
  else if (ev.k === 'open') { const cr = KS.crates.find(x => x.id === ev.id); if (cr) removeCrate(cr); }
  else if (ev.k === 'sentry' && by && fin(ev.p, 3) && Number.isFinite(ev.y)) placeSentry(by, new V3(...ev.p), ev.y, true);
  else if (ev.k === 'boom' && by && by !== player && fin(ev.p, 3)) explode(new V3(...ev.p), by, { ...MISSILE, vis: true });
  else if (ev.k === 'call' && by && by !== player && STREAKS[ev.id]) callBanner(ev.id, by);
}
function explode(pos, by, { r = KSR.airRadius, dmg = KSR.airDamage, k = 1.2, src = 'air', vis = false } = {}) {
  if (!vis) for (const c of chars) {
    if (!c.alive || !foe(c, by)) continue;
    const d = chest(c).distanceTo(pos.clone().setY(Math.max(1, pos.y))); if (d < r) { const k = damage(c, dmg * (1 - d / r * .7), by, false, src, pos); if (by.isPlayer) hitmarker(k ? 'kill' : 'body'); }
  }
  explosion(pos, k);
  for (let i = 0; i < 2; i++) burst(pos.clone().setY(Math.max(.5, pos.y)), new V3(0, 1, 0), i ? 'concrete' : 'metal');
  flashLight.position.copy(pos).setY(Math.max(3, pos.y + 2)); flashLight.intensity = 80 * k * flashK();
  const dist = pos.distanceTo(camera.position); SND.boom(dist); if (S.shake) view.shake = Math.max(view.shake, clamp(3.2 * k - dist / 12, 0, 3));
}
// ---------- sentry gun: tripod turret placed in front of you, tracks and shoots enemies it can see ----------
const sentryMat = { body: std(0x3a3e3a, { metalness: .4, roughness: .55 }), dark: std(0x1c1d1f, { metalness: .6, roughness: .4 }), lamp: new THREE.MeshBasicMaterial({ color: 0x4f9dff }), flash: new THREE.SpriteMaterial({ map: flashTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }) };
const sentryGeo = { leg: new THREE.CylinderGeometry(.025, .02, .9), post: new THREE.CylinderGeometry(.05, .05, .25), body: new THREE.BoxGeometry(.3, .24, .42), ammo: new THREE.BoxGeometry(.2, .14, .2), barrel: new THREE.CylinderGeometry(.03, .03, .55, 10), shield: new THREE.BoxGeometry(.34, .3, .03), lamp: new THREE.BoxGeometry(.04, .04, .04) }; // shared by every sentry
function sentrySpot() { const f = new V3(-Math.sin(player.yaw), 0, -Math.cos(player.yaw)); let pos = player.pos.clone().addScaledVector(f, 1.6); if (blocked(pos, 1.2)) pos = player.pos.clone(); pos.y = player.pos.y; return [pos, player.yaw]; }
function placeSentry(by, pos, yaw, vis = false) { // vis: a friend's copy of the host's sentry (turns and fires to watch; the host's does the damage)
  const m = new THREE.Group(), head = new THREE.Group(), add = (par, geo, mat, x, y, z, rx = 0, rz = 0) => { const o = new THREE.Mesh(geo, mat); o.position.set(x, y, z); o.rotation.set(rx, 0, rz); o.castShadow = true; par.add(o); return o; };
  for (let i = 0; i < 3; i++) { const a = i / 3 * Math.PI * 2, leg = add(m, sentryGeo.leg, sentryMat.dark, Math.cos(a) * .28, .4, Math.sin(a) * .28); leg.lookAt(0, 1.2, 0); leg.rotateX(Math.PI / 2); }
  add(m, sentryGeo.post, sentryMat.dark, 0, .82, 0); head.position.y = .98; m.add(head);
  add(head, sentryGeo.body, sentryMat.body, 0, 0, 0); add(head, sentryGeo.ammo, sentryMat.body, .2, -.05, .05);          // receiver, ammo box
  add(head, sentryGeo.barrel, sentryMat.dark, 0, .02, -.45, Math.PI / 2); add(head, sentryGeo.shield, sentryMat.dark, 0, .02, -.16); // barrel, shield
  add(head, sentryGeo.lamp, sentryMat.lamp, 0, .14, .1);
  const fl = new THREE.Sprite(sentryMat.flash); fl.position.set(0, .02, -.75); fl.scale.setScalar(.4); fl.visible = false; head.add(fl);
  m.position.copy(pos); head.rotation.y = yaw; scene.add(m);
  KS.sentries.push({ mesh: m, head, fl, t: KSR.sentryTime, cd: 0, aim: yaw, by, vis }); if (by.isPlayer) banner('SENTRY GUN DEPLOYED'); else if (!foe(by, player)) banner(`SENTRY GUN · ${by.name.toUpperCase()}`);
  if (!vis) queue({ t: 'ks', k: 'sentry', p: [pos.x, pos.y, pos.z].map(r3), y: r3(yaw), by: by.nid }); tone(500, .08, { type: 'square', vol: .06 }); tone(800, .1, { type: 'square', vol: .06, delay: .1 });
}
function sentryStep(tr, h) {
  tr.t -= h; tr.cd -= h; tr.fl.visible = tr.cd > 60 / KSR.sentryRpm - .04;
  const o = tr.mesh.position.clone().setY(tr.mesh.position.y + 1); let best = null, bd = KSR.sentryRange;
  for (const c of chars) { if (!c.alive || !foe(c, tr.by) || (c.isPlayer && has('cold'))) continue; const d = c.pos.distanceTo(tr.mesh.position); if (d < bd && los(o, chest(c))) { bd = d; best = c; } }
  const want = best ? Math.atan2(-(best.pos.x - o.x), -(best.pos.z - o.z)) : tr.aim + Math.sin(match.time * .8) * .02; // idle: slow sweep
  let d = want - tr.head.rotation.y; d = Math.atan2(Math.sin(d), Math.cos(d)); tr.head.rotation.y += clamp(d, -4 * h, 4 * h);
  if (!best || Math.abs(d) > .12 || tr.cd > 0 || match.state !== 'live') return;
  tr.cd += 60 / KSR.sentryRpm; const dir = coneDir(chest(best).sub(o).normalize(), 2.2 * DEG / 2), hit = resolveShot(o, dir, tr.by, KSR.sentryRange + 5);
  if (hit.target && foe(hit.target, tr.by)) { const k = !tr.vis && damage(hit.target, KSR.sentryDmg, tr.by, hit.part === 'head', 'sentry', undefined, dir, hit.part); if (tr.by.isPlayer && k) hitmarker('kill'); burst(hit.point, null, 'flesh'); }
  else if (hit.normal) { burst(hit.point, hit.normal, hit.surf); decal(hit.point, hit.normal); }
  tracer(o.clone().addScaledVector(dir, .7), hit.point); SND.farShot(o, 'lmg');
}
// ---------- guided missile: launched high above the map, you steer it down; click to boost ----------
function startMissile() {
  KS.missile = { pos: new V3(player.pos.x * .4, 95, player.pos.z * .4 + 18), yaw: player.yaw, pitch: -1.2, t: KSR.missileTime, trail: 0 };
  W.firing = W.adsHeld = false; banner('GUIDED MISSILE AWAY'); SND.jets(); showBody(); $('chopperHud').style.display = 'block'; $('remoteLabel').textContent = `Guided missile · steer with the mouse · ${keyOf('fire')} to boost`;
}
export function endMissile() { KS.missile = null; $('chopperHud').style.display = 'none'; hideBody(); }
function missileStep(h) {
  const m = KS.missile, sp = W.firing ? KSR.missileBoost : KSR.missileSpeed, d = fromAngles(m.yaw, m.pitch), step = sp * h; m.t -= h;
  let hit = worldHit(m.pos, d, step); const near = chars.find(c => c.alive && foe(c, player) && chest(c).distanceTo(m.pos) < 1.4);
  if ((m.trail -= h) <= 0) { m.trail = .03; puff(m.pos.clone().addScaledVector(d, -1.5), 0xbab4aa, { size: .5, grow: 3, life: 2.5, rise: .2, alpha: .45 }); }
  if (hit || near || m.t <= 0 || m.pos.y < .3) { const at = hit ? m.pos.clone().addScaledVector(d, hit.t) : m.pos.clone(); endMissile();
    explode(at, player, { ...MISSILE, vis: NET.client }); const p = [at.x, at.y, at.z].map(r3); // a friend's missile: the host's copy of the blast does the damage
    if (NET.client) send({ t: 'ks', k: 'missile', p }); else queue({ t: 'ks', k: 'boom', p, by: player.nid }); return; }
  m.pos.addScaledVector(d, step);
}
const showBody = () => { if (view.playerBody) { player.mesh = view.playerBody; view.playerBody.visible = true; view.playerBody.userData.gun.visible = true; view.playerBody.userData.deadT = 0; view.playerBody.rotation.set(0, player.yaw, 0); } };
const hideBody = () => { if (player.alive && view.playerBody) { view.playerBody.visible = false; view.playerBody.userData.gun.visible = false; player.mesh = null; } };
function startChopper() {
  KS.chopper = { t: KSR.chopperTime, ang: Math.atan2(player.pos.z, player.pos.x), yaw: player.yaw, pitch: -.75, fireCd: 0, ammo: KSR.chopperAmmo };
  W.firing = false; W.adsHeld = false; banner('CHOPPER GUNNER ONLINE'); SND.jets(); showBody();
  $('chopperHud').style.display = 'block'; $('remoteLabel').textContent = `Chopper gunner · ${keyOf('fire')} to fire`;
}
export function endChopper() {
  KS.chopper = null; $('chopperHud').style.display = 'none'; hideBody();
}
function chopperFire() {
  const c = KS.chopper, o = camera.position.clone(), dir = coneDir(fromAngles(c.yaw, c.pitch), 1.4 * DEG / 2), hit = resolveShot(o, dir, player, 160);
  c.ammo--;
  if (hit.target && foe(hit.target, player)) { const head = hit.part === 'head', k = damage(hit.target, head ? 70 : KSR.chopperDmg, player, head, 'chopper', undefined, dir, hit.part); hitmarker(k ? (head ? 'headkill' : 'kill') : head ? 'head' : 'body'); burst(hit.point, null, 'flesh'); }
  else if (hit.normal) { burst(hit.point, hit.normal, hit.surf); decal(hit.point, hit.normal); }
  if (c.ammo % 2) tracer(o.clone().add(new V3(0, -1.2, 0)), hit.point);
  SND.minigun(); if (S.shake) view.shake = Math.max(view.shake, .25);
}
export function streakStep(h) {
  for (let i = KS.bombs.length - 1; i >= 0; i--) { const b = KS.bombs[i]; b.t -= h;
    if (b.whistle && b.t < 1 && !b.heard) { b.heard = true; tone(2200, 1, { to: 600, type: 'sine', vol: clamp(.12 - b.pos.distanceTo(camera.position) / 400, .02, .1) }); } // incoming-shell whistle
    if (b.t <= 0) { explode(b.pos, b.by, b); KS.bombs.splice(i, 1); } }
  for (let i = KS.sentries.length - 1; i >= 0; i--) { const tr = KS.sentries[i]; sentryStep(tr, h); if (tr.t <= 0) { scene.remove(tr.mesh); KS.sentries.splice(i, 1); } }
  if (KS.missile && match.state === 'live') missileStep(h); else if (KS.missile) endMissile();
  for (const cr of KS.crates) if (!cr.landed) { cr.t -= h; cr.mesh.position.y = cr.y + Math.max(0, cr.t / KSR.careDelay) * 25; cr.mesh.rotation.y += h * .6; if (cr.t <= 0) { cr.landed = true; noise(.3, { freq: 600, to: 120, vol: .3 }); } }
  for (const d of KS.drops) d.rotation.y += h * 2;
  const c = KS.chopper; if (!c) return;
  c.t -= h; c.ang += h * .22; c.fireCd -= h;
  if (match.state === 'live' && W.firing && c.fireCd <= 0 && c.ammo > 0) { chopperFire(); c.fireCd += 60 / KSR.chopperRpm; }
  if (c.t <= 0 || c.ammo <= 0 || match.state !== 'live') endChopper();
}
