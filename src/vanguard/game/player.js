// Player movement and actions per simulation step.
import { takeDrop } from './pickups.js';
import { NET } from '../net/net.js';
import { torch } from '../world/maps.js';
import { spray } from '../render/spray.js';
import { SND, noise, tone } from '../audio/sound.js';
import { MOVE, RULES } from '../config/tuning.js';
import { addPing, match, view } from '../core/state.js';
import { netChat, netPing, netSpray } from '../net/sync.js';
import { S, saveS } from '../core/settings.js';
import { V3, clamp } from '../core/util.js';
import { player } from './characters.js';
import { KS, activateStreak, openCrate, remote } from './killstreaks.js';
import { CLASSES, G, MYSTREAKS, SLOT, W, cur, equip, has, knives, lethal, resetWeapon, startSwitch } from './loadout.js';
import { MODE, MODE_ID, foe } from '../config/modes.js';
import { playerFire, startReload } from './weapon.js';
import { INSPECT, inspectKind } from '../render/reload-anim.js';
import { meleeStep, startMelee } from './melee.js';
import { rangeStep } from './targets.js';
import { dropFlare, startThrow, throwBack } from './grenades.js';
import { climb, ladderAt } from '../world/ladders.js';
import { k, tap, tapped } from '../input/input.js';
import { CHAT, grav, showChat } from './match.js';
import { camera, scene } from '../render/scene.js';
import { blocked, fromAngles, moveChar, resolveShot, smoked } from '../world/collision.js';
import { boxes } from '../world/builder.js';

export function commsStep(h) { // quick chat and pings: alive, dead or spectating (game/sim.js runs it every step)
  const P = player, live = match.state === 'live';
  if (live && tap('KeyV')) view.chatT = view.chatT > 0 ? 0 : 3; // quick chat: V, then 1–4 (the number keys don't switch weapons meanwhile)
  if (view.chatT > 0 && (view.chatT -= h) > 0) for (let i = 0; i < CHAT.length; i++) if (tapped.delete('Digit' + (i + 1))) { view.chatT = 0; if (match.time - (view.chatAt ?? -9) > 2) { view.chatAt = match.time; showChat(P, i); netChat(i); if (i === 0 && P.alive) { addPing(P.pos.x, P.pos.z, P); view.pings.at(-1).help = true; } if (i === 1) tapped.add('KeyZ'); } } // (one line per 2 s; "Enemy here" also drops the ping below, where you look)
  if (live && tap('KeyZ') && !(view.pings.some(p => p.by === P && match.time - p.t < 1))) { const e = P.alive ? P.pos.clone().setY(P.pos.y + P.h - .1) : camera.position.clone(), d = P.alive ? fromAngles(P.yaw, P.pitch) : camera.getWorldDirection(new V3()), hit = resolveShot(e, d, P.alive ? P : view.specC || P, 150), en = !!(hit.target && foe(hit.target, P) && !smoked(e, hit.point)); e.addScaledVector(d, hit.target || hit.normal ? hit.t : 40); addPing(e.x, e.z, P, en); netPing(e, en); SND.click(); } // ping: where you look, red on an enemy in your sights (once a second at most)
}
let crouchOn = false, sprintOn = false; // Settings → Toggle crouch / Toggle sprint: a press turns it on, the next (or stopping) turns it off
export function playerStep(h) {
  const P = player; W.prevBobT = W.bobT; // (the render loop interpolates the step phase between the last two steps)
  const live = match.state === 'live';
  if (!P.alive) return;
  if (match.state === 'countdown' && MODE_ID === 'sd') for (let i = 0; i < 3; i++) if (tap('Digit' + (i + 1)) && CLASSES[i] && S.cls !== i) { S.cls = i; saveS(); resetWeapon(); SND.click(); } // S&D: change class before the round goes live, as in CS's buy time
  if (remote()) { P.vel.set(0, 0, 0); P.vy = 0; return; } // your body stands still while you fly the chopper / missile
  if (live) MYSTREAKS.forEach((id, i) => { if (tap('Digit' + (6 + i)) && KS.inv[id]) activateStreak(id); });
  for (let i = KS.crates.length - 1; i >= 0; i--) { const cr = KS.crates[i]; if (cr.landed && cr.owner === player && cr.mesh.position.distanceTo(P.pos) < 1.8) openCrate(i); }
  for (let i = KS.drops.length - 1; i >= 0; i--) { const d = KS.drops[i]; if (d.position.distanceTo(P.pos) < 1.4) { // Scavenger ammo
    for (const sl of SLOT) sl.reserve = Math.min(sl.G.reserve * 1.5, sl.reserve + sl.G.mag); W.reserve = Math.min(G.reserve * 1.5, W.reserve + G.mag);
    scene.remove(d); KS.drops.splice(i, 1); tone(1200, .06, { type: 'triangle', vol: .1 }); tone(1600, .06, { type: 'triangle', vol: .1, delay: .06 }); } }
  const still = live && P.act > 0; // S&D: planting / defusing roots you to the spot, kneeling, hands busy
  const ix = live && !still ? (k('KeyD') ? 1 : 0) - (k('KeyA') ? 1 : 0) : 0, iz = live && !still ? (k('KeyW') ? 1 : 0) - (k('KeyS') ? 1 : 0) : 0;
  const fwd = new V3(-Math.sin(P.yaw), 0, -Math.cos(P.yaw)), right = new V3(Math.cos(P.yaw), 0, -Math.sin(P.yaw));
  const wish = fwd.multiplyScalar(iz).addScaledVector(right, ix); if (wish.lengthSq() > 0) wish.normalize();
  if (!live) crouchOn = false; else if (S.crouchToggle && tap('KeyC') && !(P.onGround && Math.hypot(P.vel.x, P.vel.z) > 6.5)) crouchOn = !crouchOn; // (a tap at a run is a slide, not a toggle)
  if (tap('Space') || tap('AltLeft') || tap('AltRight')) crouchOn = false; // jumping or sprinting stands you up
  const crouchKey = live && (S.crouchToggle ? crouchOn : k('KeyC')) || still;
  const walkKey = live && k('ShiftLeft', 'ShiftRight'); // keys as in CS:GO: Shift walks slow and quiet, Alt sprints (CS has no sprint)
  { const sc = !!G.scope && W.ads > .7 && P.alive, hold = sc && walkKey && view.breath > 0 && !(view.winded > 0); // scope drift; Shift while scoped holds your breath (4 s, then winded 2 s)
    view.breath = hold ? view.breath - h : Math.min(4, (view.breath ?? 4) + h * .8); if (hold && view.breath <= 0) view.winded = 2; if (view.winded > 0) view.winded -= h;
    const amp = sc ? (hold ? .1 : view.winded > 0 ? 1.8 : 1) * .004 : 0, t = view.driftT = (view.driftT || 0) + h, e = Math.min(1, h * 6);
    view.dx = (view.dx || 0) + (amp * Math.sin(t * .9) - (view.dx || 0)) * e; view.dy = (view.dy || 0) + (amp * .6 * Math.sin(t * 1.7) - (view.dy || 0)) * e; view.held = hold; view.adsT = W.ads > .3 ? (view.adsT || 0) + h : 0; } // (adsT: how long you've been aiming - Quickscope)
  if (!live || iz <= 0 || W.adsHeld || W.firing) sprintOn = false; else if (S.sprintToggle && (tap('AltLeft') || tap('AltRight'))) sprintOn = !sprintOn; // stopping, aiming or firing ends a toggled sprint
  W.stunT = Math.max(0, (W.stunT || 0) - h);
  if (tap('AltLeft') || tap('AltRight')) { if (match.time - (W.sprTap ?? -9) < .3 && match.time >= (W.tacCd ?? 0)) { W.tacT = 2.5; W.tacCd = match.time + 8.5; } W.sprTap = match.time; } W.tacT = Math.max(0, (W.tacT || 0) - h); // tactical sprint: double-tap sprint for 2.5 s faster (then 6 s to recharge)
  const sprinting = live && (S.autoSprint || (S.sprintToggle ? sprintOn : k('AltLeft', 'AltRight'))) && iz > 0 && !W.adsHeld && !W.firing && !crouchKey && W.slideT <= 0; // firing or ADS cancels sprint
  if (live && tap('KeyC') && P.onGround && Math.hypot(P.vel.x, P.vel.z) > 6.5) { W.slideT = MOVE.slideTime * (has('double') ? 1.3 : 1); W.slideDir.set(P.vel.x, 0, P.vel.z).normalize(); noise(.6, { freq: 2400, to: 500, type: 'bandpass', vol: .1 }); }
  // height: crouch / slide / stand (can't stand up under a ceiling)
  const wantH = (crouchKey || W.slideT > 0) ? MOVE.crouchH : MOVE.stand;
  if (wantH > P.h) { const old = P.h; P.h = wantH; if (blocked(P.pos, P.h)) P.h = old; } else P.h = wantH;
  let target;
  if (W.slideT > 0) { W.slideT -= h; target = W.slideDir.clone().multiplyScalar(MOVE.crouch + (MOVE.slide - MOVE.crouch) * (W.slideT / MOVE.slideTime)); }
  else { const speed = (match.turbo ? 1.3 : 1) * (P.h < MOVE.stand ? MOVE.crouch : sprinting ? MOVE.sprint * (W.tacT > 0 ? 1.2 : 1) : walkKey ? MOVE.quiet : W.ads > .5 ? MOVE.ads : MOVE.walk) * G.move * (has('light') ? 1.08 : 1) * (W.stunT > 0 ? .6 : 1) * (P.jugg ? .85 : 1); target = wish.multiplyScalar(speed); }
  const dvx = target.x - P.vel.x, dvz = target.z - P.vel.z, dl = Math.hypot(dvx, dvz), rate = (target.lengthSq() > .01 ? MOVE.accel : MOVE.decel) * h;
  if (W.slideT > 0 || dl <= rate) { P.vel.x = target.x; P.vel.z = target.z; } else { P.vel.x += dvx / dl * rate; P.vel.z += dvz / dl * rate; }
  const L = live && ladderAt(P), before = P.pos.clone();
  const facing = L && Math.sin(P.yaw) * L.nx + Math.cos(P.yaw) * L.nz > .4; // looking at the ladder (into the deck / wall)
  if (L && (P.climbing || (iz > 0 && facing) || (!P.onGround && P.vy < 0))) { // on a ladder: W up, S down, jump lets go; walking into it or falling past it grabs it
    P.climbing = true;
    if (tap('Space')) { P.climbing = false; P.vel.set(L.nx * 4, 0, L.nz * 4); P.vy = 3; }
    else if (climb(P, L, iz, h)) P.climbing = false;
    if (iz) { W.steps += 3 * h; if (W.steps > .9) { W.steps = 0; SND.step(false); } }
  } else {
    P.climbing = false;
    if (P.mantle) { const m = P.mantle; m.t = Math.min(1, m.t + h / .3); P.pos.lerpVectors(m.a, m.b, m.t); if (m.t < .5) P.pos.y = m.a.y + (m.b.y - m.a.y) * m.t * 2; P.vy = 0; P.vel.set(0, 0, 0); if (m.t >= 1) { P.mantle = null; P.onGround = true; } } // mantling: up first, then over the edge
    else {
    if (live && !still && tap('Space') && P.onGround) { P.vy = MOVE.jump; W.slideT = 0; }
    P.vy -= grav() * h;
    const air = !P.onGround, fall = -P.vy; moveChar(P, P.vel.x * h, P.vy * h, P.vel.z * h);
    if (air && P.onGround && fall > 3.5) SND.land(fall); // boots and gear hitting the ground (not small step-downs)
    const drop = air && P.onGround && live && !NET.on && !MODE.practice ? fall * fall / (2 * grav()) - 4.5 : 0; if (drop > 0) { const d = Math.min(P.hp - 1, Math.round(drop * 10)); if (d > 0) { P.hp -= d; P.hurtT = match.time; SND.hurt(); view.hurtT = Math.min(1, .45 + d / 60); } } // fall damage: 10 per metre past 4.5 m; never kills
    if (live && iz > 0 && !P.onGround && k('Space')) { const d = MOVE.r + .35, x = P.pos.x - Math.sin(P.yaw) * d, z = P.pos.z - Math.cos(P.yaw) * d; // jump held into a ledge up to 1.7 m above your feet: climb onto it
      const top = Math.max(-1, ...boxes.filter(b => x > b.min.x && x < b.max.x && z > b.min.z && z < b.max.z && b.min.y < P.pos.y + 1.7 && b.max.y - P.pos.y > .3 && b.max.y - P.pos.y <= 1.7).map(b => b.max.y)), to = new V3(x, top + .01, z);
      if (top > 0 && !blocked(to, P.h)) { P.mantle = { a: P.pos.clone(), b: to, t: 0 }; SND.step(false); } }
    }
  }
  const moved = Math.hypot(P.pos.x - before.x, P.pos.z - before.z);
  if (P.onGround && !P.climbing) { // one step phase drives the bob and the footsteps: 1.28 rad per metre, a footfall at each low point (bobT = π/2 + kπ)
    const was = Math.floor((W.bobT - Math.PI / 2) / Math.PI); W.bobT += moved * 1.28;
    if (Math.floor((W.bobT - Math.PI / 2) / Math.PI) > was && !walkKey) SND.step(sprinting);
  }
  if (P.protectT > 0 && (P.pos.distanceTo(P.spawnPos) > 2)) P.protectT = 0;
  W.sprintT = sprinting ? 0 : W.sprintT + h;
  P.sprinting = sprinting;

  // weapon
  // weapon switching: Q toggles, 1 / 2 pick a slot, mouse wheel toggles; the gun lowers, swaps at the midpoint, raises (0.7 s)
  if (live && G.scope && W.ads > .9 && (tap('WheelUp') || tap('WheelDown'))) { W.zoom2 = tap('WheelUp'); if (W.zoom2 && !S.zoomSeen) { S.zoomSeen = true; saveS(); } } // scoped in: the wheel steps the zoom (up 2×, down back) instead of swapping
  else if (live && (tap('KeyQ') || tap('WheelUp') || tap('WheelDown'))) startSwitch(1 - cur);
  if (live && tap('Digit1')) startSwitch(0); if (live && tap('Digit2')) startSwitch(1);
  if (live && W.firing && W.mag === 0 && W.reserve === 0 && cur === 0 && SLOT[1].mag + SLOT[1].reserve > 0) startSwitch(1); // primary completely empty → pistol
  if (W.switchT > 0) { W.switchT -= h; if (!W.swapped && W.switchT <= W.switchDur / 2) { W.swapped = true; equip(W.switchTo); SND.handle(G.id, 'in'); } if (W.switchT < 0) W.switchT = 0; }
  rangeStep(tap); // firing range controls (B / N)
  if (live && (tap('Digit3') || W.firing && SLOT.every(s => !s.mag && !s.reserve))) startMelee(); // knife (or fire with nothing left in any gun: Infected, Knives)
  if (live && tap('KeyT') && !MODE.practice && match.time - (view.sprayT ?? -9) > 1) { const d = camera.getWorldDirection(new V3()), hit = resolveShot(camera.position, d, P, 4); if (hit.normal && hit.t < 4) { view.sprayT = match.time; spray(hit.point, hit.normal, (localStorage.getItem('vanguard-name') || '').trim() || 'Vanguard'); noise(.35, { freq: 5000, to: 2500, type: 'highpass', vol: .08 }); netSpray(hit.point, hit.normal); } } // Spray: your tag on the wall you face (within 4 m)
  if (live && tap('KeyH') && torch) { view.nvg = !view.nvg; tone(view.nvg ? 1800 : 900, .08, { type: 'square', vol: .05 }); } // Night: goggles on / off (the flashlight goes off while they're on)
  if (live && tap('KeyE') && !takeDrop()) throwBack(); // a gun on the floor, else an enemy frag at your feet // (an enemy frag at your feet)
  if (live && tap('Digit4')) startThrow(lethal()); // lethal grenade (the class's: frag or semtex)
  if (live && tap('Digit5') && has('stim')) { if (W.smoke > 0 && P.hp < 100 && !NET.client && W.grenT <= 0) { W.smoke--; P.hp = 100; view.hurtT = 0; tone(520, .12, { to: 900, type: 'triangle', vol: .14 }); noise(.25, { freq: 3000, to: 1200, vol: .08 }); } } // Stim: back to full health at once (one per life)
  else if (live && tap('Digit5') && has('resup')) { if (W.smoke > 0 && !MODE.oitc && !knives() && !(MODE.inf && match.infMe) && (SLOT.some((s, i) => (i === cur ? W.reserve : s.reserve) < s.G.reserve) || W.gren < W.gren0)) { W.smoke--; W.gren = Math.min(W.gren0, W.gren + 1); SLOT.forEach(s => { s.reserve = Math.max(s.reserve, s.G.reserve); }); W.reserve = Math.max(W.reserve, SLOT[cur].G.reserve); SND.handle(G.id, 'in'); noise(.18, { freq: 900, to: 400, vol: .1 }); } } // Resupply: spare ammo back to full for both guns
  else if (live && tap('Digit5') && has('tacins')) dropFlare(); else if (live && tap('Digit5')) startThrow(has('stun') ? 'stun' : has('gas') ? 'gas' : has('decoy') ? 'decoy' : 'smoke'); // smoke grenade (or the Stun Grenade / Tear Gas perk's)
  meleeStep(h);
  const busy = W.switchT > 0 || W.meleeT > 0 || W.grenT > 0 || P.climbing || still; // (both hands on the ladder)
  // inspect: T, or by itself after 12 s standing still; firing, aiming, reloading, swapping, sprinting or moving off cancels it
  const doing = !live || busy || W.firing || W.adsHeld || W.reloadT > 0 || sprinting || W.ads > .05, moving = Math.hypot(P.vel.x, P.vel.z) > .3;
  W.idleT = doing || moving ? 0 : W.idleT + h;
  if (!doing && !(W.inspectT > 0) && (tap('KeyF') || W.idleT > 12)) { W.inspectT = 1e-6; W.idleT = -20; } // (idle: at most every ~30 s)
  if (W.inspectT > 0) {
    const I = INSPECT[inspectKind(G)], was = W.inspectT / I.dur;
    if (doing) W.inspectT = 0; else if ((W.inspectT += h) >= I.dur) W.inspectT = 0;
    else for (const [at, ph] of I.sounds) if (was < at && W.inspectT / I.dur >= at) SND.handle(G.id, ph); // the sling and metal rattle as it turns
  }
  W.ads = clamp(W.ads + (W.adsHeld && W.reloadT <= 0 && !busy && !sprinting && live ? 1 : -1) * h / G.adsTime, 0, 1);
  W.fireCd = Math.max(W.fireCd - h, -h);
  if (live && (W.firing || (G.semi && W.pull)) && !busy && W.reloadT <= 0 && W.sprintT >= G.sprintToFire && W.fireCd <= 0 && !KS.selecting && !view.kc) { playerFire(); W.fireCd += 60 / G.rpm; W.pull = false; if (G.semi) W.firing = false; } // semi-auto: one shot per click
  const sp = W.ads > .5 ? G.ads : G.hip; W.bloom = Math.max(0, W.bloom - sp.recover * h);
  if (W.shots && match.time - W.lastShot > Math.max(.1, 60 / G.rpm + .05)) { // burst over → return 60% of vertical recoil over 400 ms
    W.returnLeft = W.burstPitch * G.recoilReturn; W.returnRate = W.returnLeft / G.recoilReturnTime; W.burstPitch = 0; W.shots = 0;
  }
  if (W.returnLeft > 0) { const d = Math.min(W.returnLeft, W.returnRate * h); P.pitch -= d; W.returnLeft -= d; }
  if (live && (tap('KeyR') || (S.autoReload && W.mag === 0 && W.fireCd <= 0)) && W.meleeT <= 0) startReload(); // Settings → Auto reload: once the last shot's cycle is done
  if (W.reloadT > 0) {
    W.reloadT -= h; const pr = 1 - W.reloadT / W.reloadDur;
    if (!W.magOutDone && pr > .15) { W.magOutDone = true; SND.reload(G.id, 'out'); }
    if (G.id === 'sg') while (W.shellsDone < W.shells && pr > .1 + (W.shellsDone + 1) * (G.magInAt - .1) / W.shells) { W.shellsDone++; SND.reload('sg', 'shell'); } // one shell at a time
    if (!W.magInDone && pr > G.magInAt) { W.magInDone = true; SND.reload(G.id, 'in'); const n = Math.min(G.mag - W.mag, W.reserve); W.mag += n; if (!match.infAmmo) W.reserve -= n; }
    if (W.reloadEmpty && !W.chDone && pr > .88) { W.chDone = true; SND.reload(G.id, 'charge'); }
    if (W.reloadT <= 0) W.reloadT = 0;
  }
  if (live && W.mag === 0 && W.reserve > 0 && (W.firing || G.semi) && W.reloadT <= 0 && !busy) startReload();
  // health regen after a short delay
  if (match.time - P.hurtT > RULES.regenDelay * (has('quick') ? .5 : 1) && P.hp < 100) P.hp = Math.min(100, P.hp + RULES.regenRate * h); // shortcut: online a friend's health is the host's, and the host doesn't know friends' perks, so Quick Fix works offline or for the host only; send perks in the join message to upgrade
}
