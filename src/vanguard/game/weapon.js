// Player firing, spread and reloading.
import { SND } from '../audio/sound.js';
import { MODE, foe } from '../config/modes.js';
import { MOVE, PATTERN } from '../config/tuning.js';
import { PEN_DMG, falloff, partDmg } from '../config/weapons.js';
import { S, flashK } from '../core/settings.js';
import { match, view } from '../core/state.js';
import { DEG, clamp, lerp, rnd } from '../core/util.js';
import { eye, player } from './characters.js';
import { G, W, has, rifle } from './loadout.js';
import { damage } from './match.js';
import { killcamReady, startKillcam } from '../render/killcam.js';
import { GFX, blood, burst, decal, dmgNumber, hitmarker, puff, shell, tracer, trail } from '../render/fx.js';
import { range, targetHit } from './targets.js';
import { camera, flashLight } from '../render/scene.js';
import { flash, popFlash, vmCam, vmFlashLight } from '../render/viewmodel.js';
import { coneDir, fromAngles, resolveShot } from '../world/collision.js';
import { shotProp } from '../world/props.js';
import { netShot } from '../net/sync.js';

// =====================================================================
// PLAYER WEAPON
// =====================================================================
export function currentSpread() {
  const a = W.ads, base = lerp(G.hip.base, G.ads.base, a);
  const sp = Math.hypot(player.vel.x, player.vel.z);
  return (base + W.bloom + lerp(G.moveInacc * clamp(sp / MOVE.sprint, 0, 1), 0, a) + (player.onGround ? 0 : G.jumpInacc)) * (has('steady') ? lerp(.75, 1, a) : 1); // Steady Aim: hip fire only
}
function muzzleWorld() { const p = rifle.userData.muzzle.clone(); rifle.localToWorld(p); vmCam.worldToLocal(p); p.applyMatrix4(camera.matrixWorld); return p; }
export function playerFire() {
  if (W.mag <= 0) { SND.dry(); W.firing = false; return; }
  W.mag--; range.shots++; match.shotId++; /* (one shot, two kills: Collateral) */ if (W.mag && W.mag <= Math.max(1, Math.round(G.mag * .1)) && !MODE.practice && S.lowTick !== false) SND.low(); const P = player, hitsOn = new Map(); let aimDir = fromAngles(P.yaw + (view.dx || 0), P.pitch + (view.dy || 0)), o = camera.position.clone(); if (view.tp) { const tgt = o.clone().addScaledVector(aimDir, resolveShot(o, aimDir, P, 220).t); o = eye(P); aimDir = tgt.sub(o).normalize(); } /* third person: fire from your eye at whatever the crosshair is on */ // (SND.low: the last tenth of the magazine ticks, as the counter turns red)
  let first = null; const gf = GFX[G.id] || GFX.ar, pel = [];
  for (let i = 0; i < G.pellets; i++) { // shotguns fire 10 pellets; everything else fires 1
    const dir = coneDir(aimDir, (currentSpread() + G.pelletSpread) * DEG / 2), hit = resolveShot(o, dir, P, 220, G.pen);
    first ||= hit; if (i && i <= (gf.pellets || 0)) pel.push(hit.point);
    if (hit.wallT != null) { const wp = o.clone().addScaledVector(dir, hit.wallT); decal(wp, hit.wallN); burst(wp, hit.wallN, hit.wallSurf, dir); } // a wallbang: the hole where it went in
    if (hit.target) {
      if (!foe(hit.target, P)) continue;
      const e = hitsOn.get(hit.target) || { dmg: 0, head: false, point: hit.point, dir, part: hit.part }, d1 = partDmg(G, hit.part) * falloff(hit.t, G) * (hit.through ? PEN_DMG : 1); e.dmg += d1; e.head ||= hit.part === 'head'; e.wall ||= hit.through;
      hitsOn.set(hit.target, e); if (hit.target.protectT <= 0) blood(hit.point, dir, clamp(d1 / 32, .45, 1.8), hit.part === 'head');
      const h2 = G.pen && !hit.through ? resolveShot(hit.point.clone().addScaledVector(dir, .6), dir, P, 220 - hit.t, G.pen) : null; // a heavy round goes on through the body: the one behind takes 60%
      if (h2?.target && h2.target !== hit.target && foe(h2.target, P)) { const e2 = hitsOn.get(h2.target) || { dmg: 0, head: false, point: h2.point, dir, part: h2.part }; e2.dmg += partDmg(G, h2.part) * falloff(hit.t + h2.t, G) * PEN_DMG; e2.head ||= h2.part === 'head'; hitsOn.set(h2.target, e2); if (h2.target.protectT <= 0) blood(h2.point, dir, 1, false); }
    } else if (hit.box?.target) { targetHit(hit.box.target, hit.point, hit.t, dir); if (i === 0) burst(hit.point, hit.normal, hit.surf, dir); } // firing range
    else if (hit.normal) { decal(hit.point, hit.normal); burst(hit.point, hit.normal, hit.surf, dir); if (i === 0) SND.impact(hit.surf, hit.point); shotProp(hit.box, hit.point, dir, G.body); }
  }
  if (!MODE.practice) { const h = [...hitsOn.keys()].some(t => t.protectT <= 0) ? 1 : 0, s = match.gunS[G.id] ??= [0, 0]; match.shots++; match.hits += h; s[0]++; s[1] += h; } // your accuracy (Records): trigger pulls that hit someone
  let kcHit = null; // a headshot kill: the bullet cam starts once the muzzle position is known
  for (const [t, e] of hitsOn) { if (t.protectT > 0) continue; /* spawn-protected: no fake hitmarker */ match.wbV = e.wall ? t : null; const dmg = Math.round(e.dmg), k = damage(t, dmg, P, e.head, undefined, undefined, e.dir, e.part), cam = k && (e.head || match.state === 'ending') && !kcHit && killcamReady(); // a headshot kill, or the kill that wins the match
    hitmarker(k ? (e.head && !cam ? 'headkill' : 'kill') : e.head ? 'head' : 'body'); SND.flesh(dmg, e.point.distanceTo(o), k); dmgNumber(e.point, dmg, e.head, k); if (cam) kcHit = [e.point, t, e.head]; } // (a headshot kill the bullet cam will show gets its HEADSHOT there)
  netShot(P, first.point); // online: the others draw this shot
  const mz = muzzleWorld();
  if (kcHit) startKillcam(mz, kcHit[0], kcHit[1], match.state === 'ending' ? 'FINAL KILL' : 'HEADSHOT', kcHit[2]);
  if (gf.tracer && W.shots % gf.tracer === 0) tracer(mz, first.point, 1); for (const q of pel) tracer(mz, q, 1); // the shotgun: a few pellets' streaks
  if (gf.trail && !G.quiet) trail(mz.clone().addScaledVector(aimDir, 1.5), first.point); // starts out past the barrel: at the eye it would be a wide smear
  puff(mz.clone().addScaledVector(aimDir, .1), 0xc9c4bb, { size: .05 * gf.flash, grow: 5, life: 1, rise: .3, alpha: G.quiet ? .1 : .16, v: aimDir.clone().multiplyScalar(.8) }); // muzzle smoke
  // recoil: vertical kick (lighter first 3), learnable horizontal pattern, viewmodel kick on top
  const v = (W.shots < 3 ? G.recoilVFirst : G.recoilV) * DEG;
  P.pitch = clamp(P.pitch + v, -1.5, 1.5); W.burstPitch += v; P.yaw += PATTERN[W.shots % 30] * G.recoilH * DEG;
  W.shots++; W.lastShot = match.time; W.returnLeft = 0;
  const sp = W.ads > .5 ? G.ads : G.hip; W.bloom = Math.min(W.bloom + sp.perShot, sp.max);
  W.kick = Math.min(1.8, G.recoilV / .55); popFlash(flash, gf.flash, G.quiet); if (G.quiet && Math.random() > .3) flash.visible = false; view.flashT = .04;
  const R = view.rec, [kb, kr, kz] = gf.kick, a = 1 - W.ads * .5; // the gun jumps: back, up, a little roll and yaw; a spring brings it home (render loop)
  R.vz += kb * 35 * a; R.vx += kr * DEG * 35 * a; R.vr += rnd(-1, 1) * kz * DEG * 35 * a; R.vy += rnd(-.6, .6) * kz * DEG * 25 * a;
  flashLight.position.copy(o).addScaledVector(aimDir, 1); flashLight.intensity = (G.quiet ? 1.5 : 6 * gf.flash) * flashK(); vmFlashLight.intensity = (G.quiet ? .15 : 1.6 * gf.flash) * flashK();
  if (gf.eject) W.ejectAt = match.time + gf.eject * 60 / G.rpm; else shell(gf); // bolt / pump guns throw the case when the action is worked
  SND.gun(G.id, G.quiet); if (S.shake) view.shake = Math.max(view.shake, .15 * W.kick); // each weapon's own voice (audio/guns.js)
  P.protectT = 0; P.firedT = match.time;
}

export function startReload() {
  if (W.reloadT > 0 || W.switchT > 0 || W.mag >= G.mag || W.reserve <= 0) return;
  W.reloadEmpty = W.mag === 0; W.reloadDur = W.reloadEmpty ? G.reloadEmpty : G.reloadTac; W.reloadT = W.reloadDur;
  W.magOutDone = W.magInDone = W.chDone = false; W.firing = false; W.shells = Math.min(G.mag - W.mag, W.reserve); W.shellsDone = 0; // shotgun: shells to load
}
