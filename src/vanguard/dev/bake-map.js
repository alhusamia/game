// Map bake (dev only): a model map's fitted geometry → collision boxes, a check that bots can walk it, spawns per team, Domination flags.
// Open http://localhost:5173/bake-map.html?map=slums (or city): it draws the result and saves world/mapdata/<out>.json through the
// dev server (vite.config.js). Re-bake after changing a map's entry in MODEL_MAPS (world/model-maps.js).
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MODEL_MAPS, fitModel } from '../world/model-maps.js';

const C = MODEL_MAPS[new URLSearchParams(location.search).get('map')]?.voxel || .5; // voxel size (m): .5, or the map's own (narrow doorways)
const id = new URLSearchParams(location.search).get('map'), cfg = MODEL_MAPS[id], info = document.getElementById('info');
if (!cfg) info.textContent = `?map= one of: ${Object.keys(MODEL_MAPS).join(', ')}`;
else bake().catch(e => { info.textContent = 'Bake failed: ' + e.message; console.error(e); });

async function bake() {
  info.textContent = `Baking ${id}…`;
  const gl = await new GLTFLoader().loadAsync(`${import.meta.env.BASE_URL}assets/models/maps/${cfg.model.file}/scene.glb`), g = fitModel(gl.scene, cfg.model);
  const [W, D] = cfg.size, NX = Math.round(W / C), NZ = Math.round(D / C), NB = 64, bins = new Uint8Array(NX * NZ * NB), vbins = new Uint8Array(NX * NZ * NB), body = new Uint8Array(NX * NZ); // bins: which 0.25 m height slices each voxel has a surface in (up to 16 m)
  // 1. every triangle, sampled at a quarter voxel: a voxel blocks a standing body if any surface passes through 0.3–1.9 m
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), q = new THREE.Vector3(), nm = new THREE.Vector3();
  const mark = (x, y, z) => { const i = Math.floor((x + W / 2) / C), j = Math.floor((z + D / 2) / C); if (i < 0 || j < 0 || i >= NX || j >= NZ) return; const n = i + j * NX, r = span.get(n); r ? (r[0] = Math.min(r[0], y), r[1] = Math.max(r[1], y)) : span.set(n, [y, y]); if (y > .3 && y < 1.9) body[n] = 1; };
  const span = new Map(), bin = y => Math.max(0, Math.min(NB - 1, Math.floor(y * 4))), fill = v => { for (const [n, [lo, hi]] of span) for (let k = bin(lo); k <= bin(hi); k++) { bins[n * NB + k] = 1; if (v) vbins[n * NB + k] = 1; } span.clear(); }; // a triangle covers one unbroken height range in each voxel it crosses (its samples alone leave gaps on big walls)
  g.traverse(o => { if (!o.isMesh || (cfg.noCollide || []).some(n => o.userData.src.includes(n))) return; const pos = o.geometry.attributes.position, idx = o.geometry.index, tri = (idx ? idx.count : pos.count) / 3;
    for (let t = 0; t < tri; t++) { const [i0, i1, i2] = [0, 1, 2].map(k => idx ? idx.getX(t * 3 + k) : t * 3 + k); a.fromBufferAttribute(pos, i0); b.fromBufferAttribute(pos, i1); c.fromBufferAttribute(pos, i2);
      const n = Math.min(200, Math.ceil(Math.max(a.distanceTo(b), b.distanceTo(c), c.distanceTo(a)) / (C * .5)));
      for (let u = 0; u <= n; u++) for (let v = 0; v <= n - u; v++) { q.copy(a).multiplyScalar(1 - (u + v) / n).addScaledVector(b, u / n).addScaledVector(c, v / n); mark(q.x, q.y, q.z); } nm.subVectors(b, a).cross(q.subVectors(c, a)); fill(Math.abs(nm.y) < .35 * nm.length()); } }); // vbins: walls only (a near-vertical face), not roofs or awnings
  for (const [x0, z0, x1, z1] of cfg.doors || []) for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) { const x = -W / 2 + (i + .5) * C, z = -D / 2 + (j + .5) * C; if (x > x0 && x < x1 && z > z0 && z < z1) body[i + j * NX] = 0; } // doorways the voxels narrowed past a body (a wall voxel can stick 0.25 m into the opening on each side)
  // 2. a voxel's height: from its highest surface below 1.9 m up through gaps of 0.5 m at most (a beam or awning high over a low crate stack isn't part of the cover)
  const top = new Float32Array(NX * NZ); for (let n = 0; n < NX * NZ; n++) { if (!body[n]) continue; let k = 7; while (k > 0 && !bins[n * NB + k]) k--; for (let m = k + 1; m < NB && m <= k + 3; m++) if (bins[n * NB + m]) k = m; top[n] = (k + 1) / 4; }
  // 3. blocking voxels merged into rectangles of equal height (rounded up to 0.5 m, at least 1.2 m)
  const H = n => Math.max(1.2, Math.ceil(top[n] * 2) / 2), used = new Uint8Array(NX * NZ), boxes = [], r2 = x => +x.toFixed(2);
  for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) { const n = i + j * NX; if (!body[n] || used[n]) continue; const h = H(n), ok = m => body[m] && !used[m] && H(m) === h;
    let w = 1; while (i + w < NX && ok(i + w + j * NX)) w++;
    let d = 1; grow: while (j + d < NZ) { for (let k = 0; k < w; k++) if (!ok(i + k + (j + d) * NX)) break grow; d++; }
    for (let dd = 0; dd < d; dd++) for (let k = 0; k < w; k++) used[i + k + (j + dd) * NX] = 1;
    boxes.push([r2(-W / 2 + i * C), r2(-D / 2 + j * C), r2(-W / 2 + (i + w) * C), r2(-D / 2 + (j + d) * C), h]); }
  // 3b. walls over doorways and windows: the columns above stop at the opening (nothing below 1.9 m, or a gap over 0.5 m above a sill), so shots and grenades
  // went through the wall over it. A wall face from 2 m up (above the column) becomes a box of its own, floating: [x0, z0, x1, z1, height, bottom]
  const lo = new Uint8Array(NX * NZ), hi = new Uint8Array(NX * NZ); let over = 0;
  for (let n = 0; n < NX * NZ; n++) { let k = Math.max(8, body[n] ? Math.ceil(top[n] * 4) : 0); while (k < NB && !vbins[n * NB + k]) k++; if (k >= NB) continue; let e = k; for (let m = e + 1; m < NB && m <= e + 3; m++) if (vbins[n * NB + m]) e = m; if (e - k < 3) continue; lo[n] = k & ~1; hi[n] = (e + 2) & ~1; } // a wall rises 1 m at least (a beam over an alley is thinner: as a 0.5 m box it walled off the air for grenades); to 0.5 m steps, so neighbours merge
  used.fill(0);
  for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) { const n = i + j * NX; if (!hi[n] || used[n]) continue; const ok = m => hi[m] && !used[m] && lo[m] === lo[n]; // same bottom (where the opening ends); the top is the tallest in the box
    let w = 1; while (i + w < NX && ok(i + w + j * NX)) w++;
    let d = 1; grow: while (j + d < NZ) { for (let k = 0; k < w; k++) if (!ok(i + k + (j + d) * NX)) break grow; d++; }
    let top2 = 0; for (let dd = 0; dd < d; dd++) for (let k = 0; k < w; k++) { const m = i + k + (j + dd) * NX; used[m] = 1; top2 = Math.max(top2, hi[m]); }
    boxes.push([r2(-W / 2 + i * C), r2(-D / 2 + j * C), r2(-W / 2 + (i + w) * C), r2(-D / 2 + (j + d) * C), (top2 - lo[n]) / 4, lo[n] / 4]); over++; }
  // 4. the bots' nav grid as world/nav.js builds it, and its connected areas (8-way, no corner cutting): the biggest one is the play area
  const CS = cfg.navCell || 2, GX = Math.round(W / CS), GZ = Math.round(D / CS), free = new Uint8Array(GX * GZ), hh = CS / 2;
  for (let i = 0; i < GX; i++) for (let j = 0; j < GZ; j++) { const cx = -W / 2 + (i + .5) * CS, cz = -D / 2 + (j + .5) * CS; free[i + j * GX] = boxes.some(([x0, z0, x1, z1, , y0]) => !y0 && cx + hh > x0 && cx - hh < x1 && cz + hh > z0 && cz - hh < z1) ? 0 : 1; }
  const comp = new Int32Array(GX * GZ).fill(-1), sizes = [];
  for (let s = 0; s < GX * GZ; s++) { if (!free[s] || comp[s] >= 0) continue; const k = sizes.length, Q = [s]; comp[s] = k; let n = 0;
    while (Q.length) { const c0 = Q.pop(), i = c0 % GX, j = (c0 / GX) | 0; n++;
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) { const ni = i + di, nj = j + dj, m = ni + nj * GX;
        if (ni < 0 || nj < 0 || ni >= GX || nj >= GZ || !free[m] || comp[m] >= 0 || (di && dj && (!free[i + di + j * GX] || !free[i + (j + dj) * GX]))) continue; comp[m] = k; Q.push(m); } }
    sizes.push(n); }
  const order = sizes.map((n, k) => k).sort((x, y) => sizes[y] - sizes[x]), main = order[0], cellC = s => [-W / 2 + (s % GX + .5) * CS, -D / 2 + (((s / GX) | 0) + .5) * CS];
  const mainCells = []; for (let s = 0; s < GX * GZ; s++) if (comp[s] === main) mainCells.push(s);
  const R = Math.round(4 / CS), R2 = (2 * R + 1) ** 2, openness = s => { let n = 0; const i = s % GX, j = (s / GX) | 0; for (let di = -R; di <= R; di++) for (let dj = -R; dj <= R; dj++) if (i + di >= 0 && j + dj >= 0 && i + di < GX && j + dj < GZ && comp[i + di + (j + dj) * GX] === main) n++; return n / R2; };
  // 5. spawns: 7 per team in the play area, 26 m from each short end at most, room around them, 6 m apart (west = team 0, east = team 1: game/spawns.js)
  const spawnsFor = side => { const pick = [];
    for (const [s, pt] of mainCells.map(s => [s, cellC(s)]).filter(([, [x]]) => side < 0 ? x < -W / 2 + 26 : x > W / 2 - 26).sort((u, v) => side * (v[1][0] - u[1][0]))) {
      if (pick.length >= 7) break; if (openness(s) < .3) continue; if (pick.every(o => Math.hypot(o[0] - pt[0], o[1] - pt[1]) > 6)) pick.push(pt); }
    return pick; };
  const spawns = [...spawnsFor(-1), ...spawnsFor(1)];
  // 6. Domination flags A B C: open ground near x = -24 / 0 / 24 on the centre line, 14 m apart at least
  const flags = cfg.flags ? cfg.flags.map(f => [...f]) : []; if (!cfg.flags) for (const fx of [-24, 0, 24]) { let best = null, bs = -1e9; // cfg.flags: pinned by hand
    for (const s of mainCells) { const [x, z] = cellC(s); if (flags.some(f => Math.hypot(f[0] - x, f[1] - z) < 14)) continue; const sc = openness(s) * 10 - Math.hypot(x - fx, z) * .6; if (sc > bs) { bs = sc; best = [x, z]; } }
    flags.push(best); }
  // 7. a top view to check by eye: play area green, cut-off pockets brown, walls blue (lighter = taller), spawns, flags
  const cv = document.getElementById('view'), S = Math.min(1100 / W, 760 / D); cv.width = W * S; cv.height = D * S; const x2 = cv.getContext('2d'); x2.fillStyle = '#222'; x2.fillRect(0, 0, cv.width, cv.height);
  for (let s = 0; s < GX * GZ; s++) if (free[s]) { const [x, z] = cellC(s); x2.fillStyle = comp[s] === main ? '#2f5d3a' : '#5d4a2f'; x2.fillRect((x - hh + W / 2) * S, (z - hh + D / 2) * S, CS * S - 1, CS * S - 1); }
  for (const [x0, z0, x1, z1, h, y0] of boxes) { if (y0) continue; x2.fillStyle = `hsl(210,30%,${30 + h * 6}%)`; x2.fillRect((x0 + W / 2) * S, (z0 + D / 2) * S, (x1 - x0) * S, (z1 - z0) * S); }
  for (const [x, z] of spawns) { x2.fillStyle = x < 0 ? '#3b82f6' : '#e8742a'; x2.beginPath(); x2.arc((x + W / 2) * S, (z + D / 2) * S, 6, 0, 7); x2.fill(); }
  flags.forEach(([x, z], k) => { x2.strokeStyle = '#fff'; x2.lineWidth = 2; x2.beginPath(); x2.arc((x + W / 2) * S, (z + D / 2) * S, 4.5 * S, 0, 7); x2.stroke(); x2.fillStyle = '#fff'; x2.font = 'bold 16px sans-serif'; x2.fillText('ABC'[k], (x + W / 2) * S - 5, (z + D / 2) * S + 6); });
  // 8. save (dev server) and report
  const stats = `${boxes.length} boxes (${over} over openings) · play area ${mainCells.length} nav cells · biggest cut-off pocket ${sizes[order[1]] || 0} · spawns ${spawns.filter(s => s[0] < 0).length} west / ${spawns.filter(s => s[0] > 0).length} east`;
  const problem = spawns.length < 14 ? 'not enough room for 7 spawns per team' : flags.some(f => !f) ? 'no room for 3 flags' : '';
  if (problem) { info.textContent = `${id}: ${stats} — NOT saved: ${problem}`; return; }
  const res = await fetch(`/__bake/${cfg.out}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ boxes, spawns, flags }) });
  info.textContent = `${id}: ${stats} — ${res.ok ? `saved world/mapdata/${cfg.out}.json` : 'save failed: ' + await res.text()}`;
  window.__bakeDone = { ok: res.ok, stats };
}
