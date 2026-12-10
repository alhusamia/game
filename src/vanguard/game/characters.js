// Player + bot character records and teams.
import { FFA, MODE } from '../config/modes.js';
import { MOVE, RULES } from '../config/tuning.js';
import { S } from '../core/settings.js';
import { V3 } from '../core/util.js';

// =====================================================================
// CHARACTERS
// =====================================================================
const NAMES = ['Atlas', 'Birch', 'Cobalt', 'Drift', 'Ember', 'Flint', 'Gale', 'Harbor', 'Iris', 'Jett', 'Kestrel', 'Lynx', 'Moss', 'Nomad', 'Onyx', 'Pike'];
export function makeChar(name, team, isPlayer) {
  return { name, team, isPlayer, pos: new V3(), vel: new V3(), vy: 0, yaw: 0, pitch: 0, h: MOVE.stand, onGround: true, alive: false, hp: 100,
    kills: 0, deaths: 0, assists: 0, headshots: 0, streak: 0, best: 0, dmg: new Map(), respawnT: 0, protectT: 0, hurtT: -99, hurtBy: null,
    lastSpawn: null, phase: 0, flashT: 0, firedT: -99, mesh: null, bot: !isPlayer, // soldier model is attached once assets load; bot: false for people (you, friends online)
    // bot brain
    think: 0, target: null, react: 0, track: 0, burst: 0, pauseT: 0, fireCd: 0, mag: 30, reloadT: 0, path: [], pathT: 0,
    strafe: 0, strafeT: 0, errY: 0, errP: 0, stuckT: 0, lastPos: new V3(), lastSeen: null, lastSeenT: -99 };
}
export const player = makeChar('You', 0, true);
export const chars = [player];
if (!MODE.practice) { const names = [...NAMES].sort(() => Math.random() - .5); // the firing range: just you
  const n = MODE.duel ? 1 : S.size === 3 ? 3 : RULES.teamSize; // 1v1 Duel: just you and one bot; Play → Teams 3v3 (online the lobby's roster decides)
  for (let i = 0; i < n - 1; i++) chars.push(makeChar(names[i], FFA ? 1 : 0, false));
  for (let i = 0; i < n; i++) chars.push(makeChar(names[i + 6], 1, false)); }
export const eye = c => new V3(c.pos.x, c.pos.y + c.h - .12, c.pos.z);
export const chest = c => new V3(c.pos.x, c.pos.y + c.h * .72, c.pos.z);
