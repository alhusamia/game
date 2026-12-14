// Match flow: start, damage, kills, kill feed, end.
import { silhouettes } from '../render/gunsmith.js';
import * as THREE from 'three';
import { SND } from '../audio/sound.js';
import { KSR, STREAKS } from '../config/loadouts.js';
import { FFA, LADDER, MODE, MODE_ID, foe } from '../config/modes.js';
import { botSwap } from './bots.js';
import { DIFF, LENGTHS, MOVE, RULES, XP, dailyFor, dayNum } from '../config/tuning.js';
import { WEAPONS, stats } from '../config/weapons.js';
import { S, prof } from '../core/settings.js';
import { addPing, match, view } from '../core/state.js';
import { foggy } from '../world/maps.js';
import { $, DEG, V3, angDiff, clamp, esc, pick, rnd } from '../core/util.js';
import { chars, player } from './characters.js';
import { KS, banner, scorePop, botAirstrike, callUAV, callCUAV, closePicker, endChopper, endMissile, resetStreaks } from './killstreaks.js';
import { clearDrops, dropGun } from './pickups.js';
import { clearSpray } from '../render/spray.js';
import { CLASSES, G, MYSTREAKS, SLOT, W, classWeapon, cur, ggNext, has, onlyGun, resetWeapon, streakCost } from './loadout.js';
import { SD, checkEnd, dropTag, infect, playerWon, resetMode } from './modes.js';
import { resetSpawns, spawn } from './spawns.js';
import { clearFx, showDmgDir } from '../render/fx.js';
import { addNade, clearNades } from './grenades.js';
import { resetProps } from '../world/props.js';
import { loadEfk } from '../render/efk.js';
import { scene, std } from '../render/scene.js';
import { botRifle, hitReact } from '../render/soldiers.js';
import { firstCard, showDeath } from '../ui/screens.js';
import { NET, clientStarted, hostHurt, hostKill, netHit, queue } from '../net/sync.js';
const DROP = { geo: new THREE.BoxGeometry(.4, .25, .3), mat: null }; // Scavenger ammo drops share one shape and material

export const hardcore = () => !!S.hc && !NET.on && !MODE.practice, hsOnly = () => !!S.hsOnly && !NET.on && !MODE.practice, grav = () => MOVE.gravity * (S.lowGrav && !NET.on && !MODE.practice ? .35 : 1); // (grav: Low gravity, an offline match option) // offline only: online the host's rules would differ from the friends'
export function startMatch() {
  Object.assign(match, { taken: 0, afterlife: 0, close: 0, blind: 0, buzz: 0, noscope: 0, pblank: 0, ksUsed: {}, ggLv: 0, comeback: 0, avenger: 0, savior: 0, creload: 0, hipk: 0, csnipe: 0, slidek: 0, air: 0, hhunt: 0, qscope: 0, colla: 0, shotId: 0, kShot: -1, wbang: 0, bull: 0, arson: 0, sticky: 0, lastr: 0, scvg: 0, thund: 0, fogk: 0, nowl: 0, hsRun: 0, dry: 0, avenge: null }); // this match's medals (Records), deaths since your last kill, who just killed a teammate
  match.adapt = 1; clearDrops(); clearSpray(); // Adaptive bots start at Medium; no guns left lying from the last match
  match.bigHead = !!S.bigHead && !NET.on && !MODE.practice; match.paint = !!S.paint && !NET.on && !MODE.practice; match.turbo = !!S.turbo && !NET.on && !MODE.practice; match.infAmmo = !!S.infAmmo && !NET.on && !MODE.practice && !MODE.oitc; // (Turbo: everyone 30% faster) // Big heads, Paintball (offline options)
  view.chatLog = []; match.time = 0; match.timeLeft = MODE.practice || MODE.surv ? Infinity : NET.on ? RULES.timeLimit : (LENGTHS[S.len] ?? LENGTHS[1]) * 60; match.score = [0, 0]; match.down = 0; match.overtime = false; match.firstKill = null; match.gunH = {}; match.vic = {}; match.byK = {}; match.bestLife = 0; match.dmg = 0; match.longshots = 0; match.clutches = 0; match.nemesis = null; match.revenge = 0; match.longest = 0; match.multi = 0; match.lastKillT = null; match.bestMulti = 0; match.hsRow = match.bestHsRow = 0; match.aceR = -1; match.deathsLog = []; match.myLog = []; match.gunK = {}; match.dailyShown = false; match.shots = match.hits = 0; match.gunS = {}; view.pings = []; match.paused = false;
  for (const c of chars) { Object.assign(c, { kills: 0, deaths: 0, assists: 0, headshots: 0, best: 0, kc: 0, caps: 0, tags: 0, denies: 0, carry: 0, pingGoal: null, alive: false, slot: Math.floor(rnd(0, 3)), firedT: -99, hurtT: -99, hurtBy: null, lastSeen: null, lastSeenT: -99 }); c.pos.set(999, 0, 999); } // nothing carries over from the last match
  firstCard(); document.body.classList.toggle('hc', hardcore()); // (style.css hides the minimap, health, ammo and crosshair)
  MODE.base ??= MODE.limit; if (MODE.duel) MODE.limit = [5, 10, 20].includes(S.duelTo) ? S.duelTo : 10; // 1v1 Duel: the kill target picked on the Play sheet
  else MODE.limit = !NET.on && S.size === 3 && ['tdm', 'kc'].includes(MODE_ID) ? Math.round(MODE.base / 2) : MODE.base; // 3v3 offline: half the kills to win (half the players to kill)
  if (!MODE.practice) $('limitLbl').textContent = `First to ${MODE.limit}`; // (the label was written at load)
  resetMode();
  const GUNS = ['ar', 'ar', 'br', 'smg', 'smg', 'smg2', 'lmg', 'dmr', 'sr', 'sg'], roll = chars.filter(c => !c.isPlayer && c.team === 0).map(() => pick(GUNS)), hand = [[...roll], [...roll, 'ar']]; // team modes: both sides get the same guns (your slot counts as a rifle); random per bot, one side drew three snipers vs rifles and lost the fights 15:46
  for (const c of chars) if (!c.isPlayer && !NET.on) { // bots roll a random loadout each match (online: the host's roster sets them)
    c.wid = MODE.duel && S.duelGun === 'same' ? classWeapon(CLASSES[S.cls] || CLASSES[0]) : MODE.duel && WEAPONS[S.duelGun] ? S.duelGun : MODE.gg ? LADDER[0] : MODE.sharp ? match.sharpGun : MODE.oitc || (MODE.inf && c.team === 1) ? 'pistol' : onlyGun() ? onlyGun() : FFA ? pick(GUNS) : hand[c.team].shift() ?? pick(GUNS); c.G = stats(c.wid); c.mag = c.G.mag; // (duel: the gun picked on the Play sheet)
    if (c.mesh) { const u = c.mesh.userData, g = u.guns ||= {}; g[u.gunId] = u.gun; scene.remove(u.gun); u.gun = g[c.wid] ||= botRifle(c.wid); u.gun.visible = true; u.gunId = c.wid; scene.add(u.gun); } // reuse this bot's gun for that weapon (the cache bots.js swaps from): a new one each match piled up on the GPU
  }
  resetStreaks(); clearFx(); clearNades(); resetSpawns(); resetProps(NET.on); loadEfk();
  match.watch = !!S.watch && !NET.on && !MODE.practice && !MODE.surv && !MODE.duel; if (match.watch) { player.bench = true; player.alive = false; const e = !FFA && chars.find(c => !c.isPlayer && c.team !== player.team); if (e) { e.bench = true; e.alive = false; } } // Watch: you sit out (and one enemy bot, to keep the teams even)
  if (!NET.client) { for (const c of chars) if (!c.bench) spawn(c, true); } // (online, a friend's soldiers appear as the host places them) · braces: without them this else belonged to the `if (!c.bench)`, so a friend never ran it
  else { resetWeapon(); clientStarted(); } // a friend: the class's gun in hand now (the host's spawn can come after this game's countdown starts; without one the view had no gun to draw)
  $('feed').innerHTML = ''; $('hud').classList.remove('nohud'); $('center').innerHTML = ''; $('board').classList.add('hidden');
  match.state = 'countdown'; match.countdown = 3.999; match.lastCount = 4;
}

// damage, kills, assists, killfeed
export function damage(t, amount, by, head, src, at, dir, part) { // src: undefined = gun, or a killstreak id; at: blast position (damage arrow points there); dir, part: the hit's direction and body part (flinch, and the ragdoll's push if it kills)
  if (!t.alive || !foe(t, by) || t.protectT > 0 || t.remote && !t.net?.have) return false; // (online: nobody can hurt a friend whose game is still loading)
  if (!src && !head && hsOnly()) return false;
  if (t.jugg) amount *= .35; // Juggernaut armor
  if (MODE.inf && t.team === 1) amount *= .4; // the infected are tough: they only have a knife
  if (MODE.oitc && !src) amount = 999; // One in the Chamber: any bullet kills // Headshots only (offline): a gun hit anywhere else does nothing
  if (dir) hitReact(t, dir, head ? 'head' : part || 'body', amount / 35);
  if (by.isPlayer) t.spotT = match.time; // (Spotter perk: the minimap shows them for 3 s)
  if (NET.client) { if (by.isPlayer) netHit(t, amount, head, src, at, dir, part); return false; } // online, a friend's hit is a claim: the host referees and replies
  if (t.isPlayer && ['air', 'mortar', 'bomber', 'missile', 'frag', 'semtex', 'molotov', 'claymore'].includes(src) && has('mask')) amount *= KSR.maskFactor; // blast mask: all explosives
  if (hardcore()) amount *= 3; // hardcore: everything hits three times as hard (bots too)
  const real = Math.min(amount, Math.max(0, t.hp)); by.rdmg = (by.rdmg || 0) + real; if (by.isPlayer && t !== by) match.dmg += real; if (t.isPlayer) match.taken += real; // rdmg: damage dealt this S&D round (MVP)
  if (by.isPlayer || t.isPlayer) { const m = view.life[by.isPlayer ? 'given' : 'taken'], o = by.isPlayer ? t : by, e = m.get(o) || [0, 0]; e[0] += real; e[1]++; m.set(o, e); }
  t.hp -= amount; t.hurtT = match.time; t.hurtBy = by; t.dmg.set(by, match.time);
  hurtFeedback(t, amount, by, at); hostHurt(t, by, amount, head, at, src);
  if (!t.isPlayer) { t.errY += rnd(-.07, .07); t.errP += rnd(.02, .07); } // bots flinch too: their aim is thrown off when hit
  if (t.hp > 0 && t.hp < 40 && t.bot && !NET.client && !FFA && !MODE.practice && (t.team === player.team || NET.host && chars.some(c => c.remote && c.team === t.team)) && !(match.time - match['helpT' + t.team] < 30 && match.time >= match['helpT' + t.team])) { match['helpT' + t.team] = match.time; if (t.team === player.team) { showChat(t, 0); addPing(t.pos.x, t.pos.z, t); view.pings.at(-1).help = true; } queue({ t: 'chat', i: 0, by: t.nid }); queue({ t: 'ping', p: [Math.round(t.pos.x), Math.round(t.pos.z)], by: t.nid, h: 1 }); } // a hurt teammate bot calls for help (at most every 30 s): its ping shows you where, and another bot goes · online the host's bots call too, on any side with a friend (each side every 30 s), and friends on that team get the line and the green ping
  if (t.hp > 0) return false;
  if (at && t.mesh) { const u = t.mesh.userData; u.hitDir.set(t.pos.x - at.x, 0, t.pos.z - at.z).normalize(); u.hitK = clamp(amount / 90, 1, 2.2); u.hitPart = 'blast'; } // thrown away from the blast, not the thrower
  kill(t, by, head, src, !!(at || dir));
  return true;
}
export function hurtFeedback(t, amount, by, at) { // what a hit looks and sounds like (online friends get it from the host's events)
  if (t.isPlayer) { SND.hurt(); const src = at ? { pos: at } : by; showDmgDir(src, amount); const fl = has('tough') ? .25 : 1;
    const side = Math.sign(angDiff(Math.atan2(-(src.pos.x - t.pos.x), -(src.pos.z - t.pos.z)), t.yaw)) || 1, g = clamp(amount / 30, .4, 1.4) * fl, R = view.rec; // the gun in your hands is knocked: dips, rolls away from the hit, back a little
    R.vx -= 1.6 * DEG * 35 * g; R.vr -= side * 2.4 * DEG * 35 * g; R.vz += .45 * g; if (S.shake) view.shake = Math.max(view.shake, .5 * fl);
    view.hurtT = Math.min(1, .45 + amount / 60); if (S.shake) view.punch += (Math.random() < .5 ? -1 : 1) * .045 * fl; // red flash + head roll
    if (S.shake) { view.kickP += rnd(.015, .04) * fl; view.kickY += rnd(-.025, .025) * fl; } } // flinch: kicks the camera only, the aim stays put (BOCW-style)
  if (t.mesh) { t.flashT = .1; t.mesh.userData.hitT = .18; }
}
export function kill(v, k, head, src, aimed) { // aimed: the victim's model already holds the hit's direction (damage, or the host's kill event)
  if (v.isPlayer && v.lifeAt != null) match.bestLife = Math.max(match.bestLife, match.time - v.lifeAt); // your longest life, for the results and Records
  if (v.isPlayer && has('mart') && !NET.on && !MODE.practice) addNade(v.pos.clone().setY(v.pos.y + .6), new THREE.Vector3(0, 1.5, 0), v, false, 'frag', 2.5); // Martyrdom: a live frag drops where you fall
  if (v.jugg && MODE.juggm && k !== v) match.juggNext = k;
  if (S.diff === 4 && !MODE.practice && !NET.on && (k.isPlayer && !v.isPlayer || v.isPlayer && !k.isPlayer && k !== v)) { const r0 = Math.round(match.adapt); match.adapt = clamp(match.adapt + (k.isPlayer ? .2 : -.3), 0, 3); const r1 = Math.round(match.adapt); if (r1 !== r0) banner(`BOTS · ${DIFF[r1].name.toUpperCase()}`, r1 > r0); } // Adaptive bots: harder as you win fights, easier as you lose them // Juggernaut mode: the killer takes over
  if (match.state === 'live') dropGun(v); // (a bot's gun stays where it fell: game/pickups.js)
  v.alive = false; v.deaths++; v.respawnT = RULES.respawn; const ended = v.streak; v.streak = 0; match.deathsLog.push({ p: v.pos.clone(), t: match.time, team: v.team, me: v.isPlayer }); // (team / me: the minimap's death marks)
  if (v.mesh) { // the fall (and the ragdoll's push) go along the killing hit; without one, away from the killer
    const u = v.mesh.userData;
    if (!aimed) { u.hitDir.set(v.pos.x - k.pos.x, 0, v.pos.z - k.pos.z).normalize(); u.hitK = 1; u.hitPart = head ? 'head' : 'body'; }
    const rel = angDiff(Math.atan2(u.hitDir.x, u.hitDir.z), v.yaw);
    u.death = Math.abs(rel) < Math.PI / 4 ? 'back' : Math.abs(rel) > Math.PI * .75 ? 'fwd' : rel > 0 ? 'right' : 'left';
    u.snap = u.bones.map(b => b.quaternion.clone()); u.deadT = .001; u.muzzle.visible = false; u.pooled = false;
  }
  hostKill(v, k, head, src); // (after the model has the hit: the event carries it)
  k.kills++; if (head) k.headshots++;
  if (MODE.inf && v.team === 0) infect(v); // killed (or killed themselves): back as infected
  if (MODE.surv && !v.isPlayer) v.bench = true; // Survival: out until a later wave
  if (!NET.on && !MODE.practice && S.botTalk && k !== v && (v.isPlayer || k.isPlayer) && Math.random() < .25) { const b = v.isPlayer ? k : v; setTimeout(() => b.name && showChat(b, 0, pick(v.isPlayer ? TAUNT : GRUMBLE)), 900); } // bots talk back now and then
  if (!NET.on && !MODE.practice && S.botTalk && !FFA && k.isPlayer && foe(k, v) && Math.random() < .3) { const m = chars.find(c => c.bot && c.alive && c.team === k.team && c.pos.distanceTo(k.pos) < 30); if (m) setTimeout(() => m.alive && showChat(m, 3), 1600); } // a teammate bot nearby says "Nice shot" now and then (after the enemy's reply)
  if (MODE.gg && src === 'knife' && v !== k && v.kills > 0) { v.kills--; if (v.isPlayer) { match.ggLv = v.kills; banner(`SET BACK · ${WEAPONS[LADDER[v.kills]].name.toUpperCase()}`, true); } else if (!v.remote) v.wid = LADDER[v.kills]; feedNote(v, 'was knifed back a gun'); } // Gun Game: a knife kill costs the victim a gun
  if (MODE.oitc && k !== v && !src) { if (k.isPlayer) W.reserve++; else { k.ammo = (k.ammo || 0) + 1; if (k.mag <= 0) k.reloadT = .6; } } // a gun kill earns a bullet back
  if (MODE.gg && k !== v && LADDER[k.kills]) { if (k.isPlayer) { match.ggLv = k.kills; ggNext(LADDER[k.kills]); banner(`GUN ${k.kills + 1} OF ${LADDER.length} · ${WEAPONS[LADDER[k.kills]].name.toUpperCase()}`); } else if (!k.remote) { k.wid = LADDER[k.kills]; botSwap(k, k.wid); } } // Gun Game: on to the next gun
  if (k.isPlayer && !v.isPlayer) { const id = src || G.id; match.gunK[id] = (match.gunK[id] || 0) + 1; if (head) match.gunH[id] = (match.gunH[id] || 0) + 1; match.vic[v.name] = (match.vic[v.name] || 0) + 1; } // your kills by gun (knife, frag, streak), for Records
  if (!match.firstKill) { match.firstKill = k; if (k.isPlayer && v !== k && !MODE.practice) banner('FIRST BLOOD'); } // (a streak banner on the same kill would replace it)
  if (k.isPlayer && v !== k && v === match.nemesis) { match.revenge = (match.revenge || 0) + 1; match.nemesis = null; if (!MODE.practice) banner('REVENGE'); } // you killed whoever last killed you
  if (v.isPlayer && k !== v) { match.nemesis = k; match.byK[k.name] = (match.byK[k.name] || 0) + 1; } // byK: who killed you, how often (death screen, results)
  const far = k.isPlayer && !src && v !== k ? Math.round(k.pos.distanceTo(v.pos)) : 0; if (far >= 40) { match.longshots++; banner(`LONGSHOT · ${far} m`); } // a gun kill from 40 m or more (over first blood / revenge; a streak or multi-kill banner on the same kill replaces it)
  if (k.isPlayer && !v.isPlayer && !src) { match.hsRow = head ? match.hsRow + 1 : 0; match.bestHsRow = Math.max(match.bestHsRow, match.hsRow); if (match.hsRow >= 3) scorePop(`${match.hsRow} headshots in a row`); } // gun kills only (a pop under the crosshair: a third kill's streak banner would hide a banner)
  if (k.isPlayer && !v.isPlayer) { match.multi = match.time - (match.lastKillT ?? -9) <= 4 ? (match.multi || 1) + 1 : 1; match.lastKillT = match.time; match.bestMulti = Math.max(match.bestMulti || 0, match.multi); if (match.multi >= 2) banner(MULTI[Math.min(match.multi, 5) - 2]); } // kills 4 s apart or less chain (a streak earned on the same kill shows over it)
  if (MODE_ID === 'sd' && k.isPlayer && foe(v, k)) { if (match.aceR !== SD.round) { match.aceR = SD.round; match.aceN = 0; } if (++match.aceN === chars.filter(c => foe(c, k)).length) { banner('ACE'); SND.ready(); } } // S&D: you alone took out the whole enemy team this round
  if (k.isPlayer || v.isPlayer) match.myLog.push([match.time, k.isPlayer && !v.isPlayer, v.pos.x, v.pos.z]); // your kills and deaths over time (results timeline)
  if ((!src || src === 'knife' || src === 'tknife' || src === 'frag' || src === 'semtex' || src === 'molotov' || src === 'claymore' || src === 'gas') && MODE_ID !== 'sd') { // killstreak kills don't build streaks (knife kills do)
    k.streak++; k.best = Math.max(k.best, k.streak); if (!k.isPlayer && (k.streak === 5 || k.streak === 10) && !MODE.practice) feedNote(k, `is on a ${k.streak} kill streak${foe(k, player) ? ' · bounty on your map' : ''}`); // (yours has its own banners)
    if (k.isPlayer) { /* (online too: a friend's game counts its kills from the host's kill events) */ for (const id of MYSTREAKS) if (k.streak === streakCost(id)) { KS.inv[id] = (KS.inv[id] || 0) + 1; banner(`${STREAKS[id].name.toUpperCase()} READY · PRESS ${4 + MYSTREAKS.indexOf(id)}`); SND.ready(); } }
    else if (!FFA && !NET.client && !k.remote) { if (k.streak === 3) callUAV(k.team, k); else if (k.streak === 4) callCUAV(k.team, k); else if (k.streak === 5) botAirstrike(k, 'mortar'); else if (k.streak === 7) botAirstrike(k); } // no shared radar in FFA
  }
  if (k.isPlayer && has('scav') && !src) { const d = new THREE.Mesh(DROP.geo, DROP.mat ??= std(0x3d4a2e, { emissive: 0x2a3a10, emissiveIntensity: .8 })); d.position.copy(v.pos).setY(v.pos.y + .15); d.castShadow = true; scene.add(d); KS.drops.push(d); }
  if (k.isPlayer && !v.isPlayer && !match.dailyShown && !MODE.practice) { const d = dailyFor(dayNum()), dl = prof.daily?.day === dayNum() ? prof.daily : { n: 0 }; // the daily challenge just got finished: say so now (the XP comes at match end)
    if (!dl.done && dl.n + d.n({ kills: k.kills, heads: k.headshots, win: false, best: k.best, knife: match.gunK.knife || 0, frag: match.gunK.frag || 0, gk: match.gunK }) >= d.goal) { match.dailyShown = true; banner(`DAILY CHALLENGE DONE · +${XP.daily} XP`); SND.ready(); } }
  for (const [a, t] of v.dmg) if (a !== k && foe(a, v) && match.time - t < RULES.assistWindow) { a.assists++; if (a.isPlayer) scorePop(`+${XP.assist} Assist`); }
  if (v.isPlayer) match.dry++; else if (!k.isPlayer && !foe(v, player) && foe(k, player)) match.avenge = { k, t: match.time }; // (Comeback / Avenger)
  if (k.isPlayer && foe(v, k) && !MODE.practice) { const d = k.pos.distanceTo(v.pos); const medal = (key, txt) => { match[key]++; if (S.medalPops !== false) { scorePop(txt); SND.medal(); } }; if (ended >= 5) medal('buzz', `Buzzkill · ended a ${ended} streak`); if (!src && G.scope && W.ads < .3) medal('noscope', 'No-scope'); if (!src && d <= 2) medal('pblank', 'Point blank'); if (!src && W.mag === 0 && G.mag > 1) medal('lastr', 'Last round'); if (!src && cur === 0 && SLOT[0].picked) medal('scvg', 'Scavenged'); if ((g => g >= 0 && g < .6)(match.time - (view.boltT ?? -9))) medal('thund', 'Thunderstruck'); if (foggy && d > 30) medal('fogk', 'Through the fog'); if (view.nvg) medal('nowl', 'Night owl'); if (match.dry >= 4) medal('comeback', 'Comeback'); if (!k.alive) medal('afterlife', 'Afterlife'); else if (k.hp <= 20) medal('close', 'Close call'); if ((!src || src === 'knife') && (-Math.sin(v.yaw) * (k.pos.x - v.pos.x) - Math.cos(v.yaw) * (k.pos.z - v.pos.z)) < -.5 * Math.hypot(k.pos.x - v.pos.x, k.pos.z - v.pos.z)) medal('blind', 'Blindside'); match.dry = 0; if (match.avenge?.k === v && match.time - match.avenge.t <= 5) { medal('avenger', 'Avenger'); match.avenge = null; } if (chars.some(c => c !== k && c.alive && c.team === k.team && c.dmg?.get(v) >= match.time - 1.5 && c.dmg.get(v) <= match.time)) medal('savior', 'Savior'); if (v.reloadT > 0) medal('creload', 'Caught reloading'); if (!src && !G.scope && W.ads < .1 && d > 15) medal('hipk', 'From the hip'); if ((v.wid === 'dmr' || v.wid === 'sr') && d > 30) medal('csnipe', 'Counter-snipe'); if (!src && W.slideT > 0) medal('slidek', 'Slide kill'); if (!src && !k.onGround && !k.climbing) medal('air', 'Airborne'); match.hsRun = head && !src ? match.hsRun + 1 : 0; if (match.hsRun === 3) medal('hhunt', 'Headhunter · 3 headshots in a row'); if (!src && match.wbV === v) medal('wbang', 'Wallbang'); if (src === 'tknife') medal('bull', 'Bullseye'); if (src === 'molotov') medal('arson', 'Arsonist'); if (src === 'semtex' && match.stickV === v) medal('sticky', 'Sticky'); if (!src && G.scope && W.ads >= .3 && view.adsT < .5 && match.kShot !== match.shotId) medal('qscope', 'Quickscope'); if (!src && match.kShot === match.shotId) medal('colla', 'Collateral'); if (!src) match.kShot = match.shotId; } // medals: you ended a big streak, a scoped gun from the hip, a gun kill at arm's length
  if (k.isPlayer && v !== k && !MODE.practice) scorePop(head ? `+${XP.kill + XP.headshot} Headshot` : `+${XP.kill} Kill`); // (the XP the results card will count)
  if (match.state === 'live' && !NET.client) { if (MODE_ID === 'tdm' || MODE.duel) match.score[k.team]++; else if (MODE_ID === 'vip') match.score[k.team] += v.vip && foe(k, v) ? 3 : 1; else if (MODE_ID === 'kc' || MODE_ID === 'grind') { dropTag(v); for (let i = 0; i < Math.min(v.carry || 0, 8); i++) dropTag(v, undefined, v.pos.clone().add(new V3(rnd(-1, 1), 0, rnd(-1, 1)))); v.carry = 0; } } // (Grind: the tags they carried fall too) // a late airstrike can't flip the result
  if (k.isPlayer && !src) match.longest = Math.max(match.longest, Math.round(k.pos.distanceTo(v.pos))); // your longest gun kill (m)
  feed(k, v, head, src);
  if (v.isPlayer) { closePicker(); showDeath(k, head, src); if (KS.chopper) endChopper(); if (KS.missile) endMissile(); }
  if (!NET.client) checkEnd(); // (online, the host decides when it ends)
}
const HS_ICON = '<svg class="hs" viewBox="0 0 16 16" role="img" aria-label="headshot"><circle cx="8" cy="8" r="5" fill="none" stroke="currentColor" stroke-width="1.7"/><circle cx="8" cy="8" r="1.7" fill="currentColor"/><path d="M8 0v4.2M8 11.8V16M0 8h4.2M11.8 8H16" stroke="currentColor" stroke-width="1.7"/></svg>'; // a scope reticle on the target: the kill was a headshot
const TAUNT = ['Got you', 'Too slow', 'Check your corners', 'Nice try', 'Next time'], GRUMBLE = ['Nice shot', 'Lucky', 'Where did that come from?', 'Ugh', 'Good one']; // bots: after killing you / being killed by you
export const CHAT = ['Need help', 'Enemy here', 'On my way', 'Nice shot']; // quick chat lines (index sent online)
function feedNote(c, text) { // a line about someone in the kill feed, for 5 s
  const el = document.createElement('div'); el.className = 'kf'; el.innerHTML = `<span class="${c.team ? 'tb' : 'ta'}">${esc(c.name)}</span><span class="w">${text}</span>`;
  $('feed').prepend(el); while ($('feed').children.length > 4) $('feed').lastChild.remove(); setTimeout(() => el.style.opacity = '0', 4600); setTimeout(() => el.remove(), 5000); }
export const joinNote = c => feedNote(c, 'joined the match'); export const inNote = c => feedNote(c, 'is in · finished loading'); // online, host: a friend whose game loaded after the countdown
export function leftNote(c) { feedNote(c, 'left · a bot takes over'); c.name += ' (bot)'; } // online: a friend left mid-match; their soldier is now a bot
export function showChat(by, i, text = CHAT[i]) { // a teammate's (or your) quick chat line, in the kill feed
  if (!by.isPlayer && view.muted.has(by.name)) return; // muted (pause menu)
  if (NET.on && !by.bot) view.chatLog = [...view.chatLog || [], [by.name, text]].slice(-5); // online: you and friends' lines, for the scoreboard
  const el = document.createElement('div'); el.className = 'kf'; el.innerHTML = `<span class="${by.team ? 'tb' : 'ta'} ${by.isPlayer ? 'me' : ''}">${esc(by.name)}</span><span class="w">${esc(text)}</span>`;
  $('feed').prepend(el); while ($('feed').children.length > 4) $('feed').lastChild.remove(); SND.click(); setTimeout(() => el.style.opacity = '0', 4600); setTimeout(() => el.remove(), 5000);
}
const MULTI = ['DOUBLE KILL', 'TRIPLE KILL', 'QUAD KILL', 'MULTI KILL'];
function feed(k, v, head, src) {
  if (S.feedMine && !k.isPlayer && !v.isPlayer) return; // Settings: only yours
  const dist = k.isPlayer && !src ? Math.round(k.pos.distanceTo(v.pos)) : 0; // your gun kills from 15 m out show how far
  const el = document.createElement('div'); el.className = 'kf';
  const nm = c => `<span class="${c.team ? 'tb' : 'ta'} ${c.isPlayer ? 'me' : NET.on && !c.bot ? 'pal' : ''}">${esc(c.name)}</span>`;
  const gun = !src && (k.isPlayer ? G : k.G || WEAPONS.ar), pic = gun && silhouettes[gun.id]; // a gun kill shows the gun's silhouette, as in CS; knife, grenade and streak kills keep their names
  el.innerHTML = `${nm(k)}<span class="w">${pic ? `<img class="wi" src="${pic}" alt="${esc(gun.name)}" title="${esc(gun.name)}">` : src === 'knife' ? 'Combat knife' : src === 'frag' ? 'Frag grenade' : src === 'tknife' ? 'Throwing knife' : src === 'molotov' ? 'Molotov' : src === 'gas' ? 'Tear gas' : src === 'claymore' ? 'Claymore' : src === 'semtex' ? 'Semtex' : src === 'bomb' ? 'Bomb' : src ? STREAKS[src].name : gun.name}${head ? HS_ICON : ''}</span>${nm(v)}${dist >= 15 ? `<span class="kd">${dist} m</span>` : ''}`;
  $('feed').prepend(el); while ($('feed').children.length > 4) $('feed').lastChild.remove();
  const ms = (S.feedTime ?? 5) * 1000; setTimeout(() => el.style.opacity = '0', ms - 400); setTimeout(() => el.remove(), ms); // Settings → Kill feed time
}
export function endMatch() {
  if (match.state !== 'live') return;
  match.state = 'ending'; match.endT = 5; W.firing = false; closePicker();
  const win = playerWon();
  $('center').innerHTML = `<div class="display" style="color:var(${win ? '--accent' : '--danger'})">${win ? 'VICTORY' : 'DEFEAT'}</div>`;
  win ? SND.victory() : SND.defeat();
}
