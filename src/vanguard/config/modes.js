// Game modes (TDM / Domination / Kill Confirmed / FFA) and the hostility rule.
import { S } from '../core/settings.js';

// ---------- game modes (chosen on the deploy screen; switching reloads, like maps) ----------
export const MODES = {
  tdm: { name: 'Team Deathmatch', short: 'TDM', desc: '6v6 · first to 75 kills', limit: 75 },
  dom: { name: 'Domination', short: 'Domination', desc: '6v6 · hold flags A B C · first to 150', limit: 150 },
  kc: { name: 'Kill Confirmed', short: 'Kill Confirmed', desc: '6v6 · grab enemy tags to score · first to 50', limit: 50 },
  ffa: { name: 'Free-for-all', short: 'FFA', desc: '12 players · no teams · first to 25 kills', limit: 25 },
  range: { name: 'Firing Range', short: 'Range', desc: 'no enemies · targets out to 60 m · try every weapon', limit: Infinity, practice: true },
};
export const MODE_ID = MODES[S.mode] ? S.mode : 'tdm', MODE = MODES[MODE_ID], FFA = MODE_ID === 'ffa';
export const foe = (a, b) => a !== b && (FFA || a.team !== b.team);
