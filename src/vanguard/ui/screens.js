// Deploy, loading, death and results screens.
import { SND, tone } from '../audio/sound.js';
import { STREAKS } from '../config/loadouts.js';
import { FFA, MODE, MODES, MODE_ID } from '../config/modes.js';
import { DIFF, XP, xpToNext } from '../config/tuning.js';
import { PRIMARIES, WEAPONS } from '../config/weapons.js';
import { S, prof, saveP, saveS } from '../core/settings.js';
import { match, view } from '../core/state.js';
import { $, esc, pick } from '../core/util.js';
import { chars, player } from '../game/characters.js';
import { W } from '../game/loadout.js';
import { startMatch } from '../game/match.js';
import { ffaPlace, playerWon } from '../game/modes.js';
import { lock } from '../input/input.js';
import { A } from '../render/scene.js';
import { LOBBY, NET, hostStart, setDeployFlow, setHostGone } from '../net/sync.js';
import { renderClasses } from './loadout-editor.js';
import { renderOnline } from './online.js';
import { MAP, MAPS, MAP_ID } from '../world/maps.js';

// =====================================================================
// SCREENS
// =====================================================================
function setScreen(id) { for (const s of ['deploy', 'loading', 'results']) $(s).classList.toggle('hidden', s !== id); $('hud').classList.toggle('hidden', id !== 'hud'); if (id === 'hud' || id === 'results') $('game').style.filter = ''; } // (the black-and-white print is the menu's only)
// a red grease-pencil box round whatever is chosen (drawn on: see .gp in style.css)
export const MARK = '<svg class="gp" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path pathLength="1" d="M6 9C31 5 69 4 96 7c2 27 1 59-2 86-30 3-60 2-89-1C3 66 3 37 5 11l10-6"/></svg>';
export function markPressed(root) { for (const b of root.querySelectorAll('[aria-pressed="true"]')) if (!b.querySelector('.gp')) b.insertAdjacentHTML('beforeend', MARK); } // the pencil circles every current choice
export function toDeploy() {
  match.state = 'deploy'; LOBBY.started = false; document.exitPointerLock?.(); setScreen('deploy'); $('game').style.filter = 'grayscale(1)'; // (LOBBY.started off: online, friends can join between matches) // the print is a black-and-white enlargement (no low-health tint on the menu)
  for (const c of chars) if (c.mesh) c.mesh.visible = false;
  $('pLv').textContent = prof.level; $('pXp').style.width = (prof.xp / xpToNext(prof.level) * 100) + '%';
  const kd = prof.deaths ? (prof.kills / prof.deaths).toFixed(2) : prof.kills.toFixed(2);
  $('stats').innerHTML = [['Level', prof.level], ['Matches', prof.matches], ['Wins', prof.wins], ['K/D', kd]].map(([k, v]) => `<div><b>${v}</b><span>${k}</span></div>`).join('');
  renderClasses();
  $('diff').innerHTML = MODE.practice ? '<span class="rebate-none">none on the range</span>' : DIFF.map((d, i) => `<button aria-pressed="${i === S.diff}" data-i="${i}">${d.name}${i === S.diff ? MARK : ''}</button>`).join('');
  for (const b of $('diff').children) b.onclick = () => { S.diff = +b.dataset.i; saveS(); SND.click(); toDeploy(); };
  $('mapSel').innerHTML = Object.entries(MAPS).filter(([id, m]) => !m.practice || id === MAP_ID).map(([id, m], k) => `<button class="frame" aria-pressed="${id === MAP_ID}" data-id="${id}" title="${m.desc}">
    <span class="edge">${k + 1}A</span><span class="shot">${m.practice ? '' : `<img src="${A[`ui/maps/${id}.jpg`]}" alt="" loading="lazy">`}</span><span class="name">${m.name}</span>${id === MAP_ID ? MARK : ''}</button>`).join('');
  for (const b of $('mapSel').children) b.onclick = () => { if (b.dataset.id === MAP_ID) return; if (NET.on) { LOBBY.msg = 'Leave the room to change map or mode.'; LOBBY.err = true; return renderOnline(); } S.map = b.dataset.id; saveS(); SND.click(); location.reload(); }; // maps are built at load, so switching reloads
  $('modeSel').innerHTML = Object.entries(MODES).map(([id, m], k) => `<button class="frame" aria-pressed="${id === MODE_ID}" data-id="${id}"><span class="edge">${k + 1}</span>
    <span class="shot"><b>${m.name}</b><span>${m.desc}</span></span>${id === MODE_ID ? MARK : ''}</button>`).join('');
  for (const b of $('modeSel').children) b.onclick = () => { if (b.dataset.id === MODE_ID) return; if (NET.on) { LOBBY.msg = 'Leave the room to change map or mode.'; LOBBY.err = true; return renderOnline(); } S.mode = b.dataset.id; saveS(); SND.click(); location.reload(); };
  $('goSum').textContent = `${MODE.name} · ${MAP.name}${MODE.practice ? '' : ` · ${DIFF[S.diff].name} bots`}`;
  renderOnline(); wireSounds();
}
const TIPS = ['Hold Tab for the scoreboard', 'Shift to sprint — you cannot fire while sprinting', 'Crouch while sprinting to slide', 'Recoil follows a pattern: learn it and pull against it', 'Right-click to aim down sights for tighter spread', 'Health regenerates after 5 seconds out of combat'];
$('deployBtn').onclick = () => { if (NET.client) return; if (NET.host && hostStart()) return; deploy(); }; // online: the host's Deploy starts everyone (net/sync.js)
function deploy() {
  SND.click(); lock(); setScreen('loading'); match.state = 'loading';
  $('tip').textContent = pick(TIPS); const bar = $('loadBar'); bar.style.transition = 'none'; bar.style.width = '0';
  requestAnimationFrame(() => { bar.style.transition = 'width 1.2s cubic-bezier(.16,1,.3,1)'; bar.style.width = '100%'; });
  setTimeout(() => { setScreen('hud'); startMatch(); }, 1300);
}
setDeployFlow(deploy);
setHostGone(() => { if (match.state !== 'deploy') toDeploy(); }); // the host left: back to the sheet (the panel says why)
export function showDeath(k, head, src) {
  $('death').classList.remove('hidden'); $('killer').innerHTML = `<span class="tb">${esc(k.name)}</span>${k.bot ? '<span class="bot">BOT</span>' : ''}`;
  $('killerWep').textContent = (src === 'knife' ? 'Combat knife' : src === 'frag' ? 'Frag grenade' : src ? STREAKS[src].name : (k.G || WEAPONS.ar).full) + (head ? ' · headshot' : ''); W.firing = W.adsHeld = false;
  tone(200, .8, { to: 40, type: 'sawtooth', vol: .15 });
  view.deathCam = { from: player.pos.clone().setY(player.pos.y + 1.6), killer: k };
}

export function boardHTML() {
  const obj = c => MODE_ID === 'dom' ? `<td class="mono">${c.caps}</td>` : MODE_ID === 'kc' ? `<td class="mono">${c.tags}/${c.denies}</td>` : '', objH = MODE_ID === 'dom' ? '<th>Caps</th>' : MODE_ID === 'kc' ? '<th>Conf/Den</th>' : '', gap = objH ? '<th></th>' : '';
  const row = c => `<tr class="${c.isPlayer ? 'me' : ''}"><td><span class="${c.team ? 'tb' : 'ta'}">${esc(c.name)}</span>${c.bot ? '<span class="bot">BOT</span>' : ''}</td><td class="mono">${c.kills}</td><td class="mono">${c.deaths}</td><td class="mono">${c.assists}</td>${obj(c)}<td class="mono">${c.kills * 100 + c.assists * 50}</td></tr>`;
  if (FFA) return `<table><tr><th>Free-for-all · first to ${MODE.limit}</th><th>K</th><th>D</th><th>A</th><th>Score</th></tr>${[...chars].sort((a, b) => b.kills - a.kills || a.deaths - b.deaths).map(row).join('')}</table>`;
  const team = t => chars.filter(c => c.team === t).sort((a, b) => (b.kills * 100 + b.assists * 50) - (a.kills * 100 + a.assists * 50)).map(row).join('');
  return `<table><tr><th>Team A · <span class="ta mono">${match.score[0]}</span></th><th>K</th><th>D</th><th>A</th>${objH}<th>Score</th></tr>${team(0)}
    <tr><th style="padding-top:16px">Team B · <span class="tb mono">${match.score[1]}</span></th><th></th><th></th><th></th>${gap}<th></th></tr>${team(1)}</table>`;
}
export function showResults() {
  match.state = 'results'; document.exitPointerLock?.(); setScreen('results');
  const win = playerWon(), P = player;
  $('rWord').textContent = win ? 'VICTORY' : 'DEFEAT'; $('rWord').style.color = win ? 'var(--accent)' : 'var(--danger)';
  $('rScore').innerHTML = FFA ? `${ffaPlace()}${['st', 'nd', 'rd'][ffaPlace() - 1] || 'th'} of ${chars.length} · <span class="ta">${P.kills}</span> kills` : `<span class="ta">${match.score[0]}</span> — <span class="tb">${match.score[1]}</span>`;
  $('rTable').innerHTML = boardHTML();
  $('again').disabled = NET.client; $('again').textContent = NET.client ? 'WAITING FOR HOST' : 'PLAY AGAIN';
  const rows = [['Kills', P.kills * XP.kill], ['Headshots', P.headshots * XP.headshot], ['Assists', P.assists * XP.assist], [win ? 'Match win' : 'Match loss', win ? XP.win : XP.loss],
    ['Match completion', XP.completion], ['First blood', match.firstKill === P ? XP.firstKill : 0], ['5-kill streak', P.best >= 5 ? XP.streak5 : 0], ['Flag captures', P.caps * XP.cap], ['Kills confirmed', P.tags * XP.tag], ['Kills denied', P.denies * XP.deny]].filter(r => r[1] > 0);
  const total = rows.reduce((s, r) => s + r[1], 0);
  $('rRows').innerHTML = rows.map((r, i) => `<div class="xprow" style="animation-delay:${i * 60}ms"><span>${r[0]}</span><span class="mono">+${r[1]}</span></div>`).join('');
  // count-up over 800 ms, then fill the level bar (and roll levels)
  const startLv = prof.level, startPct = prof.xp / xpToNext(prof.level); let xp = prof.xp + total, lv = prof.level;
  while (xp >= xpToNext(lv)) { xp -= xpToNext(lv); lv++; }
  Object.assign(prof, { level: lv, xp, matches: prof.matches + 1, wins: prof.wins + (win ? 1 : 0), kills: prof.kills + P.kills, deaths: prof.deaths + P.deaths }); saveP();
  const t0 = performance.now(), bar = $('rBar'); $('rUp').textContent = ''; $('rLv').textContent = `Level ${startLv}`;
  bar.style.transition = 'none'; bar.style.width = startPct * 100 + '%';
  (function tick() {
    const p = Math.min(1, (performance.now() - t0) / 800); $('rXp').textContent = Math.round(total * (1 - Math.pow(1 - p, 3)));
    if (p < 1) return requestAnimationFrame(tick);
    bar.style.transition = 'width 600ms cubic-bezier(.16,1,.3,1)';
    if (lv > startLv) { bar.style.width = '100%'; setTimeout(() => { bar.style.transition = 'none'; bar.style.width = '0'; $('rLv').textContent = `Level ${lv}`; const newGuns = PRIMARIES.filter(w => WEAPONS[w].unlock > startLv && WEAPONS[w].unlock <= lv).map(w => WEAPONS[w].name);
      $('rUp').innerHTML = '<span class="levelup">LEVEL UP' + (newGuns.length ? ' · UNLOCKED ' + newGuns.join(', ').toUpperCase() : '') + '</span>'; SND.levelUp();
      requestAnimationFrame(() => { bar.style.transition = 'width 600ms cubic-bezier(.16,1,.3,1)'; bar.style.width = (xp / xpToNext(lv) * 100) + '%'; }); }, 650); }
    else bar.style.width = (xp / xpToNext(lv) * 100) + '%';
  })();
  wireSounds();
}
$('again').onclick = () => { if (NET.client) return; SND.click(); $('deployBtn').onclick(); }; // (online, only the host starts the next match)
$('toMenu').onclick = () => { SND.click(); toDeploy(); };
export function wireSounds() { for (const b of document.querySelectorAll('.btn,.seg button')) if (!b.dataset.snd) { b.dataset.snd = 1; b.addEventListener('mouseenter', SND.hover); } }
