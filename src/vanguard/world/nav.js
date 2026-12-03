// Bot navigation grid (2 m cells, BFS + string pulling). Built from every box once the world exists.
import './dressing.js'; // load order: the whole world (incl. dressing) must exist first
import { V3, clamp } from '../core/util.js';
import { boxes } from './builder.js';
import { MAP } from './maps.js';

// =====================================================================
// NAV GRID for bots (2 m cells, BFS + string pulling)
// =====================================================================
const NG = { x0: -40, z0: -30, cs: 2, nx: 40, nz: 30 }; NG.free = new Uint8Array(NG.nx * NG.nz);
for (let i = 0; i < NG.nx; i++) for (let j = 0; j < NG.nz; j++) {
  const cx = NG.x0 + (i + .5) * NG.cs, cz = NG.z0 + (j + .5) * NG.cs;
  NG.free[i + j * NG.nx] = boxes.some(b => b.min.y < 1.8 && b.max.y > .3 && cx + 1 > b.min.x && cx - 1 < b.max.x && cz + 1 > b.min.z && cz - 1 < b.max.z) ? 0 : 1;
}
export const cellOf = p => [clamp(Math.floor((p.x - NG.x0) / NG.cs), 0, NG.nx - 1), clamp(Math.floor((p.z - NG.z0) / NG.cs), 0, NG.nz - 1)];
const isFree = (i, j) => i >= 0 && j >= 0 && i < NG.nx && j < NG.nz && NG.free[i + j * NG.nx] === 1;
const cellPos = (i, j) => new V3(NG.x0 + (i + .5) * NG.cs, 0, NG.z0 + (j + .5) * NG.cs);
function nearestFree([i, j]) {
  for (let r = 0; r < 6; r++) for (let di = -r; di <= r; di++) for (let dj = -r; dj <= r; dj++) if (isFree(i + di, j + dj)) return [i + di, j + dj];
  return [i, j];
}
function walkable(a, b) {
  const d = b.distanceTo(a), n = Math.ceil(d / .5);
  for (let k = 1; k <= n; k++) { const p = a.clone().lerp(b, k / n); const [i, j] = cellOf(p); if (!isFree(i, j)) return false; }
  return true;
}
function groundPath(from, to) {
  const [si, sj] = nearestFree(cellOf(from)), [gi, gj] = nearestFree(cellOf(to));
  const prev = new Int32Array(NG.nx * NG.nz).fill(-1), start = si + sj * NG.nx, goal = gi + gj * NG.nx, q = [start]; prev[start] = start;
  for (let h = 0; h < q.length && prev[goal] < 0; h++) {
    const c = q[h], i = c % NG.nx, j = (c / NG.nx) | 0;
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      const ni = i + di, nj = j + dj, n = ni + nj * NG.nx;
      if (!isFree(ni, nj) || prev[n] >= 0) continue;
      if (di && dj && (!isFree(i + di, j) || !isFree(i, j + dj))) continue;
      prev[n] = c; q.push(n);
    }
  }
  if (prev[goal] < 0) return [];
  const cells = []; for (let c = goal; c !== start; c = prev[c]) cells.push(cellPos(c % NG.nx, (c / NG.nx) | 0)); cells.reverse();
  const path = []; let cur = from.clone().setY(0), k = 0; // string pulling: keep only corners
  while (k < cells.length) { let far = k; for (let m = cells.length - 1; m > k; m--) if (walkable(cur, cells[m])) { far = m; break; } path.push(cells[far]); cur = cells[far]; k = far + 1; }
  return path;
}
export const freeAt = p => { const [i, j] = cellOf(p); return isFree(i, j); };
export { walkable };
// raised walkways (Foundry catwalks): the ground grid can't see them, so routes go via each stairway's foot and top
const UP = 1.5, climbs = MAP.climbs || [], flat = v => new V3(v.x, 0, v.z);
const nearestClimb = (score) => climbs.reduce((a, c) => score(c) < score(a) ? c : a, climbs[0]);
export function findPath(from, to) {
  const fromUp = from.y > UP, toUp = to.y > UP;
  if (!climbs.length || (!fromUp && !toUp)) return groundPath(from, to);
  if (fromUp && toUp) { const a = nearestClimb(c => c.top.distanceTo(from)), b = nearestClimb(c => c.top.distanceTo(to));
    return Math.abs(a.top.z - b.top.z) < 1 ? [to.clone()] : [a.top, a.foot, ...groundPath(a.foot, flat(b.foot)), b.foot, b.top, to.clone()]; } // same deck: walk; other deck: down and up
  if (toUp) { const c = nearestClimb(c => from.distanceTo(c.foot) + c.top.distanceTo(to)); return [...groundPath(from, c.foot), c.foot, c.top, to.clone()]; }
  const c = nearestClimb(c => from.distanceTo(c.top) + c.foot.distanceTo(flat(to))); return [c.top, c.foot, ...groundPath(c.foot, to)];
}
export const climbTops = () => climbs.map(c => c.top); // vantage points bots sometimes hold
