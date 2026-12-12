// Mode rules at runtime: win checks, Domination flags, the Hardpoint zone, Kill Confirmed tags, bot objectives.
import * as THREE from 'three';
import { SND } from '../audio/sound.js';
import { FFA, MODE, MODE_ID, foe } from '../config/modes.js';
import { HILL_ORDER, holder, isOver, roundOutcome, tied as isTied, won } from '../config/match-rules.js';
import { match, view } from '../core/state.js';
import { S } from '../core/settings.js';
import { keyOf } from '../config/keys.js';
import { $, V3, esc, pick, rnd } from '../core/util.js';
import { k as held } from '../input/input.js';
import { spawn } from './spawns.js';
import { explosion } from '../render/fx.js';
import { damage } from './match.js';
import { freeAt, findPath } from '../world/nav.js';
import { blocked, los } from '../world/collision.js';
import { chars, chest, player } from './characters.js';
import { banner, callUAV, dropCrate } from './killstreaks.js';
import { endMatch } from './match.js';
import { scene } from '../render/scene.js';
import { MAP, MD, MW, SPAWNS } from '../world/maps.js';
import { clearNades } from './grenades.js';
import { NET, queue } from '../net/sync.js';
import { CLASSES, ggNext, unlocked } from './loadout.js';
import { botSwap } from './bots.js';
import { retint } from '../render/soldiers.js';
import { WEAPONS } from '../config/weapons.js';

// =====================================================================
// MATCH STATE
// =====================================================================

export const TEAMCOL = ['#4F9DFF', '#F5A623'];
export const ffaPlace = () => 1 + chars.filter(c => c !== player && c.kills > player.kills).length;
export const tied = () => isTied(FFA, match.score, chars.map(c => c.kills));
export const playerWon = () => won(FFA, match.score, player.team, ffaPlace());
export function checkEnd() {
  if (match.state === 'live' && isOver({ ffa: FFA, mode: MODE_ID, limit: MODE.limit, score: match.score, kills: chars.map(c => c.kills), overtime: match.overtime })) endMatch();
}
// --- Domination: 3 flags on the centre line (same spots on every map: open ground, point-symmetric) ---
const DOM = { radius: 4.5, capTime: 5, tick: 2.5, catchUp: 2 };
const letterTex = n => { const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
  g.strokeStyle = '#fff'; g.lineWidth = 8; g.beginPath(); g.arc(64, 64, 52, 0, 7); g.stroke(); g.fillStyle = '#fff'; g.font = '700 64px Inter, system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(n, 64, 68);
  return new THREE.CanvasTexture(c); };
const SPOTS = MAP.data?.flags || [[-24, 0], [0, 0], [24, 0]]; // (model maps bring their own spots)
function zone(x, z, n) {
  const pos = new V3(x, 0, z), ring = new THREE.Mesh(new THREE.RingGeometry(DOM.radius - .2, DOM.radius, 64), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: .75, depthWrite: false }));
  const disc = new THREE.Mesh(new THREE.CircleGeometry(DOM.radius - .2, 64), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: .1, depthWrite: false }));
  for (const m of [ring, disc]) { m.rotation.x = -Math.PI / 2; m.position.copy(pos).setY(.03); scene.add(m); }
  const icon = new THREE.Sprite(new THREE.SpriteMaterial({ map: letterTex(n), depthTest: false, transparent: true, sizeAttenuation: false })); icon.scale.setScalar(.045); icon.position.copy(pos).setY(4.2); icon.renderOrder = 10; scene.add(icon); // fixed on-screen size, seen through walls
  return { n, pos, owner: -1, capTeam: -1, prog: 0, ring, disc, icon };
}
export const FLAGS = MODE_ID === 'dom' ? SPOTS.map(([x, z], i) => zone(x, z, 'ABC'[i])) : []; // (Hardpoint: holds just the live zone)
const owned = k => FLAGS.filter(g => g.owner === k).length;
export const catchUp = t => MODE_ID === 'dom' && owned(t) < owned(1 - t), CATCH_UP = DOM.catchUp; // Domination: this team holds fewer flags, so it captures faster (the HUD shows it)
// --- Hardpoint: one zone at a time, moving centre → A → C every minute; the team alone in it scores each second ---
export const HP = { move: 60, tick: 1, warn: 15 }, HILLS = MODE_ID === 'hp' || MODE_ID === 'dz' || MODE_ID === 'hq' ? HILL_ORDER.map(i => zone(...SPOTS[i], 'ABC'[i])) : [], HILL = { i: 0, t: HP.move, acc: 0, dz: 0 };
export const nextHill = () => HILLS[(HILL.i + 1) % HILLS.length], hillSoon = () => HILL.t < HP.warn; // the zone after this one, shown (faint) for the live one's last 15 s
export function setHill(i, t = HP.move) { // (online: the host's zone)
  if (HILL.i !== i || !FLAGS.length) {
    const moved = FLAGS.length && match.state === 'live'; HILL.i = i; FLAGS[0] = HILLS[i]; setFlag(HILLS[i], -1, -1, 0);
    if (moved) { banner(`${MODE.short.toUpperCase()} MOVED · ${HILLS[i].n}`); SND.click(); }
  }
  HILL.t = t; showHills();
}
function showHills() {
  const nx = hillSoon() && nextHill();
  HILLS.forEach(z => { const on = z === FLAGS[0], pre = z === nx; z.ring.visible = z.disc.visible = z.icon.visible = on || pre;
    z.ring.material.opacity = on ? .75 : .3; z.disc.material.opacity = on ? .1 : .03; z.icon.material.opacity = on ? 1 : .45; });
}
if (HILLS.length) setHill(0);
// --- Kill Confirmed: glowing tags dropped by the fallen ---
export const BANKS = MODE_ID === 'grind' ? [SPOTS[0], SPOTS[2]].map(([x, z], i) => zone(x, z, 'AC'[i])) : []; // Grind: where carried tags score
const ends = [...SPOTS].sort((a, b) => a[0] - b[0]); // Capture the Flag: team 0's home is the low-x edge
export const BASES = MODE_ID === 'ctf' ? [ends[0], ends[ends.length - 1]].map(([x, z], t) => { const b = zone(x, z, 'F'); b.owner = t; flagColor(b); return b; }) : [];
const flagMesh = t => { const g = new THREE.Group(), pole = new THREE.Mesh(new THREE.CylinderGeometry(.03, .03, 2.2), new THREE.MeshStandardMaterial({ color: 0xc8c8c8, metalness: .8, roughness: .3 }));
  const cloth = new THREE.Mesh(new THREE.PlaneGeometry(.8, .5), new THREE.MeshStandardMaterial({ color: TEAMCOL[t], emissive: TEAMCOL[t], emissiveIntensity: .6, side: THREE.DoubleSide }));
  pole.position.y = 1.1; cloth.position.set(.4, 1.95, 0); g.add(pole, cloth); scene.add(g); return g; };
export const CTF = BASES.map((b, t) => ({ team: t, pos: b.pos.clone(), carrier: null, dropT: -1, mesh: flagMesh(t) })); // dropT < 0: on its stand
const ctfHome = f => { f.carrier = null; f.dropT = -1; f.pos.copy(BASES[f.team].pos); };
function ctfStep() {
  for (const f of CTF) {
    const c = f.carrier, mine = f.team === player.team;
    if (c && !c.alive) { f.carrier = null; f.dropT = match.time; f.pos.copy(c.pos); banner(mine ? 'YOUR FLAG IS DOWN · GO RETURN IT' : 'THEIR FLAG IS DOWN', mine); SND.click(); }
    else if (c) { f.pos.copy(c.pos); const home = CTF[c.team];
      if (inZone(c, BASES[c.team]) && home.dropT < 0 && !home.carrier) { match.score[c.team]++; c.caps++; ctfHome(f); banner(mine ? 'THEY CAPTURED YOUR FLAG' : 'FLAG CAPTURED', mine); mine ? SND.click() : SND.ready(); checkEnd(); } } // scores only while your own flag is home
    else { const t = chars.find(o => o.alive && !o.bench && Math.hypot(o.pos.x - f.pos.x, o.pos.z - f.pos.z) < 1.4 && Math.abs(o.pos.y - f.pos.y) < 1.8);
      if (t && t.team !== f.team) { f.carrier = t; f.dropT = -1; banner(t.isPlayer ? 'YOU HAVE THEIR FLAG · TAKE IT HOME' : mine ? 'YOUR FLAG IS TAKEN' : 'WE HAVE THEIR FLAG', mine); mine ? SND.click() : SND.ready(); }
      else if (f.dropT >= 0 && (t || match.time - f.dropT > 20)) { ctfHome(f); banner(mine ? 'YOUR FLAG IS BACK' : 'THEIR FLAG IS BACK', !mine); } } // touched by its own team, or 20 s on the ground
    f.mesh.position.copy(f.pos); if (f.carrier) f.mesh.position.y += .5; f.mesh.visible = f.carrier !== player; f.mesh.children[1].rotation.y = Math.sin(match.time * 4 + f.team) * .35; // (your own carried flag would sit in your face)
  }
}
export const TAGS = [], tagGeo = new THREE.BoxGeometry(.16, .22, .03), tagMat = TEAMCOL.map(c => new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 1.4, metalness: .6, roughness: .3 }));
let tagN = 0; // (online: tags are named by the host's count, so a friend's game knows which one was taken)
export function dropTag(v, id = ++tagN, pos = v.pos) { const mesh = new THREE.Mesh(tagGeo, tagMat[v.team & 1]); mesh.position.copy(pos).setY(.8); scene.add(mesh); TAGS.push({ id, pos: pos.clone(), team: v.team & 1, mesh, t: match.time }); queue({ t: 'kc', k: 'drop', id, p: pos.toArray().map(r3), tm: v.team & 1 }); }
function takeTag(tg, c) { // c: who grabbed it (null: it timed out)
  if (c && c.team !== tg.team && BANKS.length) { c.carry = (c.carry || 0) + 1; if (c.isPlayer) { banner(`TAG · CARRYING ${c.carry}`); SND.ready(); } } // Grind: it counts once banked
  else if (c && c.team !== tg.team) { if (!NET.client) { match.score[c.team]++; c.tags++; } if (c.isPlayer) { banner('KILL CONFIRMED'); SND.ready(); } }
  else if (c) { if (!NET.client) c.denies++; if (c.isPlayer) { banner('KILL DENIED'); SND.click(); } }
  scene.remove(tg.mesh); TAGS.splice(TAGS.indexOf(tg), 1); queue({ t: 'kc', k: 'take', id: tg.id, by: c ? c.nid : -1 });
}
const spinTags = h => TAGS.forEach((tg, i) => { tg.mesh.rotation.y += h * 3; tg.mesh.position.y = .8 + Math.sin(match.time * 3 + i) * .08; });
export function kcEvent(ev, byNid) { // a friend: a tag the host dropped, or one someone took
  if (ev.k === 'drop' && Array.isArray(ev.p) && ev.p.length === 3 && ev.p.every(Number.isFinite) && !TAGS.some(t => t.id === ev.id)) dropTag({ team: ev.tm }, ev.id, new V3(...ev.p));
  else if (ev.k === 'take') { const tg = TAGS.find(t => t.id === ev.id); if (tg) takeTag(tg, byNid(ev.by) || null); }
}
export const clientModeStep = h => { sdTick(h); spinTags(h); }; // a friend's game: what only shows (the host decides)
export function resetMode() {
  for (const t of TAGS) scene.remove(t.mesh); TAGS.length = 0; tagN = 0;
  for (const f of FLAGS) { Object.assign(f, { owner: -1, capTeam: -1, prog: 0 }); flagColor(f); } DOM.acc = 0;
  for (const f of CTF) ctfHome(f);
  if (HILLS.length) { setHill(0); HILL.acc = HILL.dz = 0; }
  if (MODE.sharp) { match.sharpGun = pick(SHARP); match.sharpT = 45; }
  if (MODE_ID === 'vip') { for (const c of chars) c.vip = false; match.vipT = [2, 2]; } // the first VIPs 2 s in
  if (MODE.juggm) { for (const c of chars) { c.jugg = false; c.wid0 = null; } Object.assign(match, { juggC: null, juggNext: null, juggT: 3 }); } // the first Juggernaut 3 s in
  for (const c of chars) c.bench = !!MODE.surv && !c.isPlayer; if (MODE.surv) { match.wave = 0; match.waveT = 3; match.overT = 2.5; } // Survival: everyone sits out until their wave
  if (MODE.inf) { match.infMe = false; for (const c of chars) { c.team = 0; if (c.mesh) retint(c.mesh, 0); } const bots = chars.filter(c => !c.isPlayer); for (let i = 0; i < Math.max(1, Math.round(chars.length / 6)); i++) infect(bots.splice(Math.floor(rnd(0, bots.length)), 1)[0], true); } // (2 of 12 start infected)
  if (SDM) { Object.assign(SD, { att: Math.random() < .5 ? 0 : 1, round: 0, post: 0, hist: [], clutchR: -1 }); newRound(); }
}
export function setFlag(f, owner, capTeam, prog) { const re = f.owner !== owner; Object.assign(f, { owner, capTeam, prog }); if (re) flagColor(f); } // online: the host's flag state
function flagColor(f) { const c = f.owner < 0 ? 0xffffff : new THREE.Color(TEAMCOL[f.owner]).getHex(); f.ring.material.color.setHex(c); f.disc.material.color.setHex(c); f.icon.material.color.setHex(c); }
const inZone = (c, f) => c.alive && Math.hypot(c.pos.x - f.pos.x, c.pos.z - f.pos.z) < DOM.radius && c.pos.y < 3;
export const hqWait = c => MODE_ID === 'hq' && FLAGS[0]?.owner === c.team; // Headquarters: no respawns while your team holds it
function hqStep(h) { // capture in 10 s alone; held: 1 a second; the other side alone in it for 10 s destroys it and it moves on
  const f = FLAGS[0], n = [0, 0]; for (const c of chars) if (inZone(c, f)) n[c.team]++; const t = holder(n);
  if (f.owner < 0) { if (t >= 0) { if (f.capTeam !== t) setFlag(f, -1, t, 0); else if ((f.prog += h / 10) >= 1) { setFlag(f, t, t, 1); for (const c of chars) if (c.team === t && inZone(c, f)) c.caps++; banner(t === player.team ? 'HQ CAPTURED · NO RESPAWNS WHILE YOU HOLD IT' : 'ENEMY HQ · DESTROY IT', t !== player.team); t === player.team ? SND.ready() : SND.click(); } }
    else if (!n[0] && !n[1] && f.prog > 0) f.prog = Math.max(0, f.prog - h * .2); return; }
  const e = 1 - f.owner; if (t === e) { if (f.capTeam !== e) f.capTeam = e, f.prog = 0; if ((f.prog += h / 10) >= 1) { const was = f.owner; for (const c of chars) if (c.team === e && inZone(c, f)) c.caps++; banner(was === player.team ? 'HQ LOST' : 'HQ DESTROYED', was === player.team); setHill((HILL.i + 1) % HILLS.length); for (const c of chars) if (c.team === was && !c.alive) c.respawnT = Math.min(c.respawnT, 2); return; } }
  else if (f.capTeam !== f.owner) { f.capTeam = f.owner; f.prog = 1; }
  if ((HILL.acc += h) >= HP.tick) { HILL.acc -= HP.tick; match.score[f.owner]++; checkEnd(); }
}
function hillStep(h) {
  if (MODE_ID === 'hq') return hqStep(h);
  if ((HILL.t -= h) <= 0) setHill((HILL.i + 1) % HILLS.length); else showHills();
  const f = FLAGS[0], n = [0, 0]; for (const c of chars) if (inZone(c, f)) n[c.team]++;
  const t = holder(n); if (t !== f.owner) setFlag(f, t, t, t >= 0 ? 1 : 0); // contested or empty: white
  if ((HILL.acc += h) < HP.tick) return; HILL.acc -= HP.tick;
  if (t >= 0 && MODE_ID === 'dz' && ++HILL.dz % 20 === 0) { if (player.team === t && inZone(player, f)) dropCrate(f.pos.clone(), player); else callUAV(t, chars.find(c => c.team === t && inZone(c, f))); } // Drop Zone: a care package every 20 s held (bots get a UAV)
  if (t >= 0) { match.score[t]++; for (const c of chars) if (c.team === t && inZone(c, f)) c.caps++; checkEnd(); } // (caps: seconds on the hill)
}
const juggIcon = MODE.juggm ? (() => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: letterTex('J'), color: 0xff4d4d, depthTest: false, transparent: true, sizeAttenuation: false })); s.scale.setScalar(.045); s.renderOrder = 10; s.visible = false; scene.add(s); return s; })() : null; // seen through walls
const vipIcon = MODE_ID === 'vip' ? [0, 1].map(t => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: letterTex('V'), color: TEAMCOL[t], depthTest: false, transparent: true, sizeAttenuation: false })); s.scale.setScalar(.065); s.renderOrder = 10; s.visible = false; scene.add(s); return s; }) : null; // seen through walls, in the team's colour
function vipStep() { // VIP: one marked soldier per team; a dead VIP hands over to a random living teammate 3 s later
  for (const t of [0, 1]) { const v = chars.find(c => c.vip && c.team === t), ic = vipIcon[t];
    if (v?.alive) { ic.visible = v !== player; ic.position.copy(v.pos).setY(v.pos.y + 3); continue; }
    ic.visible = false; if (v) { v.vip = false; match.vipT[t] = match.time + 3; }
    const a = chars.filter(c => c.alive && c.team === t); if (match.time >= match.vipT[t] && a.length) { const n = pick(a); n.vip = true; if (n === player) banner('YOU ARE THE VIP'); else if (n.team === player.team) banner(`${n.name.toUpperCase()} IS YOUR VIP`); } } }
export function makeJugg(c) { // Juggernaut mode: c takes the armour (35% damage) and the LMG, at full health
  for (const o of chars) if (o.jugg && o !== c) { o.jugg = false; if (!o.isPlayer && o.wid0) o.wid = o.wid0; }
  c.jugg = true; c.hp = 100; match.juggC = c;
  if (c.isPlayer) { ggNext('lmg'); banner('YOU ARE THE JUGGERNAUT'); SND.ready(); } else { c.wid0 ??= c.wid; c.wid = 'lmg'; botSwap(c, 'lmg'); c.mag = c.G.mag; banner(`${c.name.toUpperCase()} IS THE JUGGERNAUT`, true); }
}
function juggStep() { // whoever kills the Juggernaut becomes it; nobody did (a fall, a streak): someone at random 5 s later
  const j = match.juggC; if (j?.alive && j.jugg) { juggIcon.visible = j !== player; juggIcon.position.copy(j.pos).setY(j.pos.y + 3); return; } // (above the name tag)
  juggIcon.visible = false; if (j) { j.jugg = false; if (!j.isPlayer && j.wid0) j.wid = j.wid0; match.juggC = null; match.juggT = match.time + 5; }
  const n = match.juggNext; match.juggNext = null; if (n?.alive) return makeJugg(n);
  if (match.time >= match.juggT) { const a = chars.filter(c => c.alive); if (a.length) makeJugg(pick(a)); }
}
const SHARP = ['ar', 'br', 'smg', 'smg2', 'lmg', 'dmr', 'sr', 'sg']; // Sharpshooter: the guns it rotates through
export function infect(c, first) { // Infected: c joins the infected (knife only from their next life)
  c.team = 1; if (c.mesh) retint(c.mesh, 1); if (c.isPlayer) { match.infMe = true; banner('YOU ARE INFECTED', true); } else { c.wid = 'pistol'; if (first) c.mag = 0; }
}
function survStep(h) { // Survival: the next wave once this one is down; your death ends it
  if (!player.alive) { if ((match.overT -= h) <= 0) endMatch(); return; }
  const foes = chars.filter(c => foe(c, player)); if (foes.some(c => !c.bench) || (match.waveT -= h) > 0) return;
  match.wave++; match.waveT = 4; match.score[0] = match.wave - 1; player.hp = 100; banner(`WAVE ${match.wave}`); SND.click();
  for (const c of foes.slice(0, Math.min(foes.length, match.wave + 1))) { c.bench = false; spawn(c); }
}
export function modeStep(h) {
  if (MODE.surv) return survStep(h);
  if (MODE.inf) { const n = chars.filter(c => c.team === 0).length; match.score[0] = n; match.score[1] = chars.length - n; if (!n && match.state === 'live') endMatch(); } // score: survivors vs infected
  if (MODE.sharp && !NET.client && (match.sharpT -= h) <= 0) { match.sharpT = 45; const g = match.sharpGun = pick(SHARP.filter(x => x !== match.sharpGun)); banner(`NEW GUN · ${WEAPONS[g].name.toUpperCase()}`); SND.click(); // everyone at once, full ammo
    for (const c of chars) if (c.isPlayer) { if (c.alive) ggNext(g); } else { c.wid = g; if (c.alive) { botSwap(c, g); c.mag = c.G.mag; } } }
  if (SDM) return sdStep(h);
  if (MODE.juggm) juggStep();
  if (vipIcon) vipStep();
  if (CTF.length) ctfStep();
  if (HILLS.length) hillStep(h);
  else for (const f of FLAGS) {
    const n = [0, 0]; for (const c of chars) if (c.alive && Math.hypot(c.pos.x - f.pos.x, c.pos.z - f.pos.z) < DOM.radius && c.pos.y < 3) n[c.team]++;
    const t = n[0] && !n[1] ? 0 : n[1] && !n[0] ? 1 : -1;
    if (t >= 0 && f.owner !== t) { // capturing: first drain the other side's progress, then fill your own (more people = faster, up to 3)
      const rate = (1 + .5 * (Math.min(n[t], 3) - 1)) / DOM.capTime * h * (catchUp(t) ? DOM.catchUp : 1); // the team holding fewer flags captures faster (every match ran away: 2-to-1 or worse)
      if (f.capTeam !== t) { f.prog -= rate; if (f.prog <= 0) { f.capTeam = t; f.prog = 0; } }
      else if ((f.prog += rate) >= 1) {
        f.prog = 1; f.owner = t; flagColor(f);
        for (const c of chars) if (c.alive && c.team === t && Math.hypot(c.pos.x - f.pos.x, c.pos.z - f.pos.z) < DOM.radius) c.caps++;
        banner(t === player.team ? `FLAG ${f.n} CAPTURED` : `FLAG ${f.n} LOST`, t !== player.team); t === player.team ? SND.ready() : SND.click();
      }
    } else if (t < 0 && !n[0] && !n[1] && f.capTeam !== f.owner) { // abandoned partial capture fades back
      if ((f.prog -= h * .2) <= 0) { f.capTeam = f.owner; f.prog = f.owner >= 0 ? 1 : 0; }
    }
  }
  if (MODE_ID === 'dom' && (DOM.acc = (DOM.acc || 0) + h) >= DOM.tick) { DOM.acc -= DOM.tick; for (const f of FLAGS) if (f.owner >= 0) match.score[f.owner]++; checkEnd(); }
  spinTags(h);
  for (const c of chars) if (c.carry > 0 && BANKS.some(f => inZone(c, f))) { match.score[c.team] += c.carry; c.tags += c.carry; if (c.isPlayer) { banner(`BANKED ${c.carry}`); SND.ready(); } c.carry = 0; checkEnd(); } // Grind: tags carried into a bank zone score
  for (const tg of [...TAGS]) {
    const c = chars.find(o => o.alive && Math.hypot(o.pos.x - tg.pos.x, o.pos.z - tg.pos.z) < 1.4 && Math.abs(o.pos.y - tg.pos.y) < 1.5);
    if (!c && match.time - tg.t < 30) continue;
    takeTag(tg, c); if (c) checkEnd();
  }
}
export function rotating(b) { // Hardpoint: in the live zone's last 15 s, each team's two bots nearest the next zone go and hold it early
  if (!HILLS.length || !hillSoon()) return false; const nx = nextHill().pos, d = c => c.pos.distanceTo(nx);
  return chars.filter(c => c.alive && !c.isPlayer && c.team === b.team && d(c) < d(b)).length < 2;
}
// where a bot without a visible enemy should head for the objective (null = hunt as usual)
export function objectiveGoal(b) {
  const spot = (c, r) => { if (r >= 2 && Math.hypot(b.pos.x - c.x, b.pos.z - c.z) < 4) return b.pos.clone(); /* already on it: hold, unless it must reach the spot (a defuse) (a fresh spot each re-plan walked bots round Harbor's B container and out of the zone) */ for (let k = 0; k < 8; k++) { const p = c.clone().add(new V3(rnd(-r, r), 0, rnd(-r, r))); if (!blocked(p, 1.8)) return p; } return c.clone(); }; // a spot near c that a body fits (about half of Harbor's B is its container: a route to a point in it ran round the box and out of the zone again)
  if (CTF.length) { const own = CTF[b.team], their = CTF[1 - b.team];
    if (their.carrier === b) return spot(BASES[b.team].pos, 1.5); // got it: run it home
    if (own.carrier) return own.carrier.pos.clone(); // chase whoever has yours
    if (own.dropT >= 0) return own.pos.clone(); // go return it
    if (their.carrier) return spot(their.carrier.pos, 3); // escort
    return their.pos.clone(); } // everyone else attacks (a guard on each stand stopped every run: no capture in 3 min of bots)
  if (BANKS.length && b.carry >= 2) return spot(BANKS.reduce((a, o) => o.pos.distanceTo(b.pos) < a.pos.distanceTo(b.pos) ? o : a).pos, 2); // Grind: two or more tags: go bank them
  if (SDM) { const att = b.team === SD.att; // attackers stack one site (chosen per round) and guard the bomb once it's down; defenders split, then go defuse
    if (SD.bomb) return spot(SD.bomb.pos, att ? 6 : .5);
    if (att && match.timeLeft > SDR.round - SD.wait) { const t = FLAGS[SD.target].pos; SD.stage ??= new V3(...siteSpot(t.x + (SD.att ? 25 : -25), t.z, (px, pz) => !los(new V3(px, 1.6, pz), new V3(t.x, 1.2, t.z))), 0); return spot(SD.stage, 4); } // first gather out of the site's sight near 25 m short of it, then go in together (Plaza's sites sit at street mouths: 25 m up the street they were in view, and the round was fought there) (they sprinted straight on: rounds lasted 12-30 s of 120 and ended in wipes)
    if (att) return spot(FLAGS[SD.target].pos, 2);
    const seen = chars.filter(o => o.team === b.team && o.alive && o.lastSeen && match.time - o.lastSeenT < 6).reduce((a, o) => !a || o.lastSeenT > a.lastSeenT ? o : a, null); // a teammate saw an attacker near a site: everyone to it (they held their own site and fell one by one to the 5 stacked on the other: attack won 7 of 9 on Harbor)
    const hot = seen && FLAGS.reduce((a, f) => f.pos.distanceTo(seen.lastSeen) < a.pos.distanceTo(seen.lastSeen) ? f : a), near = hot && hot.pos.distanceTo(seen.lastSeen) < 30; // only once they're near a site (any sighting pulled all 5 out mid-map: attack won 9 of 33; at 20 m, attackers gathering out of sight came on 2-3 defenders as five: attack won 35 of 45 on Plaza)
    return spot((near ? hot : FLAGS[b.slot % 2]).pos, 3.5); }
  if (FLAGS.length) {
    if (Math.random() < (HILLS.length ? .1 : .15)) return null; // a few roam and hunt
    if (rotating(b)) return spot(nextHill().pos, 2.5);
    const want = FLAGS.filter(f => f.owner !== b.team || f.capTeam !== b.team);
    if (!want.length) return spot(FLAGS[b.slot % FLAGS.length].pos, 3.5); // all held: guard your assigned flag
    const mine = FLAGS.filter(f => f.owner === b.team).length, side = b.team ? -1 : 1;
    if (FLAGS.filter(f => f.owner === 1 - b.team).length > mine) { const go = want.filter(f => f.owner !== b.team); return spot((go.length ? go : want).reduce((a, o) => o.pos.x * side < a.pos.x * side ? o : a).pos, 2.5); } // behind on flags: the whole team attacks the enemy flag nearest its own side (split over two flags each push was too small; defending its last flag, it never got one back)
    const f = want.reduce((a, o) => (o.pos.distanceTo(b.pos) + ((FLAGS.indexOf(o) + b.slot) % 3) * 8) < (a.pos.distanceTo(b.pos) + ((FLAGS.indexOf(a) + b.slot) % 3) * 8) ? o : a);
    return spot(f.pos, 2.5);
  }
  if (TAGS.length) { const d = o => o.pos.distanceTo(b.pos) * (o.team === b.team ? 2.5 : 1), t = TAGS.reduce((a, o) => d(o) < d(a) ? o : a); if (d(t) < 30) return t.pos.clone(); } // Kill Confirmed: an enemy tag within 30 m, your own team's within 12 m (the nearest of either, 3 re-plans in 4: the fallen's mates denied most, 16-36% got confirmed)
  return null;
}

// --- Search & Destroy: one life a round; attackers plant at A or B, defenders stop them or defuse. Attack swaps every round ---
const SDM = MODE_ID === 'sd';
export const SDR = { round: 120, plant: 4, defuse: 6, fuse: 40, post: 4, reach: 1.8 };
export const SD = { att: 0, round: 0, post: 0, bomb: null, target: 0, sites: null, stage: null, wait: 20 };
function siteSpot(x, z, ok) { // the nearest open ground (room around it) that the defenders can walk to; ok: an extra test
  const open = (px, pz) => [[0, 0], [2, 0], [-2, 0], [0, 2], [0, -2]].every(([dx, dz]) => freeAt(new V3(px + dx, 0, pz + dz)));
  for (let r = 0; r < 14; r += 1.5) for (let a = 0; a < 6.3; a += r ? 1.2 / r : 7) { const px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r; if (open(px, pz) && (!ok || ok(px, pz)) && findPath(SPAWNS[0], new V3(px, 0, pz)).length) return [px, pz]; }
  return [x, z];
}
export function sdSites() { // per defending team: [A, B] on its own half (made on first use: needs the nav grid)
  if (!SDM) return [];
  SD.sites ??= [-1, 1].map(s => [-1, 1].map((sz, i) => zone(...siteSpot(s * MW * .22, sz * s * MD * .27), 'AB'[i])));
  return SD.sites.flat();
}
const bombMesh = (() => { if (!SDM) return null; // a field-made charge: olive case, a keypad with a lit readout, two taped blocks, a blinking red light
  const g = new THREE.Group(), m = (w, h, d, mat, x, y, z) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); o.position.set(x, y, z); o.castShadow = true; g.add(o); return o; };
  const olive = new THREE.MeshStandardMaterial({ color: 0x4a4f36, roughness: .85 }), clay = new THREE.MeshStandardMaterial({ color: 0xc9b98f, roughness: .95 }), black = new THREE.MeshStandardMaterial({ color: 0x1b1d1f, roughness: .6 }), tape = new THREE.MeshStandardMaterial({ color: 0x2c2c2c, roughness: .9 });
  m(.46, .12, .32, olive, 0, .06, 0); m(.18, .09, .26, clay, -.12, .165, 0); m(.18, .09, .26, clay, .08, .165, 0); m(.42, .095, .04, tape, -.02, .17, 0);
  m(.12, .025, .16, black, .17, .133, 0); m(.08, .006, .05, new THREE.MeshBasicMaterial({ color: 0x7dff6a }), .17, .147, -.04); // keypad, readout
  const led = new THREE.Mesh(new THREE.SphereGeometry(.022, 8, 6), new THREE.MeshBasicMaterial({ color: 0xff2a1a })); led.position.set(.17, .15, .05); g.add(led);
  g.userData.led = led; g.visible = false; scene.add(g); return g; })();
// Online: the host runs all of this; a friend's game shows it — the round (side, sites), the bomb and its fuse from each snapshot (sdSync),
// the moments (defused, detonated, round result) as events (sdEvent), and sends its E key in its own state.
function showRound() { // this round's sites (the defenders' pair), no bomb
  sdSites(); FLAGS.length = 0; FLAGS.push(...SD.sites[1 - SD.att]);
  for (const z of SD.sites.flat()) { const on = FLAGS.includes(z); z.ring.visible = z.disc.visible = z.icon.visible = on; Object.assign(z, { owner: -1, capTeam: -1, prog: 0 }); flagColor(z); }
  SD.bomb = null; SD.post = 0; bombMesh.visible = false; for (const c of chars) c.act = 0;
}
function newRound() { // everyone back to their home edge, a 3 s countdown, attackers pick a site
  showRound(); SD.target = Math.random() < .5 ? 0 : 1; SD.stage = null; SD.wait = rnd(15, 35); match.timeLeft = SDR.round; // wait: seconds the attackers hold at their staging spot
  for (const c of chars) { c.slot = Math.floor(rnd(0, 3)); c.rk0 = c.kills; c.robj = 0; c.rdmg = 0; }
}
const roundBanner = () => banner(player.team === SD.att ? `ROUND ${SD.round + 1} · ATTACK · PLANT AT A OR B` : `ROUND ${SD.round + 1} · DEFEND A AND B`, player.team !== SD.att);
function nextRound() {
  SD.att = 1 - SD.att; SD.round++; newRound(); clearNades(); $('center').innerHTML = '';
  for (const c of chars) if (!c.bench) spawn(c, true); // (Watch: who sits out stays out)
  match.state = 'countdown'; match.countdown = 3.999; match.lastCount = 4; roundBanner();
}
function plantAt(pos, yaw, site) { // the bomb goes down (host: just planted; a friend: the host's snapshot says so)
  SD.bomb = { pos: pos.clone(), site, t: SDR.fuse, beep: 0 }; bombMesh.position.copy(pos); bombMesh.rotation.y = yaw; bombMesh.visible = true;
  setFlag(site, SD.att, SD.att, 1); banner(`BOMB PLANTED · ${site.n}`, player.team !== SD.att); SND.bomb('armed', pos);
}
function defused() { if (SD.bomb) SND.bomb('snip', SD.bomb.pos); bombMesh.visible = false; SD.bomb = null; banner('BOMB DEFUSED', player.team === SD.att); }
function detonate(pos) { bombMesh.visible = false; SD.bomb = null; explosion(pos, 2.4); const dist = player.pos.distanceTo(pos); SND.boom(dist); if (S.shake) view.shake = Math.max(view.shake, Math.max(0, 3.5 - dist / 8)); }
const rep = (title, m) => `<div><div class="label">${title}</div>${[...m].sort((a, b) => b[1][0] - a[1][0]).slice(0, 4).map(([c, [d, n]]) => `<div class="dr"><span class="${c.team ? 'tb' : 'ta'}">${esc(c.name)}</span><b class="mono">${Math.round(d)}</b><span class="sm">${n} hit${n > 1 ? 's' : ''}</span></div>`).join('') || '<div class="sm">none</div>'}</div>`;
export const dmgReport = () => rep('Damage given', view.life.given) + rep('Damage taken', view.life.taken); // this life (in S&D: this round)
function roundOver(w, why, mvp, line, hist) { // the result card (mvp: a soldier or null)
  SD.post = SDR.post; SD.hist = hist; for (const c of chars) c.act = 0;
  const me = w === player.team; me ? SND.ready() : SND.click();
  if (me && SD.clutchR === SD.round) { match.clutches = (match.clutches || 0) + 1; banner('CLUTCH'); } // you were the last one alive and your side still won
  const strip = hist.map(t => `<i style="background:${TEAMCOL[t]}${t === player.team ? '' : ';opacity:.7'}"></i>`).join(''); // every round so far, in your colour or theirs
  $('center').innerHTML = `<div class="display" style="color:var(${me ? '--accent' : '--danger'})">ROUND ${me ? 'WON' : 'LOST'}</div><div class="label">${esc(why)}</div>` +
    `<div class="sd-card">${mvp && line ? `<div class="sd-mvp"><span class="label">Round MVP</span><b class="${mvp.team ? 'tb' : 'ta'}">${esc(mvp.name)}</b><span>${esc(line)}</span></div>` : ''}<div class="sd-hist">${strip}</div><div class="dmgrep">${dmgReport()}</div></div>`;
}
function endRound(w, why, by) { // by: who defused (each game names them its own way: "You")
  match.score[w]++; const hist = [...SD.hist, w];
  const pts = c => ((c.kills - c.rk0) * 2 + c.robj * 3) * 1000 + (c.rdmg || 0), mvp = chars.filter(c => c.team === w).reduce((a, c) => !a || pts(c) > pts(a) ? c : a, null); // the winning side's best: kills, and the plant / defuse counts extra
  const rk = mvp ? mvp.kills - mvp.rk0 : 0, line = mvp ? [rk ? `${rk} kill${rk > 1 ? 's' : ''}` : '', mvp.rdmg >= 1 ? `${Math.round(mvp.rdmg)} damage` : '', mvp.robj ? (w === SD.att ? 'planted' : 'defused') : ''].filter(Boolean).join(' · ') : ''; // ties go to the most damage, as in CS
  roundOver(w, why, mvp, line, hist); queue({ t: 'sd', k: 'end', w, why, m: mvp ? mvp.nid : -1, l: line, h: hist, d: by ? by.nid : -1 });
  checkEnd(); // (6 rounds: the match ends here)
}
export function sdTick(h) { // both sides: the fuse burning (a friend's is corrected by each snapshot), its light and beeps
  const B = SD.bomb; if (!B) return;
  B.t -= h; match.timeLeft = Math.max(0, B.t); // the clock shows the fuse once it's down
  const beep = B.t < 8 ? .25 : B.t < 20 ? .5 : 1; if ((B.beep -= h) <= 0 && B.t > 1.5) { B.beep = beep; bombMesh.userData.led.visible = true; SND.bomb('beep', B.pos); } else if (B.t > 1.5 && B.beep < beep - .1) bombMesh.userData.led.visible = false;
  if (B.t <= 1.5 && !B.alarm) { B.alarm = true; bombMesh.userData.led.visible = true; SND.bomb('alarm', B.pos); }
}
const alive = t => chars.filter(c => c.alive && c.team === t).length;
function lastAlive() { // you, the last of your side against the rest: say so once a round (win it from here: CLUTCH). shortcut: offline and host only, a friend online never gets it
  if (!player.alive || SD.clutchR === SD.round || alive(player.team) !== 1) return; const n = alive(1 - player.team); if (!n) return;
  SD.clutchR = SD.round; banner(`LAST ONE ALIVE · 1v${n}`, true); }
function lastEnemy() { // one enemy left and you're not alone (alone, LAST ONE ALIVE says it): once a round
  if (!player.alive || SD.lastER === SD.round || alive(1 - player.team) !== 1 || alive(player.team) < 2) return; SD.lastER = SD.round; banner('LAST ENEMY ALIVE'); }
function sdStep(h) {
  if (SD.post > 0) { if ((SD.post -= h) <= 0) nextRound(); return; }
  lastAlive(); lastEnemy();
  const B = SD.bomb;
  if (B) {
    sdTick(h);
    if (B.t <= 0) { // the blast: lethal within ~6 m, hurts out to 14 m (walls don't stop it)
      detonate(B.pos); queue({ t: 'sd', k: 'boom', p: B.pos.toArray() });
      for (const c of chars) { const d = chest(c).distanceTo(B.pos); if (c.alive && d < 14) damage(c, 400 * (1 - d / 14) ** 1.5, B.by, false, 'bomb', B.pos); }
      return endRound(SD.att, 'The bomb detonated'); }
  } else if ((match.timeLeft -= h) <= 0) match.timeLeft = 0;
  for (const c of chars) { // planting / defusing: a person holds E (a friend's game reports its key); a bot does it when it has nobody to shoot
    if (!c.alive) { c.act = 0; continue; }
    const want = c.isPlayer ? held('KeyE') : c.remote ? c.useKey : !(c.target && c.target.alive), site = !B && c.team === SD.att && FLAGS.find(f => inZone(c, f)), near = B && c.team !== SD.att && c.pos.distanceTo(B.pos) < SDR.reach;
    if (!want || !site && !near) { c.act = 0; continue; }
    const was = c.act || 0; c.act = was + h; if (Math.floor(c.act / .3) > Math.floor(was / .3)) SND.bomb(site ? 'key' : 'tool', site ? c.pos : B.pos); // keys tapped in / the casing worked open
    if (!c.isPlayer && !c.remote) { c.path = []; c.pathT = match.time + .5; } // a bot stays put while its hands are busy
    if (site && c.act >= SDR.plant) { c.caps++; c.robj++; c.act = 0; plantAt(c.pos, c.yaw, site); SD.bomb.by = c; return; }
    if (near && c.act >= SDR.defuse) { c.caps++; c.robj++; defused(); queue({ t: 'sd', k: 'defused' }); return endRound(1 - SD.att, `${c.name} defused the bomb`, c); }
  }
  const w = roundOutcome(SD.att, [alive(0), alive(1)], B ? 'planted' : null, match.timeLeft <= 0);
  if (w >= 0) endRound(w, w === SD.att ? 'Defenders eliminated' : match.timeLeft <= 0 ? 'Time ran out' : 'Attackers eliminated');
}
// --- online plumbing (net/sync.js calls these) ---
export const sdSnap = () => SDM ? { a: SD.att, r: SD.round, b: SD.bomb ? [...SD.bomb.pos.toArray(), r3(bombMesh.rotation.y), FLAGS.indexOf(SD.bomb.site), r3(SD.bomb.t)] : 0, ac: chars.filter(c => c.act > 0).map(c => [c.nid, r3(c.act)]) } : undefined;
const r3 = x => Math.round(x * 1000) / 1000;
export function sdSync(m, byNid) { // a friend: the host's round, bomb and who's planting / defusing
  if (!SDM || !m || !Number.isInteger(m.a) || !Number.isInteger(m.r)) return;
  if (m.a !== SD.att || m.r !== SD.round) { SD.att = m.a & 1; SD.round = m.r; showRound(); $('center').innerHTML = ''; if (m.r > 0 || match.state === 'live') roundBanner(); }
  const b = Array.isArray(m.b) && m.b.length === 6 && m.b.every(Number.isFinite) ? m.b : null;
  if (b && !SD.bomb && FLAGS[b[4]]) plantAt(new V3(b[0], b[1], b[2]), b[3], FLAGS[b[4]]);
  if (b && SD.bomb) { SD.bomb.t = b[5]; match.timeLeft = Math.max(0, b[5]); }
  if (!b && SD.bomb && SD.post <= 0) { bombMesh.visible = false; SD.bomb = null; } // (gone without its event: just tidy up)
  const acts = new Map((Array.isArray(m.ac) ? m.ac : []).map(([n, v]) => [n, +v || 0]));
  for (const c of chars) { const v = acts.get(c.nid) || 0, was = c.act || 0; // keypad / tool sounds as the host's progress ticks over
    if (v > was && Math.floor(v / .3) > Math.floor(was / .3)) SND.bomb(SD.bomb ? 'tool' : 'key', SD.bomb ? SD.bomb.pos : c.pos);
    c.act = v; }
}
export function sdEvent(ev, byNid) { // a friend: a moment the host decided
  if (!SDM) return;
  if (ev.k === 'defused') defused();
  else if (ev.k === 'boom' && Array.isArray(ev.p) && ev.p.length === 3 && ev.p.every(Number.isFinite)) detonate(new V3(...ev.p));
  else if (ev.k === 'end' && (ev.w === 0 || ev.w === 1)) roundOver(ev.w, byNid(ev.d) ? `${byNid(ev.d).name} defused the bomb` : String(ev.why || '').slice(0, 60), byNid(ev.m) || null, String(ev.l || '').slice(0, 40), (Array.isArray(ev.h) ? ev.h : []).filter(t => t === 0 || t === 1).slice(-11));
}
export const sdPrompt = P => { // what the player can do right now (HUD prompt)
  if (SDM && P.alive && match.state === 'countdown') { const c = CLASSES[S.cls] || CLASSES[0], w = WEAPONS[c.primary]; return `${c.name}${unlocked(c.primary) ? '' : ` (${w.name} at level ${w.unlock}: AR-15 for now)`} · 1 / 2 / 3 to change class`; } // a locked gun says so
  if (!SDM || !P.alive || SD.post > 0 || match.state !== 'live') return '';
  if (!SD.bomb && P.team === SD.att && FLAGS.some(f => inZone(P, f))) return `Hold ${keyOf('use')} to plant the bomb`;
  if (SD.bomb && P.team !== SD.att && P.pos.distanceTo(SD.bomb.pos) < SDR.reach + 1.5) return P.pos.distanceTo(SD.bomb.pos) < SDR.reach ? `Hold ${keyOf('use')} to defuse` : 'Get closer to defuse';
  return '';
};
export const sdAct = P => SDM && P.alive && P.act > 0 ? { label: SD.bomb ? 'Defusing' : 'Planting', k: Math.min(1, P.act / (SD.bomb ? SDR.defuse : SDR.plant)) } : null;
export const sdAlive = () => [alive(0), alive(1)];
