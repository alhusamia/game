// Bot movement, decisions and firing.
import { SND } from '../audio/sound.js';
import { FFA, foe } from '../config/modes.js';
import { DIFF, MOVE } from '../config/tuning.js';
import { WEAPONS, falloff, partDmg } from '../config/weapons.js';
import { S } from '../core/settings.js';
import { match } from '../core/state.js';
import { DEG, V3, angDiff, clamp, pick, rnd } from '../core/util.js';
import { chars, chest, eye, player } from './characters.js';
import { KS } from './killstreaks.js';
import { has } from './loadout.js';
import { damage } from './match.js';
import { FLAGS, objectiveGoal } from './modes.js';
import { burst, puff, tracer } from '../render/fx.js';
import { coneDir, fromAngles, los, moveChar, resolveShot } from '../world/collision.js';
import { findPath } from '../world/nav.js';

export function botStep(b, h) {
  const D = DIFF[S.diff], live = match.state === 'live';
  b.errY *= Math.pow(.01, h); b.errP *= Math.pow(.01, h); // a hit flinch wears off in about half a second
  if ((b.think -= h) <= 0 && live) { b.think = .12; botThink(b, D); }
  let wish = new V3(), speed = 0;
  const t = b.target;
  if (t && t.alive && live) {
    const tp = b.aimHead ? eye(t) : chest(t), e = eye(b), dx = tp.x - e.x, dz = tp.z - e.z;
    const wantYaw = Math.atan2(-dx, -dz) + b.errY, wantPitch = Math.atan2(tp.y - e.y, Math.hypot(dx, dz)) + b.errP;
    const turn = 7 * h; b.yaw += clamp(angDiff(wantYaw, b.yaw), -turn, turn); b.pitch += clamp(wantPitch - b.pitch, -turn, turn);
    b.track += h; b.react -= h;
    if ((b.strafeT -= h) <= 0) { b.strafe = pick([-1, 0, 1]); b.strafeT = rnd(.5, 1.3); }
    wish.set(Math.cos(b.yaw), 0, -Math.sin(b.yaw)).multiplyScalar(b.strafe); speed = 3;
    const dist = Math.hypot(dx, dz), G2 = b.G || WEAPONS.ar;
    if (dist > (G2.id === 'sg' ? 8 : G2.falloffEnd <= 30 ? 18 : G2.scope ? 1e9 : 30)) { wish.add(new V3(-Math.sin(b.yaw), 0, -Math.cos(b.yaw))); speed = G2.id === 'sg' ? 5 : 4; } // shotguns and SMGs close in, marksmen hold distance
    if (b.react <= 0 && b.reloadT <= 0 && Math.abs(angDiff(wantYaw, b.yaw)) < .2) {
      if (b.burst > 0) { b.fireCd -= h; if (b.fireCd <= 0) { botFire(b); b.burst--; b.fireCd += 60 / G2.rpm; if (!b.burst) b.pauseT = rnd(...D.pause) * (G2.semi ? .6 : 1); } }
      else if ((b.pauseT -= h) <= 0) { b.aimHead = Math.random() < D.head; /* head or chest: chosen per burst, not per frame */ b.burst = G2.semi ? 1 : G2.id === 'lmg' ? 6 + Math.floor(Math.random() * 5) : 3 + Math.floor(Math.random() * 3); const err = D.err * (1 - .6 * Math.min(b.track / 1.5, 1)) * DEG; b.errY = rnd(-1, 1) * err; b.errP = rnd(-.6, .6) * err; }
    }
  } else if (live && b.path.length) {
    const wp = b.path[0], dx = wp.x - b.pos.x, dz = wp.z - b.pos.z, d = Math.hypot(dx, dz);
    if (d < .8) b.path.shift();
    else { wish.set(dx / d, 0, dz / d); speed = 5.5; const turn = 6 * h; b.yaw += clamp(angDiff(Math.atan2(-dx, -dz), b.yaw), -turn, turn); b.pitch *= .9; }
  }
  if (b.reloadT > 0 && (b.reloadT -= h) <= 0) b.mag = (b.G || WEAPONS.ar).mag;
  const tx = wish.x * speed, tz = wish.z * speed, rate = 30 * h, dvx = tx - b.vel.x, dvz = tz - b.vel.z, dl = Math.hypot(dvx, dvz);
  if (dl <= rate) { b.vel.x = tx; b.vel.z = tz; } else { b.vel.x += dvx / dl * rate; b.vel.z += dvz / dl * rate; }
  b.vy -= MOVE.gravity * h;
  { const bx = b.pos.x, bz = b.pos.z; moveChar(b, b.vel.x * h, b.vy * h, b.vel.z * h); b.steps = (b.steps || 0) + Math.hypot(b.pos.x - bx, b.pos.z - bz); }
  if (b.steps > 2.2 && b.onGround) { b.steps = 0; if (foe(b, player) && b.pos.distanceTo(player.pos) < 22) SND.stepAt(b.pos, Math.hypot(b.vel.x, b.vel.z) > 4); } // you can hear enemies moving near you
  if (b.protectT > 0 && b.pos.distanceTo(b.spawnPos) > 2) b.protectT = 0;
  // stuck → new route
  if ((b.stuckT += h) > 1) { if (speed > 4 && b.pos.distanceTo(b.lastPos) < .5) { b.path = []; b.pathT = 0; } b.stuckT = 0; b.lastPos.copy(b.pos); }
}
function botThink(b, D) {
  const e = eye(b); let best = null, bd = 1e9;
  for (const o of chars) {
    if (!foe(o, b) || !o.alive) continue;
    const c = chest(o), dx = c.x - e.x, dz = c.z - e.z, dist = Math.hypot(dx, dz);
    if (dist > (FLAGS.length ? 32 : 75)) continue; // Domination: don't stall in long-range duels, push the flags
    const aware = Math.abs(angDiff(Math.atan2(-dx, -dz), b.yaw)) < 75 * DEG || (b.hurtBy === o && match.time - b.hurtT < 2) || dist < 5;
    if (aware && dist < bd && los(e, c)) { best = o; bd = dist; }
  }
  if (best !== b.target) { b.target = best; if (best) { b.react = D.react * rnd(.8, 1.25); b.track = 0; b.burst = 0; b.pauseT = 0; } }
  if (best) { b.lastSeen = best.pos.clone(); b.lastSeenT = match.time; return; }
  if (match.time > b.pathT || !b.path.length) {
    let goal;
    const radar = !FFA && KS.uav[b.team] > match.time ? chars.filter(o => o.alive && foe(o, b) && !(o.isPlayer && has('ghost'))) : [], obj = objectiveGoal(b);
    if (radar.length) goal = radar.reduce((a, o) => o.pos.distanceTo(b.pos) < a.pos.distanceTo(b.pos) ? o : a).pos;
    else if (b.hurtBy && b.hurtBy.alive && match.time - b.hurtT < 4) goal = b.hurtBy.pos;
    else if (obj) goal = obj;
    else if (b.lastSeen && match.time - b.lastSeenT < 6) goal = b.lastSeen;
    else { const foes = chars.filter(o => o.alive && foe(o, b)); goal = foes.length ? pick(foes).pos.clone().add(new V3(rnd(-6, 6), 0, rnd(-6, 6))) : new V3(rnd(-20, 20), 0, rnd(-20, 20)); }
    b.path = findPath(b.pos, goal); b.pathT = match.time + rnd(1.2, 2.4);
  }
}
function botFire(b) {
  const G2 = b.G || WEAPONS.ar;
  if (b.mag <= 0) { b.reloadT = G2.reloadTac; return; }
  b.mag--; if (b.mag === 0) b.reloadT = G2.reloadTac;
  const o = eye(b), aim = fromAngles(b.yaw, b.pitch), hitsOn = new Map(); let hit, dir = aim;
  for (let i = 0; i < G2.pellets; i++) {
    dir = coneDir(aim, (G2.ads.base + 1.6 + G2.pelletSpread) * DEG / 2); const hh = resolveShot(o, dir, b); hit ||= hh;
    if (hh.target) { const e = hitsOn.get(hh.target) || { dmg: 0, head: false }; e.dmg += partDmg(G2, hh.part) * falloff(hh.t, G2); e.head ||= hh.part === 'head'; hitsOn.set(hh.target, e); burst(hh.point, null, 'flesh'); }
    else if (hh.normal) { burst(hh.point, hh.normal, hh.surf); if (i === 0) SND.impact(hh.surf, hh.point); }
  }
  for (const [t, e] of hitsOn) damage(t, Math.round(e.dmg), b, e.head);
  const u = b.mesh?.userData; if (u) { u.kick = 1; u.flashT = .05; }
  const m = u && u.gun.visible ? u.gun.position.clone().addScaledVector(aim, u.gun.userData.len - .08) : o.clone().addScaledVector(aim, .9);
  if (Math.random() < .25) tracer(m, hit.point); // one tracer round in four, like real belts and mags — not a line per bullet
  puff(m, 0xc9c4bb, { size: .05, grow: 4, life: .8, rise: .3, alpha: .12, v: aim.clone().multiplyScalar(.6) });
  SND.farShot(o); b.firedT = match.time; b.protectT = 0;
}
