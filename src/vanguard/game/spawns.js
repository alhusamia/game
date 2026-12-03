// Spawn scoring and placement.
import { FFA, foe } from '../config/modes.js';
import { MOVE, RULES } from '../config/tuning.js';
import { match, view } from '../core/state.js';
import { $, rnd } from '../core/util.js';
import { chars, eye } from './characters.js';
import { resetWeapon } from './loadout.js';
import { los } from '../world/collision.js';
import { SPAWNS } from '../world/maps.js';

// dynamic spawn scoring (match-spec): distance .5, line of sight .3, recent death .15, friendlies .05

function spawnScore(sp, me, list, now) {
  const enemies = list.filter(c => c.alive && foe(c, me)), friends = list.filter(c => c.alive && c !== me && !foe(c, me));
  const near = Math.min(99, ...enemies.map(e => e.pos.distanceTo(sp)));
  const dist = near < 10 ? 0 : near > 30 ? 1 : (near - 10) / 20;
  const spEye = sp.clone().setY(1.6), seen = enemies.filter(e => los(eye(e), spEye)).length;
  const recent = match.deathsLog.some(d => now - d.t < 5 && d.p.distanceTo(sp) < 4) ? -.5 : 0;
  const friendly = friends.some(f => f.pos.distanceTo(sp) < 15) ? .3 : 0;
  return { score: dist * .5 - seen * .3 + recent * .15 + friendly * .05, near, seen };
}
export function chooseSpawn(c, list = chars, now = match.time, initial = false) {
  let best = null, bestS = -1e9;
  for (const sp of initial && !FFA ? SPAWNS.filter(p => (p.x < 0) === (c.team === 0)) : SPAWNS) { // match start: own side
    if (sp === c.lastSpawn || list.some(o => o !== c && o.alive && o.pos.distanceTo(sp) < 1.5)) continue;
    const s = spawnScore(sp, c, list, now).score + rnd(-.03, .03);
    if (s > bestS) { bestS = s; best = sp; }
  }
  if (bestS < .1) { // fallback: farthest from enemies, longer protection
    let far = -1; for (const sp of SPAWNS) { if (sp === c.lastSpawn) continue; const d = Math.min(99, ...list.filter(o => o.alive && foe(o, c)).map(o => o.pos.distanceTo(sp))); if (d > far) { far = d; best = sp; } }
    return { sp: best, protect: RULES.protectFallback };
  }
  return { sp: best, protect: RULES.protect };
}
export function spawn(c, initial = false) {
  const { sp, protect } = chooseSpawn(c, chars, match.time, initial);
  c.lastSpawn = sp; c.pos.copy(sp); c.vel.set(0, 0, 0); c.vy = 0; c.hp = 100; c.alive = true; c.h = MOVE.stand; c.streak = 0;
  c.protectT = protect; c.spawnPos = sp.clone(); c.dmg.clear(); c.target = null; c.path = []; c.cover = null; c.coverCd = 0; c.burst = 0; c.mag = c.G ? c.G.mag : 30; c.reloadT = 0;
  c.yaw = Math.atan2(sp.x, sp.z); c.pitch = 0; // face the map centre
  if (c.mesh) { c.mesh.visible = true; c.mesh.userData.deadT = 0; c.mesh.rotation.set(0, c.yaw, 0); c.mesh.userData.gun.visible = true; }
  if (c.isPlayer) { resetWeapon(); $('death').classList.add('hidden'); if (view.playerBody) { view.playerBody.visible = false; view.playerBody.userData.gun.visible = false; c.mesh = null; } }
}
