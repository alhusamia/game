// Fixed 60 Hz simulation step.
import { SND } from '../audio/sound.js';
import { match } from '../core/state.js';
import { $ } from '../core/util.js';
import { botStep } from './bots.js';
import { chars, player } from './characters.js';
import { banner, streakStep } from './killstreaks.js';
import { endMatch } from './match.js';
import { clientModeStep, hqWait, modeStep, tied } from './modes.js';
import { timeUp } from '../config/match-rules.js';
import { G } from './loadout.js';
import { MAP } from '../world/maps.js';
import { FFA, MODE, MODE_ID } from '../config/modes.js';
import { commsStep, playerStep } from './player.js';
import { targetsStep } from './targets.js';
import { grenadeStep } from './grenades.js';
import { dropStep } from './pickups.js';
import { propsStep } from '../world/props.js';
import { spawn } from './spawns.js';
import { tapped } from '../input/input.js';
import { showResults } from '../ui/screens.js';
import { NET, netFollow, netRemote, netTick } from '../net/sync.js';

// =====================================================================
// FIXED-STEP SIMULATION (60 Hz)
// =====================================================================
export const H = 1 / 60;

let lastLead = 0, lastLeft = 0, mp = [false, false]; // the clock last step (the one-minute warning fires as it crosses 1:00)
export function step(h) {
  match.time += h;
  if (match.state === 'countdown') {
    match.countdown -= h; const n = Math.ceil(match.countdown);
    if (n !== match.lastCount) { match.lastCount = n; if (n > 0) { SND.countdown(n); $('center').innerHTML = `<div class="display mono">${n}</div><div class="sm" style="margin-top:6px;letter-spacing:.12em">${MAP.name.toUpperCase()} · ${MODE.name}</div><div class="sm" style="opacity:.75">${G.full}</div>`; } else { SND.go(); $('center').innerHTML = `<div class="display" style="color:var(--accent)">GO</div>`; setTimeout(() => { if (match.state === 'live') $('center').innerHTML = ''; }, 700); } }
    if (match.countdown <= 0) match.state = 'live'; lastLead = 0; mp = [false, false];
  } else if (match.state === 'live' && !NET.client && MODE_ID !== 'sd') { // (online, a friend's clock and score come from the host; Search & Destroy runs its own round clock)
    match.timeLeft -= h;
    if (match.timeLeft <= 0) { match.timeLeft = 0; const t = MODE.inf ? 'end' : timeUp(tied(), match.overtime); if (MODE.inf) match.score[1] = 0; if (t === 'overtime') match.overtime = true; else if (t === 'end') endMatch(); } // Infected: time ran out with survivors left: they win
  } else if (match.state === 'ending') { if ((match.endT -= h) <= 0) showResults(); }
  if (match.state === 'live' && MODE_ID !== 'sd' && lastLeft > 60 && match.timeLeft <= 60) { banner('ONE MINUTE LEFT'); SND.countdown(1); } if (match.state === 'live' && MODE_ID !== 'sd' && match.timeLeft > 0 && Math.ceil(match.timeLeft) < Math.ceil(lastLeft) && match.timeLeft <= 5) SND.countdown(3); lastLeft = match.timeLeft; // the last 5 s: a tick each second // (online too: a friend's clock comes from the host)
  if (match.state === 'live' && !FFA) { const d = Math.sign(match.score[player.team] - match.score[1 - player.team]); // your team going ahead or falling behind (a tie says nothing)
    if (d !== lastLead && d && performance.now() - (+$('banner').dataset.t || 0) > 1500) banner(d > 0 ? 'LEAD TAKEN' : 'LEAD LOST', d < 0); lastLead = d; } // (a streak or other banner from the last 1.5 s stays up)
  if (match.state === 'live' && (MODE.duel || ['tdm', 'kc', 'sd'].includes(MODE_ID))) for (const t of [0, 1]) if (!mp[t] && match.score[t] === MODE.limit - 1) { mp[t] = true; banner(t === player.team ? 'MATCH POINT' : 'ENEMY MATCH POINT', t !== player.team); } // one point from winning (once per side per match; over the lead banner)
  if ((match.state === 'live' || match.state === 'ending') ) streakStep(h); // (online: a friend's bombs only show; the host's do the damage)
  if (match.state === 'live' && !FFA) match.down = Math.max(match.down || 0, match.score[1 - player.team] - match.score[player.team]); // the furthest your team fell behind (results: "Won from N behind")
  if (match.state === 'live') { if (!NET.client) { modeStep(h); targetsStep(h); dropStep(h); } else clientModeStep(h); grenadeStep(h); } // (a friend: S&D's fuse light and beeps, spinning dog tags)
  commsStep(h);
  for (const c of chars) {
    if (NET.client) { if (c.isPlayer) { if (c.alive) { c.protectT -= h; playerStep(h); } } else netFollow(c, h); continue; } // a friend runs only their own soldier
    if (!c.alive) { if (match.state === 'live' && MODE_ID !== 'sd' && !c.bench && !(MODE.surv && c.isPlayer) && (c.respawnT -= h) <= 0 && !hqWait(c)) spawn(c); continue; }
    c.protectT -= h;
    c.isPlayer ? playerStep(h) : c.remote ? netRemote(c, h) : botStep(c, h);
  }
  propsStep(h); netTick(h);
  tapped.clear();
}
