// In-match HUD and minimap.
import '../world/dressing.js'; // load order: the whole world (incl. dressing) must exist first
import { nearDrop } from '../game/pickups.js';
import { WEAPONS } from '../config/weapons.js';
import { SND, setMuffle, tone } from '../audio/sound.js';
import { KSR, STREAKS } from '../config/loadouts.js';
import { FFA, foe } from '../config/modes.js';
import { GRENADE, RULES } from '../config/tuning.js';
import { keyOf } from '../config/keys.js';
import { match, view } from '../core/state.js';
import { S, flashK } from '../core/settings.js';
import { k as held } from '../input/input.js';
import { $, DEG, V3, angDiff, clamp, esc } from '../core/util.js';
import { fromAngles, seen } from '../world/collision.js';
import { nades } from '../game/grenades.js';
import { chars, chest, eye, player } from '../game/characters.js';
import { KS } from '../game/killstreaks.js';
import { G, MYSTREAKS, W, has, streakCost } from '../game/loadout.js';
import { CATCH_UP, CTF, FLAGS, hqWait, HILL, HILLS, SD, TAGS, TEAMCOL, catchUp, hillSoon, nextHill, sdAct, sdAlive, sdPrompt } from '../game/modes.js';
import { MODE, MODE_ID } from '../config/modes.js';
import { currentSpread } from '../game/weapon.js';
import { CHAT } from '../game/match.js';
import { DIRS, numPool } from '../render/fx.js';
import { camera } from '../render/scene.js';
import { boardHTML } from './screens.js';
import { NET } from '../net/net.js';
import { MD, MW, foggy, torch } from '../world/maps.js';
import { boxes } from '../world/builder.js';

const mmCv = $('minimap'), mm = mmCv.getContext('2d');
const MMS = 160 / MW, mx = x => (x + MW / 2) * MMS, mz = z => (z + MD / 2) * MMS; // world → minimap pixels (maps are 4:3, like the canvas)
export const mmBg = document.createElement('canvas'); // the map drawn once; the dots go on top each frame
function sizeMinimap() { // 160×120 CSS px drawn at the screen's pixel density (crisp on retina); redone if the window moves to another screen
  const k = (S.mapToggle ? view.bigMap : held('KeyG')) ? 2.5 : S.mmBig ? 1.5 : 1, d = (devicePixelRatio || 1) * k; if (mmCv.width === Math.round(160 * d)) return; // Settings → Large minimap: the same 160×120 drawing, 1.5× on screen
  mmCv.style.width = 160 * k + 'px'; mmCv.style.height = 120 * k + 'px';
  for (const c of [mmCv, mmBg]) { c.width = Math.round(160 * d); c.height = Math.round(120 * d); }
  mm.setTransform(d, 0, 0, d, 0, 0); const x = mmBg.getContext('2d'); x.setTransform(d, 0, 0, d, 0, 0); x.fillStyle = '#0B0D10'; x.fillRect(0, 0, 160, 120);
  x.fillStyle = 'rgba(79,157,255,.10)'; x.fillRect(0, 0, 18, 120); x.fillStyle = 'rgba(245,166,35,.10)'; x.fillRect(142, 0, 18, 120);
  for (const b of boxes) { if (b.min.y > 4 || b.over) continue; x.fillStyle = b.max.y > 2 ? '#3A424D' : '#2A3038'; x.fillRect(mx(b.min.x), mz(b.min.z), (b.max.x - b.min.x) * MMS, (b.max.z - b.min.z) * MMS); }
}
sizeMinimap();
const css = v => getComputedStyle(document.documentElement).getPropertyValue(v).trim() || '#fff';
export function marksMap(log) { // results: the map with where your kills (green) and deaths (red ×) happened
  const c = document.createElement('canvas'), d = devicePixelRatio || 1; c.width = 320 * d; c.height = 240 * d; c.style.cssText = 'width:320px;max-width:100%;margin-top:8px;border-radius:4px;display:block'; const x = c.getContext('2d'); x.scale(2 * d, 2 * d); x.drawImage(mmBg, 0, 0, 160, 120);
  for (const [, kill, wx, wz] of log) { if (wx == null) continue; const px = mx(wx), pz = mz(wz); x.strokeStyle = x.fillStyle = css(kill ? '--accent' : '--danger'); x.lineWidth = 1.2;
    if (kill) { x.beginPath(); x.arc(px, pz, 2.2, 0, 7); x.fill(); } else { x.beginPath(); x.moveTo(px - 2, pz - 2); x.lineTo(px + 2, pz + 2); x.moveTo(px + 2, pz - 2); x.lineTo(px - 2, pz + 2); x.stroke(); } }
  return c;
}

let hudTick = 0, lastFilter = '', heartT = 0;
const pingEl = new Map(); // ping → its on-screen marker
const chev = new Map(), _p = new V3(); // teammate → its chevron
// blood at the screen edges: splatter drawn once, shown more as health drops
{ const c = document.createElement('canvas'); c.width = 640; c.height = 360; const g = c.getContext('2d');
  for (let k = 0; k < 9; k++) { // splatters hug the corners and edges: a dark core, satellite drops, a few runs
    const corner = k % 4, cx = (corner & 1 ? 640 : 0) + (Math.random() - .5) * (k < 4 ? 120 : 520) * (corner & 1 ? -1 : 1) * (k < 4 ? 1 : 0) + (k >= 4 ? Math.random() * 640 * 0 : 0), cy = (corner & 2 ? 360 : 0);
    const x0 = k < 4 ? cx : Math.random() < .5 ? (Math.random() < .5 ? 0 : 640) : Math.random() * 640, y0 = k < 4 ? cy : x0 === 0 || x0 === 640 ? Math.random() * 360 : (Math.random() < .5 ? 0 : 360);
    const R = 30 + Math.random() * 45, gr = g.createRadialGradient(x0, y0, 0, x0, y0, R * 1.6); gr.addColorStop(0, 'rgba(70,0,0,.85)'); gr.addColorStop(.55, 'rgba(90,2,2,.55)'); gr.addColorStop(1, 'rgba(90,2,2,0)');
    g.fillStyle = gr; g.beginPath(); for (let a = 0; a < 6.3; a += .35) { const r = R * (.7 + Math.random() * .6); g.lineTo(x0 + Math.cos(a) * r * 1.6, y0 + Math.sin(a) * r * 1.6); } g.fill();
    for (let d = 0; d < 26; d++) { const a = Math.random() * 6.3, r = R * (.9 + Math.random() * .8), s = Math.random() * 3.5 + .8; g.fillStyle = `rgba(${70 + Math.random() * 30 | 0},0,0,${.5 + Math.random() * .4})`; g.beginPath(); g.arc(x0 + Math.cos(a) * r, y0 + Math.sin(a) * r, s, 0, 7); g.fill(); }
  }
  $('blood').style.backgroundImage = `url(${c.toDataURL()})`; }
// write to the DOM only when the shown value changes (most HUD values are the same frame to frame)
const shown = new Map(), els = new Map(), el = id => els.get(id) || els.set(id, $(id)).get(id);
{ const NAMES = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' }, h = []; // the compass strip: 2 px a degree, -180°…540° so any heading has both sides filled
  for (let d = -180; d <= 540; d += 15) { const n = NAMES[(d + 360) % 360]; h.push(`<span style="left:${(d + 180) * 2}px"${n ? ' class="c"' : ''}>${n || '·'}</span>`); } $('compassS').innerHTML = h.join(''); }
function put(id, key, v) {
  const k = id + key; if (shown.get(k) === v) return; shown.set(k, v); const e = el(id);
  if (key === 'text') e.textContent = v; else if (key === 'class') e.className = v; else if (key[0] === '@') e.setAttribute(key.slice(1), v); else if (key[0] === '-') e.style.setProperty(key, v); else e.style[key] = v;
}
const op = v => (+v).toFixed(2); // opacities rounded so tiny changes don't count
export function updateHUD(dt) {
  const P = player;
  put('netWarn', 'display', NET.client && performance.now() - NET.heardAt > 1500 ? 'block' : 'none'); // online: no update from the host for 1.5 s (a friend's game gives up at 10 s)
  if (FFA) { put('scoreA', 'text', P.kills); put('scoreB', 'text', Math.max(0, ...chars.filter(c => c !== P).map(c => c.kills))); const top = chars.reduce((a, c) => c.kills > a.kills ? c : a, P); put('limitLbl', 'text', MODE.gg ? `Gun ${Math.min(P.kills + 1, MODE.limit)} of ${MODE.limit}${top.kills ? ` · ${top === P ? 'you lead' : top.name + ' leads'}` : ''}` : `First to ${MODE.limit}${top.kills ? ` · ${top === P ? 'you lead' : top.name + ' leads'}` : ''}`); }
  else { put('scoreA', 'text', match.score[0]); put('scoreB', 'text', match.score[1]); if (MODE.surv) put('limitLbl', 'text', 'Waves cleared'); else if (!MODE.practice) { const left = MODE.limit - Math.max(...match.score); put('limitLbl', 'text', `First to ${MODE.limit}${left > 0 && left <= MODE.limit * .15 ? ` · ${left} to win` : ''}`); } } // teams: the scores, and in the last stretch how many the leading team still needs // FFA: who's ahead (you, on a tie)
  { const a = FFA ? P.kills : match.score[0], b = FFA ? Math.max(0, ...chars.filter(c => c !== P).map(c => c.kills)) : match.score[1], L = MODE.practice ? 0 : MODE.limit; put('sbA', 'width', L ? `${Math.min(a / L, 1) * 50}%` : '0'); put('sbB', 'width', L ? `${Math.min(b / L, 1) * 50}%` : '0'); } // score bars: how close each side is to the limit
  const oh = FLAGS.map(f => `<b style="--c:${f.owner < 0 ? '#8A919C' : TEAMCOL[f.owner]};--p:${f.capTeam < 0 ? 'transparent' : TEAMCOL[f.capTeam] + '66'};--v:${f.owner === f.capTeam && f.owner >= 0 ? 1 : f.prog.toFixed(2)}">${f.n}</b>`).join('') + (HILLS.length && MODE_ID !== 'hq' ? `<i>${Math.floor(Math.max(0, Math.ceil(HILL.t)) / 60)}:${String(Math.max(0, Math.ceil(HILL.t)) % 60).padStart(2, '0')}${hillSoon() ? ` → ${nextHill().n}` : ''}</i>` : '') + (MODE_ID === 'sd' ? `<i>${sdAlive()[player.team]} v ${sdAlive()[1 - player.team]} · ${player.team === SD.att ? 'ATTACK' : 'DEFEND'}</i>` : ''); // Hardpoint: time until the zone moves; S&D: who's left, and your side
  const ohx = oh + (catchUp(player.team) ? `<i style="color:${TEAMCOL[player.team]};background:rgba(11,13,16,.7);padding:4px 8px;border-radius:6px;position:absolute;left:100%;top:50%;transform:translateY(-50%);margin-left:8px;white-space:nowrap" title="Your team holds fewer flags: you capture faster">×${CATCH_UP} CAPTURE</i>` : ''); // Domination catch-up: tell the team that's behind to push
  if ($('objs').dataset.h !== ohx) { $('objs').dataset.h = ohx; $('objs').innerHTML = ohx; }
  const tl = Math.ceil(match.timeLeft), tStr = !isFinite(tl) ? (MODE.surv ? `WAVE ${match.wave || 1}` : 'RANGE') : match.overtime ? 'OVERTIME' : `${Math.floor(tl / 60)}:${String(tl % 60).padStart(2, '0')}`;
  put('timer', 'text', tStr); put('timer', 'color', SD.bomb ? '#EF4444' : ''); put('timer', 'class', match.state === 'live' && match.timeLeft <= 10 ? 'mono crit' : 'mono'); // the last 10 s: red, pulsing // S&D: the fuse
  const hp = Math.max(0, Math.round(P.hp));
  put('hpArc', '@stroke-dasharray', `${hp} 100`); put('hpArc', '@stroke', hp <= 35 ? '#EF4444' : '#F2F3F5'); put('hpNum', 'text', hp);
  put('myKD', 'text', S.myKD ? `${P.kills} K · ${P.deaths} D` : ''); // Settings → Your kills · deaths
  put('mag', 'text', W.mag); put('reserve', 'text', match.infAmmo && W.reserve > 0 ? '∞' : W.reserve); { const crit = Math.max(1, Math.round(G.mag * .1)), low = Math.max(crit, Math.floor(G.mag * .25)); put('mag', 'class', W.mag <= crit ? 'crit' : W.mag <= low ? 'low' : ''); } // amber at a quarter of this gun's magazine, red at a tenth (AR 7 / 3, sniper 1, LMG 18 / 7)
  put('vignette', 'opacity', op(P.alive && S.lowFx ? clamp((60 - hp) / 60, 0, 1) * .9 : 0)); // Settings → Low-health effects
  view.hurtT = Math.max(0, view.hurtT - dt * 2.5); put('dmgFlash', 'opacity', op(P.alive ? view.hurtT : 0)); put('stunFx', 'opacity', op(P.alive ? Math.min(1, (W.stunT || 0) / 2) * flashK() : 0));
  const low = P.alive && S.lowFx ? clamp((55 - hp) / 55, 0, 1) : 0; put('blood', 'opacity', op(low * .85));
  setMuffle(low); if (low > .35 && (heartT -= dt) <= 0) { heartT = 1.05 - low * .4; SND.heart(Math.min(1, (low - .35) / .4 + .3)); } // ~35 HP and under: a heartbeat, faster as it drops
  const filt = (low > .02 ? `saturate(${(1 - low * .7).toFixed(2)}) contrast(${(1 + low * .12).toFixed(2)}) ` : '') + ((S.bright ?? 100) !== 100 ? `brightness(${S.bright / 100})` : ''); // colour drains as you get hurt; Settings → Brightness
  if (filt !== lastFilter) { lastFilter = filt; $('game').style.filter = filt; }
  // crosshair gap follows the real spread cone
  const spread = currentSpread() * DEG / 2, gap = S.xFixed ? S.xGap : Math.max(S.xGap, Math.tan(spread) / Math.tan(camera.fov * DEG / 2) * innerHeight / 2);
  put('cross', '--gap', gap.toFixed(1) + 'px'); put('cross', 'opacity', op(P.alive && !P.sprinting && W.switchT <= 0 && !(KS.chopper || KS.missile) ? (1 - W.ads) * (S.xOp ?? 100) / 100 : 0)); for (const id of ['ammo', 'streak', 'health']) put(id, 'opacity', (KS.chopper || KS.missile || view.spec) ? '0' : String((S.hudOp ?? 100) / 100)); // (crosshair: Settings → Crosshair → Opacity)
  put('compass', 'display', S.compass && P.alive ? '' : 'none'); if (S.compass && P.alive) { const hd = ((-P.yaw * 180 / Math.PI) % 360 + 360) % 360; put('compassS', 'transform', `translateX(${Math.round(120 - (hd + 180) * 2)}px)`); } // heading: 0 = north (-z, the minimap's top), clockwise
  { let at = null; if (P.alive) { const e = eye(P), d = fromAngles(P.yaw, P.pitch); // who you're aiming at: the aim line passes within ~0.4 m of a visible soldier's chest or head (up to 120 m; 40 m in Fog, 45 m at Night without goggles, or the tag and red crosshair would find enemies you can't see)
    for (const c of chars) { if (at || c === P || !c.alive) continue; for (const pt of [chest(c), eye(c)]) { const to = pt.clone().sub(e), t = to.dot(d); if (t > 0 && t < (foggy ? 40 : torch && !view.nvg ? 45 : 120) && to.addScaledVector(d, -t).length() < .4 && seen(e, pt)) { at = c; break; } } } }
    put('cross', '--xc', S.xFoe && at && foe(at, P) ? '#FF4040' : ''); // Settings → Crosshair → Red over enemies
    put('aimName', 'text', at ? `${at.name} · ${Math.round(at.pos.distanceTo(P.pos))} m` : ''); put('aimName', 'class', at ? (at.team ? 'tb' : 'ta') : ''); } // ('' falls back to the chosen colour on the page root)
  { const st = view.steps = (view.steps || []).filter(s => match.time - s.t < 1).slice(-4); [...$('stepMarks').children].forEach((el, i) => { const s = st[i]; el.style.opacity = s ? (1 - (match.time - s.t)).toFixed(2) : '0'; el.classList.toggle('shot', !!s?.g); if (s) el.style.transform = `rotate(${-angDiff(Math.atan2(-(s.p.x - P.pos.x), -(s.p.z - P.pos.z)), P.yaw)}rad) translateY(-120px)`; }); } // footstep marks: one per heard step, fading over 1 s
  { const ws = has('alert') && P.alive ? chars.filter(b => b.alive && b.target === P && foe(b, P) && match.time - (b.lastSeenT ?? -9) < .25 && Math.abs(angDiff(Math.atan2(-(b.pos.x - P.pos.x), -(b.pos.z - P.pos.z)), P.yaw)) > .7).slice(0, 2) : []; // High Alert: an enemy you aren't facing has you in sight
    for (const b of ws) { if (match.time - (b.alertT ?? -9) > 4 || match.time < b.alertT) tone(700, .14, { to: 560, type: 'sine', vol: .07 }); b.alertT = match.time; } // a soft two-note warning per new threat (not again while the same one keeps you in sight)
    [...$('alertMarks').children].forEach((el, i) => { const b = ws[i]; el.style.opacity = b ? (.6 + .4 * Math.sin(match.time * 12)).toFixed(2) : '0'; if (b) el.style.transform = `rotate(${-angDiff(Math.atan2(-(b.pos.x - P.pos.x), -(b.pos.z - P.pos.z)), P.yaw)}rad) translateY(-42vh)`; }); }
  view.hitT -= dt; put('hitm', 'opacity', view.hitT > 0 ? '1' : '0'); put('hitm', 'transform', `scale(${(view.hitT > .06 ? 1.15 : 1) * (S.xHitSize ?? 100) / 100})`); // (Settings → Crosshair → Hitmarker size)
  { let near = null, nd = GRENADE.radius; // grenade warning: the nearest live frag in blast range that isn't a teammate's, shown on a ring around the crosshair
    for (const n of nades) { const d = (n.kind === 'frag' || n.kind === 'semtex') && n.by && (n.by === P || foe(n.by, P)) ? n.pos.distanceTo(P.pos) : 99; if (d < nd) { nd = d; near = n; } }
    put('nadeWarn', 'opacity', near && P.alive ? op(.55 + .45 * (1 - nd / GRENADE.radius)) : '0');
    if (near) { const a = -angDiff(Math.atan2(-(near.pos.x - P.pos.x), -(near.pos.z - P.pos.z)), P.yaw), b = $('nadeWarn').firstChild; b.style.transform = `rotate(${a}rad)`; b.firstChild.style.transform = `rotate(${-a}rad)`; } } // (the icon itself stays upright)
  const arrows = $('dmgDir').children; for (let i = 0; i < arrows.length; i++) { const d = DIRS[i], s = arrows[i].style; // (bearing from you to the hit's source, against where you face now)
    if (!d || d.t <= 0 || !P.alive) { if (s.opacity !== '0') s.opacity = '0'; continue; } d.t -= dt;
    s.transform = `rotate(${-angDiff(Math.atan2(-(d.x - P.pos.x), -(d.z - P.pos.z)), P.yaw)}rad) scale(${d.k})`; s.opacity = op(clamp(d.t / .6, 0, 1)); }
  const rsp = has('resup') && W.smoke > 0 && !MODE.oitc ? ' · Press 5 to resupply' : ''; // (the Resupply perk is ready: say so when ammo runs out)
  const prompt = view.chatT > 0 ? CHAT.map((t, i) => `${i + 1} ${t}`).join(' · ') : view.spec ? `Spectating ${view.spec} · ${keyOf('fire')} / ${keyOf('aim')} to switch` : !P.alive || KS.chopper || KS.missile ? '' : sdPrompt(P) || (W.grenT > 0 && W.cook > 0 && !W.grenOut ? `Cooking · ${Math.max(0, GRENADE.fuse - W.cook).toFixed(1)} s` : nearDrop() ? `Press ${keyOf('use')} to take the ${WEAPONS[nearDrop().wid].name}` : W.reloadT > 0 ? 'Reloading' : W.mag === 0 ? (W.reserve ? `Press ${keyOf('reload')} to reload` : 'Out of ammo' + rsp) : !W.reserve && MODE_ID !== 'range' && G.id !== 'knife' ? 'Last magazine' + rsp : P.protectT > 0 ? `Spawn protected · ${Math.ceil(P.protectT)} s` : '');
  put('rlBar', 'width', W.reloadT > 0 && W.reloadDur ? Math.round((1 - W.reloadT / W.reloadDur) * 100) + '%' : '0'); // reload progress under the ammo count
  put('prompt', 'text', P.act > 0 ? '' : prompt); put('prompt', 'class', prompt.startsWith('Cooking') ? 'label warn' : 'label'); // the cook countdown in amber
  const ab = sdAct(P); put('actBar', 'display', ab ? 'block' : 'none'); if (ab) { put('actLbl', 'text', ab.label); put('actFill', 'width', (ab.k * 100).toFixed(1) + '%'); } // S&D: plant / defuse progress
  const ksHtml = MYSTREAKS.map((id, i) => { const cost = streakCost(id), n = KS.inv[id] || 0;
    if (!n && cost - P.streak > 1) return ''; // a card shows only when it's one kill away or ready
    return `<div class="ks ${n ? 'ready' : ''}"><kbd>${keyOf('ks' + (i + 1))}</kbd><b>${STREAKS[id].name}${n > 1 ? ' ×' + n : ''}</b>${n ? 'READY' : `${Math.min(P.streak, cost)} / ${cost} kills`}<div class="p"><i style="width:${n ? 100 : Math.min(P.streak / cost, 1) * 100}%"></i></div></div>`; }).join('');
  if ($('streak').dataset.h !== ksHtml) { $('streak').dataset.h = ksHtml; $('streak').innerHTML = ksHtml; }
  if (!P.alive && MODE_ID !== 'sd') { const r = clamp(P.respawnT / RULES.respawn, 0, 1); $('ring').setAttribute('stroke-dasharray', `${(1 - r) * 100} 100`); $('ringNum').textContent = hqWait(P) ? 'HQ' : Math.max(1, Math.ceil(P.respawnT)); const n = Math.ceil(P.respawnT); if (n >= 1 && n <= 3 && n !== view.rsBeep) { view.rsBeep = n; SND.count(n); } } else view.rsBeep = 0; // a beep for each of the last 3 s before you respawn
  for (const n of numPool) {
    if (n.life <= 0) { n.el.style.display = 'none'; continue; }
    n.life -= dt; const p = n.p.clone(); p.y += (.6 - n.life) * .8; p.project(camera);
    n.el.style.display = p.z < 1 ? 'block' : 'none'; n.el.style.left = (p.x + 1) / 2 * innerWidth + 'px'; n.el.style.top = (1 - p.y) / 2 * innerHeight + 'px'; n.el.style.opacity = n.life / .6;
  }
  // teammate chevrons: 12 px over each teammate's head within 60 m, seen through walls, fading in/out over .2 s. Never on enemies
  // (the shape, not the colour, marks them, so it reads for colour-blind players too)
  for (const c of chars) {
    if (c.isPlayer) continue;
    let t = chev.get(c); if (!t) { t = { el: document.createElement('i'), a: 0 }; t.el.className = 'chev'; $('nums').append(t.el); chev.set(c, t); }
    const pal = NET.on && !c.bot; // online: a friend, not a bot (green, named, any range, kept on screen)
    const on = P.alive && c.alive && !foe(c, P) && (pal || c.pos.distanceTo(P.pos) < 60);
    const top = c.mesh?.visible && c.mesh.userData.B.HeadTop_End; // the model's real head top (crouching, leaning); else standing height
    t.a = clamp(t.a + (on ? dt : -dt) / .2, 0, 1); (top ? _p.setFromMatrixPosition(top.matrixWorld) : _p.set(c.pos.x, c.pos.y + c.h, c.pos.z)).project(camera);
    let sx = (_p.x + 1) / 2 * innerWidth, sy = (1 - _p.y) / 2 * innerHeight - 12;
    if (pal && (_p.z > 1 || sx < 40 || sx > innerWidth - 40 || sy < 50 || sy > innerHeight - 120)) { if (_p.z > 1) { sx = innerWidth - sx; sy = innerHeight - 120; } sx = clamp(sx, 40, innerWidth - 40); sy = clamp(sy, 50, innerHeight - 120); } // a friend off-screen or behind you: their chevron waits at the edge on their side
    const vis = t.a > 0 && (_p.z < 1 || pal); t.el.style.display = vis ? 'block' : 'none';
    if (vis) { t.el.classList.toggle('pal', pal); if (pal) t.el.style.setProperty('--hp', `${Math.round(c.hp)}%`); const d = c.pos.distanceTo(P.pos); t.el.dataset.n = S.mateNames !== false && (pal || d < 25) ? c.name + (pal && d >= 25 ? ` · ${Math.round(d)} m` : '') : ''; t.el.style.opacity = op(t.a); t.el.style.transform = `translate(${sx.toFixed(1)}px,${sy.toFixed(1)}px) translate(-50%,-100%)`; } // (a teammate's name shows over the chevron when close)
  }
  for (const [c, t] of chev) if (!chars.includes(c)) { t.el.remove(); chev.delete(c); } // players who left, last match's bots
  for (const p of view.pings) { if (view.muted.has(p.by.name) && !p.by.isPlayer || p.help && p.by === P) continue; // pings in the world: a yellow diamond and the distance over the spot (kept on screen)
    let el = pingEl.get(p); if (!el) { el = document.createElement('div'); el.className = 'pingm'; $('nums').append(el); pingEl.set(p, el); }
    _p.set(p.x, P.pos.y + .3, p.z).project(camera); el.style.display = _p.z < 1 ? 'block' : 'none';
    el.style.left = clamp((_p.x + 1) / 2 * innerWidth, 30, innerWidth - 30) + 'px'; el.style.top = clamp((1 - _p.y) / 2 * innerHeight, 30, innerHeight - 30) + 'px';
    el.classList.toggle('enemy', !!p.enemy); el.classList.toggle('help', !!p.help); el.textContent = `${p.enemy ? '◆ Enemy · ' : p.help ? `✚ Help · ${p.by.name} · ` : '◆ '}${Math.round(Math.hypot(p.x - camera.position.x, p.z - camera.position.z))} m`; el.style.opacity = op(Math.min(1, (5 - (match.time - p.t)) / 1));
  }
  for (const [p, el] of pingEl) if (!view.pings.includes(p) || view.muted.has(p.by.name) && !p.by.isPlayer || match.time - p.t >= 5) { el.remove(); pingEl.delete(p); }
  if ((hudTick -= dt) <= 0 && !$('board').classList.contains('hidden')) { hudTick = .25; $('board').innerHTML = boardHTML() + (view.chatLog?.length ? `<div class="sm" style="margin-top:8px">${view.chatLog.map(([n, t]) => `<div><b>${esc(n)}</b> ${esc(t)}</div>`).join('')}</div>` : '') + (NET.client ? `<div class="sm mono" style="margin-top:8px;text-align:right">Ping to host: ${NET.ping ?? '–'} ms</div>` : ''); } // (a friend online: the round trip to the host, measured every 2 s)
  // minimap: north-up, team dots, enemies only while they fire
  sizeMinimap(); mm.drawImage(mmBg, 0, 0, 160, 120);
  const jam = !FFA && KS.cuav[1 - player.team] > match.time, uav = KS.uav[player.team] > match.time && !jam;
  if (uav) { const a = (match.time * 2) % (Math.PI * 2); mm.strokeStyle = 'rgba(79,157,255,.35)'; mm.lineWidth = 2; mm.beginPath(); mm.moveTo(80, 60); mm.lineTo(80 + Math.cos(a) * 110, 60 + Math.sin(a) * 110); mm.stroke(); }
  for (const c of chars) {
    if (!c.alive || c.isPlayer) continue;
    const hostile = foe(c, P), near = has('tracker') && hostile && c.pos.distanceTo(P.pos) < KSR.trackerRange && Math.hypot(c.vel.x, c.vel.z) > 1, spot = has('spotter') && hostile && match.time - (c.spotT ?? -9) < 3;
    if (hostile && match.time - c.firedT > 1.5 && !uav && !near && !spot && !((g => g >= 0 && g < 1.5)(match.time - (c.litT ?? -9)))) continue; // (g >= 0: a flash from the last match doesn't count)
    mm.globalAlpha = hostile && !uav && match.time - c.firedT > 1.5 ? .55 : 1;
    mm.fillStyle = hostile ? '#EF4444' : NET.on && !c.bot ? '#4FD18B' : '#4F9DFF'; mm.beginPath(); mm.arc(mx(c.pos.x), mz(c.pos.z), hostile || c.bot || !NET.on ? 2.5 : 3.5, 0, 7); mm.fill(); mm.globalAlpha = 1;
  }
  if (P.alive && !view.wasAlive) view.nemT = match.time; view.wasAlive = P.alive; const nm = match.nemesis; // for 5 s after you respawn, a ring marks whoever killed you last
  if (nm?.alive && foe(nm, P) && match.time - view.nemT < 5) { const x = mx(nm.pos.x), z = mz(nm.pos.z); mm.strokeStyle = mm.fillStyle = '#EF4444'; mm.lineWidth = 1.5; mm.beginPath(); mm.arc(x, z, 5 + Math.sin(match.time * 8), 0, 7); mm.stroke(); mm.beginPath(); mm.arc(x, z, 2.5, 0, 7); mm.fill(); }
  for (const n of nades) if ((n.kind === 'frag' || n.kind === 'semtex') && match.time % .4 < .28) { mm.fillStyle = '#F59E0B'; mm.beginPath(); mm.arc(mx(n.pos.x), mz(n.pos.z), 2.2, 0, 7); mm.fill(); } // live frag grenades, blinking
  for (const b of KS.bombs) { mm.strokeStyle = '#EF4444'; mm.beginPath(); mm.arc(mx(b.pos.x), mz(b.pos.z), KSR.airRadius * MMS, 0, 7); mm.stroke(); }
  for (const f of FLAGS) { const fx = mx(f.pos.x), fz = mz(f.pos.z); mm.fillStyle = f.owner < 0 ? '#F2F3F5' : TEAMCOL[f.owner]; mm.font = '700 10px Inter, system-ui, sans-serif'; mm.textAlign = 'center'; mm.textBaseline = 'middle';
    mm.globalAlpha = .35; mm.beginPath(); mm.arc(fx, fz, 7, 0, 7); mm.fill(); mm.globalAlpha = 1; mm.fillText(f.n, fx, fz + .5); }
  for (const c of chars) if (c.alive && c.streak >= 5 && !c.isPlayer && foe(c, P) && !MODE.practice) { const x = mx(c.pos.x), z = mz(c.pos.z); mm.strokeStyle = '#FF4D4D'; mm.lineWidth = 2; mm.beginPath(); mm.moveTo(x, z - 6); mm.lineTo(x + 6, z); mm.lineTo(x, z + 6); mm.lineTo(x - 6, z); mm.closePath(); mm.stroke(); } // Bounty: an enemy on a 5+ streak shows on your minimap (ending it: the Buzzkill medal)
  const jg = match.juggC; if (jg?.alive && jg !== P) { mm.fillStyle = '#FF4D4D'; mm.beginPath(); mm.arc(mx(jg.pos.x), mz(jg.pos.z), 4.5, 0, 7); mm.fill(); } // Juggernaut mode: everyone sees the Juggernaut
  for (const f of CTF) { mm.fillStyle = TEAMCOL[f.team]; mm.fillRect(mx(f.pos.x) - 3.5, mz(f.pos.z) - 3.5, 7, 7); } // Capture the Flag: where each flag is now
  if (SD.bomb && (P.team === SD.att || match.time % .6 < .3)) { mm.fillStyle = '#EF4444'; mm.fillRect(mx(SD.bomb.pos.x) - 2.5, mz(SD.bomb.pos.z) - 2.5, 5, 5); } // the bomb (defenders: blinking)
  for (const t of TAGS) { mm.fillStyle = TEAMCOL[t.team]; mm.save(); mm.translate(mx(t.pos.x), mz(t.pos.z)); mm.rotate(Math.PI / 4); mm.fillRect(-2, -2, 4, 4); mm.restore(); }
  view.pings = view.pings.filter(p => match.time - p.t < 5); for (const p of view.pings) { if (view.muted.has(p.by.name) && !p.by.isPlayer) continue; const a = match.time - p.t, x = mx(p.x), z = mz(p.z); const col = p.enemy ? '#FF4040' : p.help ? '#3DDC84' : '#F5D90A'; mm.strokeStyle = col; mm.lineWidth = 2; mm.globalAlpha = 1 - a / 5; mm.beginPath(); mm.arc(x, z, 4 + (a * 8) % 8, 0, 7); mm.stroke(); mm.fillStyle = col; mm.beginPath(); mm.arc(x, z, 2.5, 0, 7); mm.fill(); mm.globalAlpha = 1; } // pings: a pulsing yellow mark for 5 s
  for (const d of match.deathsLog) { if (match.time - d.t > 4 || !(d.me || !FFA && d.team === P.team)) continue; const x = mx(d.p.x), z = mz(d.p.z); mm.strokeStyle = d.me ? '#F2F3F5' : TEAMCOL[d.team]; mm.lineWidth = 1.5; mm.globalAlpha = 1 - (match.time - d.t) / 4; mm.beginPath(); mm.moveTo(x - 3, z - 3); mm.lineTo(x + 3, z + 3); mm.moveTo(x + 3, z - 3); mm.lineTo(x - 3, z + 3); mm.stroke(); mm.globalAlpha = 1; } // where a teammate (or you) died in the last 4 s: a fading ✕
  if (has('bsquad')) for (const n of nades) if (!n.visual && n.by !== P && foe(n.by, P) && ['frag', 'semtex', 'claymore', 'molotov'].includes(n.kind)) { const x = mx(n.pos.x), z = mz(n.pos.z); mm.strokeStyle = '#FF4040'; mm.lineWidth = 2; mm.beginPath(); mm.moveTo(x - 3, z - 3); mm.lineTo(x + 3, z + 3); mm.moveTo(x + 3, z - 3); mm.lineTo(x - 3, z + 3); mm.stroke(); } // Bomb Squad: enemy explosives, a red cross
  for (const cr of KS.crates) { mm.fillStyle = '#F5A623'; mm.fillRect(mx(cr.mesh.position.x) - 3, mz(cr.mesh.position.z) - 3, 6, 6); }
  if (P.alive) { const a = -Math.PI / 2 - P.yaw, h = (S.fov || 90) * Math.PI / 360; mm.fillStyle = 'rgba(242,243,245,.13)'; mm.beginPath(); mm.moveTo(mx(P.pos.x), mz(P.pos.z)); mm.arc(mx(P.pos.x), mz(P.pos.z), 24, a - h, a + h); mm.fill(); } // your view: a faint cone as wide as your field of view
  if (P.alive) { mm.save(); mm.translate(mx(P.pos.x), mz(P.pos.z)); mm.rotate(-P.yaw); mm.fillStyle = '#F2F3F5';
    mm.beginPath(); mm.moveTo(0, -6); mm.lineTo(4, 4); mm.lineTo(0, 2); mm.lineTo(-4, 4); mm.fill(); mm.restore(); }
  if (jam) { mm.fillStyle = 'rgba(11,13,16,.85)'; mm.fillRect(0, 0, 160, 120); for (let i = 0; i < 90; i++) { mm.fillStyle = `rgba(242,243,245,${Math.random() * .35})`; mm.fillRect(Math.random() * 160, Math.random() * 120, 6 + Math.random() * 20, 1); } mm.fillStyle = '#EF4444'; mm.font = '600 10px sans-serif'; mm.textAlign = 'center'; mm.fillText('JAMMED', 80, 63); mm.textAlign = 'start'; } // enemy Counter-UAV: static over the whole minimap
}
