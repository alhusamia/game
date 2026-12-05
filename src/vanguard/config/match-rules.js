// End-of-match rules as pure functions (no three.js, no page), so tests/ can check them: tie, finished, time up, who won.
export const tied = (ffa, score, kills) => { if (!ffa) return score[0] === score[1]; const k = [...kills].sort((a, b) => b - a); return k[0] === k[1]; };
export function isOver({ ffa, mode, limit, score, kills, overtime }) { // limit reached, or overtime and a lead (TDM: by 2)
  if (ffa) return Math.max(...kills) >= limit || (overtime && !tied(true, score, kills));
  return Math.max(score[0], score[1]) >= limit || (overtime && Math.abs(score[0] - score[1]) >= (mode === 'tdm' ? 2 : 1));
}
export const timeUp = (isTied, overtime) => overtime ? null : isTied ? 'overtime' : 'end'; // null: already in overtime, isOver() decides
export const won = (ffa, score, team, place) => ffa ? place === 1 : score[team] > score[1 - team]; // team: yours (online, friends play on either side)
