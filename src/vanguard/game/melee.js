// Melee: the combat knife on F. A slash or a stab (they alternate) that kills at arm's length; with an enemy in reach
// you lunge the last steps and your aim is pulled onto them, like every modern shooter's quick-knife.
import { SND } from '../audio/sound.js';
import { foe } from '../config/modes.js';
import { MELEE } from '../config/tuning.js';
import { match, view } from '../core/state.js';
import { DEG, angDiff } from '../core/util.js';
import { chars, chest, eye, player } from './characters.js';
import { W } from './loadout.js';
import { damage } from './match.js';
import { blood, burst, dmgNumber, hitmarker } from '../render/fx.js';
import { hitReact } from '../render/soldiers.js';
import { fromAngles, los, moveChar, worldHit } from '../world/collision.js';

function inReach(range) { // the nearest live enemy in front of you, within range and in sight
  const P = player, e = eye(P), aim = fromAngles(P.yaw, P.pitch); let best = null, bd = range;
  for (const c of chars) {
    if (c === P || !c.alive || !foe(c, P)) continue;
    const t = chest(c), d = t.distanceTo(e); if (d > bd) continue;
    if (aim.dot(t.clone().sub(e).normalize()) < Math.cos(MELEE.cone * DEG) || !los(e, t)) continue;
    best = c; bd = d;
  }
  return best;
}
export function startMelee() {
  if (W.meleeT > 0 || W.switchT > 0 || !player.alive) return;
  W.reloadT = 0; W.firing = false; W.meleeT = MELEE.time; W.meleeHit = false; W.meleeN = (W.meleeN || 0) + 1; // a knife cancels a reload, like in any shooter
  W.meleeTarget = inReach(MELEE.lunge); SND.knife?.('swing');
  player.protectT = 0; player.firedT = match.time;
}
export function meleeStep(h) {
  if (W.meleeT <= 0) return;
  W.meleeT = Math.max(0, W.meleeT - h); const pr = 1 - W.meleeT / MELEE.time, P = player, t = W.meleeTarget;
  if (!W.meleeHit && t?.alive) { // lunge: close the gap and pull the aim onto their chest before the blade lands
    const c = chest(t), e = eye(P), dx = c.x - P.pos.x, dz = c.z - P.pos.z, d = Math.hypot(dx, dz), step = Math.min(Math.max(0, d - MELEE.stop), MELEE.lungeSpeed * h);
    if (step > 0) moveChar(P, dx / d * step, 0, dz / d * step);
    const k = Math.min(1, h * 14); P.yaw += angDiff(Math.atan2(-dx, -dz), P.yaw) * k; P.pitch += (Math.atan2(c.y - e.y, d) - P.pitch) * k;
  }
  if (W.meleeHit || pr < MELEE.hitAt) return;
  W.meleeHit = true;
  const e = eye(P), aim = fromAngles(P.yaw, P.pitch), c = inReach(MELEE.range);
  if (c) {
    const at = chest(c), dir = at.clone().sub(e).normalize(), p = at.clone().addScaledVector(dir, -.2), k = damage(c, MELEE.damage, P, false, 'knife');
    blood(p, dir, 1.6); hitReact(c, dir, 'body', 2); hitmarker(k ? 'kill' : 'body'); dmgNumber(p, MELEE.damage, false, k); SND.knife?.('hit');
    view.punch += (W.meleeN % 2 ? -1 : 1) * .025; return;
  }
  const w = worldHit(e, aim, MELEE.range * .8); // the blade meets a wall: sparks and a clang
  if (w?.normal) { const p = e.clone().addScaledVector(aim, w.t); burst(p, w.normal, w.surf, aim); SND.impact(w.surf, p); view.punch += .012; }
}
