// Bot movement, decisions and firing.
import { SND } from '../audio/sound.js';
import { FFA, MODE, MODE_ID, foe } from '../config/modes.js';
import { blendDiff, DIFF, MOVE, RULES } from '../config/tuning.js';
import { PEN, PEN_DMG, WEAPONS, falloff, partDmg, stats } from '../config/weapons.js';
import { S } from '../core/settings.js';
import { addPing, match, view } from '../core/state.js';
import { DEG, V3, angDiff, clamp, pick, rnd } from '../core/util.js';
import { chars, chest, eye, player } from './characters.js';
import { KS } from './killstreaks.js';
import { G, has, knives } from './loadout.js';
import { damage, grav, showChat } from './match.js';
import { CTF, FLAGS, TAGS, objectiveGoal, rotating } from './modes.js';
import { GFX, blood, burst, puff, tracer } from '../render/fx.js';
import { scene } from '../render/scene.js';
import { botRifle } from '../render/soldiers.js';
import { coneDir, fromAngles, los, moveChar, resolveShot, seen } from '../world/collision.js';
import { FIRE, addNade, burns, nades, takeNade } from './grenades.js';
import { netNade } from '../net/sync.js';
import { shotProp } from '../world/props.js';
import { climbTops, findPath, freeAt, walkable } from '../world/nav.js';
import { LADDERS, climb } from '../world/ladders.js';
import { BOUNDS } from '../world/builder.js';
import { foggy, rain, torch } from '../world/maps.js';
import { NET, netShot, queue } from '../net/sync.js';

const COMPASS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];
function callout(b, e) { const dx = e.pos.x - player.pos.x, dz = e.pos.z - player.pos.z; match.callT = match.time; // bearing and distance from you (0° = north, -z, as the compass)
  showChat(b, 1, `Enemy ${COMPASS[Math.round(((Math.atan2(dx, -dz) / DEG) + 360) % 360 / 45) % 8]} · ${Math.round(Math.hypot(dx, dz))} m`); addPing(e.pos.x, e.pos.z, b, true); }
export function botStep(b, h) {
  if (b.stunT > 0) b.stunT -= h;
  const D = diffNow(), live = match.state === 'live';
  for (const p of view.pings) if (p.bot === undefined) { // a ping: the nearest teammate bot within 60 m goes to look (one per ping)
    const at = new V3(p.x, 0, p.z), d = c => Math.hypot(c.pos.x - p.x, c.pos.z - p.z), near = FFA ? null : chars.filter(c => c.bot && !c.remote && c.alive && c.team === p.by.team && c !== p.by).sort((a, c) => d(a) - d(c))[0];
    p.bot = near && d(near) < 60 ? near : null; if (p.bot) { p.bot.pingGoal = { at, until: match.time + 15 }; p.bot.pathT = 0; if (p.help) { if (p.bot.team === player.team) showChat(p.bot, 2); queue({ t: 'chat', i: 2, by: p.bot.nid }); } } } // help: your "Need help" marks you, and the bot coming answers "On my way"
  if (b.pingGoal && (!b.alive || match.time > b.pingGoal.until || Math.hypot(b.pos.x - b.pingGoal.at.x, b.pos.z - b.pingGoal.at.z) < 3)) b.pingGoal = null; // there, gave up, or died
  b.errY *= Math.pow(.01, h); b.errP *= Math.pow(.01, h); // a hit flinch wears off in about half a second
  if (match.time - b.hurtT > RULES.regenDelay && b.hp < 100) b.hp = Math.min(100, b.hp + RULES.regenRate * h); // same regen rule as the player
  if ((b.think -= h) <= 0 && live) { b.think = .12; botThink(b, D); }
  let wish = new V3(), speed = 0;
  const t = b.target;
  if (t && t.alive && live) {
    const tp = b.aimHead ? eye(t) : chest(t), e = eye(b), dx = tp.x - e.x, dz = tp.z - e.z;
    const wantYaw = Math.atan2(-dx, -dz) + b.errY, wantPitch = Math.atan2(tp.y - e.y, Math.hypot(dx, dz)) + b.errP;
    const turn = 7 * h * (b.stunT > 0 ? .25 : 1); b.yaw += clamp(angDiff(wantYaw, b.yaw), -turn, turn); b.pitch += clamp(wantPitch - b.pitch, -turn, turn);
    b.track += h; b.react -= h * (b.stunT > 0 ? .3 : 1);
    if ((b.strafeT -= h) <= 0) { b.strafe = pick([-1, 0, 1]); b.strafeT = rnd(.5, 1.3); }
    wish.set(Math.cos(b.yaw), 0, -Math.sin(b.yaw)).multiplyScalar(b.strafe); speed = 3;
    const dist = Math.hypot(dx, dz), sgEnd = WEAPONS.sg.falloffEnd;
    if (b.wid === 'sg' && b.G && match.time - (b.swapAt ?? -99) > 2) { const want = dist > sgEnd + 2 ? 'pistol' : dist < sgEnd - 2 ? 'sg' : b.G.id; if (want !== b.G.id) botSwap(b, want); } // a shotgunner draws the pistol for a target out of range and goes back to the shotgun as it closes in (±2 m, and 2 s on a gun at least: it doesn't flick between them as targets come and go)
    const G2 = b.G || WEAPONS.ar;
    if (b.cover && b.path.length) { const wp = b.path[0], px = wp.x - b.pos.x, pz = wp.z - b.pos.z, pd = Math.hypot(px, pz); if (pd < .8) b.path.shift(); else { wish.set(px / pd, 0, pz / pd); speed = 5.5; } } // fall back to cover, still shooting
    else if (b.cover) { wish.set(0, 0, 0); speed = 0; } // in cover: hold still
    else if (b.objRun && b.path.length && Math.hypot(b.path.at(-1).x - b.pos.x, b.path.at(-1).z - b.pos.z) < 40) { const wp = b.path[0], px = wp.x - b.pos.x, pz = wp.z - b.pos.z, pd = Math.hypot(px, pz); if (pd < .8) b.path.shift(); else { wish.set(px / pd, 0, pz / pd); speed = 4; } } // a flag within 40 m (past the 32 m bots fight at): keep pushing onto it, shooting on the way (standing off strafing, nobody ever stepped into a fought-over zone)
    else if (knifeOnly(b)) { wish.set(-Math.sin(b.yaw), 0, -Math.cos(b.yaw)); speed = 5.5; } // out of bullets: rush in to knife
    else if (dist > (b.wid === 'sg' ? 8 : G2.falloffEnd <= 30 ? 18 : G2.scope ? 1e9 : 30)) { wish.add(new V3(-Math.sin(b.yaw), 0, -Math.cos(b.yaw))); speed = b.wid === 'sg' ? 5 : 4; } // shotguns and SMGs close in, marksmen hold distance
    if (b.react <= 0 && b.reloadT <= 0 && !(b.swapT > 0) && Math.abs(angDiff(wantYaw, b.yaw)) < .2 && !(G2.pellets > 1 && dist > G2.falloffEnd)) { // a shotgun holds its fire until in range (from 25 m its pellets hit for 2 each): it closes in first
      if (b.burst > 0) { b.fireCd -= h; if (b.fireCd <= 0) { botFire(b); b.burst--; b.fireCd += 60 / G2.rpm; if (!b.burst) b.pauseT = rnd(...D.pause) * (G2.semi ? .6 : 1); } }
      else if ((b.pauseT -= h) <= 0) { b.aimHead = Math.random() < D.head; /* head or chest: chosen per burst, not per frame */ b.burst = G2.semi ? 1 : G2.id === 'lmg' ? 6 + Math.floor(Math.random() * 5) : 3 + Math.floor(Math.random() * 3); const err = D.err * (1 - .6 * Math.min(b.track / 1.5, 1)) * DEG; b.errY = rnd(-1, 1) * err; b.errP = rnd(-.6, .6) * err; }
    }
  } else if (live && b.path.length) {
    const wp = b.path[0], dx = wp.x - b.pos.x, dz = wp.z - b.pos.z, d = Math.hypot(dx, dz);
    if (d < .8) { if (wp.climb) b.climb = wp.climb; b.path.shift(); } // a ladder on the route: climb it
    else if (b.unstickT > 0) { b.unstickT -= h; wish.copy(b.unstick); speed = 4; } // sidestep off whatever we're wedged against
    else { wish.set(dx / d, 0, dz / d); speed = 5.5; const turn = 6 * h; b.yaw += clamp(angDiff(Math.atan2(-dx, -dz), b.yaw), -turn, turn); b.pitch *= .9; }
  }
  if (b.swapT > 0) b.swapT -= h;
  if (b.reloadT > 0 && (b.reloadT -= h) <= 0) { if (MODE.oitc) { b.mag = Math.min(1, b.ammo || 0); b.ammo -= b.mag; } else b.mag = (b.G || WEAPONS.ar).mag; }
  if (b.climb) { if (climb(b, LADDERS[b.climb.ladder], b.climb.dir, h)) b.climb = null; } else {
  if (D.stun && !b.target && live) { const e = eye(b), cm = nades.find(n => n.kind === 'claymore' && n.stuck && !n.trig && !n.visual && foe(n.by, b) && n.pos.distanceTo(b.pos) > 9 && n.pos.distanceTo(b.pos) < 16 && los(e, n.pos.clone().setY(n.pos.y + .1))); // Hard / Veteran: an enemy claymore in sight gets shot from outside its blast
    if (cm) { b.yaw = Math.atan2(-(cm.pos.x - b.pos.x), -(cm.pos.z - b.pos.z)); wish.set(0, 0, 0); speed = 0; if ((b.clayT = (b.clayT || 0) + h) > .6) { b.clayT = 0; cm.trig = true; cm.fuse = 0; SND.farShot(e, (b.G || WEAPONS.ar).id); } } else b.clayT = 0; }
  for (const n of nades) { if ((n.kind !== 'frag' && n.kind !== 'semtex') || n.on || n.visual) continue; const nx = b.pos.x - n.pos.x, nz = b.pos.z - n.pos.z, nd = Math.hypot(nx, nz); if (nd > 5 || n.fuse > 3) continue; // a live grenade close by
    if (D.stun && n.kind === 'frag' && nd < 2.2 && n.fuse > 1 && n.by?.alive && n.by !== b && !n.tried && (n.tried = true) && Math.random() < .4) { botThrowBack(b, n); break; } // Hard / Veteran: sometimes throw it back
    wish.set(nx / (nd || 1), 0, nz / (nd || 1)); speed = 5.5; break; } // otherwise: run from it
  for (const f of burns) { const fx = b.pos.x - f.at.x, fz = b.pos.z - f.at.z, fd = Math.hypot(fx, fz); if (fd < FIRE.r + .6) { wish.set(fx / (fd || 1), 0, fz / (fd || 1)); speed = 5.5; break; } } // standing in a fire: get out
  if (b.stunT > 0) speed *= .6; if (match.turbo) speed *= 1.3; const tx = wish.x * speed, tz = wish.z * speed, rate = 30 * h, dvx = tx - b.vel.x, dvz = tz - b.vel.z, dl = Math.hypot(dvx, dvz);
  if (dl <= rate) { b.vel.x = tx; b.vel.z = tz; } else { b.vel.x += dvx / dl * rate; b.vel.z += dvz / dl * rate; }
  b.vy -= grav() * h;
  { const bx = b.pos.x, bz = b.pos.z; moveChar(b, b.vel.x * h, b.vy * h, b.vel.z * h); b.steps = (b.steps || 0) + Math.hypot(b.pos.x - bx, b.pos.z - bz); } }
  if (b.steps > 2.2 && b.onGround) { b.steps = 0; if (foe(b, player) && b.pos.distanceTo(player.pos) < (rain ? 13 : 22)) { SND.stepAt(b.pos, Math.hypot(b.vel.x, b.vel.z) > 4); if (S.stepViz) (view.steps ||= []).push({ p: b.pos.clone(), t: match.time }); } } // Settings → Show footsteps // you can hear enemies moving near you
  if (b.protectT > 0 && b.pos.distanceTo(b.spawnPos) > 2) b.protectT = 0;
  // stuck → new route
  if ((b.stuckT += h) > 1) { if (speed > 3.5 && b.pos.distanceTo(b.lastPos) < .5) { b.path = []; b.pathT = 0; const a = rnd(0, 6.3); b.unstick = new V3(Math.cos(a), 0, Math.sin(a)); b.unstickT = .5; } b.stuckT = 0; b.lastPos.copy(b.pos); }
}
// switch guns (a shotgunner's pistol and back): each keeps its own rounds; a reload under way is dropped; half a second to bring the other up
export function botSwap(b, wid) {
  (b.mags ||= {})[b.G.id] = b.mag; b.G = stats(wid); b.mag = b.mags[wid] ?? b.G.mag; b.reloadT = 0; b.burst = 0; b.swapT = .5; b.swapAt = match.time;
  const u = b.mesh?.userData; if (!u || u.gunId === wid) return;
  (u.guns ||= {})[u.gunId] = u.gun; const vis = u.gun.visible; scene.remove(u.gun); u.gun = u.guns[wid] ||= botRifle(wid); u.gun.visible = vis; u.gunId = wid; scene.add(u.gun);
}
const heard = (o, dist) => { if (!o.onGround || (o.isPlayer && has('dsil'))) return false; const v = Math.hypot(o.vel.x, o.vel.z), k = rain && !NET.on ? .6 : 1; return v > 5.5 ? dist < 14 * k : v > 4 && dist < 7 * k; }; // (Rain masks steps: heard at 60% of the distance, offline) // footsteps: sprinting carries, sneaking and crouching don't
function botThink(b, D) {
  const e = eye(b); let best = null, bd = 1e9;
  for (const o of chars) {
    if (!foe(o, b) || !o.alive || o.remote && !o.net?.have) continue; // (online: a friend whose game is still loading isn't a target yet)
    const c = chest(o), dx = c.x - e.x, dz = c.z - e.z, dist = Math.hypot(dx, dz);
    if (dist > (FLAGS.length ? 32 : 75) || dist > 15 && rotating(b) || foggy && !NET.on && dist > 38 || torch && !NET.on && dist > (o.isPlayer && torch.visible ? 75 : 45)) continue; // (Night: 45 m, unless your flashlight gives you away) // Domination / Hardpoint: don't stall in long-range duels, push the flags (rotating to the next zone: only fight what's close)
    const aware = Math.abs(angDiff(Math.atan2(-dx, -dz), b.yaw)) < 75 * DEG || (b.hurtBy === o && match.time - b.hurtT < 2) || dist < 5 || heard(o, dist) || (match.time - o.firedT < 1 && dist < (o.isPlayer && G.quiet ? 7 : 20)); // a shot fired close by turns its head (suppressed: only from right beside it)
    const rank = b.hurtBy === o && match.time - b.hurtT < 2.5 ? dist * .35 : dist; // whoever is shooting at it comes first, unless another is much closer (at 30 m an attacker ranks as one at 10 m)
    if (aware && rank < bd && seen(e, c)) { best = o; bd = rank; }
  }
  if (best !== b.target) { b.target = best; if (best) { b.react = D.react * rnd(.8, 1.25) * (best.isPlayer && has('cold') ? 1.4 : 1); b.track = 0; b.burst = 0; b.pauseT = 0; if (D.stun && b.smoke > 0 && Math.random() < D.stun) { const dd = Math.hypot(best.pos.x - b.pos.x, best.pos.z - b.pos.z); if (dd > 7 && dd < 22) botStun(b, best, dd); } } } // Hard / Veteran: sometimes open with a stun
  if (best && !FFA && !NET.on && b.team === player.team && player.alive && match.state === 'live' && match.time - (b.lastSeenT ?? -99) > 5 && match.time - (match.callT ?? -99) > 15) callout(b, best); // a teammate calls out a fresh contact
  if (best) { b.lastSeen = best.pos.clone(); b.lastSeenT = match.time;
    const G2 = b.G || WEAPONS.ar; // hurt or reloading in the open → break line of sight
    if (!b.cover && match.time > (b.coverCd || 0) && (b.hp < 55 || (b.reloadT > 0 && b.mag === 0)) && b.pos.y < 1.5) {
      if (b.smoke > 0 && Math.random() < .25) botSmoke(b, best); // sometimes: smoke the gap first, then fall back
      const p = findCover(b, best); b.coverCd = match.time + 6; if (p) { b.cover = p; b.coverUntil = match.time + rnd(3, 5) + G2.reloadTac * .5; b.path = findPath(b.pos, p); } }
    if (knifeOnly(b) && match.time > b.pathT) { b.pathT = match.time + .8; b.cover = null; b.path = findPath(b.pos, best.pos); } // One in the Chamber, empty: run at them with the knife
    if ((FLAGS.length || TAGS.length || b.carry >= 2 || CTF.length) && !b.cover && match.time > b.pathT) { const obj = objectiveGoal(b); b.pathT = match.time + rnd(1.2, 2.4); if (obj && obj.distanceTo(b.pos) < (CTF.length ? 90 : FLAGS.length || b.carry >= 2 ? 40 : 15)) { b.path = findPath(b.pos, obj); b.objRun = !!b.path.length; } } // a zone close by (or a Kill Confirmed tag within 15 m): fight your way onto it (mid-fight a bot kept its old route, often a chase, so it never pushed the zone)
    return; }
  if (b.cover) { // stay hidden until healed and reloaded (or the timer runs out), then push back out
    if (match.time < b.coverUntil && (b.hp < 90 || b.reloadT > 0)) return;
    b.cover = null; b.path = []; b.pathT = 0; }
  if (b.lethals > 0 && D.nade && b.lastSeen && match.time - b.lastSeenT > .6 && match.time - b.lastSeenT < 3 && match.time > (b.nadeCd || 0)) { b.nadeCd = match.time + 1.5; const dd = Math.hypot(b.lastSeen.x - b.pos.x, b.lastSeen.z - b.pos.z); if (dd > 8 && dd < 28 && Math.random() < D.nade) botLethal(b, b.lastSeen, dd); } // flush them out of cover
  if (match.time > b.pathT || !b.path.length) {
    let goal;
    const radar = !FFA && KS.uav[b.team] > match.time && !(KS.cuav[1 - b.team] > match.time) ? chars.filter(o => o.alive && foe(o, b) && !(o.isPlayer && has('ghost'))) : [], obj = objectiveGoal(b);
    if (b.pingGoal) goal = b.pingGoal.at.setY(b.pos.y); // a teammate's ping: this one bot goes to look, even off a zone
    else if (obj && (FLAGS.length || CTF.length) && MODE_ID !== 'sd') goal = obj; // Domination, Hardpoint: the zone first (radar and chasing an attacker pulled whole teams off the flags; the few that roam still hunt)
    else if (knifeOnly(b)) { const near = chars.filter(o => o.alive && foe(o, b)).sort((x, y) => x.pos.distanceTo(b.pos) - y.pos.distanceTo(b.pos))[0]; goal = near ? near.pos : intel(b); } // empty: hunt down the closest one to knife (none alive right now: search as usual)
    else if (radar.length) goal = radar.reduce((a, o) => o.pos.distanceTo(b.pos) < a.pos.distanceTo(b.pos) ? o : a).pos;
    else if (b.hurtBy && b.hurtBy.alive && match.time - b.hurtT < 4 && !rotating(b)) goal = b.hurtBy.pos; // (rotating to the next zone: keep going)
    else if (obj) goal = obj;
    else if (b.lastSeen && match.time - b.lastSeenT < 6) goal = b.lastSeen;
    else goal = intel(b); // no radar: only what this bot or its team could actually know

    b.objRun = goal === obj && !!FLAGS.length; b.path = findPath(b.pos, goal); if (!b.path.length && goal !== obj && !(b.path = findPath(b.pos, roam(b))).length) b.wander = null; b.pathT = match.time + rnd(1.2, 2.4); // there already, or no way to it (a spot last seen on a roof): roam on, not stand there re-asking; a roam spot with no way to it is dropped (whole squads stood at a teammate's last sighting)
  }
}
function botThrowBack(b, n) { // a frag at its feet, back at whoever threw it, on what's left of the fuse
  takeNade(n); const at = n.by.pos, d = new V3(at.x - b.pos.x, 0, at.z - b.pos.z), dd = d.length(), T = clamp(dd / 13, .5, Math.max(.5, n.fuse - .4)), o = eye(b);
  const vel = d.normalize().multiplyScalar(dd / T).setY((at.y + .2 - o.y + 4.9 * T * T) / T); addNade(o, vel, b, false, 'frag', n.fuse); netNade(o, vel, 'frag', b, n.fuse);
}
function botLethal(b, at, dd) { // a lob that lands on the spot the enemy was last seen (each bot carries one lethal a life: frag, semtex or molotov)
  b.lethals--; const kind = b.lethalKind ||= pick(['frag', 'frag', 'semtex', 'molotov']), T = clamp(dd / 13, .7, 1.5), d = new V3(at.x - b.pos.x, 0, at.z - b.pos.z).normalize(), o = eye(b).addScaledVector(d, .4);
  const vel = d.multiplyScalar(dd / T).setY((at.y + .2 - o.y + (kind === 'frag' ? 4.9 : 8) * T * T) / T), fuse = kind === 'frag' ? T + .5 : undefined; addNade(o, vel, b, false, kind, fuse); netNade(o, vel, kind, b, fuse); // frags cooked: they go off just after landing (a frag flies in Jolt, g 9.8; the others in grenades.js, g 16)
}
function botStun(b, t, dd) { // a lob that lands near the enemy as its short fuse runs out
  b.smoke--; const d = new V3(t.pos.x - b.pos.x, 0, t.pos.z - b.pos.z).normalize(), o = eye(b).addScaledVector(d, .4), vel = d.multiplyScalar(Math.min(dd / 1.2, 15)).setY(3);
  addNade(o, vel, b, false, 'stun'); netNade(o, vel, 'stun', b);
}
function botSmoke(b, t) { // a low lob that lands about 4 m toward the enemy: the cloud sits between them
  b.smoke--; const d = new V3(t.pos.x - b.pos.x, 0, t.pos.z - b.pos.z).normalize(), o = eye(b).addScaledVector(d, .4), vel = d.multiplyScalar(5.5).setY(3);
  addNade(o, vel, b, false, 'smoke'); netNade(o, vel, 'smoke', b);
}
let aD, aX; const diffNow = () => S.diff !== 4 ? DIFF[S.diff] : aX === match.adapt ? aD : (aX = match.adapt, aD = blendDiff(aX ?? 1)); // (Adaptive: blended once per change)
const knifeOnly = b => MODE.oitc ? b.mag <= 0 && !(b.ammo > 0) : MODE.inf && b.team === 1 || knives(); // OITC out of bullets, or infected: the knife
function botFire(b) { // (bots only run on the host when online; netShot shows their fire to the friends)
  const G2 = b.G || WEAPONS.ar;
  if (knifeOnly(b)) { const t = b.target; if (t?.alive && match.time > (b.stabT || 0) && Math.hypot(t.pos.x - b.pos.x, t.pos.z - b.pos.z) < 2.2) { b.stabT = match.time + 1; damage(t, 200, b, false, 'knife'); } return; } // out of bullets: the knife, up close
  if (b.mag <= 0) { b.reloadT = G2.reloadTac; return; }
  b.mag--; if (b.mag === 0 && !(MODE.oitc && !(b.ammo > 0))) b.reloadT = G2.reloadTac;
  const o = eye(b), aim = fromAngles(b.yaw, b.pitch), hitsOn = new Map(); let hit, dir = aim;
  for (let i = 0; i < G2.pellets; i++) {
    dir = coneDir(aim, (G2.ads.base + 1.6 + G2.pelletSpread) * DEG / 2); const hh = resolveShot(o, dir, b, 220, PEN[G2.id] || 0); hit ||= hh;
    if (hh.target) { const e = hitsOn.get(hh.target) || { dmg: 0, head: false, dir, part: hh.part, point: hh.point }, d1 = partDmg(G2, hh.part) * falloff(hh.t, G2) * (hh.through ? PEN_DMG : 1); e.dmg += d1; e.head ||= hh.part === 'head'; hitsOn.set(hh.target, e);
      if (hh.target !== player && hh.target.protectT <= 0 && foe(hh.target, b)) blood(hh.point, dir, clamp(d1 / 32, .45, 1.8), hh.part === 'head'); } // your own hits: the screen goes red instead
    else if (hh.normal) { burst(hh.point, hh.normal, hh.surf, dir); if (i === 0) SND.impact(hh.surf, hh.point); shotProp(hh.box, hh.point, dir, G2.body); }
  }
  for (const [t, e] of hitsOn) { const dmg = Math.round(e.dmg); if (t !== player && t.protectT <= 0 && foe(t, b)) SND.fleshAt(e.point, dmg); damage(t, dmg, b, e.head, undefined, undefined, e.dir, e.part); } // (you being hit: the hurt sound instead)
  if (player.alive && foe(b, player) && !hitsOn.has(player)) { // a near miss: the round cracks / whizzes past your head
    const e = eye(player), s = clamp(e.clone().sub(o).dot(aim), 0, hit.t), c = o.clone().addScaledVector(aim, s), m = c.distanceTo(e);
    if (m < 2.5 && s > 5) SND.whiz(c, m);
  }
  const u = b.mesh?.userData, gf = GFX[G2.id] || GFX.ar; if (u) { u.kick = 1; u.flashT = .05; u.flashK = gf.flash; u.flashQ = false; }
  const m = u && u.gun.visible ? u.gun.position.clone().addScaledVector(aim, u.gun.userData.len - .08) : o.clone().addScaledVector(aim, .9);
  if (gf.tracer && Math.random() < 1 / (gf.tracer + 1)) tracer(m, hit.point); // some rounds are tracers, like real belts and mags — not a line per bullet
  puff(m, 0xc9c4bb, { size: .05, grow: 4, life: .8, rise: .3, alpha: .12, v: aim.clone().multiplyScalar(.6) });
  SND.farShot(o, G2.id); b.firedT = match.time; b.protectT = 0; netShot(b, hit.point); if (S.stepViz && foe(b, player) && o.distanceTo(player.pos) < 50 && !(match.time - b.vizT < .5 && match.time >= b.vizT)) { b.vizT = match.time; (view.steps ||= []).push({ p: o.clone(), t: match.time, g: 1 }); } // Settings → Show footsteps: enemy gunfire within 50 m marks too (red, at most twice a second per shooter)
}
// what a bot can know without seeing you: gunfire it heard, a teammate's recent sighting, else patrol (sometimes up a catwalk)
function intel(b) {
  let heard = null, hd = 45;
  for (const o of chars) if (o.alive && foe(o, b) && match.time - o.firedT < 2.5) { const d = o.pos.distanceTo(b.pos) * (o.isPlayer && G.quiet ? 3 : 1) /* suppressed: heard only up close */; if (d < hd) { hd = d; heard = o; } }
  if (heard) return heard.pos.clone().add(new V3(rnd(-4, 4), 0, rnd(-4, 4))).setY(heard.pos.y);
  const mate = chars.find(o => o !== b && o.alive && !foe(o, b) && o.lastSeen && match.time - o.lastSeenT < 4);
  if (mate) return mate.lastSeen.clone();
  const tops = climbTops(); if (tops.length && Math.random() < (chars.indexOf(b) % 6 === 1 ? .8 : .2)) { /* one bot per team plays overwatch */ const t = pick(tops); return new V3(rnd(-4, 4), t.y, t.z); } // hold a catwalk for a while
  return roam(b);
}
function roam(b) { // a random open spot on the ground, kept until reached (a new one each re-plan turned bots round every second or two)
  if (b.wander && b.wander.distanceTo(b.pos) > 3) return b.wander;
  return b.wander = openSpot();
}
function openSpot() {
  for (let k = 0; k < 20; k++) { const p = new V3(rnd(-BOUNDS.w / 2 + 6, BOUNDS.w / 2 - 6), 0, rnd(-BOUNDS.d / 2 + 4, BOUNDS.d / 2 - 4)); if (freeAt(p)) return p; }
  return new V3(rnd(-20, 20), 0, rnd(-20, 20));
}
// nearest reachable spot within ~8 m that the threat can't see (chest height), preferring spots away from it
function findCover(b, threat) {
  const te = eye(threat), away = b.pos.clone().sub(threat.pos).setY(0).normalize(); let best = null, bs = 1e9;
  for (const r of [2.5, 4, 5.5, 7.5]) for (let k = 0; k < 12; k++) {
    const a = k / 12 * Math.PI * 2, d = new V3(Math.cos(a), 0, Math.sin(a)), p = b.pos.clone().setY(0).addScaledVector(d, r);
    if (!freeAt(p) || !walkable(b.pos.clone().setY(0), p) || los(te, p.clone().setY(1.25))) continue;
    const s = r - d.dot(away) * 2; if (s < bs) { bs = s; best = p; }
  }
  return best;
}
