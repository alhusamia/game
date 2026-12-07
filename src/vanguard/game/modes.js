// Mode rules at runtime: win checks, Domination flags, the Hardpoint zone, Kill Confirmed tags, bot objectives.
import * as THREE from 'three';
import { SND } from '../audio/sound.js';
import { FFA, MODE, MODE_ID } from '../config/modes.js';
import { HILL_ORDER, holder, isOver, tied as isTied, won } from '../config/match-rules.js';
import { match } from '../core/state.js';
import { V3, rnd } from '../core/util.js';
import { chars, player } from './characters.js';
import { banner } from './killstreaks.js';
import { endMatch } from './match.js';
import { scene } from '../render/scene.js';
import { MAP } from '../world/maps.js';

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
