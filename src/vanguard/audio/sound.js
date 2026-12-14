// Procedural Web Audio: synth helpers + every game sound (menu sounds are recordings, with synth fallbacks).
import { S } from '../core/settings.js';
import { angDiff, clamp } from '../core/util.js';
import { player } from '../game/characters.js';
import { A, camera } from '../render/scene.js';

// =====================================================================
// AUDIO — layered, procedural (menu clicks recorded)
// =====================================================================
const AC = new (window.AudioContext || window.webkitAudioContext)();
const master = AC.createGain(); master.connect(AC.destination);
const sfx = AC.createGain(), muffle = AC.createBiquadFilter(); muffle.frequency.value = 20000; const fxOut = AC.createGain(); sfx.connect(muffle).connect(fxOut).connect(master); // fxOut: Settings → Effects volume (after the muffle, so the echo and ambience follow it too) // muffle: low health closes it (setMuffle)
const uiBus = AC.createGain(); uiBus.gain.value = .8; uiBus.connect(master);
const musicBus = AC.createGain(); musicBus.gain.value = .6; musicBus.connect(master);
// Reverb: tails sent to `verb` play through the outdoor or the small-room impulse; indoors, everything on sfx also gets
// a share of the room (walls close by). setIndoor cross-fades the two in ~0.3 s.
const verb = AC.createGain(), roomSend = AC.createGain(); roomSend.gain.value = 0; sfx.connect(roomSend);
const openIR = AC.createConvolver(), roomIR = AC.createConvolver(), openG = AC.createGain(), roomG = AC.createGain(); roomG.gain.value = 0;
const verbOut = AC.createGain(); verbOut.gain.value = .5; verbOut.connect(muffle); // (to the muffle, not sfx: sfx feeds roomSend, that would loop)
verb.connect(openIR).connect(openG).connect(verbOut); verb.connect(roomIR); roomSend.connect(roomIR); roomIR.connect(roomG).connect(verbOut);
{ const len = AC.sampleRate * .7, b = AC.createBuffer(2, len, AC.sampleRate); // outdoor: a soft 0.7 s wash until the recording loads
  for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3); }
  openIR.buffer = b; }
// outdoor impulse: Cthonophonic "Canyon Soundings", Site E Wide (KVR, CC0), folded to stereo and cut to 2 s
fetch(A['sounds/reverb/ir-canyon.flac'], { priority: 'low' }).then(r => r.arrayBuffer()).then(a => AC.decodeAudioData(a)).then(b => { openIR.buffer = b; }).catch(() => {});
roomIR.buffer = smallRoom(AC.sampleRate);
export function smallRoom(sr, rt60 = .45) { // generated small-room impulse: a few early reflections off near walls, then a dense tail that loses its highs as it decays
  const len = Math.floor(sr * rt60 * 1.1), b = AC.createBuffer(2, len, sr);
  for (let c = 0; c < 2; c++) {
    const d = b.getChannelData(c); let lp = 0;
    for (let i = 0; i < len; i++) { const t = i / sr, k = Math.min(.95, .15 + t * 2.2); // one-pole lowpass closing over time
      lp += (1 - k) * ((Math.random() * 2 - 1) - lp); d[i] = lp * Math.exp(-6.91 * t / rt60) * Math.min(1, t / .006); }
    for (const [ms, g] of [[2.9, .7], [4.7, .55], [7.3, .45], [11.1, .35], [13.8, .3], [17.6, .22]]) { const i = Math.floor((ms + (c ? 1.3 : 0) * Math.random()) * sr / 1000); d[i] += (c ? -g : g) * (Math.random() < .5 ? -1 : 1); }
    let p = 0; for (const v of d) p = Math.max(p, Math.abs(v)); for (let i = 0; i < len; i++) d[i] /= p;
  }
  return b;
}
let indoor = false; const ROOM_SEND = 3; // room ~10 dB under the dry sound (measured on the rifle shot and a footstep)
export function setIndoor(on) { // listener under a roof / between close walls (render/loop.js asks every frame)
  if (on === indoor) return; indoor = on; const t = AC.currentTime;
  ambIn.gain.setTargetAtTime(on ? .5 : 1, t, .1); ambLp.frequency.setTargetAtTime(on ? 700 : 20000, t, .1);
  openG.gain.setTargetAtTime(on ? 0 : 1, t, .1); roomG.gain.setTargetAtTime(on ? 1 : 0, t, .1); roomSend.gain.setTargetAtTime(on ? ROOM_SEND : 0, t, .1); // τ .1 → ~95 % in 0.3 s
}
let muffleK = 0;
export function setMuffle(k) { // 0 = clear … 1 = near death: the world's sounds close down to ~800 Hz (your heartbeat and the menus stay clear)
  k = Math.round(k * 20) / 20; if (k === muffleK) return; muffleK = k; muffle.frequency.setTargetAtTime(20000 * Math.pow(800 / 20000, k), AC.currentTime, .12);
}
// ambience (Freesound, CC0): Gutek 486656 wind and distant city traffic, a 40 s seamless loop. Only under a match; indoors it's
// quieter and dull (through the walls); your own unsuppressed shots dip it for a moment (duckAmbience).
const ambIn = AC.createGain(), ambLp = AC.createBiquadFilter(), amb = AC.createGain(); amb.gain.value = 0; ambLp.frequency.value = 20000;
ambIn.connect(ambLp).connect(amb).connect(muffle); // (not sfx: the indoor room reverb would wash it)
fetch(A['sounds/ambience/city-wind.flac'], { priority: 'low' }).then(r => r.arrayBuffer()).then(a => AC.decodeAudioData(a)).then(b => { const s = AC.createBufferSource(); s.buffer = b; s.loop = true; s.connect(ambIn); s.start(); }).catch(() => {});
export const rainLoop = () => { const b = AC.createBuffer(1, AC.sampleRate * 3, AC.sampleRate), d = b.getChannelData(0), s = AC.createBufferSource(), f = AC.createBiquadFilter(), g = AC.createGain(); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; s.buffer = b; s.loop = true; f.type = 'bandpass'; f.frequency.value = 2200; f.Q.value = .5; g.gain.value = .3; s.connect(f).connect(g).connect(ambIn); s.start(); }; // Rain: a steady hiss on the ambience bus (fades with it, dull indoors)
let ambOn = false; const AMB = .45;
export function setAmbience(on) { if (on === ambOn) return; ambOn = on; amb.gain.cancelScheduledValues(AC.currentTime); amb.gain.setTargetAtTime(on ? AMB : 0, AC.currentTime, on ? .8 : .25); }
export function duckAmbience() { if (!ambOn) return; const t = AC.currentTime; amb.gain.cancelScheduledValues(t); amb.gain.setTargetAtTime(AMB * .4, t, .01); amb.gain.setTargetAtTime(AMB, t + .08, .5); }
const hitBus = AC.createGain(); hitBus.connect(sfx); // hit sounds go through here (Settings → Hit sound volume)
export const audio = { AC, master, sfx, verb }; // weapon voices (guns.js) and dev recording build on these
let muted = false; export const toggleMute = () => { muted = !muted; applyVolume(); return muted; }; // M: mute for this visit (not saved)
export const applyVolume = () => { master.gain.value = (document.hidden && S.bgMute) || muted ? 0 : S.volume; // Settings → Mute in background: silent while the tab is hidden or minimised
  fxOut.gain.value = S.sfxVol; uiBus.gain.value = .8 * S.uiVol; musicBus.gain.value = .6 * S.uiVol * (S.musicVol ?? 1); }; // effects: guns, steps, blasts (and their echo); menu & cues: clicks, countdown, results jingles
document.addEventListener('visibilitychange', () => applyVolume());
applyVolume();
const unlock = () => { if (AC.state !== 'running') AC.resume(); };
addEventListener('pointerdown', unlock); addEventListener('keydown', unlock);
const noiseBuf = AC.createBuffer(1, AC.sampleRate * 2, AC.sampleRate);
{ const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
function out(bus, pan) { if (!pan) return bus; const p = AC.createStereoPanner(); p.pan.value = clamp(pan, -1, 1); p.connect(bus); return p; }
function env(g, t, vol, attack, dur) { g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(vol, .0002), t + attack); g.gain.exponentialRampToValueAtTime(.0001, t + dur); }
export function tone(freq, dur = .2, { to, type = 'sine', vol = .25, delay = 0, attack = .004, pan = 0, bus = sfx } = {}) {
  if (AC.state !== 'running') return;
  const t = AC.currentTime + delay, o = AC.createOscillator(), g = AC.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t); if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
  env(g, t, vol, attack, dur); o.connect(g).connect(out(bus, pan)); o.start(t); o.stop(t + dur + .05);
}
export function noise(dur = .3, { freq = 1000, to, type = 'lowpass', vol = .3, delay = 0, attack = .003, q = 1, pan = 0, bus = sfx } = {}) {
  if (AC.state !== 'running') return;
  const t = AC.currentTime + delay, s = AC.createBufferSource(), f = AC.createBiquadFilter(), g = AC.createGain();
  s.buffer = noiseBuf; s.loop = true; f.type = type; f.Q.value = q;
  f.frequency.setValueAtTime(freq, t); if (to) f.frequency.exponentialRampToValueAtTime(to, t + dur);
  env(g, t, vol, attack, dur); s.connect(f).connect(g).connect(out(bus, pan)); s.start(t, Math.random()); s.stop(t + dur + .05);
}
function loop(freq) {
  const o = AC.createOscillator(), g = AC.createGain(); o.frequency.value = freq; g.gain.value = 0;
  o.connect(g).connect(musicBus); o.start();
  return v => g.gain.setTargetAtTime(v, AC.currentTime, .6);
}
export const pad = [loop(110), loop(164.81), loop(220), loop(329.6)];
let hoverT = 0;
// menu sounds: Kenney "UI Audio" (CC0, public/assets/sounds/ui); the synth versions play until a file has loaded
const uiBufs = {};
for (const k of ['hover', 'click', 'confirm', 'back']) fetch(A[`sounds/ui/${k}.flac`]).then(r => r.arrayBuffer()).then(a => AC.decodeAudioData(a)).then(b => { uiBufs[k] = b; });
function ui(k, vol) { const b = uiBufs[k]; if (!b || AC.state !== 'running') return !!b; const s = AC.createBufferSource(), g = AC.createGain(); s.buffer = b; g.gain.value = vol; s.connect(g).connect(uiBus); s.start(); return true; }
export const SND = {
  cook(late) { tone(late ? 1900 : 1500, .03, { type: 'square', vol: .05, bus: uiBus }); }, // grenade cook tick
  count(n) { tone(n === 1 ? 1320 : 880, .07, { type: 'triangle', vol: .09, bus: uiBus }); }, // respawn countdown: 3, 2 … and a higher 1
  medal() { tone(1175, .07, { type: 'triangle', vol: .08, bus: uiBus }); tone(1568, .11, { type: 'triangle', vol: .08, delay: .07, bus: uiBus }); }, // a short rising two-note chime with each medal
  hover() { const n = performance.now(); if (n - hoverT < 80) return; hoverT = n; if (!ui('hover', .25)) noise(.012, { freq: 2600, type: 'highpass', vol: .03, bus: uiBus }); },
  click() { if (!ui('click', .45)) { tone(200, .045, { to: 120, vol: .14, bus: uiBus }); noise(.01, { freq: 3000, type: 'highpass', vol: .05, bus: uiBus }); } },
  confirm() { tone(130, .12, { to: 70, vol: .12, bus: uiBus }); // a low thump under it, for weight
    if (!ui('confirm', .5)) { tone(520, .07, { to: 880, type: 'triangle', vol: .1, bus: uiBus }); noise(.03, { freq: 1800, type: 'bandpass', vol: .06, bus: uiBus }); } },
  back() { if (!ui('back', .4)) { tone(420, .06, { to: 260, type: 'triangle', vol: .08, bus: uiBus }); noise(.012, { freq: 2400, type: 'highpass', vol: .04, bus: uiBus }); } },
  bomb(kind, pos) { // Search & Destroy: the charge being armed / worked on / counting down, heard from where it is (a little always, so the fuse is never silent)
    const d = pos.distanceTo(camera.position), rel = angDiff(Math.atan2(-(pos.x - camera.position.x), -(pos.z - camera.position.z)), player.yaw), k = Math.max(.12, 1 - d / 45), pan = -Math.sin(rel) * .7 * Math.min(1, d / 3);
    if (kind === 'key') { tone([1180, 1320, 1480, 1240][Math.random() * 4 | 0], .06, { type: 'square', vol: .07 * k, pan }); noise(.008, { freq: 4000, type: 'highpass', vol: .05 * k, pan }); } // a keypad press
    else if (kind === 'armed') { tone(140, .14, { to: 70, vol: .16 * k, pan }); tone(880, .09, { type: 'square', vol: .09 * k, pan, delay: .06 }); tone(1760, .16, { type: 'square', vol: .09 * k, pan, delay: .17 }); }
    else if (kind === 'beep') tone(1650, .07, { vol: .14 * k, type: 'square', pan });
    else if (kind === 'alarm') for (let i = 0, t = 0; i < 16; i++, t += .12 - i * .0045) tone(1000 * 1.075 ** i, .06, { type: 'square', vol: .13 * k, pan, delay: t }); // the last second and a half: beeps climbing in pitch and closing up
    else if (kind === 'tool') { noise(.05, { freq: 2600, type: 'bandpass', q: 1.6, vol: .28 * k, pan }); tone(2200 + Math.random() * 900, .05, { type: 'triangle', vol: .1 * k, pan, delay: .015 }); tone(180, .04, { vol: .08 * k, pan }); } // prying, a screwdriver on the casing
    else if (kind === 'snip') { noise(.035, { freq: 5200, type: 'bandpass', q: 3, vol: .2 * k, pan }); tone(2600, .05, { to: 1400, type: 'triangle', vol: .06 * k, pan }); tone(900, .6, { to: 160, vol: .1 * k, pan, delay: .12 }); } // the wire, then the readout powering down
  },
  stepAt(pos, run) { // an enemy footstep: quieter with distance, panned to where it is
    const d = pos.distanceTo(camera.position), rel = angDiff(Math.atan2(-(pos.x - camera.position.x), -(pos.z - camera.position.z)), player.yaw);
    noise(.05, { freq: run ? 1300 : 950, type: 'bandpass', vol: clamp(1 - d / 22, 0, 1) * (run ? .08 : .05), q: 1.5, pan: -Math.sin(rel) * .8 });
  },
  impact(surf, pos) {
    const d = pos.distanceTo(camera.position); if (d > 40) return; const v = (1 - d / 40);
    if (surf === 'metal') tone(2800 + Math.random() * 800, .14, { type: 'triangle', vol: .05 * v });
    else if (surf === 'wood') { tone(240, .06, { to: 120, vol: .08 * v }); noise(.05, { freq: 900, vol: .06 * v }); }
    else noise(.05, { freq: 3500, type: 'highpass', vol: .05 * v });
  },
  flesh(dmg, d, kill, pan = 0, k = 1) { // your round landing in a body: a thud weighted by the hit (a pistol slaps, a rifle thumps, a sniper / full shotgun hit punches), later and duller with distance; a long-range kill (35 m+) adds a muffled far-off thud through the reverb
    const w = clamp(dmg / 60, .4, 1.1), v = clamp(1 - d / 70, .3, 1) * k, at = d / 343;
    tone(175 - 45 * w, .07 + .05 * w, { to: 70 - 15 * w, vol: .28 * w * v, delay: at, pan }); noise(.045 + .03 * w, { freq: (1100 - 350 * w) * (1 - d / 120), type: 'bandpass', q: .9, vol: .25 * w * v, delay: at, pan });
    if (kill && d >= 35) { noise(.6, { freq: 420, to: 110, vol: .14, delay: at + .04, attack: .01, bus: verb }); tone(62, .4, { to: 40, vol: .1, delay: at + .04, bus: verb }); }
  },
  fleshAt(pos, dmg) { // someone else's round landing in a body near you (bots shooting each other): the same thud, softer, from where it happened, gone past 45 m
    const d = pos.distanceTo(camera.position); if (d > 45) return;
    const rel = angDiff(Math.atan2(-(pos.x - camera.position.x), -(pos.z - camera.position.z)), player.yaw); this.flesh(dmg, d, false, -Math.sin(rel) * .8, .55 * (1 - d / 45));
  },
  hit(kind) {
    if (S.hitSnd === 'off') return; hitBus.gain.value = (S.hitVol ?? 100) / 100; // Settings: Hit sound, Hit sound volume
    if (S.hitSnd === 'pop' && kind === 'body') { tone(900, .045, { to: 520, type: 'sine', vol: .1, bus: hitBus }); return; } // a low soft pop instead of the buzz
    if (S.hitSnd === 'tick' && kind === 'body') { tone(4200, .018, { type: 'sine', vol: .09, bus: hitBus }); noise(.012, { freq: 7000, type: 'highpass', vol: .06, bus: hitBus }); return; } // a short bright click instead of the buzz
    if (kind === 'headkill') { tone(3400, .2, { type: 'triangle', vol: .14, bus: hitBus }); tone(5100, .12, { type: 'sine', vol: .06, bus: hitBus }); noise(.03, { freq: 6000, type: 'highpass', vol: .09, bus: hitBus }); tone(1600, .05, { type: 'triangle', vol: .11, delay: .06, bus: hitBus }); tone(2400, .1, { type: 'triangle', vol: .11, delay: .11, bus: hitBus }); tone(95, .22, { to: 50, vol: .3, bus: hitBus }); } // the helmet dink, the kill chirp after it, a low thump under both
    else if (kind === 'kill') { tone(1600, .05, { type: 'triangle', vol: .12, bus: hitBus }); tone(2400, .09, { type: 'triangle', vol: .12, delay: .05, bus: hitBus }); }
    else if (kind === 'head') { tone(3400, .16, { type: 'triangle', vol: .13, bus: hitBus }); tone(5100, .1, { type: 'sine', vol: .06, bus: hitBus }); noise(.03, { freq: 6000, type: 'highpass', vol: .08, bus: hitBus }); } // metallic helmet dink: ringing body + overtone + click
    else tone(2200, .035, { type: 'square', vol: .05, bus: hitBus });
  },
  heart(k) { tone(58, .11, { to: 42, vol: .32 * k, bus: master }); tone(52, .09, { to: 40, vol: .22 * k, delay: .17, bus: master }); }, // lub-dub, under the muffle
  hurt() { tone(120, .12, { to: 70, vol: .25 }); noise(.08, { freq: 600, vol: .15 }); },
  low() { tone(2600, .015, { type: 'square', vol: .03 }); }, // a round fired from a nearly empty magazine
  dry() { tone(1800, .02, { type: 'square', vol: .05 }); },
  step(run) { noise(.05, { freq: run ? 1400 : 1000, type: 'bandpass', vol: run ? .07 : .04, q: 1.5 }); },
  magOut() { noise(.05, { freq: 2000, type: 'bandpass', vol: .1 }); tone(420, .04, { vol: .06 }); },
  magIn() { tone(300, .05, { vol: .12 }); noise(.06, { freq: 1500, vol: .1 }); },
  charge() { noise(.04, { freq: 3500, type: 'highpass', vol: .12 }); tone(900, .03, { vol: .08, delay: .07 }); },
  countdown(n) { tone(300 + (3 - n) * 80, .2, { vol: .15, bus: uiBus }); },
  go() { tone(880, .4, { type: 'triangle', vol: .18, bus: uiBus }); },
  ready() { [660, 880, 1320].forEach((f, i) => tone(f, .18, { type: 'triangle', vol: .12, delay: i * .07, bus: uiBus })); },
  uav() { tone(400, 1.2, { to: 1600, type: 'sine', vol: .08 }); tone(1600, .6, { to: 400, vol: .05, delay: 1.1 }); },
  jets() { noise(2.4, { freq: 300, to: 3000, type: 'bandpass', vol: .3, attack: .8, q: .7 }); },
  boom(d) { const v = clamp(1.2 - d / 60, .15, 1); noise(1.6, { freq: 900, to: 40, vol: .9 * v, attack: .005 }); tone(55, 1.2, { to: 25, vol: .8 * v }); noise(1.2, { freq: 500, to: 60, vol: .4 * v, bus: verb, delay: .05 }); },
  minigun() { noise(.05, { freq: 2500, to: 600, vol: .22 }); tone(95, .05, { to: 60, vol: .2 }); },
  victory() { [523, 659, 784].forEach((f, i) => tone(f, .6, { type: 'triangle', vol: .15, delay: i * .14, bus: musicBus })); },
  defeat() { tone(392, 1.2, { to: 260, type: 'triangle', vol: .14, bus: musicBus }); },
  levelUp() { [523, 659, 784, 1047].forEach((f, i) => tone(f, .5, { type: 'triangle', vol: .14, delay: i * .1, bus: uiBus })); },
};
