// Deploy, loading, death and results screens.
import { marksMap } from './hud.js';
import { silhouettes } from '../render/gunsmith.js';
import { SND, setMuffle, tone } from '../audio/sound.js';
import { STREAKS } from '../config/loadouts.js';
import { FFA, MODE, MODES, MODE_ID } from '../config/modes.js';
import { DIFF, LENGTHS, WEEKLY, XP, dailyFor, dayNum, weekNum, xpToNext } from '../config/tuning.js';
import { ACTIONS, keyOf, shownKey } from '../config/keys.js';
import { PRIMARIES, WEAPONS, gunLv } from '../config/weapons.js';
import { S, prof, saveP, saveS } from '../core/settings.js';
import { match, view } from '../core/state.js';
import { $, clamp, esc, pick } from '../core/util.js';
import { chars, player } from '../game/characters.js';
import { ONLY, W } from '../game/loadout.js';
import { hardcore, startMatch } from '../game/match.js';
import { DRILLS, drillBest } from '../game/targets.js';
import { dmgReport, ffaPlace, playerWon, tied } from '../game/modes.js';
import { lock } from '../input/input.js';
import { A, camera, renderer, scene } from '../render/scene.js';
import { pickShowcase, showcaseArt } from '../render/showcase.js';
import { showPodium } from '../render/podium.js';
import { LOBBY, NET, hostStart, setDeployFlow, setHostGone } from '../net/sync.js';
import { cycleGun, pickClass, renderClasses, renderPick } from './loadout-editor.js';
import { renderOnline } from './online.js';
import { MAP, MAPS, MAP_ID } from '../world/maps.js';

// =====================================================================
// SCREENS
// =====================================================================
function setScreen(id) { for (const s of ['deploy', 'loading', 'results']) $(s).classList.toggle('hidden', s !== id); $('hud').classList.toggle('hidden', id !== 'hud'); if (document.hidden) document.title = '● Vanguard'; } // a screen changed in a background tab (the host deployed everyone, a match ended): flag the tab
document.addEventListener('visibilitychange', () => { if (!document.hidden) document.title = 'Vanguard'; });
// menu panels (Play, Online, Controls & credits): one open at a time beside the action stack; Esc closes it
let panel = null;
const dStreak = () => prof.dStreakDay >= dayNum() - 1 ? prof.dStreak || 0 : 0; // (still alive until a whole day is missed)
const mmss = t => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`; // 151 s → 2:31
export function firstCard() { // your very first match: the main controls (your own keys), for 15 s, once per browser
  if (localStorage.getItem('vanguard-seen-controls')) return; localStorage.setItem('vanguard-seen-controls', '1');
  const k = id => `<b>${keyOf(id)}</b>`, el = $('firstCard');
  const items = [['fire', 'fire'], ['aim', 'aim'], ['sprint', 'sprint'], ['crouch', 'slide'], ['jump', 'jump'], ['reload', 'reload'], ['swap', 'swap gun'], ['frag', 'grenade'], ['ks1', 'killstreak'], ['board', 'scores']];
  el.innerHTML = `<div class="label" style="margin-bottom:4px;grid-column:1/-1">Controls</div><div style="grid-column:1/-1">${k('fwd')}${k('left')}${k('back')}${k('right')}move</div>${items.map(([id, t]) => `<div>${k(id)}${t}</div>`).join('')}<div><b>Esc</b>pause</div><div class="sm muted" style="grid-column:1/-1">All keys: Settings → Controls · <b>H</b>hide</div>`;
  el.hidden = false; el.classList.remove('out'); setTimeout(() => el.classList.add('out'), 14000); setTimeout(() => { el.hidden = true; }, 15000);
}
addEventListener('keydown', e => { if (e.code === 'KeyH' && !$('firstCard').hidden) $('firstCard').classList.add('out'); }); // close the controls card early (it fades; the 15 s timer then hides it)
export function readBackup(text) { // a backup file -> its { 'vanguard-…': string } saves, or null; the file comes from anywhere, so check it
  try { const b = JSON.parse(text), d = b?.data;
    if (b?.app !== 'vanguard' || !d || typeof d !== 'object' || Array.isArray(d)) return null;
    const e = Object.entries(d); if (!e.length || e.some(([k, v]) => !/^vanguard-[a-z-]{1,30}$/.test(k) || typeof v !== 'string' || v.length > 200000)) return null;
    const p = d['vanguard-profile'] && JSON.parse(d['vanguard-profile']); if (p && !(Number.isFinite(p.level) && p.level >= 1)) return null;
    if (d['vanguard-settings'] && typeof JSON.parse(d['vanguard-settings']) !== 'object' || d['vanguard-classes'] && !Array.isArray(JSON.parse(d['vanguard-classes']))) return null; // the game reads these at load
    return d;
  } catch { return null; }
}
let recTab = 0; // Records: Overview / Weapons / History
const RANKS = [[0, 'Bronze'], [900, 'Silver'], [1100, 'Gold'], [1300, 'Platinum'], [1500, 'Diamond']], rankOf = sr => RANKS.filter(([at]) => sr >= at).pop()[1]; // skill rating tiers (offline, against bots)
const wName = id => WEAPONS[id]?.full || STREAKS[id]?.name || { knife: 'Knife', frag: 'Frag grenade', bomb: 'Bomb', tknife: 'Throwing knife', molotov: 'Molotov', claymore: 'Claymore', semtex: 'Semtex', gas: 'Tear gas' }[id] || id; // what a kill was made with (gun, streak or other)
const ACH = [['First win', 'Win a match', p => p.wins, 1], ['Regular', 'Play 50 matches', p => p.matches, 50], ['Veteran', 'Win 25 matches', p => p.wins, 25], ['Unstoppable', 'Win 5 matches in a row', p => p.bestWinRun || 0, 5], ['Centurion', 'Get 100 kills', p => p.kills, 100], ['Thousand', 'Get 1,000 kills', p => p.kills, 1000],
  ['Sharpshooter', 'Get 50 headshot kills', p => p.trk?.heads || 0, 50], ['On a roll', 'Get a 10-kill streak', p => p.bestStreak || 0, 10], ['Quad', 'Get 4 kills in one multi-kill', p => p.bestMulti || 0, 4], ['Long arm', 'Get a 60 m kill', p => p.longest || 0, 60],
  ['Decorated', 'Earn 25 medals', p => Object.values(p.medals || {}).reduce((a, b) => a + b, 0), 25], ['Rising', 'Reach level 10', p => p.level, 10], ['Daily habit', 'Finish the daily challenge 5 days in a row', p => p.dStreak || 0, 5], ['Air support', 'Call 25 killstreaks', p => Object.values(p.ks || {}).reduce((a, b) => a + b, 0), 25],
  ['Gun Gamer', 'Win a Gun Game', p => p.modes?.gg?.[1] || 0, 1], ['Veteran slayer', 'Beat Veteran bots', p => p.diffs?.[3]?.[1] || 0, 1], ['Marathon', 'Play 200 matches', p => p.matches, 200], ['Medal collector', 'Earn 100 medals', p => Object.values(p.medals || {}).reduce((a, b) => a + b, 0), 100],
  ['Scavenger', 'Get 10 kills with guns you picked up', p => p.medals?.scvg || 0, 10], ['Last word', 'Get 10 kills with the last round in the magazine', p => p.medals?.lastr || 0, 10], ['Guardian', 'Earn 10 Savior medals (kill an enemy who just hit a teammate)', p => p.medals?.savior || 0, 10], ['Ambusher', 'Earn 10 Caught reloading medals (kill an enemy while they reload)', p => p.medals?.creload || 0, 10], ['Storm chaser', 'Earn 5 Thunderstruck medals (a kill at a lightning flash, in Rain)', p => p.medals?.thund || 0, 5], ['Fog hunter', 'Earn 10 Through the fog medals (a kill past 30 m, in Fog)', p => p.medals?.fogk || 0, 10], ['Owl eyes', 'Earn 10 Night owl medals (a kill with night vision on)', p => p.medals?.nowl || 0, 10], ['All weathers', 'Earn Thunderstruck (Rain), Through the fog (Fog) and Night owl (Night) at least once', p => ['thund', 'fogk', 'nowl'].filter(k => p.medals?.[k]).length, 3], ['Tourist', 'Play every map', p => Object.keys(p.maps || {}).filter(id => MAPS[id] && !MAPS[id].practice).length, Object.values(MAPS).filter(m => !m.practice).length], ['All-rounder', 'Win in 5 different modes', p => Object.values(p.modes || {}).filter(x => x[1] > 0).length, 5]]; // achievements: milestones from what Records already counts
const achDone = p => ACH.filter(([, , f, goal]) => f(p) >= goal).map(([n]) => n);
export function showPanel(id) {
  panel = id; for (const p of document.querySelectorAll('.m-panel')) p.hidden = p.id !== id;
  for (const b of document.querySelectorAll('#deploy [data-go]')) b.setAttribute('aria-current', b.dataset.go === id);
  if (id === 'pNew') { localStorage.setItem('vanguard-news', NEWS); $('newLink').textContent = 'What\'s new'; }
  if (id === 'pInfo') $('ctrlKeys').innerHTML = '<b>Mouse</b> look · ' + ACTIONS.map(a => `<b>${shownKey(a)}</b> ${a.label}`).join(' · ') + ' · <b>Esc</b> pause · <b>F2</b> screenshot<br><span class="sm">Your keys: change any of them in Settings → Controls</span>'; // the player's own bindings
  if (id === 'pRec') { // records: your profile, personal bests, the drill and the duel (all kept in this browser)
    const pct = (a, b) => b ? Math.round(a / b * 100) + '%' : '-';
    const ch = dailyFor(dayNum()), dl = prof.daily?.day === dayNum() ? prof.daily : { n: 0 };
    const wkR = prof.weekly?.wk === weekNum() ? prof.weekly : { n: 0 }, over = [[`Today's challenge · +${XP.daily} XP`, `${ch.text} · ${dl.done ? 'done' : `${dl.n} / ${ch.goal}`}`], [`This week · +${XP.weekly.toLocaleString('en')} XP`, `${WEEKLY} kills · ${wkR.done ? 'done' : `${wkR.n} / ${WEEKLY}`}`], ['Level', `${prof.level} · ${prof.xp} / ${xpToNext(prof.level)} XP`], ['Matches played', prof.matches], ['Today', prof.today?.d === dayNum() ? `${prof.today.m} match${prof.today.m > 1 ? 'es' : ''} · ${prof.today.w} won · ${prof.today.k} kills` : 'no matches yet'], ['Time played', prof.secs ? (h => `${h ? h + ' h ' : ''}${Math.floor(prof.secs % 3600 / 60)} min`)(Math.floor(prof.secs / 3600)) : '-'], ['Wins', `${prof.wins} · ${pct(prof.wins, prof.matches)}`],
      ['Skill rating', prof.sr != null ? `${prof.sr.toLocaleString('en')} · ${rankOf(prof.sr)} · best ${(prof.bestSr || prof.sr).toLocaleString('en')}` : 'play an offline match'], ['Achievements', `${new Set([...(prof.ach || []), ...achDone(prof)]).size} of ${ACH.length}`], ['Kills · deaths', `${prof.kills} · ${prof.deaths}`], ['Best win streak', `${prof.bestWinRun || 0}${prof.winRun >= 2 ? ` · ${prof.winRun} in a row now` : ''}`], ['Killstreaks called', (ks => ks.length ? ks.map(([id, n]) => `${n} ${STREAKS[id]?.name || id}`).join(' · ') : '-')(Object.entries(prof.ks || {}).sort((a, b) => b[1] - a[1]))], ['K/D', prof.deaths ? (prof.kills / prof.deaths).toFixed(2) : prof.kills], ['Per match', prof.matches ? `${(prof.kills / prof.matches).toFixed(1)} kills · ${(prof.deaths / prof.matches).toFixed(1)} deaths` : '-'], ['Most kills in a match', prof.bestKills ?? '-'], ['Longest kill streak', prof.bestStreak ?? '-'], ['Longest kill', prof.longest ? `${prof.longest} m` : '-'], ['Best multi-kill', prof.bestMulti >= 2 ? `${prof.bestMulti} kills` : '-'], ['Headshots in a row', prof.bestHsRow >= 2 ? `${prof.bestHsRow} kills` : '-'], ['Longest life', prof.bestLife ? mmss(prof.bestLife) : '-'], ['Medals', prof.medals ? `${prof.medals.longshots} longshot · ${prof.medals.clutches} clutch · ${prof.medals.revenge} revenge · ${prof.medals.first} first blood${[['buzz', 'buzzkill'], ['noscope', 'no-scope'], ['pblank', 'point blank'], ['comeback', 'comeback'], ['avenger', 'avenger'], ['savior', 'savior'], ['creload', 'caught reloading'], ['hipk', 'from the hip'], ['csnipe', 'counter-snipe'], ['slidek', 'slide kill'], ['afterlife', 'afterlife'], ['close', 'close call'], ['blind', 'blindside'], ['air', 'airborne'], ['hhunt', 'headhunter'], ['wbang', 'wallbang'], ['bull', 'bullseye'], ['arson', 'arsonist'], ['sticky', 'sticky'], ['qscope', 'quickscope'], ['colla', 'collateral'], ['lastr', 'last round'], ['scvg', 'scavenged'], ['thund', 'thunderstruck'], ['fogk', 'through the fog'], ['nowl', 'night owl']].map(([k, n]) => prof.medals[k] ? ` · ${prof.medals[k]} ${n}` : '').join('')}` : '-'], ['Wins in a row', prof.bestWinRun ? `${prof.winRun || 0} now · best ${prof.bestWinRun}` : '-'], ['Headshot kills', prof.trk?.kills ? pct(prof.trk.heads, prof.trk.kills) : '-'], ['Damage dealt', prof.dmg ? `${prof.dmg.toLocaleString('en')} · ${Math.round(prof.dmg / (prof.dmgM || 1)).toLocaleString('en')} per match` : '-'], ['Most damage in a match', prof.bestDmg ? prof.bestDmg.toLocaleString('en') : '-'], ['Accuracy', prof.trk?.shots ? `${pct(prof.trk.hits, prof.trk.shots)} of ${prof.trk.shots} shots` : '-'],
      ['1v1 Duel', prof.duels ? `${prof.duelWins || 0} won of ${prof.duels}` : 'not played yet'], ['Hardcore', prof.hcs ? `${prof.hcWins || 0} won of ${prof.hcs}` : 'not played yet'], ['Survival', prof.bestWave != null ? `best: ${prof.bestWave} waves cleared` : 'not played yet'], ...DRILLS.map(x => [`Drill · ${x.name}`, (d => d.hits ? `${d.hits} targets · ${d.ms} ms each` : 'not run yet')(drillBest(x))])]
      .map(([k, v]) => `<tr><th>${k}</th><td class="mono">${v}</td></tr>`).join('');
    const rc = prof.recent || [], rk = rc.reduce((a, x) => a + x.k, 0), rd = rc.reduce((a, x) => a + x.d, 0); // the summary over the listed matches
    const hist = (rc.length ? `<tr><th>Last ${rc.length} · <b>${rc.filter(x => x.w).length} won</b></th><td class="mono">${rk} / ${rd} · K/D ${rd ? (rk / rd).toFixed(2) : rk} ${(mx => `<svg width="${rc.length * 6}" height="14" role="img" aria-label="kills per match, oldest first" style="vertical-align:middle">${[...rc].reverse().map((x, i) => `<rect x="${i * 6}" y="${14 - Math.max(1, x.k / mx * 14)}" width="4" height="${Math.max(1, x.k / mx * 14)}" fill="${x.w ? 'var(--m-red)' : 'var(--text-tertiary)'}"/>`).join('')}</svg>`)(Math.max(1, ...rc.map(x => x.k)))}</td></tr>` + prof.recent.map(x => `<tr><th><b style="color:${x.w ? 'var(--m-red)' : 'inherit'}">${esc(x.r)}</b>${x.k > 0 && x.k === Math.max(...rc.map(r => r.k)) && x === rc.find(r => r.k === x.k) ? ' <span title="Most kills of these" style="color:var(--m-red)">★</span>' : ''} · ${esc(x.m)} · ${esc(x.map)}<span class="muted">${esc(x.wx || '')} · ${new Date(x.at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}${x.t ? ' · ' + mmss(x.t) : ''}</span></th><td class="mono">${x.s ? x.s + ' · ' : ''}${x.k} / ${x.d}${x.sr != null ? ` · ${x.sr >= 0 ? '+' : ''}${x.sr} SR` : ''}</td></tr>`).join('') : '<tr><th colspan="2">Listed from your next match</th></tr>');
    const gk = Object.entries(prof.gunK || {}).sort((a, b) => b[1] - a[1]); // kills by gun, counted since this panel existed
    const gs = prof.gunS || {}, ids = [...new Set([...gk.map(([id]) => id), ...Object.keys(gs)])]; // kills by weapon, plus hit % for guns you've fired
    const weap = ids.length ? ids.map(id => `<tr><th>${esc(wName(id))}${gk[0]?.[0] === id && gk[0][1] > 0 ? ' <span title="Most kills" style="color:var(--m-red)">★</span>' : ''}</th><td class="mono">${WEAPONS[id] ? `Lv ${gunLv(prof.gunK?.[id] || 0)} · ` : ''}${prof.gunK?.[id] || 0} kills${prof.gunHK?.[id] ? ` · ${pct(prof.gunH[id] || 0, prof.gunHK[id])} headshots` : ''}${gs[id]?.[0] ? ` · ${pct(gs[id][1], gs[id][0])} of ${gs[id][0]} shots` : ''}</td></tr>`).join('') : '<tr><th colspan="2">Counted from your next match</th></tr>';
    const maps = Object.entries(prof.maps || {}).filter(([id]) => MAPS[id]).sort((a, b) => b[1][0] - a[1][0]).map(([id, [n, w]]) => `<tr><th>${esc(MAPS[id].name)}</th><td class="mono">${w} won of ${n} · ${pct(w, n)}</td></tr>`).join('') || '<tr><th>No matches yet</th><td></td></tr>'; // played and won on each map, most played first
    const got = new Set([...(prof.ach || []), ...achDone(prof)]), ach = ACH.map(([n, d, f, goal]) => `<tr><th>${got.has(n) ? '<span style="color:var(--m-red)">✓</span> ' : ''}<b>${n}</b> <span class="sm">${d}</span></th><td class="mono">${got.has(n) ? 'done' : `${Math.min(f(prof), goal).toLocaleString('en')} / ${goal.toLocaleString('en')}`}</td></tr>`).join('');
    $('recTabs').innerHTML = ['Overview', 'Weapons', 'Maps & modes', 'History', 'Achievements'].map((t, i) => `<button role="tab" aria-selected="${i === recTab}" aria-pressed="${i === recTab}" data-i="${i}">${t}</button>`).join('');
    for (const b of $('recTabs').children) b.onclick = () => { recTab = +b.dataset.i; SND.click(); showPanel('pRec'); };
    const modes = Object.entries(prof.modes || {}).filter(([id]) => MODES[id]).sort((a, b) => b[1][0] - a[1][0]).map(([id, [n, w]]) => `<tr><th>${esc(MODES[id].name)}</th><td class="mono">${w} won of ${n} · ${pct(w, n)}</td></tr>`).join(''); // counted since this table existed
    $('recs').innerHTML = [over, weap, maps + (modes && `<tr><th colspan="2" class="label" style="padding-top:14px">By mode</th></tr>${modes}`) + (prof.diffs ? `<tr><th colspan="2" class="label" style="padding-top:14px">By bot difficulty (offline)</th></tr>${DIFF.map((d, i) => prof.diffs[i] && `<tr><th>${d.name}</th><td class="mono">${prof.diffs[i][1]} won of ${prof.diffs[i][0]} · ${pct(prof.diffs[i][1], prof.diffs[i][0])}</td></tr>`).filter(Boolean).join('')}` : ''), hist, ach][recTab];
  }
  $('recSave').onclick = () => { // backup: every vanguard-* save in this browser (profile, classes, settings, drill bests, online name) as one file
    const data = Object.fromEntries(Object.keys(localStorage).filter(k => k.startsWith('vanguard-')).map(k => [k, localStorage.getItem(k)]));
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify({ app: 'vanguard', v: 1, data })], { type: 'application/json' }));
    a.download = `vanguard-backup-${new Date().toISOString().slice(0, 10)}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); SND.click(); $('recMsg').textContent = 'Backup downloaded.';
  };
  $('recPick').onclick = () => $('recLoad').click();
  $('recLoad').onchange = async e => { const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    const data = readBackup(await f.text().catch(() => ''));
    if (!data) return void ($('recMsg').textContent = 'That file isn\'t a Vanguard backup.');
    if (!confirm('Load this backup? It replaces your level, records, classes and settings in this browser.')) return;
    for (const k of Object.keys(localStorage)) if (k.startsWith('vanguard-')) localStorage.removeItem(k);
    for (const [k, v] of Object.entries(data)) localStorage.setItem(k, v); location.reload();
  };
  $('recReset').onclick = () => { // stats only: level, XP and unlocks stay
    if (!confirm('Reset your records? Matches, wins, kills, deaths, bests, the duel record and the drill best go back to zero. Your level and unlocks stay. This can\'t be undone.')) return;
    Object.assign(prof, { matches: 0, wins: 0, kills: 0, deaths: 0 }); for (const k of ['bestKills', 'bestStreak', 'duels', 'duelWins', 'gunK', 'gunH', 'gunHK', 'gunS', 'trk', 'recent', 'winRun', 'bestWinRun', 'hcs', 'hcWins', 'maps', 'modes', 'dStreak', 'dStreakDay', 'longest', 'bestMulti', 'bestHsRow', 'today', 'bestLife', 'secs', 'medals', 'dmg', 'dmgM', 'bestDmg', 'ach', 'ks', 'diffs', 'sr', 'bestSr', 'bestWave']) delete prof[k]; saveP();
    for (const d of DRILLS) localStorage.removeItem(d.key); SND.click(); toDeploy(); showPanel('pRec');
  };
  if (id) ($(id).querySelector('[aria-pressed="true"]') || $(id).querySelector('button:not(:disabled), input'))?.focus(); // your current choice first (a selector list would take the first button on the page)
}
const NEWS = '260'; if (localStorage.getItem('vanguard-news') !== NEWS) $('newLink').innerHTML = 'What\'s new<span class="dot" aria-label="(unread)"></span>'; // bump NEWS when the What's new list changes
for (const b of document.querySelectorAll('#deploy [data-go]')) b.onclick = () => { SND.click(); showPanel(panel === b.dataset.go ? null : b.dataset.go); };
addEventListener('keydown', e => { // (capture: runs before the loadout / settings handlers, so one Esc closes only the top layer)
  if (e.code !== 'Escape' || match.state !== 'deploy' || !panel || !$('loadout').classList.contains('hidden') || !$('settings').classList.contains('hidden')) return;
  const back = document.querySelector(`#deploy [data-go="${panel}"]`); SND.back(); showPanel(null); back?.focus();
}, true);
export function toDeploy() {
  match.state = 'deploy'; LOBBY.started = false; setMuffle(0); document.exitPointerLock?.(); setScreen('deploy'); // setMuffle: left at low health, the menus' sounds come back clear; (LOBBY.started off: online, friends can join between matches)
  for (const c of chars) if (c.mesh) c.mesh.visible = false;
  $('pLv').textContent = prof.level; $('pXp').style.width = (prof.xp / xpToNext(prof.level) * 100) + '%';
  const kd = prof.deaths ? (prof.kills / prof.deaths).toFixed(2) : prof.kills.toFixed(2);
  $('stats').innerHTML = [['Level', prof.level], ['Matches', prof.matches], ['Wins', prof.wins], ['K/D', kd], ...(prof.sr != null ? [['Rank', rankOf(prof.sr)]] : [])].map(([k, v]) => `<div><b>${v}</b><span>${k}</span></div>`).join('');
  { const ch = dailyFor(dayNum()), dl = prof.daily?.day === dayNum() ? prof.daily : { n: 0 }; $('pDaily').innerHTML = `Today: <b>${ch.text}</b> · ${dl.done ? `done ✓ · next in ${(m => m >= 60 ? Math.floor(m / 60) + ' h' : m + ' min')(Math.ceil((new Date().setHours(24, 0, 0, 0) - Date.now()) / 6e4))}` : `${dl.n} / ${ch.goal} · +${XP.daily} XP`}${dStreak() >= 2 ? ` · <b>${dStreak()}-day streak</b>` : ''}`;
    const wk = prof.weekly?.wk === weekNum() ? prof.weekly : { n: 0 }, nx = S.allGuns ? null : PRIMARIES.filter(w => (WEAPONS[w].unlock || 1) > prof.level).sort((a, b) => WEAPONS[a].unlock - WEAPONS[b].unlock)[0]; // weekly challenge, and the next gun you unlock
    const gotA = new Set([...(prof.ach || []), ...achDone(prof)]), nxA = ACH.filter(([n]) => !gotA.has(n)).sort((a, b) => b[2](prof) / b[3] - a[2](prof) / a[3])[0], achLine = nxA && nxA[2](prof) > 0 ? `<br>Closest achievement: <b>${nxA[0]}</b> · ${Math.min(nxA[2](prof), nxA[3]).toLocaleString('en')} / ${nxA[3].toLocaleString('en')}` : ''; // the one you're nearest to finishing
    $('pDaily').innerHTML += `<br>This week: <b>${WEEKLY} kills</b> · ${wk.done ? 'done ✓' : `${wk.n} / ${WEEKLY} · +${XP.weekly.toLocaleString('en')} XP`}${nx ? `<br>Next unlock: <b>${WEAPONS[nx].name}</b> at level ${WEAPONS[nx].unlock}` : ''}${achLine}`; } // the daily challenge, under your record
  { const x = prof.recent?.[0]; $('pLast').hidden = !x; if (x) $('pLast').innerHTML = `Last match: <b>${esc(x.r)}</b> · ${esc(x.m)} · ${esc(x.map)}${x.s ? ' · ' + x.s : ''} · ${x.k} kill${x.k === 1 ? '' : 's'}`; } // under the daily challenge
  renderClasses();
  $('diff').innerHTML = MODE.practice ? '<span class="sm">none on the range</span>' : [...DIFF, { name: 'Adaptive' }].map((d, i) => `<button aria-pressed="${i === S.diff}" data-i="${i}"${i === 4 ? ' title="Starts at Medium, gets harder as you win fights and easier as you lose them"' : ''}>${d.name}</button>`).join('');
  for (const b of $('diff').children) b.onclick = () => { S.diff = +b.dataset.i; saveS(); SND.click(); toDeploy(); $('diff').children[S.diff]?.focus(); };
  const sz = S.size === 3 ? 3 : 6; $('sizeRow').hidden = MODE.practice || MODE.duel; $('size').innerHTML = [3, 6].map(n => `<button aria-pressed="${n === sz}" data-n="${n}">${FFA ? `${n * 2} players` : `${n}v${n}`}</button>`).join(''); // the bots are made at load: a change reloads, like map and mode
  for (const b of $('size').children) b.onclick = () => { if (+b.dataset.n === sz) return; S.size = +b.dataset.n; saveS(); SND.click(); sessionStorage.vgPanel = 'pPlay'; location.reload(); };
  $('lenRow').hidden = MODE.practice || MODE_ID === 'sd'; $('len').innerHTML = LENGTHS.map((m, i) => `<button aria-pressed="${i === (S.len ?? 1)}" data-i="${i}">${m} min</button>`).join(''); // (S&D runs on round clocks)
  for (const b of $('len').children) b.onclick = () => { S.len = +b.dataset.i; saveS(); SND.click(); toDeploy(); $('len').children[S.len]?.focus(); };
  $('hcRow').hidden = MODE.practice; $('hc').innerHTML = ['Off', 'On'].map((t, i) => `<button aria-pressed="${!!S.hc === !!i}" data-i="${i}">${t}</button>`).join(''); // hardcore: triple damage, bare HUD
  for (const b of $('hc').children) b.onclick = () => { S.hc = !!+b.dataset.i; saveS(); SND.click(); toDeploy(); $('hc').children[+S.hc]?.focus(); };
  $('onlyRow').hidden = MODE.practice || MODE.gg || MODE.oitc || MODE.sharp; $('only').innerHTML = [['', 'Your class'], ...Object.entries(ONLY)].map(([id, t]) => `<button aria-pressed="${(S.only || '') === id || (!ONLY[S.only] && !id)}" data-id="${id}">${t}</button>`).join('');
  for (const b of $('only').children) b.onclick = () => { S.only = b.dataset.id; saveS(); SND.click(); toDeploy(); [...$('only').children].find(x => x.dataset.id === S.only)?.focus(); };
  $('hsRow').hidden = MODE.practice; $('hsOnly').innerHTML = ['Off', 'On'].map((t, i) => `<button aria-pressed="${!!S.hsOnly === !!i}" data-i="${i}">${t}</button>`).join(''); // gun shots count only on the head (bots too)
  for (const b of $('hsOnly').children) b.onclick = () => { S.hsOnly = !!+b.dataset.i; saveS(); SND.click(); toDeploy(); $('hsOnly').children[+S.hsOnly]?.focus(); };
  $('lgRow').hidden = MODE.practice; $('lowGrav').innerHTML = ['Off', 'On'].map((t, i) => `<button aria-pressed="${!!S.lowGrav === !!i}" data-i="${i}">${t}</button>`).join('');
  for (const b of $('lowGrav').children) b.onclick = () => { S.lowGrav = !!+b.dataset.i; saveS(); SND.click(); toDeploy(); $('lowGrav').children[+S.lowGrav]?.focus(); };
  $('bhRow').hidden = MODE.practice; $('bigHead').innerHTML = ['Off', 'On'].map((t, i) => `<button aria-pressed="${!!S.bigHead === !!i}" data-i="${i}">${t}</button>`).join('');
  for (const b of $('bigHead').children) b.onclick = () => { S.bigHead = !!+b.dataset.i; saveS(); SND.click(); toDeploy(); $('bigHead').children[+S.bigHead]?.focus(); };
  $('pbRow').hidden = MODE.practice; $('paint').innerHTML = ['Off', 'On'].map((t, i) => `<button aria-pressed="${!!S.paint === !!i}" data-i="${i}">${t}</button>`).join('');
  for (const b of $('paint').children) b.onclick = () => { S.paint = !!+b.dataset.i; saveS(); SND.click(); toDeploy(); $('paint').children[+S.paint]?.focus(); };
  $('tbRow').hidden = MODE.practice; $('turbo').innerHTML = ['Off', 'On'].map((t, i) => `<button aria-pressed="${!!S.turbo === !!i}" data-i="${i}">${t}</button>`).join('');
  for (const b of $('turbo').children) b.onclick = () => { S.turbo = !!+b.dataset.i; saveS(); SND.click(); toDeploy(); $('turbo').children[+S.turbo]?.focus(); };
  $('wRow').hidden = MODE.practice || MODE.surv || MODE.duel; $('watch').innerHTML = ['Play', 'Watch'].map((t, i) => `<button aria-pressed="${!!S.watch === !!i}" data-i="${i}">${t}</button>`).join('');
  for (const b of $('watch').children) b.onclick = () => { S.watch = !!+b.dataset.i; saveS(); SND.click(); toDeploy(); $('watch').children[+S.watch]?.focus(); };
  $('iaRow').hidden = MODE.practice || MODE.oitc; $('infAmmo').innerHTML = ['Off', 'On'].map((t, i) => `<button aria-pressed="${!!S.infAmmo === !!i}" data-i="${i}">${t}</button>`).join('');
  for (const b of $('infAmmo').children) b.onclick = () => { S.infAmmo = !!+b.dataset.i; saveS(); SND.click(); toDeploy(); $('infAmmo').children[+S.infAmmo]?.focus(); };
  $('duelRow').hidden = !MODE.duel; // 1v1 Duel: kills to win, and the bot's gun
  $('duelTo').innerHTML = [5, 10, 20].map(n => `<button aria-pressed="${n === S.duelTo}" data-n="${n}">${n} kills</button>`).join('');
  $('duelGun').innerHTML = [['random', 'Random'], ['same', 'Same as yours'], ...PRIMARIES.map(w => [w, WEAPONS[w].full])].map(([v, t]) => `<option value="${v}"${v === S.duelGun ? ' selected' : ''}>${esc(t)}</option>`).join('');
  for (const b of $('duelTo').children) b.onclick = () => { S.duelTo = +b.dataset.n; saveS(); SND.click(); toDeploy(); $('duelTo').querySelector('[aria-pressed="true"]')?.focus(); };
  $('duelGun').onchange = e => { S.duelGun = e.target.value; saveS(); SND.click(); }; // any gun, locked or not: it's the bot's
  $('mapSel').innerHTML = Object.entries(MAPS).filter(([id, m]) => !m.practice || id === MAP_ID).map(([id, m]) => `<button class="tile" aria-pressed="${id === MAP_ID}" data-id="${id}" title="${m.desc}">
    <span class="shot">${m.practice ? '' : `<img src="${A[`ui/maps/${id}.jpg`]}" alt="" loading="lazy">`}</span><span class="name">${m.name}</span></button>`).join('');
  for (const b of $('mapSel').children) b.onclick = () => { if (b.dataset.id === MAP_ID) return; if (NET.on) { LOBBY.msg = 'Leave the room to change map or mode.'; LOBBY.err = true; return renderOnline(); } S.map = b.dataset.id; saveS(); SND.click(); sessionStorage.vgPanel = 'pPlay'; location.reload(); }; // maps are built at load, so switching reloads
  $('surprise').hidden = NET.on; $('surprise').onclick = () => { S.mode = pick(Object.keys(MODES).filter(id => id !== MODE_ID)); S.map = pick(Object.keys(MAPS).filter(id => !MAPS[id].practice && id !== MAP_ID)); saveS(); SND.click(); sessionStorage.vgPanel = 'pPlay'; location.reload(); }; // a different mode and map (online, the host picks in the room)
  $('modeSel').innerHTML = Object.entries(MODES).map(([id, m]) => `<button class="tile" aria-pressed="${id === MODE_ID}" data-id="${id}"><b>${m.name}</b><span>${m.desc.replace('6v6', `${sz}v${sz}`).replace('12 players', `${sz * 2} players`).replace(`first to ${m.base ?? m.limit}`, `first to ${sz === 3 && ['tdm', 'kc'].includes(id) ? Math.round((m.base ?? m.limit) / 2) : m.base ?? m.limit}`)}${m.surv && prof.bestWave ? ` · your best: ${prof.bestWave}` : ''}</span></button>`).join('');
  for (const b of $('modeSel').children) b.onclick = () => { if (b.dataset.id === MODE_ID) return; if (NET.on) { LOBBY.msg = 'Leave the room to change map or mode.'; LOBBY.err = true; return renderOnline(); } S.mode = b.dataset.id; saveS(); SND.click(); sessionStorage.vgPanel = 'pPlay'; location.reload(); };
  $('goSum').textContent = `${MODE.name} · ${MAP.name}${MODE.practice ? '' : ` · ${(DIFF[S.diff] || { name: 'Adaptive' }).name} bots${S.hc ? ' · Hardcore' : ''}${S.hsOnly ? ' · Headshots only' : ''}${S.lowGrav ? ' · Low gravity' : ''}${S.bigHead ? ' · Big heads' : ''}${S.paint ? ' · Paintball' : ''}${S.turbo ? ' · Turbo' : ''}${S.infAmmo && !MODE.oitc ? ' · Infinite ammo' : ''}${S.watch && !MODE.surv && !MODE.duel ? ' · Watching' : ''}${ONLY[S.only] && !MODE.gg && !MODE.oitc ? ` · ${ONLY[S.only]} only` : ''}`}${wx()}`;
  renderOnline(); wireSounds();
  if (sessionStorage.vgPanel) { showPanel(sessionStorage.vgPanel); delete sessionStorage.vgPanel; }
  if (sessionStorage.vgDeploy) { delete sessionStorage.vgDeploy; $('deployBtn').onclick(); } // (picked a next map on the results card: straight to the weapon pick) // (back where you were after a map / mode reload)
}
const wx = () => MAP.indoor ? '' : [S.dusk && 'Dusk', S.night && 'Night', S.rain && 'Rain', S.snow && 'Snow', S.fog && 'Fog'].filter(Boolean).map(w => ' · ' + w).join(''); // the weather, on outdoor maps (Play summary, match history)
const WX0 = wx(); // the weather this page's world was built with (maps are built at load)
const TIPS = () => [`Hold ${keyOf('board')} for the scoreboard`, `${keyOf('sprint')} to sprint — you cannot fire while sprinting · ${keyOf('walk')} to walk quietly`, 'Crouch while sprinting to slide', 'Recoil follows a pattern: learn it and pull against it', `${keyOf('aim')} to aim down sights for tighter spread`, 'Health regenerates after 5 seconds out of combat', 'Stand over a fallen enemy\'s gun and press E to take it', `${keyOf('spray')} sprays your tag on the wall in front of you`, `At Night, ${keyOf('nvg')} puts on night-vision goggles`, 'In Fog the bots can\'t see you past about 40 m either', 'Kill with the last round in your magazine for the Last round medal', 'In Rain the bots hear your footsteps from closer, and lightning shows anyone out in the open on the minimap', 'A kill at a lightning flash earns the Thunderstruck medal', 'A dropped gun blinks in its last 4 seconds: grab it now', 'The Resupply perk also gives back a lethal grenade', 'High Alert beeps when an enemy you aren\'t facing gets you in their sights', 'At Night the bots spot you from about 45 m, but from 75 m with your flashlight on · night vision turns it off · their own flashlights give them away', 'Kills in Fog past 30 m, and kills with night vision on, earn their own medals: get all three weather medals for All weathers', 'Online, everyone sees your spray tag', '10 Through the fog medals earn Fog hunter, 10 Night owl medals earn Owl eyes', 'Waiting in another tab? A ● in the tab title means the game moved on: the host deployed or a match ended', 'Scoped in with a sniper or marksman rifle, the mouse wheel zooms to 2× (aim slows down to match)', 'A white glint on an enemy is a scope aimed at you: a sniper has you', `Quick chat: ${keyOf('chat')} then 1, Need help, calls a teammate bot over; ${keyOf('chat')} then 2, Enemy here, pings where you look`, 'A green ✚ ping is a teammate calling for help', 'Kill an enemy who just hit a teammate for the Savior medal · 10 earn Guardian', 'Show footsteps (Settings) also marks enemy gunfire within 50 m in red', 'Online, the host can click a player\'s team tag in the lobby to move them to the other team'];
$('deployBtn').onclick = () => { if (NET.client) return; if (!NET.on && wx() !== WX0) { sessionStorage.vgDeploy = '1'; return location.reload(); } // weather changed in Settings: rebuild the world first
  if (NET.host && hostStart()) return; deploy(); }; // online: the host's Deploy starts everyone (net/sync.js)
function deploy() { // the deploy screen: map, the mode's rules, a tip, and the weapon pick (your class's gun in your hands) while the world's shaders compile
  SND.confirm(); showPanel(null); setScreen('loading'); match.state = 'loading';
  showcaseArt(MAP.practice ? null : A[`ui/maps/${MAP_ID}.jpg`]); $('ldRules').textContent = MODE.rules;
  $('tip').textContent = pick(TIPS()); const bar = $('loadBar'); bar.style.transition = 'none'; bar.style.width = '0';
  requestAnimationFrame(() => { bar.style.transition = 'width 3s cubic-bezier(.2,.7,.2,1)'; bar.style.width = '100%'; });
  renderPick(); pickShowcase(); wireSounds();
  const go = $('pickGo'), warm = renderer.compileAsync(scene, camera).catch(() => {}), wait = ms => new Promise(r => setTimeout(r, ms));
  go.disabled = true; go.textContent = NET.on ? 'Match starting' : 'Loading';
  $('pickKeys').textContent = NET.on ? '1 – 3 class · Q / E gun' : '1 – 3 class · Q / E gun · Enter deploy · Esc back';
  const start = () => { if (match.state !== 'loading') return; lock(); setScreen('hud'); startMatch(); }; // (offline the Deploy press is the gesture the pointer lock needs)
  if (NET.on) Promise.all([warm, wait(3000)]).then(start); // online: everyone starts together, as before (the pick is open for those 3 s)
  else Promise.all([warm, wait(600)]).then(() => { if (match.state !== 'loading') return; go.disabled = false; go.textContent = 'Deploy'; });
  go.onclick = () => { if (go.disabled) return; start(); };
}
addEventListener('keydown', e => { // the pick: 1–3 a class, Enter deploys, Esc back to the menu (offline)
  if (match.state !== 'loading' || e.repeat) return;
  const n = +(e.code.match(/^(?:Digit|Numpad)(\d)$/)?.[1] || 0); if (n) return pickClass(n - 1);
  if (e.code === 'KeyQ' || e.code === 'KeyE') return cycleGun(e.code === 'KeyE' ? 1 : -1);
  if (e.code === 'Enter' || e.code === 'NumpadEnter') { e.preventDefault(); $('pickGo').onclick(); }
  else if (e.code === 'Escape' && !NET.on) { SND.back(); toDeploy(); }
});
setDeployFlow(deploy);
setHostGone(() => { if (match.state !== 'deploy') toDeploy(); }); // the host left: back to the sheet (the panel says why)
function renderMute() { // pause menu: the other people in an online match, each a mute toggle for their quick chat and pings
  const people = chars.filter(c => !c.isPlayer && !c.bot); $('pMuteBox').hidden = !people.length;
  $('pMute').innerHTML = people.map(c => `<button aria-pressed="${view.muted.has(c.name)}" data-n="${esc(c.name)}">${esc(c.name)}${view.muted.has(c.name) ? ' · muted' : ''}</button>`).join('');
  for (const b of $('pMute').children) b.onclick = () => { const n = b.dataset.n; view.muted.has(n) ? view.muted.delete(n) : view.muted.add(n); SND.click(); renderMute(); };
}
document.addEventListener('pointerlockchange', () => queueMicrotask(() => { if ($('pause').classList.contains('hidden')) return; renderMute(); $('restart').hidden = NET.on; // the match so far, under PAUSED
  const t = match.timeLeft, P = player, clock = Number.isFinite(t) ? ` · ${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')} left` : '';
  $('pMatch').textContent = `${MODE.name} · ${MAP.name}${WX0}` + (MODE.practice ? '' : FFA ? ` · ${P.kills} kills · ${ffaPlace()}${['st', 'nd', 'rd'][ffaPlace() - 1] || 'th'} of ${chars.length}` : ` · ${match.score[P.team]} – ${match.score[1 - P.team]} · you ${P.kills} K / ${P.deaths} D`) + (MODE.practice ? '' : clock + (match.overtime ? ' · overtime' : '')) + (P.streak >= 2 ? ` · streak ${P.streak}` : '') + (NET.client && NET.ping != null ? ` · ping ${NET.ping} ms` : ''); })); // (online: a friend's ms to the host) // (after input.js opened the pause menu)
export function showDeath(k, head, src) {
  $('death').classList.remove('hidden'); $('killer').innerHTML = `<span class="tb">${esc(k.name)}</span>${k.bot ? '<span class="bot">BOT</span>' : ''}${!NET.client && k !== player && k.alive ? `<span class="sm"> · ${Math.ceil(k.hp)} HP left</span>` : ''}${match.byK?.[k.name] >= 2 ? `<span class="sm"> · killed you ${match.byK[k.name]} times</span>` : ''}${player.lifeAt != null ? `<span class="sm"> · you lived ${mmss(match.time - player.lifeAt)}</span>` : ''}`; // (a friend's game doesn't hold others' exact health)
  const gun = !src && (k.G || WEAPONS.ar), pic = gun && silhouettes[gun.id]; // the killer's gun, drawn as in the kill feed
  $('killerWep').innerHTML = (pic ? `<img class="wi" src="${pic}" alt=""> ` : '') + esc((src === 'knife' ? 'Combat knife' : src === 'frag' ? 'Frag grenade' : src === 'tknife' ? 'Throwing knife' : src === 'molotov' ? 'Molotov' : src === 'gas' ? 'Tear gas' : src === 'claymore' ? 'Claymore' : src === 'semtex' ? 'Semtex' : src === 'bomb' ? 'Bomb' : src ? STREAKS[src].name : gun.full) + (head ? ' · headshot' : '') + (!src && k !== player ? ` · ${Math.round(k.pos.distanceTo(player.pos))} m` : '')); // how far the shot came from (the killer's health is on the line above) W.firing = W.adsHeld = false;
  $('dmgRep').innerHTML = dmgReport(); // as in CS: who you hurt this life, and who hurt you
  tone(200, .8, { to: 40, type: 'sawtooth', vol: .15 });
  view.deathCam = { from: player.pos.clone().setY(player.pos.y + 1.6), killer: k, t: match.time };
  if (MODE_ID === 'sd') { $('death').querySelector('svg').style.display = 'none'; $('death').lastElementChild.textContent = 'Out for this round · watching your squad'; } // no respawns
}

export function boardHTML(end = false) { // end: the results card, which also tags the match MVP
  const pts = c => c.kills * 100 + c.assists * 50, mvp = end && [...chars].sort((a, b) => pts(b) - pts(a) || a.deaths - b.deaths)[0], top = mvp && pts(mvp) > 0 ? mvp : null; // MVP: the best Score, fewer deaths on a tie
  const obj = c => MODE_ID === 'dom' || MODE_ID === 'hp' || MODE_ID === 'dz' || MODE_ID === 'sd' || MODE_ID === 'ctf' || MODE_ID === 'hq' ? `<td class="mono">${c.caps}</td>` : MODE_ID === 'kc' || MODE_ID === 'grind' ? `<td class="mono">${c.tags}/${c.denies}</td>` : '', objH = MODE_ID === 'dom' || MODE_ID === 'ctf' || MODE_ID === 'hq' ? '<th>Caps</th>' : MODE_ID === 'hp' || MODE_ID === 'dz' ? '<th>Hill s</th>' : MODE_ID === 'sd' ? '<th>Obj</th>' : MODE_ID === 'kc' ? '<th>Conf/Den</th>' : MODE_ID === 'grind' ? '<th>Bank/Den</th>' : '', gap = objH ? '<th></th>' : '';
  const row = c => `<tr class="${c.isPlayer ? 'me' : ''}"><td><span class="${c.team ? 'tb' : 'ta'}">${esc(c.name)}</span>${c.bot ? '<span class="bot">BOT</span>' : ''}${c === top ? '<span class="bot mvp">MVP</span>' : ''}${c.alive && c.streak >= 3 ? `<span class="sm mono" title="kills in a row"> ${c.streak} streak</span>` : ''}${NET.host && c.remote ? `<span class="sm mono"> ${NET.pings.get(c.remote) ?? '–'} ms</span>` : NET.client && c.isPlayer ? `<span class="sm mono"> ${NET.ping ?? '–'} ms</span>` : ''}</td><td class="mono">${c.kills}</td><td class="mono">${c.deaths}</td><td class="mono">${c.assists}</td>${obj(c)}<td class="mono">${c.kills * 100 + c.assists * 50}</td></tr>`;
  if (FFA) return `<table><tr><th>Free-for-all · first to ${MODE.limit}</th><th>K</th><th>D</th><th>A</th><th>Score</th></tr>${[...chars].sort((a, b) => b.kills - a.kills || a.deaths - b.deaths).map(row).join('')}</table>`;
  const team = t => chars.filter(c => c.team === t).sort((a, b) => (b.kills * 100 + b.assists * 50) - (a.kills * 100 + a.assists * 50)).map(row).join('');
  return `<table><tr><th>Team A · <span class="ta mono">${match.score[0]}</span></th><th>K</th><th>D</th><th>A</th>${objH}<th>Score</th></tr>${team(0)}
    <tr><th style="padding-top:16px">Team B · <span class="tb mono">${match.score[1]}</span></th><th></th><th></th><th></th>${gap}<th></th></tr>${team(1)}</table>`;
}
export function showResults() {
  const kept = match.watch && JSON.stringify(prof); // Watch: the match isn't counted (the profile is put back at the end)
  match.state = 'results'; document.exitPointerLock?.(); setScreen('results'); setMuffle(0);
  const win = playerWon(), P = player, score = c => c.kills * 100 + c.assists * 50;
  showPodium([...chars].sort(FFA ? (a, b) => b.kills - a.kills || a.deaths - b.deaths : (a, b) => score(b) - score(a))); $('results').classList.add('podium'); cardAt = 0; clearTimeout(cardTimer); cardTimer = setTimeout(cardIn, 4800); // the podium first (render/podium.js), then this card
  $('rWord').textContent = win ? 'VICTORY' : 'DEFEAT'; $('rWord').style.color = win ? 'var(--accent)' : 'var(--danger)';
  $('rScore').innerHTML = FFA ? `${ffaPlace()}${['st', 'nd', 'rd'][ffaPlace() - 1] || 'th'} of ${chars.length} · <span class="ta">${P.kills}</span> kills` : `<span class="ta">${match.score[0]}</span> — <span class="tb">${match.score[1]}</span>`;
  $('rTable').innerHTML = boardHTML(true);
  const log = match.myLog || [], T = Math.max(match.time, 1), mark = ([t, kill]) => `<line x1="${(t / T * 100).toFixed(2)}%" x2="${(t / T * 100).toFixed(2)}%" y1="${kill ? 4 : 24}" y2="${kill ? 20 : 40}" stroke="${kill ? 'var(--accent)' : 'var(--danger)'}" stroke-width="2"/>`;
  $('rLine').innerHTML = log.length ? `<div class="label" style="margin-top:16px">Your match · <span style="color:var(--accent)">kills</span> above, <span style="color:var(--danger)">deaths</span> below</div><svg width="100%" height="44" role="img" aria-label="${P.kills} kills and ${P.deaths} deaths over ${Math.round(T / 60)} minutes"><line x1="0" x2="100%" y1="22" y2="22" stroke="var(--border-default)"/>${log.map(mark).join('')}</svg><div class="row sm" style="justify-content:space-between"><span>0:00</span><span>${Math.floor(T / 60)}:${String(Math.floor(T % 60)).padStart(2, '0')}</span></div>` : '';
  const today = dayNum(), ch = dailyFor(today), dl = prof.daily?.day === today ? prof.daily : { day: today, n: 0, done: false }; // daily challenge
  const was = dl.done; dl.n = Math.min(ch.goal, dl.n + ch.n({ kills: P.kills, heads: P.headshots, win, best: P.best, knife: match.gunK?.knife || 0, frag: match.gunK?.frag || 0, gk: match.gunK || {} })); dl.done = dl.n >= ch.goal; prof.daily = dl; // (saved with the profile below)
  const wk = prof.weekly?.wk === weekNum() ? prof.weekly : { wk: weekNum(), n: 0, done: false }, wasW = wk.done; wk.n = Math.min(WEEKLY, wk.n + P.kills); wk.done = wk.n >= WEEKLY; prof.weekly = wk; // weekly challenge: 150 kills this week
  if (dl.done && !was) { prof.dStreak = prof.dStreakDay === dayNum() - 1 ? (prof.dStreak || 0) + 1 : 1; prof.dStreakDay = dayNum(); } // daily challenges done on days in a row
  $('rLine').innerHTML += `<div class="sm" style="margin-top:8px">Daily challenge · ${ch.text} · ${dl.done ? '<b>done</b>' : `${dl.n} / ${ch.goal}`}${dStreak() >= 2 ? ` · ${dStreak()}-day streak` : ''}</div>`;
  if (match.shots) $('rLine').innerHTML += `<div class="sm" style="margin-top:8px">Accuracy <b>${Math.round(match.hits / match.shots * 100)}%</b> (${match.hits} of ${match.shots} shots hit) · Headshots <b>${P.headshots}</b> of ${P.kills} kills${NET.client ? '' : ` · Damage <b>${Math.round(match.dmg || 0).toLocaleString('en')}</b> · taken <b>${Math.round(match.taken || 0).toLocaleString('en')}</b>`}</div>`; // (a friend online: the host referees hits, so there's no local tally)
  { const [bid, bn] = Object.entries(match.gunK || {}).sort((a, b) => b[1] - a[1])[0] || []; if (bn) $('rLine').innerHTML += `<div class="sm" style="margin-top:4px">Best weapon <b>${esc(wName(bid))}</b> · ${bn} kill${bn > 1 ? 's' : ''}${match.bestMulti >= 2 ? ` · Best multi-kill <b>${match.bestMulti}</b>` : ''}</div>`; const all = Object.entries(match.gunK || {}).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]); if (all.length > 1) $('rLine').innerHTML += `<div class="sm">Kills by weapon: ${all.map(([id, n]) => `${esc(wName(id))} ${n}`).join(' · ')}</div>`; } { const ks = Object.entries(match.ksUsed || {}); if (ks.length) $('rLine').innerHTML += `<div class="sm" style="margin-top:4px">Killstreaks called: ${ks.map(([id, n]) => `${esc(STREAKS[id].name)}${n > 1 ? ' ×' + n : ''}`).join(' · ')}</div>`; prof.ks ??= {}; for (const [id, n] of ks) prof.ks[id] = (prof.ks[id] || 0) + n; } // the gun (or streak) with most kills this match // this match's aim (Records keeps the totals)
  { const t = Math.max(match.bestLife || 0, P.alive && P.lifeAt != null ? match.time - P.lifeAt : 0); match.lifeRec = t; const [vn, vc] = Object.entries(match.vic || {}).sort((a, b) => b[1] - a[1])[0] || []; // the enemy you killed most
    const pts = c => c.kills * 100 + c.assists * 50, mates = FFA ? [] : chars.filter(c => c.team === P.team).sort((a, b) => pts(b) - pts(a) || a.deaths - b.deaths), pl = mates.indexOf(P) + 1; // your place on your team (by Score, as the board)
    const med = [['longshots', 'longshot'], ['revenge', 'revenge'], ['buzz', 'buzzkill'], ['noscope', 'no-scope'], ['pblank', 'point blank'], ['comeback', 'comeback'], ['avenger', 'avenger'], ['savior', 'savior'], ['creload', 'caught reloading'], ['hipk', 'from the hip'], ['csnipe', 'counter-snipe'], ['slidek', 'slide kill'], ['afterlife', 'afterlife'], ['close', 'close call'], ['blind', 'blindside'], ['air', 'airborne'], ['hhunt', 'headhunter'], ['wbang', 'wallbang'], ['bull', 'bullseye'], ['arson', 'arsonist'], ['sticky', 'sticky'], ['qscope', 'quickscope'], ['colla', 'collateral'], ['lastr', 'last round'], ['scvg', 'scavenged'], ['thund', 'thunderstruck'], ['fogk', 'through the fog'], ['nowl', 'night owl']].filter(([k]) => match[k] > 0).map(([k, n]) => `${match[k]} ${n}`).join(' · '); // this match's medals
    const parts = [`Match length <b>${mmss(match.time)}</b>`, med && `Medals <b>${med}</b>`, t >= 1 && `Longest life <b>${mmss(t)}</b>`, vc >= 2 && `Most killed <b>${esc(vn)}</b> × ${vc}`, mates.length > 1 && pl && `<b>${pl}${['st', 'nd', 'rd'][pl - 1] || 'th'}</b> of ${mates.length} on your team`, win && match.down > 0 && `Won from <b>${match.down}</b> behind`, (([n, c]) => c >= 2 && `Killed most by <b>${esc(n)}</b> × ${c}`)(Object.entries(match.byK || {}).sort((a, b) => b[1] - a[1])[0] || [])].filter(Boolean);
    if (parts.length) $('rLine').innerHTML += `<div class="sm" style="margin-top:4px">${parts.join(' · ')}</div>`; } // (a life still going at the end counts)
  $('rMap').replaceChildren(...log.some(e => e[2] != null) ? [Object.assign(document.createElement('div'), { className: 'label', style: 'margin-top:12px', textContent: 'Where · kills ● deaths ×' }), marksMap(log)] : []); // where your kills and deaths happened
  const next = Object.entries(MAPS).filter(([id, m]) => !m.practice && id !== MAP_ID).sort(() => Math.random() - .5).slice(0, 3); // next map: three others, one click plays there (offline; online the host changes it in the lobby)
  $('rMaps').hidden = NET.on || MODE.practice; $('rMaps').innerHTML = `<span class="label" style="margin-right:4px">Next map</span>` + next.map(([id, m]) => `<button class="btn secondary" data-id="${id}">${esc(m.name)}</button>`).join('');
  for (const b of $('rMaps').querySelectorAll('button')) b.onclick = () => { S.map = b.dataset.id; saveS(); SND.click(); sessionStorage.vgDeploy = '1'; location.reload(); }; // maps are built at load
  $('again').disabled = NET.client; $('again').textContent = NET.client ? 'WAITING FOR HOST' : 'PLAY AGAIN';
  const rows = [['Daily challenge', dl.done && !was ? XP.daily : 0], ['Weekly challenge', wk.done && !wasW ? XP.weekly : 0], ['Kills', P.kills * XP.kill], ['Headshots', P.headshots * XP.headshot], ['Assists', P.assists * XP.assist], [win ? 'Match win' : 'Match loss', win ? XP.win : XP.loss],
    ['Match completion', XP.completion], ['First blood', match.firstKill === P ? XP.firstKill : 0], ['Revenge', (match.revenge || 0) * XP.revenge], ['Longshots', (match.longshots || 0) * XP.longshot], ['Clutch rounds', (match.clutches || 0) * XP.clutch], ['5-kill streak', P.best >= 5 ? XP.streak5 : 0], ['Flag captures', P.caps * XP.cap], ['Kills confirmed', P.tags * XP.tag], ['Kills denied', P.denies * XP.deny]].filter(r => r[1] > 0);
  const di = S.diff === 4 ? Math.round(match.adapt ?? 1) : S.diff; // (Adaptive: where the bots ended up)
  const dB = !NET.on && !MODE.practice ? [0, 0, .1, .25][di] || 0 : 0; if (dB && rows.length) rows.push([`${DIFF[di].name} bots +${dB * 100}%`, Math.round(rows.filter(r => !/challenge/.test(r[0])).reduce((s, r) => s + r[1], 0) * dB)]); // harder bots: more XP (offline: online the bots are the host's)
  const total = rows.reduce((s, r) => s + r[1], 0);
  $('rRows').innerHTML = rows.map((r, i) => `<div class="xprow" style="animation-delay:${i * 60}ms"><span>${r[0]}</span><span class="mono">+${r[1]}</span></div>`).join('');
  // count-up over 800 ms, then fill the level bar (and roll levels)
  const startLv = prof.level, startPct = prof.xp / xpToNext(prof.level); let xp = prof.xp + total, lv = prof.level;
  while (xp >= xpToNext(lv)) { xp -= xpToNext(lv); lv++; }
  const rec = [['kills', P.kills, 'bestKills'], ['kill streak', P.best, 'bestStreak'], ['m longest kill', match.longest || 0, 'longest'], ...NET.client ? [] : [['damage', Math.round(match.dmg || 0), 'bestDmg']], ...MODE.surv ? [['Survival waves', match.score[0], 'bestWave']] : []], bests = rec.filter(([, n, k]) => prof[k] != null && n > prof[k]); // beat a record you already had (the first match just sets it)
  for (const [, n, k] of rec) prof[k] = Math.max(prof[k] ?? 0, n); if (!NET.client) { prof.dmg = (prof.dmg || 0) + Math.round(match.dmg || 0); prof.dmgM = (prof.dmgM || 0) + 1; } // (online friends: the host tallies damage)
  $('rScore').innerHTML += bests.map(([what, n]) => ` <span class="levelup" style="font-size:13px;vertical-align:middle">New best: ${n} ${what}</span>`).join('');
  Object.assign(prof, { level: lv, xp, matches: prof.matches + 1, wins: prof.wins + (win ? 1 : 0), kills: prof.kills + P.kills, deaths: prof.deaths + P.deaths }); prof.trk = ['kills', 'heads', 'shots', 'hits'].reduce((o, k, i) => (o[k] = (prof.trk?.[k] || 0) + [P.kills, P.headshots, match.shots || 0, match.hits || 0][i], o), {}); // kills, headshots, shots, hits: counted since accuracy joined Records
  const place = ffaPlace(), res = FFA ? `${place}${['st', 'nd', 'rd'][place - 1] || 'th'} of ${chars.length}` : tied() ? 'Draw' : win ? 'Won' : 'Lost'; // recent matches (Records): newest first, the last 10
  { const d = dayNum(), t = prof.today?.d === d ? prof.today : { d, m: 0, w: 0, k: 0 }; prof.today = { d, m: t.m + 1, w: t.w + (win ? 1 : 0), k: t.k + P.kills }; } // Records: today's matches
  prof.recent = [{ r: res, w: win, m: MODE.short || MODE.name, map: MAP.name, s: FFA ? '' : `${match.score[P.team]}-${match.score[1 - P.team]}`, k: P.kills, d: P.deaths, at: Date.now(), t: Math.round(match.time), wx: WX0 }, ...(prof.recent || [])].slice(0, 10);
  if (!NET.on && !MODE.practice && DIFF[di]) { const was = prof.sr ?? 1000, d = di, dt = tied() ? 0 : (win ? [10, 20, 25, 30][d] : -[25, 15, 12, 10][d]) + clamp(Math.round((P.kills - P.deaths) / 2), -5, 5); prof.sr = Math.max(0, was + dt); prof.bestSr = Math.max(prof.bestSr || 0, prof.sr); prof.recent[0].sr = dt; $('rLine').innerHTML += `<div class="sm" style="margin-top:4px">Skill rating <b>${prof.sr.toLocaleString('en')}</b> (${dt >= 0 ? '+' : ''}${dt}) · ${rankOf(prof.sr)}${rankOf(prof.sr) !== rankOf(was) ? (prof.sr > was ? ' · <span class="levelup">PROMOTED</span>' : ' · demoted') : ''}</div>`; } // win: more for harder bots; loss: less; ± up to 5 for K-D (offline only)
  prof.winRun = win ? (prof.winRun || 0) + 1 : 0; prof.bestWinRun = Math.max(prof.bestWinRun || 0, prof.winRun); // wins in a row (a loss or draw ends it)
  if (prof.winRun >= 2) $('rScore').innerHTML += ` <span class="levelup" style="font-size:13px;vertical-align:middle">${prof.winRun} wins in a row</span>`;
  prof.gunS ??= {}; for (const [id, [s, h]] of Object.entries(match.gunS || {})) { const t = prof.gunS[id] ??= [0, 0]; t[0] += s; t[1] += h; } // shots, hits by gun
  prof.gunK ??= {}; const lvUp = []; for (const [id, n] of Object.entries(match.gunK || {})) { const b = prof.gunK[id] || 0; prof.gunK[id] = b + n; if (WEAPONS[id] && gunLv(b + n) > gunLv(b)) lvUp.push(`${esc(WEAPONS[id].name)} reached level ${gunLv(b + n)}`); } if (lvUp.length) $('rLine').innerHTML += `<div class="sm" style="margin-top:4px"><span class="levelup">${lvUp.join(' · ')}</span></div>`; prof.gunH ??= {}; prof.gunHK ??= {}; for (const [id, n] of Object.entries(match.gunK || {})) { prof.gunHK[id] = (prof.gunHK[id] || 0) + n; prof.gunH[id] = (prof.gunH[id] || 0) + (match.gunH?.[id] || 0); } if (MODE.duel) { prof.duels = (prof.duels || 0) + 1; prof.duelWins = (prof.duelWins || 0) + (win ? 1 : 0); } prof.secs = (prof.secs || 0) + Math.round(match.time); prof.medals = ['longshots', 'clutches', 'revenge', 'first', 'buzz', 'noscope', 'pblank', 'comeback', 'avenger', 'savior', 'creload', 'hipk', 'csnipe', 'slidek', 'afterlife', 'close', 'blind', 'air', 'hhunt', 'wbang', 'bull', 'arson', 'sticky', 'qscope', 'colla', 'lastr', 'scvg', 'thund', 'fogk', 'nowl'].reduce((o, k) => (o[k] = (prof.medals?.[k] || 0) + (k === 'first' ? +(match.firstKill === P) : match[k] || 0), o), {}); prof.longest = Math.max(prof.longest || 0, match.longest || 0); prof.bestMulti = Math.max(prof.bestMulti || 0, match.bestMulti || 0); prof.bestHsRow = Math.max(prof.bestHsRow || 0, match.bestHsRow || 0); prof.bestLife = Math.max(prof.bestLife || 0, Math.floor(match.lifeRec || 0)); prof.maps ??= {}; const pm = prof.maps[MAP_ID] ??= [0, 0]; pm[0]++; if (win) pm[1]++; prof.modes ??= {}; const pd = prof.modes[MODE_ID] ??= [0, 0]; pd[0]++; if (win) pd[1]++; if (!NET.on && !MODE.practice && DIFF[S.diff]) { const dd = (prof.diffs ??= {})[S.diff] ??= [0, 0]; dd[0]++; if (win) dd[1]++; } if (hardcore()) { prof.hcs = (prof.hcs || 0) + 1; prof.hcWins = (prof.hcWins || 0) + (win ? 1 : 0); } saveP(); // (medals: lifetime counts for Records)
  { const had = prof.ach, now = [...new Set([...(had || []), ...achDone(prof)])]; prof.ach = now; saveP(); if (had) $('rScore').innerHTML += now.filter(n => !had.includes(n)).map(n => ` <span class="levelup" style="font-size:13px;vertical-align:middle">Achievement: ${n}</span>`).join(''); if (had && now.length > had.length) setTimeout(() => SND.medal(), 900); } // kept once earned; (the first time, the ones you already had are just noted)
  const bar = $('rBar'); $('rUp').textContent = ''; $('rLv').textContent = `Level ${startLv}`;
  bar.style.transition = 'none'; bar.style.width = startPct * 100 + '%';
  (function tick() {
    if (!cardAt) return requestAnimationFrame(tick); // (counts up once the card is in)
    const p = Math.min(1, (performance.now() - cardAt) / 800); $('rXp').textContent = Math.round(total * (1 - Math.pow(1 - p, 3)));
    if (p < 1) return requestAnimationFrame(tick);
    bar.style.transition = 'width 600ms cubic-bezier(.16,1,.3,1)';
    if (lv > startLv) { bar.style.width = '100%'; setTimeout(() => { bar.style.transition = 'none'; bar.style.width = '0'; $('rLv').textContent = `Level ${lv}`; const newGuns = PRIMARIES.filter(w => WEAPONS[w].unlock > startLv && WEAPONS[w].unlock <= lv).map(w => WEAPONS[w].name);
      $('rUp').innerHTML = '<span class="levelup">LEVEL UP' + (newGuns.length ? ' · UNLOCKED ' + newGuns.join(', ').toUpperCase() : '') + '</span>'; SND.levelUp();
      requestAnimationFrame(() => { bar.style.transition = 'width 600ms cubic-bezier(.16,1,.3,1)'; bar.style.width = (xp / xpToNext(lv) * 100) + '%'; }); }, 650); }
    else bar.style.width = (xp / xpToNext(lv) * 100) + '%';
  })();
  if (kept) { const old = JSON.parse(kept); for (const k of Object.keys(prof)) if (!(k in old)) delete prof[k]; Object.assign(prof, old); saveP(); $('rScore').innerHTML += ' <span class="sm">· watched, not counted</span>'; } // (put back after everything above wrote to it)
  wireSounds();
}
$('again').onclick = () => { if (NET.client) return; SND.click(); $('deployBtn').onclick(); }; // (online, only the host starts the next match)
$('toMenu').onclick = () => { SND.click(); toDeploy(); };
$('rCopy').onclick = async () => { const x = prof.recent?.[0]; if (!x) return; SND.click(); // the match you just finished, as one line to paste to friends
  const t = `Vanguard · ${x.r} · ${x.m} · ${x.map}${x.wx || ''}${x.s ? ' · ' + x.s : ''} · ${x.k} kill${x.k === 1 ? '' : 's'}, ${x.d} death${x.d === 1 ? '' : 's'}`;
  try { await navigator.clipboard.writeText(t); $('rCopy').textContent = 'COPIED'; } catch { $('rCopy').textContent = 'COPY FAILED'; } setTimeout(() => { $('rCopy').textContent = 'COPY RESULT'; }, 1500); };
let cardAt = 0, cardTimer = 0;
function cardIn() { if (cardAt || match.state !== 'results') return; clearTimeout(cardTimer); cardAt = performance.now(); $('results').classList.remove('podium'); }
$('results').addEventListener('pointerdown', cardIn);
$('pLast').onclick = () => { recTab = 3; SND.click(); showPanel('pRec'); }; // the main menu's last match → Records → History // skip the podium
addEventListener('keydown', e => { if (match.state === 'results' && !cardAt && ['Space', 'Enter', 'Escape'].includes(e.code)) { e.preventDefault(); cardIn(); } else if (match.state === 'results' && cardAt && e.code === 'Enter' && document.activeElement?.tagName !== 'BUTTON' && performance.now() - cardAt > 600) $('again').onclick(); }); // Enter on the card: play again (a focused button keeps its own Enter)
export function wireSounds() { for (const b of document.querySelectorAll('.btn,.seg button,#deploy button,.sleeve button')) if (!b.dataset.snd) { b.dataset.snd = 1; b.addEventListener('mouseenter', SND.hover); b.addEventListener('focus', SND.hover); } }
