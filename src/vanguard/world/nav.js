// Bot navigation: one grid per floor level (2 m cells, or MAP.navCell) (BFS + string pulling), joined by links (stairs, ladders). Built once the world exists.
import './dressing.js'; // load order: the whole world (incl. dressing) must exist first
import { V3, clamp } from '../core/util.js';
import { BOUNDS, boxes } from './builder.js';
import { MAP } from './maps.js';
import { MOVE } from '../config/tuning.js';

// =====================================================================
// NAV GRIDS for bots (2 m cells). Level 0 is the ground; MAP.levels adds raised floors (a cell there needs a slab under it).
// MAP.links joins levels: { a: lower point, b: upper point, ladder?: index into MAP.ladders }. Older maps' `climbs` are stair links.
// =====================================================================
const CS = MAP.navCell || 2, NG = { x0: -BOUNDS.w / 2, z0: -BOUNDS.d / 2, cs: CS, nx: Math.round(BOUNDS.w / CS), nz: Math.round(BOUNDS.d / CS) }; // (tight alleys: a map can ask for 1 m cells)
export const LEVELS = [0, ...(MAP.levels || (MAP.climbs ? [MAP.climbs[0].top.y] : []))];
const OFF = [0, -(CS / 2 - .1), CS / 2 - .1]; // where in a small cell a body may stand: centre, or 0.15 m off it each way (0.5 m cells)
const LINKS = MAP.links || (MAP.climbs || []).map(c => ({ a: c.foot, b: c.top }));
const free = LEVELS.map(y => {
  const f = new Uint8Array(NG.nx * NG.nz);
  for (let i = 0; i < NG.nx; i++) for (let j = 0; j < NG.nz; j++) {
    const cx = NG.x0 + (i + .5) * NG.cs, cz = NG.z0 + (j + .5) * NG.cs;
    const floor = y === 0 || boxes.some(b => Math.abs(b.max.y - y) < .3 && cx >= b.min.x && cx <= b.max.x && cz >= b.min.z && cz <= b.max.z);
    const blocked = boxes.some(b => b.min.y < y + 1.8 && b.max.y > y + .3 && cx + CS / 2 > b.min.x && cx - CS / 2 < b.max.x && cz + CS / 2 > b.min.z && cz - CS / 2 < b.max.z);
    const fits = () => CS >= 2 * MOVE.r || OFF.some(ox => OFF.some(oz => { const x = cx + ox, z = cz + oz; return !boxes.some(b => b.min.y < y + 1.8 && b.max.y > y + .3 && x + MOVE.r > b.min.x && x - MOVE.r < b.max.x && z + MOVE.r > b.min.z && z - MOVE.r < b.max.z); })); // a cell narrower than a body is open only if a body fits somewhere in it (a 0.5 m gap reads open, but nobody gets through)
    f[i + j * NG.nx] = floor && !blocked && fits() ? 1 : 0;
  }
  return f;
});
export const levelOf = p => { let l = 0; for (let k = 1; k < LEVELS.length; k++) if (p.y > LEVELS[k] - .8) l = k; return l; };
export const cellOf = p => [clamp(Math.floor((p.x - NG.x0) / NG.cs), 0, NG.nx - 1), clamp(Math.floor((p.z - NG.z0) / NG.cs), 0, NG.nz - 1)];
const isFree = (i, j, l = 0) => i >= 0 && j >= 0 && i < NG.nx && j < NG.nz && free[l][i + j * NG.nx] === 1;
const cellPos = (i, j, l) => new V3(NG.x0 + (i + .5) * NG.cs, LEVELS[l], NG.z0 + (j + .5) * NG.cs);
const comps = free.map((f, l) => { // each level's connected areas (8-way, no corner cutting, as the search walks): comp[cell] = area number, -1 blocked
  const c = new Int32Array(f.length).fill(-1); let k = 0;
  for (let s = 0; s < f.length; s++) { if (!f[s] || c[s] >= 0) continue; const q = [s]; c[s] = k;
    while (q.length) { const n = q.pop(), i = n % NG.nx, j = (n / NG.nx) | 0;
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) { const m = i + di + (j + dj) * NG.nx;
        if (!isFree(i + di, j + dj, l) || c[m] >= 0 || (di && dj && (!isFree(i + di, j, l) || !isFree(i, j + dj, l)))) continue; c[m] = k; q.push(m); } }
    k++; }
  return c; });
const compOf = ([i, j], l) => comps[l][i + j * NG.nx];
function nearestFree([i, j], l, want = -1) { // the nearest open cell, one in area `want` if there is one near (standing in a gap the grid calls blocked, the nearest open cell can be a sealed pocket: no way on from there)
  let any = null;
  for (let r = 0; r < 12 / CS; r++) for (let di = -r; di <= r; di++) for (let dj = -r; dj <= r; dj++) if (isFree(i + di, j + dj, l)) { const c = [i + di, j + dj]; if (want < 0 || compOf(c, l) === want) return c; any ||= c; }
  return any || [i, j];
}
function walkable(a, b, l = levelOf(a)) {
  const d = Math.hypot(b.x - a.x, b.z - a.z), n = Math.ceil(d / .5);
  for (let k = 1; k <= n; k++) { const p = a.clone().lerp(b, k / n); const [i, j] = cellOf(p); if (!isFree(i, j, l)) return false; }
  return true;
}
function gridPath(from, to, l) {
  const g = nearestFree(cellOf(to), l), [si, sj] = nearestFree(cellOf(from), l, compOf(g, l)), [gi, gj] = g; // start from an open cell in the goal's area if one is near (the goal isn't moved: from an open spot to a sealed pocket there's still no path)
  const prev = new Int32Array(NG.nx * NG.nz).fill(-1), start = si + sj * NG.nx, goal = gi + gj * NG.nx, q = [start]; prev[start] = start;
  for (let h = 0; h < q.length && prev[goal] < 0; h++) {
    const c = q[h], i = c % NG.nx, j = (c / NG.nx) | 0;
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      const ni = i + di, nj = j + dj, n = ni + nj * NG.nx;
      if (!isFree(ni, nj, l) || prev[n] >= 0) continue;
      if (di && dj && (!isFree(i + di, j, l) || !isFree(i, j + dj, l))) continue;
      prev[n] = c; q.push(n);
    }
  }
  if (prev[goal] < 0) return null;
  const cells = []; for (let c = goal; c !== start; c = prev[c]) cells.push(cellPos(c % NG.nx, (c / NG.nx) | 0, l)); cells.reverse();
  const path = []; let cur = from.clone(), k = 0; // string pulling: keep only corners
  while (k < cells.length) { let far = k; for (let m = cells.length - 1; m > k; m--) if (walkable(cur, cells[m], l)) { far = m; break; } path.push(cells[far]); cur = cells[far]; k = far + 1; }
  return path;
}
export const freeAt = (p, l = levelOf(p)) => { const [i, j] = cellOf(p); return isFree(i, j, l); };
export { walkable };
// across levels: walk to the best link (stairs foot / ladder foot), take it, repeat. A ladder waypoint carries `climb` (the bot climbs it).
export function findPath(from, to, depth = 0) {
  let l = levelOf(from); const goal = levelOf(to), out = []; let cur = from.clone();
  for (let guard = 0; l !== goal && guard < 6; guard++) {
    const up = goal > l, opts = LINKS.filter(k => levelOf(up ? k.a : k.b) === l && levelOf(up ? k.b : k.a) === l + (up ? 1 : -1));
    if (!opts.length) return out.length ? out : [];
    const k = opts.reduce((a, c) => { const s = x => cur.distanceTo(up ? x.a : x.b) + (up ? x.b : x.a).distanceTo(to); return s(c) < s(a) ? c : a; });
    const [enter, leave] = up ? [k.a, k.b] : [k.b, k.a], leg = gridPath(cur, enter, l); if (!leg) return [];
    const wp = enter.clone(); if (k.ladder !== undefined) wp.climb = { ladder: k.ladder, dir: up ? 1 : -1 };
    out.push(...leg, wp, leave.clone()); cur = leave.clone(); l += up ? 1 : -1;
  }
  let last = gridPath(cur, to, l);
  if (!last && l > 0 && depth < 2) { // same level but a separate deck (two catwalks): go down the nearest link, then route from below
    const k = LINKS.filter(k => levelOf(k.b) === l).reduce((a, c) => (!a || cur.distanceTo(c.b) < cur.distanceTo(a.b) ? c : a), null), leg = k && gridPath(cur, k.b, l);
    if (!leg) return out; const wp = k.b.clone(); if (k.ladder !== undefined) wp.climb = { ladder: k.ladder, dir: -1 };
    return [...out, ...leg, wp, k.a.clone(), ...findPath(k.a, to, depth + 1)];
  }
  if (!last) return out;
  out.push(...last); if (out.length || l > 0) out.push(to.clone().setY(LEVELS[l])); return out;
}
export const climbTops = () => LINKS.filter(k => k.ladder === undefined).map(k => k.b); // vantage points bots sometimes hold
