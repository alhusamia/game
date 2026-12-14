// Keyboard / mouse input and pointer lock.
import { S } from '../core/settings.js';
import { mapKey } from '../config/keys.js';
import { match, view } from '../core/state.js';
import { $, clamp, lerp } from '../core/util.js';
import { player } from '../game/characters.js';
import { KS, banner, resetStreaks } from '../game/killstreaks.js';
import { toggleMute } from '../audio/sound.js';
import { G, W } from '../game/loadout.js';
import { toDeploy } from '../ui/screens.js';
import { openSettings } from '../ui/settings.js';
import { NET, leaveRoom } from '../net/sync.js';
import { camera } from '../render/scene.js';

const keys = new Set(); export const tapped = new Set();
export const k = (...c) => c.some(x => keys.has(x)), tap = c => tapped.has(c);


// =====================================================================
// INPUT
// =====================================================================
const canvas = $('game');
const locked = () => document.pointerLockElement === canvas || window.__testNoLock === true; // tests run without pointer lock
export const lock = () => canvas.requestPointerLock?.();
addEventListener('keydown', e => {
  const c = mapKey(e.code); // the player's key bindings (Settings): the game reads each action's default key
  if (inMatch() && ['Space', 'Tab', 'ArrowUp', 'ArrowDown', 'AltLeft', 'AltRight'].some(x => x === c || x === e.code)) e.preventDefault(); // menus keep normal Tab navigation
  if (!c) return;
  const typing = e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement;
  if (!e.repeat && !typing) press(c, true);
  if (c === 'KeyG' && !e.repeat && !typing && inMatch() && S.mapToggle) view.bigMap = !view.bigMap; // Settings → Big map: toggle
  if (c === 'KeyU' && !e.repeat && !typing && inMatch()) $('hud').classList.toggle('nohud'); // a clean view (the next match starts with it shown)
  if (c === 'KeyM' && !e.repeat && !typing) banner(toggleMute() ? 'SOUND OFF · M TO TURN BACK ON' : 'SOUND ON');
});
addEventListener('keyup', e => { const c = mapKey(e.code); if (c) press(c, false); });
// one path for keys and mouse buttons: c is the action's default code (config/keys.js), so Fire / Aim can sit on a key and any action on a mouse button
function press(c, on) {
  if ((c === 'Mouse0' || c === 'Mouse2') && view.spec) { if (on) view.specStep = c === 'Mouse0' ? 1 : -1; return; } // spectating (S&D): switch teammate
  if (c === 'Mouse0') { W.firing = on && inMatch() && !match.paused; if (W.firing) W.pull = true; return; } // pull is remembered so a quick tap always fires
  if (c === 'Mouse2') { if (!S.adsToggle) W.adsHeld = on && inMatch() && !match.paused; else if (on) W.adsHeld = !W.adsHeld && inMatch() && !match.paused; return; } // toggle: a press flips aim, release does nothing
  if (on && S.adsToggle && (c === 'AltLeft' || c === 'AltRight')) W.adsHeld = false; // sprinting drops a toggled aim
  if (!on) { keys.delete(c); if (c === 'Tab' && !S.boardToggle) $('board').classList.add('hidden'); return; }
  if (inMatch() && !match.paused) tapped.add(c); keys.add(c); // menu / pause / text-field keys never leak into the match
  if (c === 'Tab' && inMatch()) $('board').classList.toggle('hidden', S.boardToggle && !$('board').classList.contains('hidden')); // Settings → Toggle scoreboard: a second press hides it
}
addEventListener('blur', () => { keys.clear(); W.firing = W.adsHeld = false; });
addEventListener('mousemove', e => {
  if (!locked() || !player.alive || match.paused) return;
  if (KS.missile) { const k = .0016 * S.sens, m = KS.missile; m.yaw -= e.movementX * k; m.pitch = clamp(m.pitch - e.movementY * k * (S.invert ? -1 : 1), -1.55, -.35); return; }
  if (KS.chopper) { const k = .0018 * S.sens; KS.chopper.yaw -= e.movementX * k; KS.chopper.pitch = clamp(KS.chopper.pitch - e.movementY * k * (S.invert ? -1 : 1), -1.45, -.12); return; }
  const s = .0022 * S.sens * lerp(1, G.scope ? S.scopeSens * (W.zoom2 ? .5 : 1) : S.ads, W.ads) * (W.stunT > 0 ? .35 : 1); // stunned: heavy aim
  player.yaw -= e.movementX * s; player.pitch = clamp(player.pitch - e.movementY * s * (S.sensY ?? 1) * (S.invert ? -1 : 1), -1.5, 1.5); // (Settings → Vertical sensitivity)
  view.swayX = clamp(view.swayX - e.movementX * .0004, -.035, .035); view.swayY = clamp(view.swayY + e.movementY * .0004, -.035, .035);
});
canvas.addEventListener('mousedown', e => { if (!inMatch()) return; if (!locked()) return lock(); const c = mapKey('Mouse' + e.button); if (c) press(c, true); });
addEventListener('mouseup', e => { if (e.button > 2 && inMatch()) e.preventDefault(); const c = mapKey('Mouse' + e.button); if (c) press(c, false); }); // (side buttons: no browser back / forward mid-match)
addEventListener('contextmenu', e => e.preventDefault());
addEventListener('wheel', e => { if (!inMatch() || !locked() || Math.abs(e.deltaY) <= 2) return; const raw = e.deltaY < 0 ? 'WheelUp' : 'WheelDown', c = mapKey(raw) ?? (G.scope && W.ads > .9 ? raw : null); if (c) { press(c, true); press(c, false); } }, { passive: true }); // a wheel notch is a tap · scoped in, it still steps the 2× zoom when weapon swap was moved off the wheel
const inMatch = () => ['countdown', 'live', 'ending'].includes(match.state);
document.addEventListener('pointerlockchange', () => {
  if (!locked() && inMatch() && match.state !== 'ending' && !KS.selecting) { match.paused = true; W.firing = W.adsHeld = false; $('pause').classList.remove('hidden'); $('pPhoto').hidden = NET.on; }
});
let resuming = false; // unpause only once the mouse is actually captured (browsers refuse a re-lock right after Esc)
const unpause = () => { if (view.photo) photo(false); resuming = false; match.paused = false; $('pause').classList.add('hidden'); };
$('resume').onclick = () => { if (locked()) return unpause(); resuming = true; lock(); };
document.addEventListener('pointerlockchange', () => { if (locked() && resuming) unpause(); });
const confirmed = (b, ask) => { if (b.dataset.armed) return true; const was = b.textContent; b.dataset.armed = 1; b.textContent = ask; setTimeout(() => { delete b.dataset.armed; b.textContent = was; }, 3000); return false; }; // a second click within 3 s: a stray click doesn't throw the match away
$('restart').onclick = () => { if (NET.on || !confirmed($('restart'), 'Click again to restart')) return; leave(); $('deployBtn').onclick(); }; // offline: leave without recording it, then deploy again (same map, mode and class)
$('quit').onclick = () => { if (confirmed($('quit'), NET.host && NET.conns.size ? 'Click again: this ends the match for everyone' : 'Click again to leave')) leave(); };
const leave = () => { if (view.photo) photo(false); if (NET.on) leaveRoom(); $('pause').classList.add('hidden'); match.paused = false; resetStreaks(); if (view.playerBody) view.playerBody.visible = false; player.mesh = null; toDeploy(); };
$('pSet').onclick = () => openSettings();
const photo = on => { view.photo = on ? { pos: camera.position.clone(), yaw: camera.rotation.y, pitch: camera.rotation.x } : null; $('pause').classList.toggle('hidden', on); $('photoHint').classList.toggle('hidden', !on); document.body.classList.toggle('photo', on); }; // a free camera over the paused match (offline)
$('pPhoto').onclick = () => { if (!NET.on) photo(true); };
// gamepad (standard layout), in a match: left stick moves, right stick looks; RT fire, LT aim, A jump, B crouch, X reload, Y swap, RB lethal, LB smoke, L3 sprint, R3 knife,
// D-pad up / right / down: killstreaks 1-3, View: scoreboard, Menu: pause / resume. Menus stay mouse and keyboard
const PAD = { 0: 'Space', 1: 'KeyC', 2: 'KeyR', 3: 'KeyQ', 4: 'Digit5', 5: 'Digit4', 6: 'Mouse2', 7: 'Mouse0', 8: 'Tab', 10: 'AltLeft', 11: 'Digit3', 12: 'Digit6', 15: 'Digit7', 13: 'Digit8' };
let padWas = {};
export function padStep(h) {
  const p = [...(navigator.getGamepads?.() || [])].find(g => g?.connected); if (!p) return;
  const bt = i => !!(p.buttons[i]?.pressed || p.buttons[i]?.value > .4), now = {}; for (const i in PAD) now[PAD[i]] = bt(+i);
  const [lx = 0, ly = 0, rx = 0, ry = 0] = p.axes; Object.assign(now, { KeyW: ly < -.35, KeyS: ly > .35, KeyA: lx < -.35, KeyD: lx > .35, menu: bt(9) });
  if (now.menu && !padWas.menu && inMatch() && match.state !== 'ending') { if (match.paused) unpause(); else { match.paused = true; W.firing = W.adsHeld = false; $('pause').classList.remove('hidden'); $('pPhoto').hidden = NET.on; } } // (no mouse capture needed to play on a pad)
  for (const c in now) if (c !== 'menu' && now[c] !== !!padWas[c]) press(c, now[c]); padWas = now;
  if (!inMatch() || match.paused || !player.alive || KS.missile || KS.chopper) return;
  const cv = v => Math.abs(v) < .12 ? 0 : Math.sign(v) * ((Math.abs(v) - .12) / .88) ** 2, s = 3.2 * S.sens * lerp(1, G.scope ? S.scopeSens : S.ads, W.ads) * (W.stunT > 0 ? .35 : 1) * h; // a curve for fine aim; full tilt about 180° a second at sensitivity 1
  player.yaw -= cv(rx) * s; player.pitch = clamp(player.pitch - cv(ry) * s * (S.sensY ?? 1) * (S.invert ? -1 : 1), -1.5, 1.5);
}
addEventListener('gamepadconnected', () => { if (inMatch()) banner('CONTROLLER CONNECTED'); });
addEventListener('keydown', e => { if (view.photo && e.code === 'Escape') photo(false); });
addEventListener('mousemove', e => { const f = view.photo; if (f && e.buttons & 1) { f.yaw -= e.movementX * .004; f.pitch = clamp(f.pitch - e.movementY * .004, -1.5, 1.5); } });
$('pFull').onclick = () => document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen().catch(() => {}); // the pause menu's Full screen (Esc leaves it too)
document.addEventListener('fullscreenchange', () => { $('pFull').textContent = document.fullscreenElement ? 'Exit full screen' : 'Full screen'; });
