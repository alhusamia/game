// Player firing, spread and reloading.
import { SND } from '../audio/sound.js';
import { foe } from '../config/modes.js';
import { MOVE, PATTERN } from '../config/tuning.js';
import { falloff, partDmg } from '../config/weapons.js';
import { S } from '../core/settings.js';
import { match, view } from '../core/state.js';
import { DEG, clamp, lerp, rnd } from '../core/util.js';
import { eye, player } from './characters.js';
import { G, W, rifle } from './loadout.js';
import { damage } from './match.js';
import { burst, decal, dmgNumber, hitmarker, puff, shell, tracer } from '../render/fx.js';
import { camera, flashLight } from '../render/scene.js';
import { flash, vmCam } from '../render/viewmodel.js';
import { coneDir, fromAngles, resolveShot } from '../world/collision.js';

// =====================================================================
// PLAYER WEAPON
// =====================================================================
export function currentSpread() {
  const a = W.ads, base = lerp(G.hip.base, G.ads.base, a);
  const sp = Math.hypot(player.vel.x, player.vel.z);
  return base + W.bloom + lerp(G.moveInacc * clamp(sp / MOVE.sprint, 0, 1), 0, a) + (player.onGround ? 0 : G.jumpInacc);
}
function muzzleWorld() { const p = rifle.userData.muzzle.clone(); rifle.localToWorld(p); vmCam.worldToLocal(p); p.applyMatrix4(camera.matrixWorld); return p; }
export function playerFire() {
  if (W.mag <= 0) { SND.dry(); W.firing = false; return; }
  W.mag--; const P = player, hitsOn = new Map(); let aimDir = fromAngles(P.yaw, P.pitch), o = camera.position.clone();
  if (view.tp) { const e = eye(P), at = resolveShot(o, aimDir, P).point; o = e; aimDir = at.sub(e).normalize(); } // third person: shoot from your eyes at what the crosshair covers
  let first = null;
  for (let i = 0; i < G.pellets; i++) { // shotguns fire 10 pellets; everything else fires 1
    const dir = coneDir(aimDir, (currentSpread() + G.pelletSpread) * DEG / 2), hit = resolveShot(o, dir, P);
    first ||= hit;
    if (hit.target) {
      if (!foe(hit.target, P)) continue;
      const e = hitsOn.get(hit.target) || { dmg: 0, head: false, point: hit.point }; e.dmg += partDmg(G, hit.part) * falloff(hit.t, G); e.head ||= hit.part === 'head';
      hitsOn.set(hit.target, e); burst(hit.point, null, 'flesh');
    } else if (hit.normal) { decal(hit.point, hit.normal); burst(hit.point, hit.normal, hit.surf); if (i === 0) SND.impact(hit.surf, hit.point); }
  }
  for (const [t, e] of hitsOn) { if (t.protectT > 0) continue; /* spawn-protected: no fake hitmarker */ const dmg = Math.round(e.dmg), k = damage(t, dmg, P, e.head); hitmarker(k ? 'kill' : e.head ? 'head' : 'body'); dmgNumber(e.point, dmg, e.head, k); }
  const bu = view.tp && P.mesh?.userData, mz = bu ? bu.gun.position.clone().addScaledVector(aimDir, bu.gun.userData.len - .08) : muzzleWorld();
  if (bu) { bu.kick = 1; bu.flashT = G.quiet ? .02 : .05; }
  if ((W.shots % 4 === 0 && G.id !== 'sg') || G.id === 'sr') tracer(mz, first.point); // tracer every 4th round (sniper: every shot)
  puff(mz.clone().addScaledVector(aimDir, .1), 0xc9c4bb, { size: .05, grow: 5, life: 1, rise: .3, alpha: G.quiet ? .1 : .16, v: aimDir.clone().multiplyScalar(.8) }); // muzzle smoke
  // recoil: vertical kick (lighter first 3), learnable horizontal pattern, viewmodel kick on top
  const v = (W.shots < 3 ? G.recoilVFirst : G.recoilV) * DEG;
  P.pitch = clamp(P.pitch + v, -1.5, 1.5); W.burstPitch += v; P.yaw += PATTERN[W.shots % 30] * G.recoilH * DEG;
  W.shots++; W.lastShot = match.time; W.returnLeft = 0;
  const sp = W.ads > .5 ? G.ads : G.hip; W.bloom = Math.min(W.bloom + sp.perShot, sp.max);
  W.kick = Math.min(1.8, G.recoilV / .55); flash.visible = !G.quiet || Math.random() < .3; flash.material.rotation = rnd(0, 6); flash.scale.setScalar(rnd(.09, .14) * (G.id === 'sg' ? 1.6 : 1)); view.flashT = .045;
  flashLight.position.copy(o).addScaledVector(aimDir, 1); flashLight.intensity = G.quiet ? 1.5 : 6;
  if (G.id !== 'sg') shell();
  SND.gun(G.id, G.quiet); // each weapon's own voice (audio/guns.js) if (S.shake) view.shake = Math.max(view.shake, .15 * W.kick);
  P.protectT = 0; P.firedT = match.time;
}

export function startReload() {
  if (W.reloadT > 0 || W.switchT > 0 || W.mag >= G.mag || W.reserve <= 0) return;
  W.reloadEmpty = W.mag === 0; W.reloadDur = W.reloadEmpty ? G.reloadEmpty : G.reloadTac; W.reloadT = W.reloadDur;
  W.magOutDone = W.magInDone = W.chDone = false; W.firing = false; W.shells = Math.min(G.mag - W.mag, W.reserve); W.shellsDone = 0; // shotgun: shells to load
}
