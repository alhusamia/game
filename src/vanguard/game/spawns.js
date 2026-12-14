// Spawn scoring and placement.
import { FFA, MODE, foe } from '../config/modes.js';
import { MOVE, RULES, SMOKE } from '../config/tuning.js';
import { match, view } from '../core/state.js';
import { $, V3, rnd } from '../core/util.js';
import { chars, eye } from './characters.js';
import { resetWeapon } from './loadout.js';
import { los } from '../world/collision.js';
import { SPAWNS } from '../world/maps.js';
import { findPath, freeAt } from '../world/nav.js';
import { hostSpawned } from '../net/sync.js';
import { botSwap } from './bots.js';

// spawn pool: each team's home spawns on its short edge, plus "field" spawns spread over open ground (point-mirrored where both are open and have a way out, so
// both teams get the same choices). Home is preferred while it is safe; the field takes over when home is contested (spawn flip)
// and in FFA, where 12 players would otherwise share 14 predictable spots.
let POOL = null;
function pool() {
  if (POOL) return POOL;
  POOL = SPAWNS.map(p => Object.assign(p, { home: p.x < 0 ? 0 : 1, usedT: -99 }));
  const open = (x, z) => [[0, 0], [2, 0], [-2, 0], [0, 2], [0, -2]].every(([dx, dz]) => freeAt(new V3(x + dx, 0, z + dz))) && findPath(SPAWNS[0], new V3(x, 0, z)).length > 0; // room to move, not wedged in a corner, and a way out (not inside a sealed hut: on Slums bots spawned in one and stood there)
  for (let x = -30; x <= -3; x += 4.5) for (let z = -25; z <= 25; z += 4.5) {
    const px = x + rnd(-.6, .6), pz = z + rnd(-.6, .6);
    for (const [x, z] of [[px, pz], [-px, -pz]]) if (open(x, z)) POOL.push(Object.assign(new V3(x, 0, z), { home: -1, usedT: -99 })); // each checked: the model maps aren't mirrored, and a mirror point can land in a wall
  }
  return POOL;
}
export function resetSpawns() { for (const sp of pool()) sp.usedT = -99; } // the match clock restarts at 0

// score (higher = safer): distance to the nearest enemy .5, enemies with line of sight -.35 each (×3 within 25 m), recent death nearby,
// near teammates and on your own side (team modes), not reused within 4 s
function spawnScore(sp, me, list, now) {
  const enemies = list.filter(c => c.alive && foe(c, me)), friends = list.filter(c => c.alive && c !== me && !foe(c, me));
  const near = Math.min(99, ...enemies.map(e => e.pos.distanceTo(sp)));
  const dist = near < 10 ? 0 : near > 30 ? 1 : (near - 10) / 20;
  const spEye = sp.clone().setY(1.6); let seen = 0; // being seen up close is far worse than across the map
  for (const e of enemies) { const d = e.pos.distanceTo(sp); if (d < 55 && los(eye(e), spEye)) seen += d < 25 ? 1.5 : .5; }
  const recent = match.deathsLog.some(d => now - d.t < 6 && d.p.distanceTo(sp) < 5) ? -1 : 0;
  let side = 0, team = 0;
  if (!FFA) {
    side = sp.home === me.team ? .12 : sp.home === -1 ? .04 : -.4;                                   // never the enemy's home edge
    team = friends.some(f => f.pos.distanceTo(sp) < 14) && near > 15 ? .12 : 0;                      // spawn with your squad, behind the line
    if (team && !me.bot && friends.some(f => !f.bot && f.pos.distanceTo(sp) < 14)) team = .25;       // online: a human regroups with a human friend
  }
  const reused = now - (sp.usedT ?? -99) < 4 ? -.2 : 0;
  return { score: dist * .5 - seen * .35 + recent * .15 + side + team + reused, near, seen };
}
export function chooseSpawn(c, list = chars, now = match.time, initial = false) {
  const P = pool(); let best = null, bestS = -1e9;
  for (const sp of initial && !FFA ? P.filter(p => p.home === c.team) : P) { // match start: own home edge
    if (sp === c.lastSpawn || list.some(o => o !== c && o.alive && o.pos.distanceTo(sp) < 1.5)) continue;
    const s = spawnScore(sp, c, list, now).score + rnd(-.03, .03);
    if (s > bestS) { bestS = s; best = sp; }
  }
  if (bestS < .1) { // fallback: farthest from enemies, longer protection
    let far = -1; for (const sp of P) { if (sp === c.lastSpawn || list.some(o => o !== c && o.alive && o.pos.distanceTo(sp) < 1.5)) continue; const d = Math.min(99, ...list.filter(o => o.alive && foe(o, c)).map(o => o.pos.distanceTo(sp))); if (d > far) { far = d; best = sp; } } // (never onto someone: two killed together would land in each other)
    best.usedT = now; return { sp: best, protect: RULES.protectFallback };
  }
  best.usedT = now; return { sp: best, protect: RULES.protect };
}
export function spawn(c, initial = false) {
  const ti = !initial && c.isPlayer && c.tacIns, { sp, protect } = ti ? { sp: ti.pos.clone(), protect: 0 } : chooseSpawn(c, chars, match.time, initial); // (Tactical Insertion: back at your flare, once)
  if (ti) { ti.mesh.removeFromParent(); c.tacIns = null; }
  c.lastSpawn = sp; c.lifeAt = match.time; c.pos.copy(sp); c.vel.set(0, 0, 0); c.vy = 0; c.hp = 100; c.alive = true; c.h = MOVE.stand; c.streak = 0; c.smoke = SMOKE.count; c.lethals = 1; c.jugg = false;
  c.protectT = protect; c.mantle = null; c.spawnPos = sp.clone(); c.dmg.clear(); c.target = null; c.path = []; c.cover = null; c.coverCd = 0; c.burst = 0; if (c.wid && c.G && c.G.id !== c.wid && !c.isPlayer) botSwap(c, c.wid); c.mags = null; c.mag = MODE.oitc ? 1 : MODE.inf && c.team === 1 && !c.isPlayer ? 0 : c.G ? c.G.mag : 30; c.ammo = 0; c.reloadT = 0; c.swapT = 0; c.swapAt = -99; // (a bot back on its own gun, fully loaded)
  c.yaw = Math.atan2(sp.x, sp.z); c.pitch = 0; // face the map centre
  if (c.remote) hostSpawned(c, protect); // online: tell that friend's game where they are
  if (c.mesh) { c.mesh.visible = true; c.mesh.userData.deadT = 0; c.mesh.rotation.set(0, c.yaw, 0); c.mesh.userData.gun.visible = true; }
  if (c.isPlayer) { view.life.given.clear(); view.life.taken.clear(); resetWeapon(); $('death').classList.add('hidden'); if (view.playerBody) { view.playerBody.visible = false; view.playerBody.userData.gun.visible = false; c.mesh = null; } }
}
