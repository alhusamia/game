// Settings panel.
import { SND, applyVolume } from '../audio/sound.js';
import { DEF, S, saveS } from '../core/settings.js';
import { $, clamp } from '../core/util.js';
import { ACTIONS, bindKey, keyName, refused, shownKey } from '../config/keys.js';
import { renderClasses } from './loadout-editor.js';
import { NET } from '../net/net.js';

// settings panel (live preview, saved)
const SET_ROWS = [
  'Mouse & aim', // (a heading)
  ['sens', 'Sensitivity', 'How fast the camera turns with the mouse', .1, 5, .05],
  ['sensY', 'Vertical sensitivity', 'Multiplier for looking up and down (1 = the same as sideways)', .5, 2, .05],
  ['ads', 'ADS sensitivity', 'Multiplier while aiming down sights', .1, 2, .05],
  ['scopeSens', 'Scope sensitivity', 'Multiplier while looking through a marksman or sniper scope (they zoom much further, so many players want it lower)', .1, 2, .05],
  ['fov', 'Field of view', 'Horizontal field of view in degrees', 70, 110, 1],
  ['speedFov', 'Wider view at speed', 'The view widens a little while you sprint or slide'],
  ['invert', 'Invert Y', 'Moving the mouse up looks down'],
  ['adsToggle', 'Toggle aim', 'Press aim once to aim down sights and again to stop, instead of holding it'],
  'Sound', // (a heading)
  ['volume', 'Master volume', 'Overall game volume', 0, 1, .05],
  ['sfxVol', 'Effects volume', 'Guns, footsteps, explosions and the world', 0, 1, .05],
  ['stepVol', 'Enemy footsteps', 'How loud enemy footsteps are, on top of Effects volume (%)', 0, 200, 10],
  ['stepViz', 'Show footsteps', 'Marks around the crosshair point to enemy footsteps you can hear, and to enemy gunfire within 50 m (red) · for playing without sound'],
  ['selfStep', 'Your footsteps', 'How loud your own footsteps are (%)', 0, 200, 10],
  ['uiVol', 'Menu & cues volume', 'Menu clicks, the countdown and the match-end jingles', 0, 1, .05],
  ['musicVol', 'Music volume', 'The menu music and the match-end jingles, on top of Menu & cues volume', 0, 1, .05],
  ['bgMute', 'Mute in background', 'No sound while the game\'s tab is hidden or the window is minimised'],
  ['hitSnd', 'Hit sound', 'The sound when your shot lands', { classic: 'Classic', tick: 'Sharp tick', pop: 'Soft pop', off: 'Off' }],
  ['hitVol', 'Hit sound volume', 'How loud the hit and kill sounds are (%)', 0, 200, 10],
  ['sprayCol', 'Spray colour', 'The colour of your tag when you spray (T) · online, everyone sees it', { red: 'Red', yellow: 'Yellow', green: 'Green', blue: 'Blue', white: 'White', black: 'Black' }],
  ['tracerCol', 'Your tracers', 'The colour of the tracer rounds from your own gun (everyone else\'s stay orange)', { orange: 'Orange', red: 'Red', green: 'Green', blue: 'Blue', violet: 'Violet' }],
  ['lowTick', 'Low ammo tick', 'A quiet tick with each shot from the last tenth of a magazine'],
  'Movement & weapons', // (a heading)
  ['boardToggle', 'Toggle scoreboard', 'Press the scoreboard key once to show it and again to hide it, instead of holding it'],
  ['sprintToggle', 'Toggle sprint', 'Press sprint once while moving forward to run until you stop, aim or fire, instead of holding it'],
  ['tp', 'Third person', 'Offline: the camera sits over your shoulder; aiming goes back to first person'],
  ['autoSprint', 'Auto sprint', 'Moving forward always sprints (aiming, firing or crouching still stops it)'],
  ['crouchToggle', 'Toggle crouch', 'Press crouch once to stay down and again to stand, instead of holding it'],
  ['autoReload', 'Auto reload', 'Reload by itself when the magazine runs empty, instead of waiting for the reload key'],
  ['allGuns', 'Free weapons', 'Every gun unlocked, whatever your level: pick any of them for a class in Loadouts'],
  'Screen', // (a heading)
  ['motion', 'Camera motion', 'How much the view bobs, leans and dips as you move (%)', 0, 100, 5],
  ['flash', 'Flashes', 'Brightness of muzzle flashes, explosion light and the killcam flash. Lower it if bright flashes bother you (%)', 0, 100, 5],
  ['night', 'Night', 'Play the outdoor maps at night: moonlight, a flashlight on your gun, and H for night-vision goggles; the bots see less far, unless your flashlight is on (night vision turns it off) (from the next match)'],
  ['snow', 'Snow', 'Play the outdoor maps in falling snow: white haze, drifting flakes, footprints (from the next match)'],
  ['fog', 'Fog', 'Thick fog on the outdoor maps: you see about 40 m, and so do the bots (from the next match)'],
  ['rain', 'Rain', 'Play the outdoor maps in the rain: overcast sky, shorter haze, falling streaks, lightning and thunder; the rain masks footsteps, yours and theirs (from the next match)'],
  ['dusk', 'Dusk lighting', 'Play the outdoor maps at sunset: low warm sun, dimmer sky, warmer haze (from the next match)'],
  ['bright', 'Brightness', 'How bright the game looks; raise it if dark corners are hard to read (%)', 70, 140, 5],
  ['blood', 'Blood', 'Blood mist, spatter and pools when someone is hit'],
  ['shake', 'Camera shake', 'Small screen shake when firing, taking damage, at nearby blasts and close thunder'],
  ['dmgNums', 'Damage numbers', 'Show the damage over a target or enemy as you hit them'],
  ['dmgSize', 'Damage number size', 'How big the damage numbers are (%)', 60, 200, 10],
  ['dmgSum', 'Damage numbers add up', 'Quick hits on the same enemy add up into one number instead of one each'],
  ['killcam', 'Headshot killcam', 'Slow-motion bullet camera on a headshot kill (offline only)'],
  ['feedMine', 'Kill feed: only yours', 'The kill feed lists only your kills and your deaths'],
  ['feedTime', 'Kill feed time', 'How long each kill stays in the kill feed (s)', 2, 10, 1],
  ['medalPops', 'Medal pop-ups', 'Show medals (Buzzkill, No-scope, Blindside …) under the crosshair, with a chime (they count in Records either way)'],
  ['botTalk', 'Bot chatter', 'Bots taunt you after they get you, grumble when you get them, and teammates say "Nice shot" (their calls for help stay)'],
  ['hud', 'HUD size', 'Size of the minimap, score, kill feed, health and ammo (%)', 75, 130, 5],
  ['hudOp', 'HUD opacity', 'How solid the ammo, health, score, kill feed and streak panels are (%)', 30, 100, 5],
  ['lowFx', 'Low-health effects', 'Red screen edges, muffled sound and a heartbeat when your health is low'],
  ['compass', 'Compass', 'A strip at the top of the screen showing which way you face (north is up on the minimap)'],
  ['mateNames', 'Teammate names', 'Names over teammates within 25 m'],
  ['mmBig', 'Large minimap', 'The minimap at one and a half times the size'],
  ['mapToggle', 'Big map: toggle', 'The big map key opens and closes the big map, instead of showing it while held'],
  ['mmOp', 'Minimap opacity', 'How solid the minimap is: lower lets you see the game through it (%)', 30, 100, 5],
  ['fps', 'FPS counter', 'Frames per second at the bottom of the screen during a match'],
  ['myKD', 'Your kills · deaths', 'Your kills and deaths this match, in the ammo panel'],
  ['clock', 'Clock', 'The time of day at the bottom of the screen during a match (with the FPS counter if it is on)'],
  ['gfx', 'High quality graphics', 'Ambient occlusion and bloom. Turn off if the game stutters'],
];
const XCOL = { white: '#F2F3F5', green: '#3BE36B', yellow: '#F5D90A', cyan: '#2FD9E8', red: '#FF4040', magenta: '#FF4FD8' };
const XPRE = { Default: { xLen: 8, xThick: 2, xGap: 5, xDot: false, xFixed: false, xT: false, xOutline: false }, Tight: { xLen: 4, xThick: 1, xGap: 2, xDot: true, xFixed: true, xT: false, xOutline: false }, Bold: { xLen: 10, xThick: 3, xGap: 6, xDot: false, xFixed: false, xT: false, xOutline: true }, T: { xLen: 7, xThick: 2, xGap: 4, xDot: false, xFixed: true, xT: true, xOutline: false } }; // crosshair shapes (the colour stays yours)
const XH_ROWS = [
  ['xColor', 'Colour', 'Crosshair colour', { white: 'White', green: 'Green', yellow: 'Yellow', cyan: 'Cyan', red: 'Red', magenta: 'Magenta' }],
  ['xOp', 'Opacity', 'How solid the crosshair is (%)', 20, 100, 5],
  ['xLen', 'Length', 'Length of each line (px)', 2, 20, 1],
  ['xThick', 'Thickness', 'Line thickness (px)', 1, 4, 1],
  ['xGap', 'Gap', 'Gap at the centre when your aim is steady (px); it opens as you move and fire unless Fixed size is on', 0, 15, 1],
  ['xDot', 'Centre dot', 'A dot in the middle'],
  ['xFixed', 'Fixed size', 'The crosshair stays the same size instead of opening as you move and fire'],
  ['xFoe', 'Red over enemies', 'The crosshair turns red while it is over an enemy you can see'],
  ['xHit', 'Hitmarker colour', 'The X that flashes when your shot lands (a headshot stays amber, a kill red)', { white: 'White', cyan: 'Cyan', yellow: 'Yellow', green: 'Green', off: 'Off' }],
  ['xHitSize', 'Hitmarker size', 'How big the X is when your shot lands (%)', 50, 200, 10],
  ['xT', 'T shape', 'No top line: the crosshair looks like an upside-down T'],
  ['xOutline', 'Outline', 'A thin black outline, so the crosshair shows against bright walls and sky'],
];
export function readCross(code) { // 'VX' + base64 JSON → the crosshair settings it holds, or null
  let o; try { o = JSON.parse(atob(code.replace(/^VX/, ''))); } catch { return null; } if (!code.startsWith('VX') || !o || typeof o !== 'object') return null;
  const out = {}; for (const [k, , , a, hi, st] of XH_ROWS) { const v = o[k]; if (v === undefined) continue;
    if (a && typeof a === 'object') { if (typeof v === 'string' && v in a) out[k] = v; } else if (typeof a === 'number') { if (Number.isFinite(v)) out[k] = Math.min(hi, Math.max(a, Math.round(v / st) * st)); } else if (typeof v === 'boolean') out[k] = v; }
  return Object.keys(out).length ? out : null;
}
const bigK = () => clamp(innerHeight / 1080, 1, 1.4); // taller than 1080 px (a 1440p or 4K screen): the HUD grows with it, so 100% isn't tiny there
addEventListener('resize', () => applyCross());
export function applyCross() { for (const id of ['minimap', 'topc', 'objs', 'feed', 'health', 'ammo', 'streak']) $(id).style.zoom = (S.hud ?? 100) / 100 * bigK(); for (const id of ['topc', 'objs', 'feed']) $(id).style.opacity = (S.hudOp ?? 100) / 100; $('minimap').style.opacity = (S.mmOp ?? 90) / 100; // Settings → Minimap opacity // Settings → HUD size (the crosshair keeps its own size settings)
 // CSS variables on the page root drive both the match crosshair and the preview
  const r = document.documentElement.style; r.setProperty('--xc', XCOL[S.xColor] || XCOL.white); r.setProperty('--xl', S.xLen + 'px'); r.setProperty('--xt', S.xThick + 'px'); r.setProperty('--hc', XCOL[S.xHit] || XCOL.white);
  document.documentElement.classList.toggle('xdot', !!S.xDot); document.documentElement.classList.toggle('xline', !!S.xOutline); document.documentElement.classList.toggle('xtee', !!S.xT); document.documentElement.classList.toggle('nohit', S.xHit === 'off'); $('xPrev')?.firstElementChild.style.setProperty('--gap', S.xGap + 'px'); if ($('xPrev')) $('xPrev').firstElementChild.style.opacity = (S.xOp ?? 100) / 100;
}
applyCross();
const row = ([key, label, desc, min, max, st]) => (desc = NET.on ? desc.replace('(from the next match)', NET.host ? '(after you leave the room: the match keeps the weather the room opened with)' : "(online, you play in the host's weather)") : desc, typeof min === 'object')
  ? `<label class="set"><span>${label}<span class="sm">${desc}</span></span><select data-k="${key}">${Object.entries(min).map(([v, t]) => `<option value="${v}" ${S[key] === v ? 'selected' : ''}>${t}</option>`).join('')}</select></label>`
  : min === undefined
  ? `<label class="set"><span>${label}<span class="sm">${desc}</span></span><span></span><input type="checkbox" data-k="${key}" ${S[key] ? 'checked' : ''}></label>`
  : `<label class="set"><span>${label}<span class="sm">${desc}</span></span><input type="range" data-k="${key}" min="${min}" max="${max}" step="${st}" value="${S[key]}"><input type="number" class="mono setnum" data-k="${key}" min="${min}" max="${max}" step="${st}" value="${S[key]}" aria-label="${label}"></label>`; // the number: type an exact value
let opener = null, grab = null;
const TABS = [['general', 'General'], ['cross', 'Crosshair'], ['keys', 'Controls']];
let tab = 'general';
export function openSettings() {
  if ($('settings').classList.contains('hidden')) opener = document.activeElement; $('settings').classList.remove('hidden'); grab = null;
  $('setTabs').innerHTML = TABS.map(([id, name]) => `<button role="tab" aria-pressed="${id === tab}" aria-selected="${id === tab}" data-t="${id}">${name}</button>`).join('');
  for (const b of $('setTabs').children) b.onclick = () => { SND.click(); tab = b.dataset.t; openSettings(); $('setTabs').querySelector(`[data-t=${tab}]`).focus(); };
  $('setRows').innerHTML = tab === 'general' ? '<input id="setFind" class="setcode setfind" placeholder="Search settings" aria-label="Search settings" autocomplete="off" spellcheck="false">' + SET_ROWS.map(r => typeof r === 'string' ? `<div class="set-h"><span class="h3">${r}</span></div>` : row(r)).join('') + '<div class="set-h"><span></span><button class="btn ghost" id="gReset">Reset these settings</button></div>'
    : tab === 'cross' ? `<div class="set-h"><span class="h3">Crosshair</span><span class="sm">Preview below; it updates as you change it</span><button class="btn ghost" id="xReset">Reset crosshair</button></div><div class="setcoderow"><span class="sm">Share it</span><button class="btn ghost" id="xCopy">Copy code</button><input id="xCode" class="setcode" placeholder="Paste a code" aria-label="Paste a crosshair code" spellcheck="false" autocomplete="off"></div><div style="display:flex;align-items:center;gap:8px;padding:6px 0"><span class="sm" style="flex:1">Presets</span><span class="seg" id="xPre">${Object.keys(XPRE).map(n => `<button data-xp="${n}">${n}</button>`).join('')}</span></div><div id="xPrev" aria-hidden="true"><div class="xh"><i></i><i></i><i></i><i></i><b></b></div></div><div id="xSlots" style="display:flex;align-items:center;gap:8px;padding:6px 0 10px"><span class="sm" style="flex:1">Saved crosshairs</span><span class="sm">Use</span><span class="seg">${[0, 1, 2].map(i => `<button data-xl="${i}" aria-label="Use saved crosshair ${i + 1}"${S.xSlots?.[i] ? '' : ' disabled'}>${i + 1}</button>`).join('')}</span><span class="sm">Save to</span><span class="seg">${[0, 1, 2].map(i => `<button data-xs="${i}" aria-label="Save this crosshair to ${i + 1}">${i + 1}</button>`).join('')}</span></div>` + XH_ROWS.map(row).join('')
    : `<div class="set-h"><span class="h3">Controls</span><span class="sm">Click an action, then press its new key or mouse button (Esc cancels; Ctrl, Cmd and F-keys can't be used)</span><button class="btn ghost" id="keyReset">Reset keys</button></div>`
      + ACTIONS.map(a => `<div class="set"><span>${a.label}</span><button class="keybtn mono" data-a="${a.id}"></button></div>`).join('');
  $('settings').querySelector('.panel').scrollTop = 0;
  if ($('setFind')) $('setFind').oninput = $('setFind').onkeydown = e => { e.stopPropagation(); const q = $('setFind').value.trim().toLowerCase(); let head = null, any = false; // General: show only the rows whose name or description match; a heading stays while any of its rows do
    for (const el of $('setRows').children) { if (el.id === 'setFind') continue; if (el.classList.contains('set-h')) { if (head) head.hidden = !any; head = el; any = false; continue; } const hit = !q || el.textContent.toLowerCase().includes(q); el.hidden = !hit; any ||= hit; } if (head) head.hidden = !any; };
  if ($('xCopy')) { // crosshair codes: share yours, paste a friend's (only known keys, clamped to each row's range)
    $('xCopy').onclick = async () => { SND.click(); const code = 'VX' + btoa(JSON.stringify(Object.fromEntries(XH_ROWS.map(([k]) => [k, S[k]])))); try { await navigator.clipboard.writeText(code); $('xCopy').textContent = 'Copied'; } catch { $('xCode').value = code; $('xCode').select(); } };
    $('xCode').onkeydown = e => e.stopPropagation(); $('xCode').oninput = () => { const v = readCross($('xCode').value.trim()); if (!v) return; Object.assign(S, v); saveS(); SND.click(); openSettings(); };
  }
  for (const b of $('xPre')?.children || []) b.onclick = () => { Object.assign(S, XPRE[b.dataset.xp]); saveS(); SND.click(); openSettings(); };
  applyCross(); if ($('xReset')) $('xReset').onclick = () => { SND.click(); for (const [k] of XH_ROWS) S[k] = DEF[k]; saveS(); openSettings(); };
  for (const b of document.querySelectorAll('[data-xs]')) b.onclick = () => { SND.click(); (S.xSlots ||= [null, null, null])[+b.dataset.xs] = Object.fromEntries(XH_ROWS.map(([k]) => [k, S[k]])); saveS(); openSettings(); }; // up to three crosshairs to switch between
  for (const b of document.querySelectorAll('[data-xl]')) b.onclick = () => { SND.click(); Object.assign(S, S.xSlots[+b.dataset.xl]); saveS(); openSettings(); };
  showKeys(); for (const b of $('setRows').querySelectorAll('.keybtn')) b.onclick = () => { SND.click(); grab = grab === b ? null : b; showKeys(); };
  if ($('gReset')) $('gReset').onclick = () => { SND.click(); const b = $('gReset'); if (!b.dataset.armed) { b.dataset.armed = 1; b.textContent = 'Click again to reset'; setTimeout(() => { delete b.dataset.armed; b.textContent = 'Reset these settings'; }, 3000); return; } // second click within 3 s: every row on this tab back to its default (crosshair, keys and classes stay)
    for (const r of SET_ROWS) if (typeof r !== 'string') S[r[0]] = DEF[r[0]]; saveS(); applyVolume(); applyCross(); renderClasses(); openSettings(); };
  if ($('keyReset')) $('keyReset').onclick = () => { SND.click(); S.keys = {}; saveS(); grab = null; showKeys(); };
  for (const el of $('setRows').querySelectorAll('input[data-k], select[data-k]')) el.oninput = el.onchange = e => {
    if (el.type === 'number') { const v = +el.value, lo = +el.min, hi = +el.max; if (e.type === 'change') el.value = Math.min(hi, Math.max(lo, v || lo)); else if (!(v >= lo && v <= hi)) return; } // half-typed or out of range: wait, then clamp on Enter / leaving the box
    S[el.dataset.k] = el.type === 'checkbox' ? el.checked : el.tagName === 'SELECT' ? el.value : +el.value; for (const o of el.parentElement.querySelectorAll('[data-k]')) if (o !== el && o.type !== 'checkbox') o.value = el.value; saveS(); applyVolume(); applyCross(); if (el.dataset.k === 'allGuns') renderClasses(); // (slider ↔ number kept in step; allGuns: the class cards' "unlocks at level" lines)
  };
  $('setRows').querySelector('input, select, button').focus();
}
// key bindings: the button waiting for a key shows "Press a key"; that key is taken before anything else sees it (Esc only cancels)
const showKeys = () => { for (const b of $('setRows').querySelectorAll('.keybtn')) { const a = ACTIONS.find(x => x.id === b.dataset.a); b.textContent = b === grab ? 'Press a key or button' : shownKey(a); b.setAttribute('aria-pressed', b === grab); b.setAttribute('aria-label', `${a.label}: ${b.textContent}`); } };
const waiting = () => grab && !$('settings').classList.contains('hidden');
function take(code) {
  if (code !== 'Escape' && refused(code)) { grab.textContent = `Can't use ${keyName(code)}`; return; } // still waiting for a key
  if (code !== 'Escape') { bindKey(grab.dataset.a, code); saveS(); }
  const b = grab; grab = null; showKeys(); b.focus();
}
addEventListener('keydown', e => { if (!waiting()) return; e.preventDefault(); e.stopImmediatePropagation(); take(e.code); }, { capture: true });
let eatClick = false; // the left click that binds a button must not also press whatever it landed on
addEventListener('mousedown', e => { if (!waiting()) return; e.preventDefault(); e.stopImmediatePropagation(); eatClick = e.button === 0; take('Mouse' + e.button); }, { capture: true });
addEventListener('wheel', e => { if (!waiting()) return; e.preventDefault(); take(e.deltaY < 0 ? 'WheelUp' : 'WheelDown'); }, { capture: true, passive: false });
addEventListener('click', e => { if (eatClick) { eatClick = false; e.preventDefault(); e.stopImmediatePropagation(); } }, { capture: true });
addEventListener('mouseup', e => { if (e.button > 2 && !$('settings').classList.contains('hidden')) e.preventDefault(); }); // (side buttons: no browser back / forward while binding)
$('setBtn').onclick = () => { SND.click(); openSettings(); };
const closeSettings = () => { grab = null; $('settings').classList.add('hidden'); opener?.focus?.(); }; // (focus back where it was: keyboard players keep their place)
$('setClose').onclick = () => { SND.back(); closeSettings(); };
let resetArm = 0; // "Reset to defaults" also wipes keys and crosshair: the first click asks, a second within 4 s resets
$('setReset').onclick = () => {
  const b = $('setReset'); clearTimeout(resetArm);
  if (!b.dataset.armed) { b.dataset.armed = 1; b.textContent = 'Click again: reset everything'; resetArm = setTimeout(() => { delete b.dataset.armed; b.textContent = 'Reset to defaults'; }, 4000); return; }
  delete b.dataset.armed; b.textContent = 'Reset to defaults'; Object.assign(S, DEF); saveS(); applyVolume(); applyCross(); openSettings();
};
addEventListener('keydown', e => { if (e.code === 'Escape' && !$('settings').classList.contains('hidden')) closeSettings(); });
