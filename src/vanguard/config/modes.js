// Game modes (TDM / Domination / Hardpoint / Kill Confirmed / Search & Destroy / FFA) and the hostility rule.
import { S } from '../core/settings.js';

// ---------- game modes (chosen on the deploy screen; switching reloads, like maps) ----------
export const MODES = {
  tdm: { name: 'Team Deathmatch', short: 'TDM', desc: '6v6 · first to 75 kills', limit: 75, rules: 'Two teams of six. Every kill scores a point for your team; the first team to 75, or the leader when time runs out, wins.' },
  duel: { name: '1v1 Duel', short: '1v1', desc: 'you vs one bot · first to 5, 10 or 20', limit: 10, duel: true, rules: 'Just you and one bot, to warm up. Every kill scores; first to the kill target you picked, or the leader when time runs out, wins.' }, // limit: set from Settings at match start
  dom: { name: 'Domination', short: 'Domination', desc: '6v6 · hold flags A B C · first to 150', limit: 150, rules: 'Stand in a flag zone to capture it. Each flag you hold scores a point every few seconds; first team to 150 wins.' },
  hp: { name: 'Hardpoint', short: 'Hardpoint', desc: '6v6 · hold the moving zone · first to 150', limit: 150, rules: 'One zone is live at a time and it moves every minute. Every second your team holds it alone scores a point; if both teams are inside, nobody scores. First team to 150 wins.' },
  dz: { name: 'Drop Zone', short: 'Drop Zone', desc: '6v6 · hold the moving zone · care packages · first to 150', limit: 150, rules: 'Hardpoint rules: one zone, moving every minute, a point a second for the team alone in it. Every 20 seconds your team holds it, a care package drops for you if you are in the zone. First team to 150 wins.' },
  kc: { name: 'Kill Confirmed', short: 'Kill Confirmed', desc: '6v6 · grab enemy tags to score · first to 50', limit: 50, rules: 'A kill only counts when someone picks up the dog tag it drops. Grab enemy tags to score; grab your own team’s to deny them.' },
  sd: { name: 'Search & Destroy', short: 'S&D', desc: '6v6 · one life · plant or defuse · first to 6 rounds', limit: 6, rules: 'No respawns. Attackers plant the bomb at site A or B (hold E inside a site); defenders stop them, or defuse it (hold E at the bomb). Wipe the other team, or let the clock run out on defence, to take the round. Sides swap every round; first to 6 wins.' },
  ffa: { name: 'Free-for-all', short: 'FFA', desc: '12 players · no teams · first to 25 kills', limit: 25, rules: 'Everyone for themselves. First player to 25 kills wins.' },
  gg: { name: 'Gun Game', short: 'Gun Game', desc: '12 players · a new gun every kill · get a kill with all 9', limit: 9, gg: true, rules: 'Everyone for themselves, and everyone starts on the same gun. Every kill moves you on to the next of 9 guns; the first player to get a kill with the last one, the pistol, wins.' },
  sharp: { name: 'Sharpshooter', short: 'Sharpshooter', desc: '12 players · everyone on the same gun, a new one every 45 s · first to 25', limit: 25, sharp: true, rules: 'Everyone for themselves, and everyone carries the same gun. Every 45 seconds it changes, for all at once, full ammo. First player to 25 kills wins.' },
  oitc: { name: 'One in the Chamber', short: 'OITC', desc: '12 players · a pistol, one bullet · first to 15 kills', limit: 15, oitc: true, rules: 'Everyone for themselves with a pistol and one bullet: any bullet hit kills. A kill gives you a bullet back; miss and you are down to your knife. First to 15 kills wins.' },
  range: { name: 'Firing Range', short: 'Range', desc: 'no enemies · targets out to 60 m · try every weapon', limit: Infinity, practice: true, rules: 'No enemies and no clock. Steel targets from 10 to 60 m, so you can learn every gun’s recoil and drop.' },
};
export const MODE_ID = MODES[S.mode] ? S.mode : 'tdm', MODE = MODES[MODE_ID], FFA = ['ffa', 'gg', 'oitc', 'sharp'].includes(MODE_ID);
export const LADDER = ['smg', 'ar', 'smg2', 'br', 'lmg', 'sg', 'dmr', 'sr', 'pistol']; // Gun Game: the guns in order, one kill each
export const foe = (a, b) => a !== b && (FFA || a.team !== b.team);
