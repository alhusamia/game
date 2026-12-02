// In-match HUD and minimap.
import '../world/dressing.js'; // load order: the whole world (incl. dressing) must exist first
import { KSR, STREAKS } from '../config/loadouts.js';
import { FFA, foe } from '../config/modes.js';
import { RULES } from '../config/tuning.js';
import { match, view } from '../core/state.js';
import { $, DEG, clamp } from '../core/util.js';
import { chars, player } from '../game/characters.js';
import { KS } from '../game/killstreaks.js';
import { MYSTREAKS, W, has, streakCost } from '../game/loadout.js';
import { FLAGS, TAGS, TEAMCOL } from '../game/modes.js';
import { currentSpread } from '../game/weapon.js';
import { numPool } from '../render/fx.js';
import { camera } from '../render/scene.js';
import { boardHTML } from './screens.js';
import { boxes } from '../world/builder.js';

const mm = $('minimap').getContext('2d');
export const mmBg = document.createElement('canvas'); mmBg.width = 160; mmBg.height = 120;
{ const x = mmBg.getContext('2d'); x.fillStyle = '#0B0D10'; x.fillRect(0, 0, 160, 120);
  x.fillStyle = 'rgba(79,157,255,.10)'; x.fillRect(0, 0, 18, 120); x.fillStyle = 'rgba(245,166,35,.10)'; x.fillRect(142, 0, 18, 120);
  for (const b of boxes) { if (b.min.y > 4) continue; x.fillStyle = b.max.y > 2 ? '#3A424D' : '#2A3038'; x.fillRect((b.min.x + 40) * 2, (b.min.z + 30) * 2, (b.max.x - b.min.x) * 2, (b.max.z - b.min.z) * 2); } }

let hudTick = 0, lastFilter = '';
// blood at the screen edges: splatter drawn once, shown more as health drops
{ const c = document.createElement('canvas'); c.width = 640; c.height = 360; const g = c.getContext('2d');
  for (let i = 0; i < 140; i++) { const e = Math.random() * 4 | 0, t = Math.random(), d = Math.pow(Math.random(), 2.2) * 70;
    const [x, y] = [[t * 640, d], [t * 640, 360 - d], [d, t * 360], [640 - d, t * 360]][e], r = Math.random() * 9 + 2;
    g.fillStyle = `rgba(${110 + Math.random() * 40 | 0},0,0,${.35 + Math.random() * .4})`; g.beginPath(); g.ellipse(x, y, r * (1 + Math.random()), r, Math.random() * 3, 0, 7); g.fill(); }
  $('blood').style.backgroundImage = `url(${c.toDataURL()})`; }
export function updateHUD(dt) {
  const P = player;
  if (FFA) { $('scoreA').textContent = P.kills; $('scoreB').textContent = Math.max(0, ...chars.filter(c => c !== P).map(c => c.kills)); }
  else { $('scoreA').textContent = match.score[0]; $('scoreB').textContent = match.score[1]; }
  const oh = FLAGS.map(f => `<b style="--c:${f.owner < 0 ? '#8A919C' : TEAMCOL[f.owner]};--p:${f.capTeam < 0 ? 'transparent' : TEAMCOL[f.capTeam] + '66'};--v:${f.owner === f.capTeam && f.owner >= 0 ? 1 : f.prog.toFixed(2)}">${f.n}</b>`).join('');
  if ($('objs').dataset.h !== oh) { $('objs').dataset.h = oh; $('objs').innerHTML = oh; }
  const tl = Math.ceil(match.timeLeft), tStr = match.overtime ? 'OVERTIME' : `${Math.floor(tl / 60)}:${String(tl % 60).padStart(2, '0')}`;
  if ($('timer').textContent !== tStr) $('timer').textContent = tStr;
  const hp = Math.max(0, Math.round(P.hp));
  $('hpArc').setAttribute('stroke-dasharray', `${hp} 100`); $('hpArc').setAttribute('stroke', hp <= 35 ? '#EF4444' : '#F2F3F5'); $('hpNum').textContent = hp;
  $('mag').textContent = W.mag; $('reserve').textContent = W.reserve; $('mag').className = W.mag <= 3 ? 'crit' : W.mag <= 7 ? 'low' : '';
  $('vignette').style.opacity = P.alive ? clamp((60 - hp) / 60, 0, 1) * .9 : 0;
  view.hurtT = Math.max(0, view.hurtT - dt * 2.5); $('dmgFlash').style.opacity = P.alive ? view.hurtT : 0;
  const low = P.alive ? clamp((55 - hp) / 55, 0, 1) : 0; $('blood').style.opacity = low * .85;
  const filt = low > .02 ? `saturate(${(1 - low * .7).toFixed(2)}) contrast(${(1 + low * .12).toFixed(2)})` : ''; // colour drains as you get hurt
  if (filt !== lastFilter) { lastFilter = filt; $('game').style.filter = filt; }
  // crosshair gap follows the real spread cone
  const spread = currentSpread() * DEG / 2, gap = Math.max(5, Math.tan(spread) / Math.tan(camera.fov * DEG / 2) * innerHeight / 2);
  $('cross').style.setProperty('--gap', gap.toFixed(1) + 'px'); $('cross').style.opacity = P.alive && !P.sprinting && W.switchT <= 0 && !KS.chopper ? (view.tp ? 1 : 1 - W.ads) : 0; for (const id of ['ammo', 'streak', 'health']) $(id).style.opacity = KS.chopper ? 0 : 1;
  view.hitT -= dt; $('hitm').style.opacity = view.hitT > 0 ? 1 : 0; $('hitm').style.transform = `scale(${view.hitT > .06 ? 1.15 : 1})`;
  view.dirT -= dt; $('dmgDir').style.opacity = clamp(view.dirT, 0, 1);
  const prompt = !P.alive ? '' : W.reloadT > 0 ? 'Reloading' : W.mag === 0 ? (W.reserve ? 'Press R to reload' : 'Out of ammo') : P.protectT > 0 ? 'Spawn protected' : '';
  if ($('prompt').textContent !== prompt) $('prompt').textContent = prompt;
  const ksHtml = MYSTREAKS.map((id, i) => { const cost = streakCost(id), n = KS.inv[id] || 0;
    return `<div class="ks ${n ? 'ready' : ''}"><kbd>${4 + i}</kbd><b>${STREAKS[id].name}${n > 1 ? ' ×' + n : ''}</b>${n ? 'READY' : `${Math.min(P.streak, cost)} / ${cost} kills`}<div class="p"><i style="width:${n ? 100 : Math.min(P.streak / cost, 1) * 100}%"></i></div></div>`; }).join('');
  if ($('streak').dataset.h !== ksHtml) { $('streak').dataset.h = ksHtml; $('streak').innerHTML = ksHtml; }
  if (!P.alive) { const r = clamp(P.respawnT / RULES.respawn, 0, 1); $('ring').setAttribute('stroke-dasharray', `${(1 - r) * 100} 100`); $('ringNum').textContent = Math.max(1, Math.ceil(P.respawnT)); }
  for (const n of numPool) {
    if (n.life <= 0) { n.el.style.display = 'none'; continue; }
    n.life -= dt; const p = n.p.clone(); p.y += (.6 - n.life) * .8; p.project(camera);
    n.el.style.display = p.z < 1 ? 'block' : 'none'; n.el.style.left = (p.x + 1) / 2 * innerWidth + 'px'; n.el.style.top = (1 - p.y) / 2 * innerHeight + 'px'; n.el.style.opacity = n.life / .6;
  }
  if ((hudTick -= dt) <= 0 && !$('board').classList.contains('hidden')) { hudTick = .25; $('board').innerHTML = boardHTML(); }
  // minimap: north-up, team dots, enemies only while they fire
  mm.drawImage(mmBg, 0, 0);
  const uav = KS.uav[0] > match.time;
  if (uav) { const a = (match.time * 2) % (Math.PI * 2); mm.strokeStyle = 'rgba(79,157,255,.35)'; mm.lineWidth = 2; mm.beginPath(); mm.moveTo(80, 60); mm.lineTo(80 + Math.cos(a) * 110, 60 + Math.sin(a) * 110); mm.stroke(); }
  for (const c of chars) {
    if (!c.alive || c.isPlayer) continue;
    const hostile = foe(c, P), near = has('tracker') && hostile && c.pos.distanceTo(P.pos) < KSR.trackerRange && Math.hypot(c.vel.x, c.vel.z) > 1;
    if (hostile && match.time - c.firedT > 1.5 && !uav && !near) continue;
    mm.globalAlpha = hostile && !uav && match.time - c.firedT > 1.5 ? .55 : 1;
    mm.fillStyle = hostile ? '#EF4444' : '#4F9DFF'; mm.beginPath(); mm.arc((c.pos.x + 40) * 2, (c.pos.z + 30) * 2, 2.5, 0, 7); mm.fill(); mm.globalAlpha = 1;
  }
  for (const b of KS.bombs) { mm.strokeStyle = '#EF4444'; mm.beginPath(); mm.arc((b.pos.x + 40) * 2, (b.pos.z + 30) * 2, KSR.airRadius * 2, 0, 7); mm.stroke(); }
  for (const f of FLAGS) { const fx = (f.pos.x + 40) * 2, fz = (f.pos.z + 30) * 2; mm.fillStyle = f.owner < 0 ? '#F2F3F5' : TEAMCOL[f.owner]; mm.font = '700 10px Inter, system-ui, sans-serif'; mm.textAlign = 'center'; mm.textBaseline = 'middle';
    mm.globalAlpha = .35; mm.beginPath(); mm.arc(fx, fz, 7, 0, 7); mm.fill(); mm.globalAlpha = 1; mm.fillText(f.n, fx, fz + .5); }
  for (const t of TAGS) { mm.fillStyle = TEAMCOL[t.team]; mm.save(); mm.translate((t.pos.x + 40) * 2, (t.pos.z + 30) * 2); mm.rotate(Math.PI / 4); mm.fillRect(-2, -2, 4, 4); mm.restore(); }
  for (const cr of KS.crates) { mm.fillStyle = '#F5A623'; mm.fillRect((cr.mesh.position.x + 40) * 2 - 3, (cr.mesh.position.z + 30) * 2 - 3, 6, 6); }
  if (P.alive) { mm.save(); mm.translate((P.pos.x + 40) * 2, (P.pos.z + 30) * 2); mm.rotate(-P.yaw); mm.fillStyle = '#F2F3F5';
    mm.beginPath(); mm.moveTo(0, -6); mm.lineTo(4, 4); mm.lineTo(0, 2); mm.lineTo(-4, 4); mm.fill(); mm.restore(); }
}
