// Online play, the game side. The host runs the match as usual (bots, damage, score, flags, clock) and is the referee;
// each friend's browser moves and shoots its own soldier exactly as offline and reports it. What travels:
//   friend → host: hello, own state ~30/s (position, look, gun), shots (for everyone's tracers), hit claims, grenade throws
//   host → friends: lobby, start (roster), snapshots ~20/s (every soldier, score, clock, flags, shots), events (hurt, kill, spawn, grenade, end)
// Friendly fire stays off (config/modes.js foe()). Killstreaks are offline-only for now. Kill Confirmed: the host drops and hands out the tags (events).
// Search & Destroy: the host plays every round; snapshots carry the side, the bomb and who's planting/defusing, events the defuse / blast / result.
import { SND } from '../audio/sound.js';
import { FFA, MODE, MODES, MODE_ID, foe } from '../config/modes.js';
import { GRENADE, RULES, SMOKE } from '../config/tuning.js';
import { WEAPONS, stats } from '../config/weapons.js';
import { HOST_WX, S, WXK, ownWeather, prof, saveS } from '../core/settings.js';
import { addPing, match, view } from '../core/state.js';
import { V3, clamp, pick } from '../core/util.js';
import { chars, makeChar, player } from '../game/characters.js';
import { CLASSES, classWeapon } from '../game/loadout.js';
import { CHAT, damage, endMatch, hurtFeedback, inNote, joinNote, kill, leftNote, showChat } from '../game/match.js';
import { ksEvent, ksHost } from '../game/killstreaks.js';
import { FLAGS, HILL, HILLS, kcEvent, sdEvent, sdSnap, sdSync, setFlag, setHill } from '../game/modes.js';
import { k as held } from '../input/input.js';
import { spawn } from '../game/spawns.js';
import { addNade } from '../game/grenades.js';
import { GFX, hitmarker, puff, tracer } from '../render/fx.js';
import { scene } from '../render/scene.js';
import { SPRAY_COLS, spray } from '../render/spray.js';
import { botRifle, hitReact, makeSoldier } from '../render/soldiers.js';
import { SKINS, wearSkin } from '../render/gun-models.js';
import { MAPS, MAP_ID } from '../world/maps.js';
import { MAX_PLAYERS, NET, PROTOCOL, brokerError, broadcast, host, join, reset, send } from './net.js';

export { NET };
export const ONLINE_MODES = ['tdm', 'dom', 'hp', 'kc', 'sd', 'ffa']; // (the Range stays offline)
export const LOBBY = { players: [], teams: 'versus', bots: true, msg: '', err: false, started: false, chat: [] }; // chat: the lobby's last lines { n: name, s: text } // players: { pid, name }
let onLobby = () => {}; export const watchLobby = f => { onLobby = f; };
const changed = () => onLobby();
NET.onStatus = (s, err) => { LOBBY.msg = s; LOBBY.err = err; changed(); };
let deployFlow = () => {}; export const setDeployFlow = f => { deployFlow = f; }; // ui/screens.js: lock the mouse, loading screen, startMatch

export const myName = () => (localStorage.getItem('vanguard-name') || '').trim() || `Player ${Math.floor(Math.random() * 90 + 10)}`;
export const setName = n => localStorage.setItem('vanguard-name', n.slice(0, 16));
const byNid = n => chars.find(c => c.nid === n);

// ---------- lobby ----------
export async function hostRoom() {
  if (!ONLINE_MODES.includes(MODE_ID)) { LOBBY.msg = `${MODE.name} is offline only. The 1v1 Duel, Gun Game, One in the Chamber and the Firing Range are offline; every other mode can be played online.`; LOBBY.err = true; changed(); return; }
  try { await host(); } catch (e) { LOBBY.msg = brokerError(e); LOBBY.err = true; changed(); return; }
  LOBBY.players = [{ pid: 'host', name: myName(), lvl: prof.level }]; LOBBY.started = false; LOBBY.msg = ''; LOBBY.chat = []; changed();
}
export async function joinRoom(code) {
  try { await join(code); } catch (e) { LOBBY.msg = brokerError(e); LOBBY.err = true; changed(); return; }
  send({ t: 'hello', v: PROTOCOL, name: myName(), lvl: prof.level });
}
function restoreOffline() { ownWeather(); // out of online play: this page's own soldiers, teams and names again, and your own weather
  document.body.classList.remove('net'); if (!offline) return; hideAll();
  spare = [...chars, ...spare].filter(c => c !== player && !offline.some(o => o.c === c)); chars.length = 0; // (soldiers made for online play wait for the next room)
  for (const { c, name, team } of offline) { Object.assign(c, { name, team, remote: null, bot: !c.isPlayer, aimHold: false, nid: undefined }); chars.push(c); }
  offline = null;
}
export function leaveRoom() { if (NET.client) send({ t: 'bye' }); else broadcast({ t: 'closed' }); reset(); LOBBY.players = []; LOBBY.started = false; LOBBY.msg = ''; LOBBY.chat = []; restoreOffline(); changed(); }
const WX = Object.fromEntries(WXK.map(k => [k, !!S[k]])); // the weather this page's world was built with
const lobbyMsg = () => ({ t: 'lobby', chat: LOBBY.chat, players: LOBBY.players, teams: LOBBY.teams, bots: LOBBY.bots, busy: LOBBY.started, mode: MODE_ID, map: MAP_ID, diff: S.diff, wx: WX });
export function kickPlayer(pid) { if (!NET.host || LOBBY.started || pid === 'host') return; send({ t: 'bad', why: 'The host removed you from the room.' }, pid); const c = NET.conns.get(pid); NET.conns.delete(pid); NET.onPeerLeft(pid); setTimeout(() => c?.close(), 300); } // host, in the lobby: their game shows the reason and leaves (they can join again with the code)
const flagChat = c => { if (document.hidden && c) document.title = `● ${c.n}: ${c.s}`; }; // a lobby or match chat line while you're in another tab
const say = (n, s) => { LOBBY.chat = [...LOBBY.chat, { n, s }].slice(-6); broadcast(lobbyMsg()); changed(); flagChat({ n, s }); }, saidAt = new Map();
export function lobbySay(s) { s = s.trim().slice(0, 80); if (!s || LOBBY.started) return; if (NET.host) say(myName(), s); else if (NET.client) send({ t: 'say', s }); } // lobby text chat: the host relays every line to everyone
export function setReady(on) { if (NET.client) send({ t: 'ready', on }); }
export function setOption(k, v) { LOBBY[k] = v; broadcast(lobbyMsg()); changed(); }
// a friend whose game has another map or mode loaded reloads into the host's, then rejoins by itself
const rejoinKey = 'vanguard-rejoin';
export function autoJoin() {
  const url = new URLSearchParams(location.search).get('join'), saved = sessionStorage.getItem(rejoinKey);
  sessionStorage.removeItem(rejoinKey);
  const code = (saved || url || '').toUpperCase(); if (code) joinRoom(code);
}

// ---------- the host's match: roster, start ----------
function buildRoster() { // humans first (host = 0), then bots filling each side to 6 (FFA: 12 in all)
  const coop = LOBBY.teams === 'coop' && !FFA, roster = [];
  LOBBY.players.forEach((p, i) => roster.push({ nid: i, name: p.name, team: FFA ? 0 : coop ? 0 : p.t ?? i % 2, pid: p.pid, bot: false }));
  const names = ['Atlas', 'Birch', 'Cobalt', 'Drift', 'Ember', 'Flint', 'Gale', 'Harbor', 'Iris', 'Jett', 'Kestrel', 'Lynx', 'Moss', 'Nomad', 'Onyx', 'Pike'].sort(() => Math.random() - .5);
  const fill = (team, n) => { for (let k = 0; k < n; k++) roster.push({ nid: roster.length, name: names.pop(), team, pid: null, bot: true, wid: pick(['ar', 'ar', 'br', 'smg', 'smg', 'smg2', 'lmg', 'dmr', 'sr', 'sg']) }); };
  if (FFA) { if (LOBBY.bots) fill(1, Math.max(0, 12 - roster.length)); }
  else for (const t of [0, 1]) { const have = roster.filter(r => r.team === t).length; if (LOBBY.bots || coop) fill(t, Math.max(0, (coop && t === 1 ? RULES.teamSize : LOBBY.bots ? RULES.teamSize : 0) - have)); }
  return roster;
}
let offline = null, spare = []; // offline: this page's own roster (put back on leaving); spare: soldiers the last online roster didn't need
const hideAll = () => { for (const c of chars) if (c !== player && c.mesh) { c.mesh.visible = false; c.mesh.userData.gun.visible = false; } };
function applyRoster(roster, mine) { // both sides: the soldiers of this match, the local player at its slot
  offline ??= chars.map(c => ({ c, name: c.name, team: c.team })); hideAll();
  const pool = [...chars.filter(c => c !== player), ...spare]; chars.length = 0;
  for (const r of roster) {
    let c;
    if (r.pid === mine) { c = player; c.name = 'You'; } else { const i = pool.findIndex(p => p.mesh?.userData.team === r.team); c = i >= 0 ? pool.splice(i, 1)[0] : makeChar(r.name, r.team, false); c.name = r.name; c.isPlayer = false; } // (a soldier's uniform tint is its team's)
    Object.assign(c, { nid: r.nid, team: r.team, bot: r.bot, remote: !r.bot && r.pid !== mine ? r.pid : null, wid: r.wid || c.wid || 'ar', aimHold: !r.bot });
    if (c !== player) { c.G = stats(c.wid); c.mag = c.G.mag; if (!c.mesh) { c.mesh = makeSoldier(c.team); c.mesh.visible = false; } setGun(c, c.wid); c.net = { tgt: new V3(), have: false }; }
    chars.push(c);
  }
  spare = pool;
  document.body.classList.add('net'); // (the HUD hides what online play leaves out)
}
function setGun(c, wid, sk = '') { const u = c.mesh?.userData; sk = SKINS[sk] ? sk : ''; if (!u || u.gunId === wid + sk) return; scene.remove(u.gun); u.gun = wearSkin(botRifle(wid), wid, sk); u.gun.visible = false; scene.add(u.gun); u.gunId = wid + sk; c.wid = wid; c.sk = sk; c.G = stats(wid); } // sk: the player's skin (checked: only known names)
const ready = new Set(); export const netRematch = () => send({ t: 're' });
export function hostStart() { // the host's Deploy: everyone into the match
  ready.clear();
  if (!NET.host) return false;
  const roster = buildRoster(); applyRoster(roster, 'host'); for (const p of LOBBY.players) delete p.ready; // (asked again for the next match)
  for (const p of LOBBY.players) if (p.pid !== 'host') send({ t: 'start', roster, you: p.pid, mode: MODE_ID, map: MAP_ID, diff: S.diff }, p.pid);
  LOBBY.started = true; changed(); deployFlow(); return true;
}

// ---------- per-step work (called from game/sim.js) ----------
let sendT = 0; const Q = []; // the host's event queue, flushed with each snapshot
export const queue = ev => { if (NET.host) Q.push(ev); };
export function netRemote(c, h) { // host: a friend's soldier between their reports (their own game moves it)
  if (match.time - c.hurtT > RULES.regenDelay && c.hp < 100) c.hp = Math.min(100, c.hp + RULES.regenRate * h);
  if (c.protectT > 0 && c.spawnPos && c.pos.distanceTo(c.spawnPos) > 2) c.protectT = 0;
  follow(c, h);
}
export function netFollow(c, h) { follow(c, h); } // friend: everyone else, from the host's snapshots
function follow(c, h) { if (!c.net?.have || !c.alive) return; const k = 1 - Math.exp(-h * 16); c.pos.lerp(c.net.tgt, k); if (c.pos.distanceTo(c.net.tgt) > 4) c.pos.copy(c.net.tgt); } // smooth, snap after a teleport
export function netTick(h) {
  if (!NET.on || !LOBBY.started) return;
  sendT -= h; if (sendT > 0) return;
  if (NET.client) { sendT = 1 / 30; const P = player;
    send({ t: 'st', p: [P.pos.x, P.pos.y, P.pos.z].map(cm), v: [P.vel.x, P.vel.z].map(cm), yaw: Math.round(P.yaw * 1000), pitch: Math.round(P.pitch * 1000), h: cm(P.h), wid: myWid(), sk: mySkin(), sp: P.sprinting ? 1 : 0, e: held('KeyE') ? 1 : 0, n: lifeN }); return; } // (e: holding the plant / defuse key)
  sendT = 1 / 20;
  for (const c of chars) if (c.remote && !c.bot && c.net.have) { const gap = performance.now() - c.net.at; if (gap > 3000) { if (!c.net.noted) showChat(c, 0, 'has connection trouble'); c.net.noted = true; } else if (gap < 1500) c.net.noted = false; } // the host hears it without holding the scoreboard (once per stall)
  toPlayers({ t: 'snap', st: match.state, tl: Math.round(match.timeLeft), ot: match.overtime ? 1 : 0, sc: match.score, fl: FLAGS.map(f => [f.owner, f.capTeam, cm(f.prog)]), hl: HILLS.length ? [HILL.i, cm(HILL.t)] : undefined, sd: sdSnap(),
    ch: chars.map(c => [c.nid, cm(c.pos.x), cm(c.pos.y), cm(c.pos.z), Math.round(c.yaw * 1000), Math.round(c.pitch * 1000), cm(c.h), c.alive ? 1 : 0, Math.round(c.hp), cm(c.vel.x), cm(c.vel.z), c.isPlayer ? myWid() : c.G?.id || c.wid, c.sprinting ? 1 : 0, c.kills, c.deaths, c.assists, c.isPlayer ? mySkin() : c.sk || '', c.caps, c.tags, c.denies, c.reloadT > 0 ? 1 : 0]),
    ev: Q.splice(0) });
}
const r3 = x => Math.round(x * 1000) / 1000;
const cm = x => Math.round(x * 100); // snapshots carry whole numbers (cm, milliradians): the wire packs them in 1-5 bytes, a fraction always takes 9 (57% smaller snapshots)
const toPlayers = m => { for (const c of chars) if (c.remote && !c.bot) send(m, c.remote); }; // snapshots go only to friends in this match (not to one waiting in the room for the next)
const myWid = () => classWeapon(CLASSES[S.cls] || CLASSES[0]), mySkin = () => (CLASSES[S.cls] || CLASSES[0]).skin || '';

// ---------- hooks the game calls ----------
export function netHit(t, amount, head, src, at, dir, part) { // friend: a claim; the host referees. b: blast centre, d: hit direction (x, z), p: body part (for the ragdoll)
  send({ t: 'hit', v: t.nid, a: Math.round(amount), h: head ? 1 : 0, s: src || 0, b: at ? [at.x, at.y, at.z].map(r3) : 0, d: dir ? [r3(dir.x), r3(dir.z)] : 0, p: part || 0 }); }
const vec = (a, n) => Array.isArray(a) && a.length === n && a.every(Number.isFinite) ? a : null; // a peer's numbers: only finite ones reach the physics
export function netShot(c, end) { // a shot was fired here: everyone else draws its muzzle flash, tracer and sound
  if (!NET.on || !LOBBY.started) return; const e = [end.x, end.y, end.z].map(cm); // whole cm: 3 bytes a number on the wire instead of 9
  if (NET.client) send({ t: 'fx', e }); else queue({ t: 'shot', c: c.nid, e });
}
export function netSpray(at, n) { if (!NET.on || !LOBBY.started) return; const m = { t: 'spray', p: [r3(at.x), r3(at.y), r3(at.z), r3(n.x), r3(n.y), r3(n.z)], c: S.sprayCol, by: player.nid }; if (NET.client) send(m); else queue(m); } // everyone sees your tag
const tooSoon = (c, k, s) => { const g = match.time - (c[k] ?? -9); if (g >= 0 && g < s) return true; c[k] = match.time; }; // a guest's chat / spray / ping at most every s seconds (g < 0: the stamp is from an earlier match)
const sprayIn = (m, c) => { const v = m.p.map(x => clamp(+x || 0, -500, 500)), n = new V3(v[3], v[4], v[5]); if (n.lengthSq() > .5) spray(new V3(v[0], v[1], v[2]), n.normalize(), c.name, c.nid, SPRAY_COLS[m.c] ? m.c : 'red'); }; // (numbers clamped, the colour from the list, the name the room knows)
export function netPing(at, en) { if (!NET.on || !LOBBY.started) return; const m = { t: 'ping', p: [r3(at.x), r3(at.z)], by: player.nid, e: en ? 1 : 0 }; if (NET.client) send(m); else queue(m); } // your team sees it on their minimaps
let sayAt = 0; export function netSay(text) { const s = String(text).trim().slice(0, 80); if (!s || !NET.on || !LOBBY.started || performance.now() - sayAt < 1000) return; sayAt = performance.now(); showChat(player, 0, s); if (NET.client) send({ t: 'msg', s }); else queue({ t: 'msg', s, by: player.nid }); } // typed chat in a match: everyone sees it
export function netChat(i) { if (!NET.on || !LOBBY.started) return; if (NET.client) send({ t: 'chat', i }); else queue({ t: 'chat', i, by: player.nid }); } // quick chat: your team sees it
const nadeFuse = m => m.k === 'smoke' || m.k === 'stun' || m.k === 'gas' ? SMOKE.fuse : clamp(Number.isFinite(m.f) ? m.f : GRENADE.fuse, 0, GRENADE.fuse); // (a sender's number: clamp it)
export function netNade(o, v, k = 'frag', by = player, f) { if (!NET.on || !LOBBY.started) return; const m = { t: 'nade', o: o.toArray().map(r3), v: v.toArray().map(r3), by: by.nid, k, f: f == null ? undefined : r3(f) }; if (NET.client) send(m); else queue(m); } // f: fuse left (a cooked frag)
function shotFx(c, end) { // someone else's shot, drawn here (like a bot's: render only)
  if (!c || !c.alive) return; const u = c.mesh?.userData, G2 = c.G || WEAPONS.ar, gf = GFX[G2.id] || GFX.ar;
  const o = new V3(c.pos.x, c.pos.y + c.h - .12, c.pos.z), e = new V3(...end).divideScalar(100), dir = e.clone().sub(o).normalize();
  if (u) { u.kick = 1; u.flashT = .05; u.flashK = gf.flash; u.flashQ = false; }
  const m = u && u.gun.visible ? u.gun.position.clone().addScaledVector(dir, u.gun.userData.len - .08) : o.clone().addScaledVector(dir, .9);
  if (gf.tracer && Math.random() < 1 / (gf.tracer + 1)) tracer(m, e);
  puff(m, 0xc9c4bb, { size: .05, grow: 4, life: .8, rise: .3, alpha: .12, v: dir.clone().multiplyScalar(.6) });
  SND.farShot(o, G2.id); c.firedT = match.time; c.protectT = 0; if (S.stepViz && foe(c, player) && o.distanceTo(player.pos) < 50 && !(match.time - c.vizT < .5 && match.time >= c.vizT)) { c.vizT = match.time; (view.steps ||= []).push({ p: o.clone(), t: match.time, g: 1 }); } // Settings → Show footsteps: enemy gunfire within 50 m marks too (red, at most twice a second per shooter)
}

// ---------- messages ----------
NET.onMessage = (m, from) => { if (NET.host) hostMsg(m, from); else clientMsg(m); };
NET.onPeerLeft = pid => { // host: a friend closed their game; mid-match their soldier carries on as a bot
  LOBBY.players = LOBBY.players.filter(p => p.pid !== pid); broadcast(lobbyMsg());
  const c = chars.find(x => x.remote === pid); if (c) { c.remote = null; c.bot = true; c.aimHold = false; if (LOBBY.started) { leftNote(c); queue({ t: 'left', by: c.nid }); } else c.name += ' (bot)'; } // (mid-match: say so in everyone's kill feed)
  changed();
};
addEventListener('beforeunload', e => { if (NET.host && NET.conns.size && (match.state === 'live' || match.state === 'countdown')) e.preventDefault(); }); // closing or reloading the host's tab ends the match for everyone: the browser asks first
NET.onHostLost = () => { LOBBY.players = []; LOBBY.started = false; LOBBY.msg = 'The host left, so the match ended.'; LOBBY.err = true; restoreOffline(); changed(); hostGone(); };
let hostGone = () => {}; export const setHostGone = f => { hostGone = f; };

function lateJoin(m, pid) { // a friend joining a match in progress takes over a bot: their own soldier if they dropped out, else one on the side with fewer people
  const name = String(m.name || 'Player').slice(0, 16), people = t => chars.filter(x => !x.bot && x.team === t).length;
  const c = chars.find(x => x.bot && x.name === name + ' (bot)') || chars.filter(x => x.bot && !(LOBBY.teams === 'coop' && !FFA && x.team === 1)).sort((a, b) => people(a.team) - people(b.team))[0]; // (Friends vs bots: never the bots' side)
  if (!c) return send({ t: 'bad', why: 'That match has already started and has no bot to take over. Ask the host to let you in after it ends.' }, pid);
  if (c.name !== name + ' (bot)') c.kills = c.deaths = c.assists = 0; // (a bot's score isn't theirs; their own soldier keeps its score)
  Object.assign(c, { bot: false, remote: pid, aimHold: true, name, target: null, net: { tgt: new V3(), have: false } });
  LOBBY.players.push({ pid, name, lvl: Math.min(999, Math.max(0, m.lvl | 0)) || undefined, t: c.team }); broadcast(lobbyMsg()); changed(); // (their game first loads the host's map and weather, if it must)
  send({ t: 'start', roster: chars.map(x => ({ nid: x.nid, name: x.isPlayer ? LOBBY.players[0]?.name : x.name, team: x.team, pid: x.isPlayer ? 'host' : x.remote, bot: x.bot, wid: x.isPlayer ? myWid() : x.wid })), you: pid, mode: MODE_ID, map: MAP_ID, diff: S.diff }, pid);
  spawn(c); joinNote(c); queue({ t: 'joined', by: c.nid, name });
}
function hostMsg(m, pid) {
  const c = chars.find(x => x.remote === pid);
  if (m.t === 'hello') {
    if (m.v !== PROTOCOL) return send({ t: 'bad', why: 'Your game is a different version from the host’s. Both reload the page and try again.' }, pid);
    if (LOBBY.players.length >= MAX_PLAYERS) return send({ t: 'bad', why: `The room is full (${MAX_PLAYERS} players).` }, pid);
    if (LOBBY.started && (match.state === 'live' || match.state === 'countdown') && chars.some(x => x.bot)) return lateJoin(m, pid); // (with no bot to take over, or on the results screen, they join the room, and the next match brings them in)
    LOBBY.players.push({ pid, name: String(m.name || 'Player').slice(0, 16), lvl: Math.min(999, Math.max(0, m.lvl | 0)) || undefined }); broadcast(lobbyMsg()); changed(); if (document.hidden) document.title = `● ${LOBBY.players.length} in room · Vanguard`; if (match.state === 'live' || match.state === 'countdown') showChat({ name: LOBBY.players.at(-1).name, team: player.team }, 0, 'is waiting in the room for the next match'); // lvl: their level, shown in the list (an older game sends none)
  } else if (m.t === 'bye') { NET.conns.get(pid)?.close(); }
  else if (m.t === 'say') { const p = LOBBY.players.find(x => x.pid === pid), s = String(m.s || '').trim().slice(0, 80); if (p && s && !LOBBY.started && Date.now() - (saidAt.get(pid) || 0) > 500) { saidAt.set(pid, Date.now()); say(p.name, s); } } // (one line per half second each)
  else if (m.t === 'ready') { const p = LOBBY.players.find(x => x.pid === pid); if (p && !LOBBY.started) { p.ready = !!m.on; broadcast(lobbyMsg()); changed(); if (p.ready && LOBBY.players.every(x => x.pid === 'host' || x.ready)) { SND.ready(); if (document.hidden) document.title = '● Everyone is ready · Vanguard'; } } } // a friend's Ready button (an older host ignores it); the last one in chimes for the host
  else if (m.t === 'st' && c) { // their own game moves them; the host keeps the latest
    if (c.net.n !== undefined && m.n !== c.net.n) return; // (sent before their game heard of this life's spawn: it would drag them back to where they died)
    if (!c.net.have && match.state === 'live') inNote(c); c.net.tgt.set(m.p[0] / 100, m.p[1] / 100, m.p[2] / 100); c.net.have = true; c.net.at = performance.now(); c.vel.set(m.v[0] / 100, 0, m.v[1] / 100); c.yaw = m.yaw / 1000; c.pitch = m.pitch / 1000; c.h = m.h / 100; // cm and milliradians, like the snapshots c.sprinting = !!m.sp; c.aimHold = !m.sp; c.useKey = m.e === 1;
    if (m.wid && WEAPONS[m.wid] && (m.wid !== c.wid || (m.sk || '') !== (c.sk || ''))) setGun(c, m.wid, m.sk);
  } else if (m.t === 'fx' && c && vec(m.e, 3) && !tooSoon(c, 'fxAt', .04)) { shotFx(c, m.e); queue({ t: 'shot', c: c.nid, e: m.e }); } // (finite numbers, at most 25 shots a second)
  else if (m.t === 'ks' && c) ksHost(m, c); // a friend used a killstreak
  else if (m.t === 're' && c && match.state === 'results') { ready.add(pid); document.getElementById('again').textContent = `PLAY AGAIN · ${ready.size} ready`; } // a friend's Ready for another, on the host's results screen
  else if (m.t === 'msg' && c && typeof m.s === 'string') { const t = m.s.trim().slice(0, 80); if (!t || tooSoon(c, 'msgAt', 1)) return; showChat(c, 0, t); flagChat({ n: c.name, s: t }); queue({ t: 'msg', s: t, by: c.nid }); } // a friend's typed line (at most one a second)
  else if (m.t === 'chat' && c && CHAT[m.i] && Number.isInteger(m.i)) { if (tooSoon(c, 'chatAt', 2)) return; if (c.team === player.team) showChat(c, m.i); queue({ t: 'chat', i: m.i, by: c.nid }); if (m.i === 0 && c.alive) { addPing(c.pos.x, c.pos.z, c); view.pings.at(-1).help = true; } } // a friend's "Need help" calls a bot over too (game/bots.js)
  else if (m.t === 'spray' && c && Array.isArray(m.p) && m.p.length === 6) { if (tooSoon(c, 'sprayAt', 1)) return; const e = { t: 'spray', p: m.p.map(x => clamp(+x || 0, -500, 500)), c: SPRAY_COLS[m.c] ? m.c : 'red', by: c.nid }; sprayIn(e, c); queue(e); } // (passed on cleaned)
  else if (m.t === 'ping' && c && Array.isArray(m.p)) { if (tooSoon(c, 'pingAt', 1)) return; const p = [clamp(+m.p[0] || 0, -500, 500), clamp(+m.p[1] || 0, -500, 500)]; if (c.team === player.team) { addPing(...p, c, m.e === 1); SND.click(); } queue({ t: 'ping', p, by: c.nid, e: m.e === 1 ? 1 : 0 }); }
  else if (m.t === 'nade' && c && vec(m.o, 3) && vec(m.v, 3) && typeof m.k === 'string' && m.k.length < 9 && !tooSoon(c, 'nadeAt', .3)) { addNade(new V3(...m.o), new V3(...m.v), c, true, m.k, nadeFuse(m)); queue({ t: 'nade', o: m.o, v: m.v, k: m.k, f: nadeFuse(m), by: c.nid }); } // (passed on with only its own fields)
  else if (m.t === 'hit' && c) { // a friend says they hit someone: check it makes sense, then it counts
    const t = byNid(m.v), dmg = clamp(+m.a || 0, 0, 300);
    if (!t || !t.alive || !c.alive || t === c || !dmg) return;
    if (t.pos.distanceTo(c.pos) > 160) return; // (no shot reaches past the map)
    const b = ['frag', 'semtex', 'claymore'].includes(m.s) && vec(m.b, 3), d = vec(m.d, 2), part = ['body', 'limb'].includes(m.p) ? m.p : undefined;
    if (b && t.pos.distanceTo(new V3(...b)) > 12) return; // (a blast reaches a few metres, not across the map)
    damage(t, dmg, c, !!m.h, ['knife', 'tknife', 'frag', 'semtex', 'molotov', 'claymore', 'chopper', 'gas'].includes(m.s) ? m.s : undefined, b ? new V3(...b) : undefined, d ? new V3(d[0], 0, d[1]) : undefined, part); // (anything else would break the kill feed's killstreak lookup)
  }
}

function clientMsg(m) {
  if (m.t === 'bad') { LOBBY.msg = m.why; LOBBY.err = true; reset(); ownWeather(); changed(); }
  else if (m.t === 'closed') { reset(); LOBBY.players = []; LOBBY.started = false; LOBBY.msg = 'The host closed the room.'; LOBBY.err = true; restoreOffline(); changed(); hostGone(); }
  else if (m.t === 'lobby') {
    const c = Array.isArray(m.chat) && m.chat.at(-1), was = LOBBY.chat.at(-1); if (c && (c.n !== was?.n || c.s !== was?.s)) flagChat({ n: String(c.n), s: String(c.s) });
    Object.assign(LOBBY, { players: m.players, teams: m.teams, bots: m.bots, chat: Array.isArray(m.chat) ? m.chat.slice(-6) : [], msg: m.busy && !LOBBY.started ? 'A match is on: you join the next one when the host starts it.' : '', err: false });
    if (!MAPS[m.map] || !MODES[m.mode]) { LOBBY.msg = 'Your game is a different version from the host’s. Both reload the page, then join again.'; LOBBY.err = true; reset(); restoreOffline(); changed(); return; } // (an old tab can't load a newer map: reloading into it would loop)
    const wxOff = m.wx && !MAPS[m.map].indoor && WXK.some(k => !!m.wx[k] !== WX[k]); if (wxOff) sessionStorage.setItem(HOST_WX, JSON.stringify(Object.fromEntries(WXK.map(k => [k, !!m.wx[k]])))); // the host's weather too (an older host sends none)
    if (m.mode !== MODE_ID || m.map !== MAP_ID || wxOff) { S.mode = m.mode; S.map = m.map; S.diff = m.diff; saveS(); sessionStorage.setItem(rejoinKey, NET.code); reset(); location.reload(); return; } // load the host's map and mode, then rejoin
    S.diff = m.diff; changed();
  } else if (m.t === 'start') { applyRoster(m.roster, m.you); LOBBY.started = true; changed(); deployFlow(); }
  else if (m.t === 'snap' && LOBBY.started) applySnap(m); // (a friend waiting in the room for the next match isn't in this one)
}
let hostSt; // the host's state in its last snapshot
function applySnap(m) {
  const was = hostSt; hostSt = m.st;
  match.timeLeft = m.tl; match.score = m.sc; match.overtime = !!m.ot; // (before the state: the end screen judges the final score)
  if (m.st && match.state !== m.st && match.state !== 'loading' && !(m.st === 'live' && match.state === 'countdown')) { if (m.st === 'ending' && match.state === 'live') endMatch(); else if (m.st === 'live') match.state = 'live'; else if (m.st === 'countdown' && match.state === 'live' && was === 'live') { /* only the host going live → countdown (S&D's next round), not its match-start countdown running a moment behind this game's */ match.state = 'countdown'; match.countdown = 3.999; match.lastCount = 4; } } // (S&D: the next round's countdown) · not while this game still loads: jumping it to 'live' skipped its own startMatch, so a slow friend never spawned (no gun, camera on the floor)
  if (m.hl) setHill(m.hl[0], m.hl[1] / 100); // Hardpoint: the live zone first, so its state lands on it
  m.fl?.forEach(([o, ct, p], i) => FLAGS[i] && setFlag(FLAGS[i], o, ct, p / 100)); // (progress in %, the zone's clock in centiseconds: whole numbers pack small)
  for (const ev of m.ev || []) event(ev);
  sdSync(m.sd, byNid); // (after the events: a defuse's snip needs the bomb still there)
  for (const [nid, X, Y, Z, YW, PT, H, alive, hp, VX, VZ, wid, sp, k, d, a, sk = '', cp = 0, tg = 0, dn = 0, rl = 0] of m.ch) {
    const x = X / 100, y = Y / 100, z = Z / 100, yaw = YW / 1000, pitch = PT / 1000, h = H / 100, vx = VX / 100, vz = VZ / 100;
    const c = byNid(nid); if (!c) continue;
    Object.assign(c, { kills: k, deaths: d, assists: a, caps: +cp || 0, tags: +tg || 0, denies: +dn || 0 }); // (the scoreboard's objective column)
    if (c === player) { if (player.alive) player.hp = hp; continue; } c.hp = hp; c.reloadT = rl; // your own position is yours; your health is the host's (everyone's: the death screen's "HP left") · rl: reloading (the Caught reloading medal)
    c.net.tgt.set(x, y, z); if (!c.net.have) c.pos.set(x, y, z); c.net.have = true;
    Object.assign(c, { yaw, pitch, h, hp, sprinting: !!sp, aimHold: !sp }); c.vel.set(vx, 0, vz);
    if (wid && WEAPONS[wid] && (wid !== c.wid || sk !== (c.sk || ''))) setGun(c, wid, sk);
    if (alive && !c.alive) showAlive(c, x, y, z);
  }
}
function showAlive(c, x, y, z) { c.alive = true; c.protectT = 0; c.pos.set(x, y, z); c.net.tgt.set(x, y, z); if (c.mesh) { c.mesh.visible = true; c.mesh.userData.deadT = 0; c.mesh.userData.gun.visible = true; } }
function event(ev) { // host events, replayed on a friend's game
  const v = byNid(ev.v), k = byNid(ev.k);
  if (ev.t === 'hurt' && v) {
    if (v === player) { player.hp = ev.hp; hurtFeedback(player, ev.a, k || player, ev.at ? new V3(...ev.at) : null, ev.s); }
    else { v.hp = ev.hp; if (v.mesh) { v.flashT = .1; v.mesh.userData.hitT = .18; } if (k) hitReact(v, v.pos.clone().sub(k.pos).normalize(), ev.h ? 'head' : 'body', ev.a / 35); }
  } else if (ev.t === 'kill' && v && k) {
    if (v.alive) { const u = v.mesh?.userData, d = vec(ev.d, 2), aimed = !!(u && d && Number.isFinite(ev.f)); // the host's hit: the ragdoll falls the same way on every game
      if (aimed) { u.hitDir.set(d[0], 0, d[1]).normalize(); u.hitK = clamp(ev.f, .5, 2.2); u.hitPart = ['head', 'body', 'limb', 'blast'].includes(ev.p) ? ev.p : 'body'; }
      kill(v, k, !!ev.h, ev.s || undefined, aimed); }
    if (k === player && v !== player) hitmarker(ev.h && (!ev.s || ev.s === 'chopper') ? 'headkill' : 'kill'); } // (your shot only knew it hit: the host says it killed — by a headshot, as offline)
  else if (ev.t === 'spawn' && v) {
    if (v === player) { if (match.state === 'loading') pending = ev; else spawnMe(ev); } // (it can beat this game's own match start: held until then)
    else showAlive(v, ...ev.p);
  } else if (ev.t === 'shot') { const c = byNid(ev.c); if (c && c !== player) shotFx(c, ev.e); }
  else if (ev.t === 'sd') sdEvent(ev, byNid);
  else if (ev.t === 'left') { const c = byNid(ev.by); if (c && c !== player && !c.name.endsWith(' (bot)')) { c.bot = true; leftNote(c); } }
  else if (ev.t === 'joined') { const c = byNid(ev.by); if (c && c !== player && typeof ev.name === 'string') { c.name = ev.name.slice(0, 16); c.bot = false; joinNote(c); } } // a friend joined the match in progress
  else if (ev.t === 'msg') { const by = byNid(ev.by); if (by && by !== player && typeof ev.s === 'string') { showChat(by, 0, ev.s.slice(0, 80)); flagChat({ n: by.name, s: ev.s.slice(0, 80) }); } }
  else if (ev.t === 'chat') { const by = byNid(ev.by); if (by && by !== player && by.team === player.team && Number.isInteger(ev.i) && CHAT[ev.i]) { showChat(by, ev.i); if (ev.i === 0 && by.alive) { addPing(by.pos.x, by.pos.z, by); view.pings.at(-1).help = true; } } } // "Need help" (a friend's or the host's): the help ping where they stand, as the host gets
  else if (ev.t === 'spray') { const by = byNid(ev.by); if (by && by !== player && Array.isArray(ev.p) && ev.p.length === 6) sprayIn(ev, by); }
  else if (ev.t === 'ping') { const by = byNid(ev.by); if (by && by !== player && by.team === player.team && Array.isArray(ev.p)) { addPing(+ev.p[0] || 0, +ev.p[1] || 0, by, ev.e === 1); if (ev.h === 1) view.pings.at(-1).help = true; SND.click(); } } // (h: a hurt bot's call for help, green)
  else if (ev.t === 'kc') kcEvent(ev, byNid);
  else if (ev.t === 'ks') ksEvent(ev, byNid);
  else if (ev.t === 'nade') { const by = byNid(ev.by); if (by !== player) addNade(new V3(...ev.o), new V3(...ev.v), by, true, ev.k, nadeFuse(ev)); }
}
let pending = null;
let lifeN, spawnSeq = 0; // a friend: the spawn its reports belong to (host: numbers each spawn of a friend)
function spawnMe(ev) { lifeN = ev.n; spawn(player); player.pos.set(...ev.p); player.yaw = ev.y; player.pitch = 0; player.protectT = ev.pr; player.spawnPos = player.pos.clone(); }
export function clientStarted() { if (pending) { spawnMe(pending); pending = null; } } // game/match.js startMatch(), on a friend's game
export function hostSpawned(c, protect) { if (NET.host && LOBBY.started) queue({ t: 'spawn', ...(c.remote && (c.net.tgt.copy(c.pos), { n: c.net.n = ++spawnSeq })), v: c.nid, p: [c.pos.x, c.pos.y, c.pos.z].map(r3), y: r3(c.yaw), pr: protect }); }
export function hostHurt(t, by, amount, head, at, src) { if (NET.host && LOBBY.started) queue({ t: 'hurt', v: t.nid, k: by.nid, a: Math.round(amount), hp: Math.round(t.hp), h: head ? 1 : 0, at: at ? [at.x, at.y, at.z].map(r3) : 0, s: src || 0 }); }
export function hostKill(v, k, head, src) { // d, f, p: the killing hit's direction (x, z), strength and body part, as the victim's model holds them
  if (!NET.host || !LOBBY.started) return; const u = v.mesh?.userData;
  queue({ t: 'kill', v: v.nid, k: k.nid, h: head ? 1 : 0, s: src || 0, ...(u && { d: [r3(u.hitDir.x), r3(u.hitDir.z)], f: r3(u.hitK), p: u.hitPart }) }); }
export const online = () => NET.on && LOBBY.started;
