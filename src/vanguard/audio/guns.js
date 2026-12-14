// Weapon sounds. A gun listed in RECORDED plays its real recording (public/assets/sounds/guns/), with the action, brass,
// bolt and pump layered on synthetically; enemies firing it are heard quieter, duller and late (sound travels 343 m/s).
// Guns not recorded yet keep the original synthesised shot.
import { SND, audio, duckAmbience, noise, tone } from './sound.js';
import { V3, angDiff, clamp, rnd } from '../core/util.js';
import { player } from '../game/characters.js';
import { A, camera } from '../render/scene.js';
import { S } from '../core/settings.js';
import { view } from '../core/state.js';
import { worldHit } from '../world/collision.js';

const { AC, sfx, verb } = audio;
// mech [Hz, level, clicks] · tail [reverb level, seconds] (distant shots) · brass casing pitch (0 = none) · bolt / pump delay s
const ACTION = {
  ar: { mech: [3400, .07, 1], tail: [.22, .5], brass: 1 }, br: { mech: [2600, .09, 1], tail: [.3, .75], brass: .85 },
  smg: { mech: [3800, .11, 2], tail: [.13, .3], brass: 1.25 }, smg2: { mech: [2900, .11, 2], tail: [.15, .35], brass: 1.1 },
  lmg: { mech: [1700, .14, 3], tail: [.27, .6], brass: .95 }, dmr: { mech: [2400, .08, 1], tail: [.36, .95], brass: .85 },
  sr: { mech: [0, 0, 0], tail: [.46, 1.5], brass: .7, bolt: .5 }, sg: { mech: [0, 0, 0], tail: [.36, .85], brass: 0, pump: .36 },
  pistol: { mech: [3200, .09, 1], tail: [.16, .38], brass: 1.15 },
};
export const RECORDED = {
  // BigSoundBank s2853 "Rifle: Shot #1" (a shotgun at a clay range) + s0397 "Shot of Winchester Magnum XTR", both CC0
  sg: { near: 'shotgun-close.flac', far: 'shotgun-far.flac' },
  // BigSoundBank s0438 "Shot in .357 Magnum" (studio, CC0); dry: add an outdoor tail so it sits with the field recordings
  pistol: { near: 'pistol-357.flac', dry: true, vol: .35 }, // vol: recordings differ in level; this sits a bit under the shotgun
  // Freesound 427596 "AR15 rifle shot" + 427597 "AR15 rifle shot from 50 yards away" by michorvath, both CC0 (mastered hot: low vol)
  ar: { near: 'ar15-close.flac', far: 'ar15-50yd.flac', vol: .55, farVol: .4 },
  // Freesound 414827 "Gun Version 2 with forward bolt" (9 mm + carbine, real, processed) by SuperPhat, CC0 — trimmed to start at the shot
  smg: { near: 'smg-9mm.flac', vol: .5 },
  // Freesound 410442 "EnfieldRifle" (real WW2 bolt-action, layered) by SuperPhat, CC0
  sr: { near: 'sniper-enfield.flac', vol: .85 }, // the loudest gun in the game
  // no free recording of these: the nearest real one, re-pitched (rate < 1 = deeper / slower) and toned (lp = duller)
  br: { near: 'ar15-close.flac', far: 'ar15-50yd.flac', rate: .84, vol: .62, farVol: .45 },          // 7.62 battle rifle: heavier AR
  dmr: { near: 'ar15-close.flac', far: 'ar15-50yd.flac', rate: .78, vol: .68, farVol: .5, dry: true }, // 7.62 semi: deepest rifle, bigger echo
  smg2: { near: 'smg-9mm.flac', rate: .84, lp: 3200, vol: .58 },                                    // .45 SMG: lower, duller thump
  lmg: { near: 'ar15-close.flac', far: 'ar15-50yd.flac', rate: .92, vol: .58, farVol: .42 },         // 5.56 LMG: AR body + heavy bolt (ACTION)
};
// reload recordings (Freesound, CC0): serøutōnin--deprivəd 725397 M16, 674742 AK-47, 677160 Uzi, 674569 Browning Hi-Power,
// 882671 SPAS-12, 881369 M60; Zott820 370345 Mosin Nagant bolt. Each step = [start, end] seconds inside its file.
const RELOAD_SRC = {
  m16: { file: 'reload-m16.flac', out: [.15, .95], in: [2.1, 2.7], charge: [4.1, 4.9] },
  ak: { file: 'reload-ak47.flac', out: [.05, .55], in: [.8, 1.4] },
  uzi: { file: 'reload-uzi.flac', out: [0, .6], in: [1.5, 2.3], charge: [3, 3.8] },
  hipower: { file: 'reload-hipower.flac', out: [0, .5], in: [.95, 1.75], charge: [3.45, 4] },
  spas: { file: 'reload-spas12.flac', shell: [.72, 1.25], charge: [2.2, 2.95] },
  m60: { file: 'reload-m60.flac', out: [.2, 1.05], in: [2.5, 3.25], charge: [6, 6.7] },
  mosin: { file: 'bolt-mosin.flac', out: [.05, .6], in: [.7, 1.4], bolt: [.05, 1.4], charge: [.05, 1.4] }, // charge: an empty reload ends with the bolt worked
};
// gun → [source, pitch, source of the charging handle when its own recording has none]
const RELOAD = { ar: ['m16'], dmr: ['m16', .9], br: ['ak', 1, 'm16'], lmg: ['m60'], smg: ['uzi'], smg2: ['uzi', .9], pistol: ['hipower'], sg: ['spas'], sr: ['mosin'] };
const reloadBufs = {};
// real suppressed recordings (Freesound, CC0): areniporgen 828790 SIG P226 9 mm, Kodack 257364 silenced SMG,
// areniporgen 737570 MacMillan Tac-50 .50 BMG. gun → [file, pitch, level, length cut s (0 = full)]
const QUIET = { pistol: ['supp-p226.flac', 1, .17, 0], smg: ['supp-smg.flac', 1, .16, 0], smg2: ['supp-smg.flac', .88, .17, 0], // levels: about half the gun's normal shot
  sr: ['supp-tac50.flac', 1, .29, 0], dmr: ['supp-tac50.flac', 1.12, .38, .7], br: ['supp-tac50.flac', 1.18, .36, .45],
  ar: ['supp-tac50.flac', 1.3, .27, .35], lmg: ['supp-tac50.flac', 1.25, .36, .4], sg: ['supp-tac50.flac', 1.05, .4, .6] }; // rifles: the .50, pitched up and shortened
const quietBufs = {};
// casings (Freesound, CC0): Nox_Sound 490309 empty brass on concrete, 5 takes; rammbostein 436070 12-gauge hull on concrete
const BRASS_DROPS = [[0, 1.25], [1.75, 2.7], [3.24, 3.95], [4.4, 5.5], [5.94, 7.05]], casing = {};
const recordings = {}, files = {}; // id → { near, far } decoded AudioBuffers; files: one fetch per file even when guns share it
const load = f => files[f] ||= fetch(A[`sounds/guns/${f}`], { priority: 'low' }).then(r => r.arrayBuffer()).then(a => AC.decodeAudioData(a));
for (const [id, f] of Object.entries(RECORDED)) for (const k of ['near', 'far']) if (f[k])
  load(f[k]).then(b => { (recordings[id] ||= {})[k] = b; });
for (const [k, r] of Object.entries(RELOAD_SRC)) load(r.file).then(b => { reloadBufs[k] = b; });
for (const [id, [f]] of Object.entries(QUIET)) load(f).then(b => { quietBufs[id] = b; });
load('casings-brass.flac').then(b => { casing.brass = b; }); load('casing-12ga.flac').then(b => { casing.hull = b; });
const jit = (v, a = .06) => v * (1 + rnd(-a, a)); // no two shots identical (full-auto must not sound like one copy repeated)
function sample(buf, { vol = .9, delay = 0, pan = 0, lp = 0, hp = 0, cut = 0, rate = 1, from = 0, dur = 0 } = {}) {
  if (AC.state !== 'running') return;
  const t = AC.currentTime + delay, s = AC.createBufferSource(), g = AC.createGain(), p = AC.createStereoPanner(); let n = s;
  s.buffer = buf; s.playbackRate.value = jit(rate, .035);                                                     // slight pitch change per shot
  for (const [type, f] of [['lowpass', lp], ['highpass', hp]]) if (f) { const fl = AC.createBiquadFilter(); fl.type = type; fl.frequency.value = f; n.connect(fl); n = fl; }
  g.gain.setValueAtTime(vol * jit(1, .08), t); if (cut) g.gain.setTargetAtTime(0, t + cut, cut * .4);   // cut: shorten (suppressed = no long report)
  p.pan.value = clamp(pan, -1, 1); n.connect(g).connect(p).connect(sfx); const len = dur || buf.duration - from; s.start(t, from, len); s.stop(t + len / rate + .05); return g;
}
const ringing = {}; // id → gain of the player's previous shot: the next round chokes its ring-out (full-auto stays tight, the last shot rings)
function reload(id, step, delay = 0) { // 'out' | 'in' | 'charge' | 'shell' | 'bolt'
  const [src, rate = 1, chSrc] = RELOAD[id] || RELOAD.ar, k = step === 'charge' && chSrc ? chSrc : src, b = reloadBufs[k], seg = RELOAD_SRC[k][step];
  if (!b) return void ({ out: SND.magOut, in: SND.magIn, charge: SND.charge }[step]?.()); // still loading: the old synthesised step
  if (seg) sample(b, { from: seg[0], dur: seg[1] - seg[0], rate: jit(rate, .03), vol: .38, delay });
}
function actionLayers(V, id) {
  for (let k = 0; k < V.mech[2]; k++) noise(.012, { freq: jit(V.mech[0], .1), type: 'bandpass', q: 3, vol: V.mech[1], delay: .018 + k * .013 }); // action cycling
  if (V.brass && casing.brass) { const [a, z] = BRASS_DROPS[Math.floor(rnd(0, BRASS_DROPS.length))]; sample(casing.brass, { from: a, dur: z - a, rate: jit(V.brass, .05), vol: .22, delay: rnd(.38, .5), pan: rnd(-.25, .4) }); } // real brass, size-pitched
  else if (V.brass) { const d = rnd(.38, .5), f = jit(3100 * V.brass, .08); tone(f, .05, { type: 'triangle', vol: .035, delay: d }); tone(f * 1.3, .04, { type: 'triangle', vol: .022, delay: d + rnd(.06, .1) }); } // brass on the ground
  if (V.bolt && reloadBufs.mosin) reload(id, 'bolt', V.bolt); // real bolt cycle
  else if (V.bolt) { noise(.05, { freq: 1800, type: 'bandpass', q: 2, vol: .13, delay: V.bolt }); noise(.045, { freq: 2500, type: 'bandpass', q: 2, vol: .15, delay: V.bolt + .2 }); tone(620, .03, { vol: .08, delay: V.bolt + .21 }); } // bolt back, forward
  if (V.pump) { noise(.07, { freq: 1300, type: 'bandpass', q: 2, vol: .14, delay: V.pump }); noise(.05, { freq: 1900, type: 'bandpass', q: 2, vol: .15, delay: V.pump + .16 }); tone(380, .04, { vol: .1, delay: V.pump + .17 }); casing.hull ? sample(casing.hull, { rate: jit(1, .05), vol: .18, delay: V.pump + .45, pan: rnd(-.2, .4) }) : tone(220, .06, { vol: .05, delay: V.pump + .45 }); } // pump + the ejected hull hitting the ground
}

function gun(id, quiet = false) {
  const R = recordings[id];
  if (R?.near) { // real recording: suppressed = same shot with the crack and the long report taken out, plus the can's thump
    const V = ACTION[id] || ACTION.ar, { vol: g = 1, rate = 1, lp = 0 } = RECORDED[id];
    ringing[id]?.gain.setTargetAtTime(0, AC.currentTime, .025);
    if (quiet && quietBufs[id]) { const [, qr, qv, qc] = QUIET[id]; ringing[id] = sample(quietBufs[id], { rate: qr, vol: qv, cut: qc }); } // real suppressed recording
    else if (quiet) { ringing[id] = sample(R.near, { lp: 1300, hp: 120, vol: .3 * g, cut: .1, rate }); noise(.07, { freq: 900, to: 220, vol: .12 }); } // (still loading: shaped from the normal shot)
    else { ringing[id] = sample(R.near, { vol: .9 * g, rate, lp }); duckAmbience(); }
    if (RECORDED[id].dry && !quiet) noise(V.tail[1] * 1.6, { freq: 1500, to: 180, vol: V.tail[0] * 1.3, bus: verb, delay: .01 }); // outdoor tail
    actionLayers(V, id); return;
  }
  if (quiet) { noise(.03, { freq: 5000, type: 'highpass', vol: .1 }); noise(.08, { freq: 1200, to: 300, vol: .14 }); tone(110, .06, { to: 60, vol: .12 }); }
  else if (id === 'sg') { noise(.015, { freq: 5000, type: 'highpass', vol: .15 }); tone(90, .18, { to: 35, vol: .7 }); noise(.16, { freq: 2200, to: 200, vol: .65 }); noise(.5, { freq: 1100, to: 180, vol: .25, bus: verb });
    noise(.05, { freq: 1500, type: 'bandpass', vol: .1, delay: .35 }); tone(420, .04, { vol: .08, delay: .42 }); } // pump
  else { noise(.012, { freq: 6000, type: 'highpass', vol: .12 }); tone(150, .09, { to: 45, vol: .55 }); noise(.08, { freq: 3000, to: 400, vol: .5 }); noise(.3, { freq: 1500, to: 250, vol: .18, bus: verb }); }
}
function farShot(pos, id = 'ar') {
  const d = pos.distanceTo(camera.position), rel = angDiff(Math.atan2(-(pos.x - camera.position.x), -(pos.z - camera.position.z)), player.yaw), pan = -Math.sin(rel) * .8, R = recordings[id];
  if (R) { // recorded: quieter, duller and later with distance, more echo far away
    const V = ACTION[id] || ACTION.ar, delay = d / 343, v = clamp(1 - d / 110, .05, 1) * .55, lp = Math.max(500, 6500 - d * 65);
    sample(R.far || R.near, { vol: v * 1.1 * (R.far ? RECORDED[id].farVol ?? 1 : RECORDED[id].vol ?? 1), delay, pan, lp: Math.min(lp, RECORDED[id].lp || 1e9), rate: RECORDED[id].rate || 1 }); noise(V.tail[1] * .9, { freq: Math.min(lp, 900), to: 120, vol: V.tail[0] * v * d / 80, pan, bus: verb, delay }); return;
  }
  const v = clamp(1 - d / 100, .04, 1) * .32, f = Math.max(450, 4200 - d * 55);
  noise(.12, { freq: f, to: f * .3, vol: v, pan }); tone(110, .1, { to: 40, vol: v * .6, pan });
  if (d > 35) noise(.45, { freq: 300, to: 80, vol: v * .5, pan, bus: verb });
}
// footsteps (Freesound, CC0): conleec 149234 boots walking on pavement, SoftDistortionFX 465299 heavy boots running on concrete,
// SoftDistortionFX 398937 boots on a metal grate; OpenGameArt (CC0): mikeask "Steps in wood floor" (opengameart.org/node/83765).
// Each file: single steps in 0.35 s slots, all at the same peak (wood has 7, the others 10). The surface comes from what's underfoot.
const stepBufs = SND.steps = {}, synthStep = SND.step, synthStepAt = SND.stepAt, STEP_SLOTS = { walk: 10, run: 10, metal: 10, wood: 7 };
for (const k of Object.keys(STEP_SLOTS)) fetch(A[`sounds/steps/steps-${k}.flac`], { priority: 'low' }).then(r => r.arrayBuffer()).then(a => AC.decodeAudioData(a)).then(b => { stepBufs[k] = b; });
const _feet = new V3(), DOWN = new V3(0, -1, 0);
export const underfoot = p => worldHit(_feet.set(p.x, p.y + .3, p.z), DOWN, .6)?.surf; // 'concrete' for the ground
function footstep(pos, run, vol, opt) { // false while the files load (caller falls back to the synth step)
  const s = underfoot(pos), k = s === 'metal' || s === 'wood' ? s : run ? 'run' : 'walk', b = stepBufs[k]; if (!b) return false;
  if (view.snowy && k !== s && pos.y < 6) noise(.14, { freq: 3200, to: 1400, type: 'bandpass', q: .7, vol: vol * (run ? 1.6 : 1.2), pan: opt?.pan || 0 }); // Snow: a crunch under the step (outdoor ground)
  sample(b, { vol: vol * (run ? 1.3 : 1), from: (Math.random() * STEP_SLOTS[k] | 0) * .35, dur: .33, rate: run ? 1.05 : 1, ...opt }); return true;
}
SND.step = run => { const k = (S.selfStep ?? 100) / 100; if (k) footstep(player.pos, run, .16 * k) || synthStep(run); }; // Settings → Your footsteps
SND.stepAt = (pos, run) => { // an enemy: quieter and duller with distance, panned to where it is
  const k = (S.stepVol ?? 100) / 100; if (!k) return; // Settings → Enemy footsteps
  const d = pos.distanceTo(camera.position), rel = angDiff(Math.atan2(-(pos.x - camera.position.x), -(pos.z - camera.position.z)), player.yaw);
  footstep(pos, run, clamp(1 - d / 22, 0, 1) * .2 * k, { pan: -Math.sin(rel) * .8, lp: 7000 - d * 220 }) || synthStepAt(pos, run);
};
// bullet impacts (Freesound, CC0): craigsmith 675951 bullets hitting metal targets, Fenodyrie 565914 brick on a concrete block,
// worthahep88 319227/319228 rock hitting wood (made to stand in for bullets), unfa 221528 glass break, cedarstudios 148840 .22 ricochets.
// [file, slot length s, hits in the file, volume, pitch]: each file holds single hits, one per slot
const IMPACT = { concrete: ['impact-concrete.flac', .35, 8, .24, 1.35], metal: ['impact-metal.flac', .6, 8, .2, 1], wood: ['impact-wood.flac', .4, 2, .3, 1.1],
  glass: ['impact-glass.flac', 1.2, 1, .22, 1], rico: ['ricochet.flac', .42, 3, .1, 1] }, impBufs = SND.impacts = {}, synthImpact = SND.impact;
for (const [k, [f]] of Object.entries(IMPACT)) fetch(A[`sounds/impacts/${f}`], { priority: 'low' }).then(r => r.arrayBuffer()).then(a => AC.decodeAudioData(a)).then(b => { impBufs[k] = b; });
function impactAt(k, d, pan, vol = 1) {
  const [, slot, n, v, rate] = IMPACT[k]; sample(impBufs[k], { vol: v * vol * (1 - d / 40), from: (Math.random() * n | 0) * slot, dur: slot * .96, rate: rate * rnd(.92, 1.08),
    pan, delay: d / 343, lp: Math.max(1500, 12000 - d * 260), hp: k === 'concrete' ? 400 : 0 }); // farther = later and duller; concrete: the thud filtered off, the chip left
}
SND.impact = (surf, pos) => {
  const d = pos.distanceTo(camera.position), k = IMPACT[surf] ? surf : 'concrete'; if (d > 40) return;
  if (!impBufs[k]) return synthImpact(surf, pos);
  const rel = angDiff(Math.atan2(-(pos.x - camera.position.x), -(pos.z - camera.position.z)), player.yaw), pan = -Math.sin(rel) * .8;
  impactAt(k, d, pan); if ((k === 'concrete' || k === 'metal') && impBufs.rico && Math.random() < .15) impactAt('rico', d, pan); // now and then a round whines off
};
// bullets passing you (Freesound, CC0): craigsmith 675946 bullets flying overhead (Hollywood mag effects), GO_s0unds123 730351 bullet fly-bys;
// crack.flac: the sharp snaps from 730351, played on very close passes (a supersonic round cracks before it whizzes)
const flyBufs = SND.flybys = {}; let lastWhiz = 0;
for (const k of ['whiz', 'crack']) fetch(A[`sounds/impacts/${k}.flac`], { priority: 'low' }).then(r => r.arrayBuffer()).then(a => AC.decodeAudioData(a)).then(b => { flyBufs[k] = b; });
SND.whiz = (pos, miss) => { // pos: where the round passed closest, miss: how close (m)
  if (!flyBufs.whiz || AC.currentTime - lastWhiz < .09) return; lastWhiz = AC.currentTime; // a burst: not every round, or it turns to mush
  const rel = angDiff(Math.atan2(-(pos.x - camera.position.x), -(pos.z - camera.position.z)), player.yaw), pan = -Math.sin(rel) * .9, v = clamp(1 - miss / 2.5, .15, 1);
  if (miss < 1.2 && flyBufs.crack) sample(flyBufs.crack, { vol: .16 * v, from: (Math.random() * 3 | 0) * .15, dur: .14, pan, hp: 900, rate: rnd(.9, 1.1) });
  sample(flyBufs.whiz, { vol: .3 * v, from: (Math.random() * 6 | 0) * .7, dur: .67, pan, rate: rnd(.88, 1.15), lp: 4000 + v * 8000 });
};
// weapon switch (Freesound, CC0): huddwink 239959 pistol in / out of a leather holster; serutonin-deprivd 719241 a rifle moved and rattled on its sling
const HANDLE = { pistol: ['switch-pistol.flac', .4, [0], [1]], long: ['switch-rifle.flac', .6, [0, 1], [2, 3]] }, handBufs = SND.handling = {}; // [file, slot, put-away takes, bring-up takes]
for (const [k, [f]] of Object.entries(HANDLE)) load(f).then(b => { handBufs[k] = b; });
SND.handle = (id, phase) => { // 'out': putting the gun away, 'in': bringing the next one up
  const k = id === 'pistol' ? 'pistol' : 'long', [, slot, outs, ins] = HANDLE[k], b = handBufs[k];
  if (!b) return tone(900, .03, { type: 'square', vol: .05 });
  const take = (phase === 'out' ? outs : ins)[Math.random() * (phase === 'out' ? outs : ins).length | 0];
  sample(b, { vol: k === 'pistol' ? .3 : .45, from: take * slot, dur: slot * .96, rate: jit(1, .05) });
};
// knife (Freesound, CC0): Shamewap 389690 small knife whoosh + spycrah 471097 knife swing (two swings), minituffy 385966 a knife driven into a swede (the stab)
const knifeBufs = SND.knifeBufs = {};
for (const k of ['swing', 'stab']) load(`knife-${k}.flac`).then(b => { knifeBufs[k] = b; });
SND.knife = phase => { // 'swing' when the knife comes out, 'hit' when it lands in someone
  if (phase === 'swing') { const b = knifeBufs.swing; if (b) sample(b, { vol: .5, from: (Math.random() * 2 | 0) * .45, dur: .43, rate: jit(1, .08), delay: .08 }); else noise(.18, { freq: 1800, to: 600, type: 'bandpass', vol: .06, delay: .08 }); }
  else if (knifeBufs.stab) sample(knifeBufs.stab, { vol: .7, dur: .34, rate: jit(1, .05) });
};
// grenades (Freesound, CC0): loganzsound 876008 a dummy grenade's pin and spoon, loganzsound 874472 metal bouncing on concrete,
// The_Sound_Side 262436 real explosions (two blasts) + qubodup 840508 a big outdoor blast. The explosion also replaces the synth boom of air strikes / mortars.
const nadeBufs = SND.nadeBufs = {}, synthBoom = SND.boom;
for (const k of ['pin', 'bounce']) load(`grenade-${k}.flac`).then(b => { nadeBufs[k] = b; }); load('explosion.flac').then(b => { nadeBufs.boom = b; });
const at3d = pos => { const d = pos.distanceTo(camera.position), rel = angDiff(Math.atan2(-(pos.x - camera.position.x), -(pos.z - camera.position.z)), player.yaw); return [d, -Math.sin(rel) * .8]; };
function boomAt(d, pan = 0, k = 1) { // a real blast: later, quieter and duller with distance, a long rumbling tail
  if (!nadeBufs.boom) return synthBoom(d);
  sample(nadeBufs.boom, { vol: clamp(1.25 - d / 70, .12, 1.1) * k * 1.8, from: (Math.random() * 3 | 0) * 3, dur: 2.9, delay: d / 343, pan, lp: Math.max(900, 16000 - d * 220), rate: jit(1, .06) });
}
SND.boom = d => boomAt(d);
SND.grenade = (phase, pos, speed = 3) => {
  if (phase === 'hiss') { const [d, pan] = at3d(pos); if (d < 40) noise(3.2, { freq: 3800, to: 1400, type: 'bandpass', q: .7, vol: .22 * (1 - d / 40), attack: .04, pan }); return; } // smoke pouring out
  if (phase === 'boom') { const [d, pan] = at3d(pos); return boomAt(d, pan, .95); }
  if (phase === 'bounce') { const [d, pan] = at3d(pos); if (d > 40 || !nadeBufs.bounce) return; return sample(nadeBufs.bounce, { vol: clamp(speed / 12, .1, .5) * (1 - d / 40), from: (Math.random() * 3 | 0) * .45, dur: .42, pan, delay: d / 343, rate: jit(1.05, .1) }); }
  if (nadeBufs.pin) sample(nadeBufs.pin, { vol: phase === 'pin' ? .5 : .35, from: (phase === 'pin' ? Math.random() * 2 | 0 : 2) * .35, dur: .33, rate: jit(1, .05) }); // pin out / spoon flies off
};
// your body (Freesound, CC0): Shamewap 389678 jump landings, boots + gear (6 takes, 0.5 s slots); trettfilms 128227 injured grunts
// (9 takes, 0.55 s slots); JustInvoke 138481 a bullet into flesh. All peak-matched.
const body = SND.body = {}, synthHurt = SND.hurt; let gruntAt = 0, lastGrunt = -1;
for (const k of ['land', 'grunts', 'hit-flesh']) fetch(A[`sounds/body/${k}.flac`], { priority: 'low' }).then(r => r.arrayBuffer()).then(a => AC.decodeAudioData(a)).then(b => { body[k] = b; });
SND.land = v => { if (body.land) sample(body.land, { vol: clamp((v - 2) / 8, .25, .7), from: (Math.random() * 6 | 0) * .5, dur: .48, rate: jit(1, .04) }); }; // v: fall speed m/s (a jump lands at ~5)
SND.hurt = () => { // the hit, and a grunt (not on every bullet of a burst)
  if (!body['hit-flesh']) return synthHurt();
  sample(body['hit-flesh'], { vol: .45, rate: jit(1, .08) });
  if (!body.grunts || AC.currentTime < gruntAt) return; gruntAt = AC.currentTime + rnd(.9, 1.6);
  let i; do i = Math.random() * 9 | 0; while (i === lastGrunt); lastGrunt = i;
  sample(body.grunts, { vol: .22, from: i * .55, dur: .53, delay: .05 });
};
Object.assign(SND, { gun, farShot, reload, recordings, quietRecordings: quietBufs, casings: casing }); // recordings: exposed so dev tools can audition a file
