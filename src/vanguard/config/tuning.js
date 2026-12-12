// Gameplay tuning: movement, match rules, XP, bot difficulty, recoil pattern.

// learnable horizontal pattern: 30 yaw kicks (deg), scaled per weapon
export const PATTERN = Array.from({ length: 30 }, (_, i) => +(.13 * Math.sin(i * .45 + .6) + (i > 14 ? -.05 : .04)).toFixed(3));
export const MOVE = { walk: 5, sprint: 7.5, crouch: 2.5, ads: 3, quiet: 2.6, accel: 7.5 / .12, decel: 5 / .15, jump: 5.2, gravity: 16, slide: 10, slideTime: .7, stand: 1.8, crouchH: 1.15, r: .35, step: .45 };
// melee (combat knife on F): reach (m), aim cone (°), lunge reach / speed / stop distance, damage (kills from full health), time (s), when the blade lands (share of the time)
export const MELEE = { range: 2.1, cone: 38, lunge: 3.4, lungeSpeed: 9, stop: 1.15, damage: 150, time: .62, hitAt: .3 };
// frag grenade (G): per life, fuse from the throw (s), throw speed / lift (m/s), blast radius (m), damage at the centre, throw animation (s), release point (share)
export const SMOKE = { count: 1, fuse: 1.2, life: 15, radius: 3.4, grow: 1.5, fade: 3.5 }; // smoke grenade (H): pops after fuse s, a cloud bots can't see through for life s
export const GRENADE = { count: 2, fuse: 3, speed: 15, up: 3.5, radius: 8, kill: 2.5, damage: 200, time: .85, releaseAt: .56 }; // kill: inside this a blast is always lethal
export const RULES = { teamSize: 6, scoreLimit: 75, timeLimit: 600, respawn: 3, protect: 1.2, protectFallback: 2, assistWindow: 8, regenDelay: 3, regenRate: 75 };
export const XP = { kill: 100, headshot: 25, assist: 50, win: 500, loss: 150, completion: 100, firstKill: 50, revenge: 25, longshot: 25, clutch: 150, streak5: 100, cap: 150, tag: 50, deny: 25, daily: 750, weekly: 2500 };
export const WEEKLY = 150, weekNum = (d = dayNum()) => Math.floor((d + 3) / 7); // the weekly challenge: kills from Monday to Sunday
// daily challenge: one goal per local day, the same for everyone that day; progress adds up over the day's matches (m: what you did in one match)
export const DAILY = [
  { text: 'Get 5 headshot kills', goal: 5, n: m => m.heads }, { text: 'Get 25 kills', goal: 25, n: m => m.kills }, { text: 'Win 2 matches', goal: 2, n: m => m.win ? 1 : 0 },
  { text: 'Get 2 knife kills', goal: 2, n: m => m.knife }, { text: 'Get a 5-kill streak', goal: 1, n: m => m.best >= 5 ? 1 : 0 }, { text: 'Get 2 grenade kills', goal: 2, n: m => m.frag },
  { text: 'Get 8 pistol kills', goal: 8, n: m => m.gk.pistol || 0 }, { text: 'Get 12 SMG kills', goal: 12, n: m => (m.gk.smg || 0) + (m.gk.smg2 || 0) }, { text: 'Get 6 shotgun or sniper kills', goal: 6, n: m => (m.gk.sg || 0) + (m.gk.sr || 0) },
];
export const dayNum = (now = new Date()) => Math.floor((now.getTime() - now.getTimezoneOffset() * 60000) / 864e5); // local calendar day
export const dailyFor = day => DAILY[day % DAILY.length];
export const LENGTHS = [5, 10, 15]; // offline match time limits (min): Short / Normal / Long (online: RULES.timeLimit)
export const DIFF = [
  { name: 'Easy', react: 1.1, err: 15, pause: [1.1, 1.7], head: .03, nade: .1 }, // nade: chance to throw a lethal where an enemy ducked out of sight // was .85 / 11 / .8-1.3 / .05: over a long fight it dealt nearly Medium's damage
  { name: 'Medium', react: .55, err: 8, pause: [.6, 1], head: .1, nade: .25 },
  { name: 'Hard', react: .32, err: 4.5, pause: [.35, .6], head: .22, stun: .12, nade: .35 }, // stun: chance to open a fight with a stun grenade
  { name: 'Veteran', react: .24, err: 3.2, pause: [.25, .45], head: .3, stun: .2, nade: .45 }, // above Hard: quicker, steadier, more headshots
];
export const blendDiff = x => { const i = Math.min(2, Math.floor(x)), a = DIFF[i], b = DIFF[i + 1], t = x - i, m = (p = 0, q = 0) => p + (q - p) * t; // Adaptive bots: x from 0 (Easy) to 3 (Veteran)
  return { name: 'Adaptive', react: m(a.react, b.react), err: m(a.err, b.err), pause: [m(a.pause[0], b.pause[0]), m(a.pause[1], b.pause[1])], head: m(a.head, b.head), nade: m(a.nade, b.nade), stun: m(a.stun, b.stun) }; };
export const xpToNext = lv => 1000 + (lv - 1) * 500;
