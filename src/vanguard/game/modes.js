// Mode rules at runtime: win checks, Domination flags, the Hardpoint zone, Kill Confirmed tags, bot objectives.
import * as THREE from 'three';
import { SND } from '../audio/sound.js';
import { FFA, MODE, MODE_ID } from '../config/modes.js';
import { HILL_ORDER, holder, isOver, roundOutcome, tied as isTied, won } from '../config/match-rules.js';
import { match, view } from '../core/state.js';
import { S } from '../core/settings.js';
import { $, V3, esc, rnd } from '../core/util.js';
import { k as held } from '../input/input.js';
import { spawn } from './spawns.js';
import { explosion } from '../render/fx.js';
import { damage } from './match.js';
import { freeAt, findPath } from '../world/nav.js';
import { chars, chest, player } from './characters.js';
import { banner } from './killstreaks.js';
import { endMatch } from './match.js';
import { scene } from '../render/scene.js';
import { MAP, MD, MW, SPAWNS } from '../world/maps.js';
import { clearNades } from './grenades.js';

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
const DOM = { radius: 4.5, capTime: 5, tick: 2.5 };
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
// --- Hardpoint: one zone at a time, moving centre → A → C every minute; the team alone in it scores each second ---
export const HP = { move: 60, tick: 1, warn: 15 }, HILLS = MODE_ID === 'hp' ? HILL_ORDER.map(i => zone(...SPOTS[i], 'ABC'[i])) : [], HILL = { i: 0, t: HP.move, acc: 0 };
export const nextHill = () => HILLS[(HILL.i + 1) % HILLS.length], hillSoon = () => HILL.t < HP.warn; // the zone after this one, shown (faint) for the live one's last 15 s
export function setHill(i, t = HP.move) { // (online: the host's zone)
  if (HILL.i !== i || !FLAGS.length) {
    const moved = FLAGS.length && match.state === 'live'; HILL.i = i; FLAGS[0] = HILLS[i]; setFlag(HILLS[i], -1, -1, 0);
    if (moved) { banner(`HARDPOINT MOVED · ${HILLS[i].n}`); SND.click(); }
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
export const TAGS = [], tagGeo = new THREE.BoxGeometry(.16, .22, .03), tagMat = TEAMCOL.map(c => new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 1.4, metalness: .6, roughness: .3 }));
export function dropTag(v) { const mesh = new THREE.Mesh(tagGeo, tagMat[v.team]); mesh.position.copy(v.pos).setY(.8); scene.add(mesh); TAGS.push({ pos: v.pos.clone(), team: v.team, mesh, t: match.time }); }
export function resetMode() {
  for (const t of TAGS) scene.remove(t.mesh); TAGS.length = 0;
  for (const f of FLAGS) { Object.assign(f, { owner: -1, capTeam: -1, prog: 0 }); flagColor(f); } DOM.acc = 0;
  if (HILLS.length) { setHill(0); HILL.acc = 0; }
  if (SDM) { Object.assign(SD, { att: Math.random() < .5 ? 0 : 1, round: 0, post: 0, hist: [] }); newRound(); }
}
export function setFlag(f, owner, capTeam, prog) { const re = f.owner !== owner; Object.assign(f, { owner, capTeam, prog }); if (re) flagColor(f); } // online: the host's flag state
function flagColor(f) { const c = f.owner < 0 ? 0xffffff : new THREE.Color(TEAMCOL[f.owner]).getHex(); f.ring.material.color.setHex(c); f.disc.material.color.setHex(c); f.icon.material.color.setHex(c); }
const inZone = (c, f) => c.alive && Math.hypot(c.pos.x - f.pos.x, c.pos.z - f.pos.z) < DOM.radius && c.pos.y < 3;
function hillStep(h) {
  if ((HILL.t -= h) <= 0) setHill((HILL.i + 1) % HILLS.length); else showHills();
  const f = FLAGS[0], n = [0, 0]; for (const c of chars) if (inZone(c, f)) n[c.team]++;
  const t = holder(n); if (t !== f.owner) setFlag(f, t, t, t >= 0 ? 1 : 0); // contested or empty: white
  if ((HILL.acc += h) < HP.tick) return; HILL.acc -= HP.tick;
  if (t >= 0) { match.score[t]++; for (const c of chars) if (c.team === t && inZone(c, f)) c.caps++; checkEnd(); } // (caps: seconds on the hill)
}
export function modeStep(h) {
  if (SDM) return sdStep(h);
  if (HILLS.length) hillStep(h);
  else for (const f of FLAGS) {
    const n = [0, 0]; for (const c of chars) if (c.alive && Math.hypot(c.pos.x - f.pos.x, c.pos.z - f.pos.z) < DOM.radius && c.pos.y < 3) n[c.team]++;
    const t = n[0] && !n[1] ? 0 : n[1] && !n[0] ? 1 : -1;
    if (t >= 0 && f.owner !== t) { // capturing: first drain the other side's progress, then fill your own (more people = faster, up to 3)
      const rate = (1 + .5 * (Math.min(n[t], 3) - 1)) / DOM.capTime * h;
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
  if (FLAGS.length && (DOM.acc = (DOM.acc || 0) + h) >= DOM.tick) { DOM.acc -= DOM.tick; for (const f of FLAGS) if (f.owner >= 0) match.score[f.owner]++; checkEnd(); }
  for (let i = TAGS.length - 1; i >= 0; i--) {
    const tg = TAGS[i]; tg.mesh.rotation.y += h * 3; tg.mesh.position.y = .8 + Math.sin(match.time * 3 + i) * .08;
    const c = chars.find(o => o.alive && Math.hypot(o.pos.x - tg.pos.x, o.pos.z - tg.pos.z) < 1.4 && Math.abs(o.pos.y - tg.pos.y) < 1.5);
    if (!c && match.time - tg.t < 30) continue;
    if (c && c.team !== tg.team) { match.score[c.team]++; c.tags++; if (c.isPlayer) { banner('KILL CONFIRMED'); SND.ready(); } }
    else if (c) { c.denies++; if (c.isPlayer) { banner('KILL DENIED'); SND.click(); } }
    scene.remove(tg.mesh); TAGS.splice(i, 1); if (c) checkEnd();
  }
}
export function rotating(b) { // Hardpoint: in the live zone's last 15 s, each team's two bots nearest the next zone go and hold it early
  if (!HILLS.length || !hillSoon()) return false; const nx = nextHill().pos, d = c => c.pos.distanceTo(nx);
  return chars.filter(c => c.alive && !c.isPlayer && c.team === b.team && d(c) < d(b)).length < 2;
}
// where a bot without a visible enemy should head for the objective (null = hunt as usual)
export function objectiveGoal(b) {
  const jitter = r => new V3(rnd(-r, r), 0, rnd(-r, r));
  if (SDM) { const att = b.team === SD.att; // attackers stack one site (chosen per round) and guard the bomb once it's down; defenders split, then go defuse
    if (SD.bomb) return SD.bomb.pos.clone().add(jitter(att ? 6 : .5));
    return FLAGS[att ? SD.target : b.slot % 2].pos.clone().add(jitter(att ? 2 : 3.5)); }
  if (FLAGS.length) {
    if (Math.random() < (HILLS.length ? .1 : .15)) return null; // a few roam and hunt
    if (rotating(b)) return nextHill().pos.clone().add(jitter(2.5));
    const want = FLAGS.filter(f => f.owner !== b.team || f.capTeam !== b.team);
    if (!want.length) return FLAGS[b.slot % FLAGS.length].pos.clone().add(jitter(3.5)); // all held: guard your assigned flag
    const f = want.reduce((a, o) => (o.pos.distanceTo(b.pos) + ((FLAGS.indexOf(o) + b.slot) % 3) * 8) < (a.pos.distanceTo(b.pos) + ((FLAGS.indexOf(a) + b.slot) % 3) * 8) ? o : a);
    return f.pos.clone().add(jitter(2.5));
  }
  if (TAGS.length && Math.random() < .75) { const t = TAGS.reduce((a, o) => o.pos.distanceTo(b.pos) < a.pos.distanceTo(b.pos) ? o : a); if (t.pos.distanceTo(b.pos) < 30) return t.pos.clone(); }
  return null;
}

// --- Search & Destroy: one life a round; attackers plant at A or B, defenders stop them or defuse. Attack swaps every round ---
const SDM = MODE_ID === 'sd';
export const SDR = { round: 120, plant: 4, defuse: 6, fuse: 40, post: 4, reach: 1.8 };
export const SD = { att: 0, round: 0, post: 0, bomb: null, target: 0, sites: null };
function siteSpot(x, z) { // the nearest open ground (room around it) that the defenders can walk to
  const open = (px, pz) => [[0, 0], [2, 0], [-2, 0], [0, 2], [0, -2]].every(([dx, dz]) => freeAt(new V3(px + dx, 0, pz + dz)));
  for (let r = 0; r < 14; r += 1.5) for (let a = 0; a < 6.3; a += r ? 1.2 / r : 7) { const px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r; if (open(px, pz) && findPath(SPAWNS[0], new V3(px, 0, pz)).length) return [px, pz]; }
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
function newRound() { // everyone back to their home edge, a 3 s countdown, attackers pick a site
  sdSites(); const def = 1 - SD.att; FLAGS.length = 0; FLAGS.push(...SD.sites[def]);
  for (const z of SD.sites.flat()) { const on = FLAGS.includes(z); z.ring.visible = z.disc.visible = z.icon.visible = on; Object.assign(z, { owner: -1, capTeam: -1, prog: 0 }); flagColor(z); }
  SD.bomb = null; SD.post = 0; SD.target = Math.random() < .5 ? 0 : 1; bombMesh.visible = false; match.timeLeft = SDR.round;
  for (const c of chars) { c.act = 0; c.slot = Math.floor(rnd(0, 3)); c.rk0 = c.kills; c.robj = 0; }
}
function nextRound() {
  SD.att = 1 - SD.att; SD.round++; newRound(); clearNades(); $('center').innerHTML = '';
  for (const c of chars) spawn(c, true);
  match.state = 'countdown'; match.countdown = 3.999; match.lastCount = 4;
  banner(player.team === SD.att ? `ROUND ${SD.round + 1} · ATTACK · PLANT AT A OR B` : `ROUND ${SD.round + 1} · DEFEND A AND B`, player.team !== SD.att);
}
function endRound(w, why) {
  match.score[w]++; SD.post = SDR.post; SD.hist.push(w); for (const c of chars) c.act = 0;
  const me = w === player.team; me ? SND.ready() : SND.click();
  const pts = c => (c.kills - c.rk0) * 2 + c.robj * 3, mvp = chars.filter(c => c.team === w).reduce((a, c) => pts(c) > pts(a) ? c : a); // the winning side's best: kills, and the plant / defuse counts extra
  const rk = mvp.kills - mvp.rk0, line = [rk ? `${rk} kill${rk > 1 ? 's' : ''}` : '', mvp.robj ? (w === SD.att ? 'planted' : 'defused') : ''].filter(Boolean).join(' · ');
  const strip = SD.hist.map(t => `<i style="background:${TEAMCOL[t]}${t === player.team ? '' : ';opacity:.7'}"></i>`).join(''); // every round so far, in your colour or theirs
  $('center').innerHTML = `<div class="display" style="color:var(${me ? '--accent' : '--danger'})">ROUND ${me ? 'WON' : 'LOST'}</div><div class="label">${why}</div>` +
    `<div class="sd-card">${line ? `<div class="sd-mvp"><span class="label">Round MVP</span><b class="${w ? 'tb' : 'ta'}">${esc(mvp.name)}</b><span>${line}</span></div>` : ''}<div class="sd-hist">${strip}</div></div>`;
  checkEnd(); // (6 rounds: the match ends here)
}
const alive = t => chars.filter(c => c.alive && c.team === t).length;
function sdStep(h) {
  if (SD.post > 0) { if ((SD.post -= h) <= 0) nextRound(); return; }
  const B = SD.bomb;
  if (B) {
    B.t -= h; match.timeLeft = B.t; // the clock shows the fuse once it's down
    const beep = B.t < 8 ? .25 : B.t < 20 ? .5 : 1; if ((B.beep -= h) <= 0 && B.t > 1.5) { B.beep = beep; bombMesh.userData.led.visible = true; SND.bomb('beep', B.pos); } else if (B.t > 1.5 && B.beep < beep - .1) bombMesh.userData.led.visible = false;
    if (B.t <= 1.5 && !B.alarm) { B.alarm = true; bombMesh.userData.led.visible = true; SND.bomb('alarm', B.pos); }
    if (B.t <= 0) { // the blast: lethal within ~6 m, hurts out to 14 m (walls don't stop it)
      bombMesh.visible = false; SD.bomb = null; explosion(B.pos, 2.4); const dist = player.pos.distanceTo(B.pos); SND.boom(dist); if (S.shake) view.shake = Math.max(view.shake, Math.max(0, 3.5 - dist / 8));
      for (const c of chars) { const d = chest(c).distanceTo(B.pos); if (c.alive && d < 14) damage(c, 400 * (1 - d / 14) ** 1.5, B.by, false, 'bomb', B.pos); }
      return endRound(SD.att, 'The bomb detonated'); }
  } else if ((match.timeLeft -= h) <= 0) match.timeLeft = 0;
  for (const c of chars) { // planting / defusing: the player holds E; a bot does it when it has nobody to shoot
    if (!c.alive) { c.act = 0; continue; }
    const want = c.isPlayer ? held('KeyE') : !(c.target && c.target.alive), site = !B && c.team === SD.att && FLAGS.find(f => inZone(c, f)), near = B && c.team !== SD.att && c.pos.distanceTo(B.pos) < SDR.reach;
    if (!want || !site && !near) { c.act = 0; continue; }
    const was = c.act || 0; c.act = was + h; if (Math.floor(c.act / .3) > Math.floor(was / .3)) SND.bomb(site ? 'key' : 'tool', site ? c.pos : B.pos); // keys tapped in / the casing worked open
    if (!c.isPlayer) { c.path = []; c.pathT = match.time + .5; } // a bot stays put while its hands are busy
    if (site && c.act >= SDR.plant) { SD.bomb = { pos: c.pos.clone().setY(c.pos.y), site, t: SDR.fuse, beep: 0, by: c }; c.caps++; c.robj++; c.act = 0; bombMesh.position.copy(c.pos); bombMesh.rotation.y = c.yaw; bombMesh.visible = true;
      setFlag(site, SD.att, SD.att, 1); banner(`BOMB PLANTED · ${site.n}`, player.team !== SD.att); SND.bomb('armed', c.pos); return; }
    if (near && c.act >= SDR.defuse) { c.caps++; c.robj++; SND.bomb('snip', B.pos); bombMesh.visible = false; SD.bomb = null; banner('BOMB DEFUSED', player.team === SD.att); return endRound(1 - SD.att, `${c.name} defused the bomb`); }
  }
  const w = roundOutcome(SD.att, [alive(0), alive(1)], B ? 'planted' : null, match.timeLeft <= 0);
  if (w >= 0) endRound(w, w === SD.att ? 'Defenders eliminated' : match.timeLeft <= 0 ? 'Time ran out' : 'Attackers eliminated');
}
export const sdPrompt = P => { // what the player can do right now (HUD prompt)
  if (!SDM || !P.alive || SD.post > 0 || match.state !== 'live') return '';
  if (!SD.bomb && P.team === SD.att && FLAGS.some(f => inZone(P, f))) return 'Hold E to plant the bomb';
  if (SD.bomb && P.team !== SD.att && P.pos.distanceTo(SD.bomb.pos) < SDR.reach + 1.5) return P.pos.distanceTo(SD.bomb.pos) < SDR.reach ? 'Hold E to defuse' : 'Get closer to defuse';
  return '';
};
export const sdAct = P => SDM && P.alive && P.act > 0 ? { label: SD.bomb ? 'Defusing' : 'Planting', k: Math.min(1, P.act / (SD.bomb ? SDR.defuse : SDR.plant)) } : null;
export const sdAlive = () => [alive(0), alive(1)];
