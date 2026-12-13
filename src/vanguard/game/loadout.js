// Saved classes, equipped weapon state, perks in effect, weapon switching.
import * as THREE from 'three';
import { SND } from '../audio/sound.js';
import { DEF_CLASSES, KSR, PERKS, STREAKS } from '../config/loadouts.js';
import { GRENADE, SMOKE } from '../config/tuning.js';
import { WEAPONS, stats } from '../config/weapons.js';
import { LADDER, MODE } from '../config/modes.js';
import { S, prof } from '../core/settings.js';
import { $, V3, esc } from '../core/util.js';
import { match } from '../core/state.js';
import { NET } from '../net/net.js';
import { attachFlash, buildViewmodel, vm } from '../render/viewmodel.js';

export let G = stats('ar'); // the player's equipped weapon (composited stats)
export const SLOT = [{ G: stats('ar'), mag: 30, reserve: 120 }, { G: stats('pistol'), mag: 12, reserve: 48 }]; export let cur = 0;
export const W = { inspectT: 0, idleT: 0, mag: 30, reserve: 120, switchT: 0, switchTo: 0, swapped: true, fireCd: 0, reloadT: 0, reloadDur: 0, reloadEmpty: false, magOutDone: false, magInDone: false, chDone: false,
  bloom: 0, ads: 0, adsHeld: false, firing: false, shots: 0, burstPitch: 0, returnLeft: 0, returnRate: 0, lastShot: -9, sprintT: 9, kick: 0, slideT: 0, slideDir: new V3(), steps: 0, bobT: 0, prevBobT: 0, meleeT: 0, meleeHit: false, meleeN: 0, meleeTarget: null, gren: 2, grenT: 0, grenPin: false, grenOut: false };
export const CLASSES = JSON.parse(localStorage.getItem('vanguard-classes') || 'null') || structuredClone(DEF_CLASSES);
export const saveC = () => localStorage.setItem('vanguard-classes', JSON.stringify(CLASSES));
for (const [i, c] of CLASSES.entries()) { c.perks ||= { ...DEF_CLASSES[i % 3].perks }; c.streaks ||= [...DEF_CLASSES[i % 3].streaks]; } // classes saved before perks existed
export let PK = new Set(), MYSTREAKS = ['uav', 'care', 'air'];
export const has = id => PK.has(id);
export const streakCost = id => STREAKS[id].kills - (has('hard') ? 1 : 0);
export const unlocked = wid => S.allGuns || prof.level >= WEAPONS[wid].unlock; // (Settings › Free weapons: no level needed)
export const ONLY = { sr: 'Snipers', sg: 'Shotguns', pistol: 'Pistols', knife: 'Knives' }; // Play → Weapons: everyone on one kind of gun (offline)
export const lethal = () => (CLASSES[S.cls] || CLASSES[0]).lethal || 'frag'; // the class's lethal grenade (key 4)
export const onlyGun = () => ONLY[S.only] && S.only !== 'knife' && !NET.on && !MODE.practice && !MODE.gg && !MODE.oitc && !MODE.sharp ? S.only : null;
export const knives = () => S.only === 'knife' && !NET.on && !MODE.practice && !MODE.gg && !MODE.oitc && !MODE.sharp && !MODE.inf && !MODE.surv && !MODE.juggm; // Weapons: Knives (no guns for anyone)
export const classWeapon = c => unlocked(c.primary) ? c.primary : 'ar'; // a class whose gun is still locked plays with the AR-15
export let rifle = new THREE.Group(), POSE = { hip: [0, 0, 0], ads: [0, 0, 0], sprint: [0, 0, 0] }; vm.add(rifle);
const BUILT = new Map();
export function equip(i) { // swap to slot i: stats, ammo and viewmodel
  SLOT[cur].mag = W.mag; SLOT[cur].reserve = W.reserve;
  cur = i; G = SLOT[i].G; W.mag = SLOT[i].mag; W.reserve = SLOT[i].reserve;
  const key = G.id + JSON.stringify(G.att || {}) + (G.skin || ''); vm.remove(rifle); rifle = BUILT.get(key); // built once per gun + attachments: rebuilding on every spawn / swap leaked GPU memory
  if (rifle) attachFlash(rifle); else BUILT.set(key, rifle = buildViewmodel(G));
  vm.add(rifle); POSE = rifle.userData.pose;
  W.bloom = 0; W.shots = 0; W.burstPitch = 0; $('wname').textContent = G.full;
}
export function ggNext(wid) { // Gun Game: a kill hands you the next gun, full mag, brought up like a swap
  const g = stats(wid); if (cur === 0) { W.mag = g.mag; W.reserve = g.reserve; } SLOT[0] = { G: g, mag: g.mag, reserve: g.reserve }; equip(0); W.reloadT = 0; W.switchT = W.switchDur / 2; SND.handle(g.id, 'in');
}
const okill = (c, wid) => { const o = wid.startsWith('smg') ? 'ar' : 'smg'; return Object.values(c.perks).includes('okill') && !MODE.gg && !MODE.oitc && !MODE.sharp && !onlyGun() && unlocked(o) ? o : 'pistol'; }; // Overkill: a second main gun in the pistol's slot
export function resetWeapon() {
  const c = CLASSES[S.cls] || CLASSES[0], wid = MODE.gg ? LADDER[Math.min(match.ggLv || 0, LADDER.length - 1)] : MODE.sharp ? match.sharpGun || 'ar' : MODE.oitc ? 'pistol' : onlyGun() || classWeapon(c), p = Object.assign(stats(wid, c.att), { skin: c.skin }), s2 = stats(okill(c, wid));
  W.zoom2 = false; PK = new Set(Object.values(c.perks)); MYSTREAKS = [...c.streaks].sort((a, b) => STREAKS[a].kills - STREAKS[b].kills);
  if (has('fast')) for (const g of [p, s2]) { g.reloadTac *= .7; g.reloadEmpty *= .7; }
  if (has('double')) for (const g of [p, s2]) g.sprintToFire *= .6;
  SLOT[0] = { G: p, mag: p.mag, reserve: p.reserve }; SLOT[1] = { G: s2, mag: s2.mag, reserve: s2.reserve }; cur = 0;
  Object.assign(W, { gren: GRENADE.count, smoke: SMOKE.count, stunT: 0, grenT: 0, meleeT: 0, pull: false, firing: false, adsHeld: false, reloadT: 0, switchT: 0, swapped: true, inspectT: 0, idleT: 0, bloom: 0, shots: 0, burstPitch: 0, returnLeft: 0, kick: 0, slideT: 0 });
  if (MODE.inf && match.infMe || knives()) for (const s of SLOT) s.mag = s.reserve = 0; // infected (or Knives): the knife only
  if (MODE.oitc) { SLOT[0].mag = 1; SLOT[0].reserve = 0; SLOT[1].mag = SLOT[1].reserve = 0; } // One in the Chamber: one bullet, no spare pistol
  if (lethal() === 'tknife' || lethal() === 'claymore') W.gren = 1; W.gren0 = W.gren; // (Resupply tops it back up to this)
  W.trophy = 1; // Trophy System: one shot a life
  W.mag = SLOT[0].mag; W.reserve = SLOT[0].reserve; equip(0);
  W.switchDur = KSR.switchTime; W.switchT = W.switchDur / 2; SND.handle(G.id, 'in'); // spawn: the gun comes up (the draw half of a swap)
  const card = $('spawnCard'); card.innerHTML = `<div class="label">${c.name}</div><div style="font-weight:600">${p.full}</div><div class="sm">${s2.full}</div><div class="sm" style="color:var(--amber)">${Object.entries(c.perks).map(([sl, id]) => PERKS[sl].find(x => x.id === id).name).join(' · ')}</div><div class="sm">${MYSTREAKS.map(id => `${STREAKS[id].name} ${streakCost(id)}`).join(' · ')}</div>${match.nemesis?.alive ? `<div class="sm" style="color:var(--danger)">${esc(match.nemesis.name)} killed you · marked on the map</div>` : ''}`; // your streaks (kills each), and who to look for
  card.classList.remove('show'); void card.offsetWidth; card.classList.add('show');
}
export function startSwitch(to) { if (to === cur || W.switchT > 0) return; W.switchDur = KSR.switchTime * (has('fast') ? .8 : 1); W.switchT = W.switchDur; W.switchTo = to; W.swapped = false; W.reloadT = 0; SND.handle(G.id, 'out'); }
