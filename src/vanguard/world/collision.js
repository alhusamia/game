// Character movement vs boxes, ray casts, hit resolution.
import { MOVE } from '../config/tuning.js';
import { V3, clamp } from '../core/util.js';
import { chars } from '../game/characters.js';
import { match } from '../core/state.js';
import { BOUNDS, boxes } from './builder.js';

// =====================================================================
// COLLISION + RAYS
// =====================================================================
function overlaps(p, h, b, r = MOVE.r) { return p.x + r > b.min.x && p.x - r < b.max.x && p.z + r > b.min.z && p.z - r < b.max.z && p.y + h > b.min.y && p.y < b.max.y; }
export function blocked(p, h) { return boxes.some(b => overlaps(p, h, b)); }
export function moveChar(c, dx, dy, dz) {
  for (const [ax, d] of [['x', dx], ['z', dz]]) {
    if (!d) continue;
    c.pos[ax] += d;
    for (const b of boxes) {
      if (!overlaps(c.pos, c.h, b)) continue;
      const lift = b.max.y - c.pos.y;
      if (lift > 0 && lift <= MOVE.step && c.vy <= .5) { // step up stairs / low ledges
        const y0 = c.pos.y; c.pos.y = b.max.y + .001;
        if (!blocked(c.pos, c.h)) { continue; } c.pos.y = y0;
      }
      c.pos[ax] = d > 0 ? b.min[ax] - MOVE.r - .001 : b.max[ax] + MOVE.r + .001;
      const o = ax === 'x' ? 'z' : 'x', lo = c.pos[o] + MOVE.r - b.min[o], hi = b.max[o] - c.pos[o] + MOVE.r, s = lo < hi ? -Math.min(lo + .001, Math.abs(d)) : Math.min(hi + .001, Math.abs(d)); // clipping an edge by under 0.2 m slides you round it (a doorway that's barely body-wide)
      if (Math.min(lo, hi) < .2) { c.pos[o] += s; if (blocked(c.pos, c.h)) c.pos[o] -= s; }
    }
  }
  c.pos.y += dy; c.onGround = false;
  if (c.pos.y <= 0) { c.pos.y = 0; c.vy = 0; c.onGround = true; }
  for (const b of boxes) {
    if (!overlaps(c.pos, c.h, b, MOVE.r * .9)) continue;
    if (dy <= 0) { c.pos.y = b.max.y; c.vy = 0; c.onGround = true; } else { c.pos.y = b.min.y - c.h - .001; c.vy = 0; }
  }
  if (!c.onGround && c.vy <= 0) { // ground probe so walking down stairs stays "grounded"
    c.pos.y -= .06; if (c.pos.y <= 0 || blocked(c.pos, c.h)) c.onGround = true; c.pos.y += .06;
  }
  c.pos.x = clamp(c.pos.x, -BOUNDS.w / 2 + .4, BOUNDS.w / 2 - .4); c.pos.z = clamp(c.pos.z, -BOUNDS.d / 2 + .4, BOUNDS.d / 2 - .4);
}
export function rayBox(o, d, b, tMax) {
  let t0 = 0, t1 = tMax, axis = null, sign = 0;
  for (const a of ['x', 'y', 'z']) {
    const inv = 1 / d[a]; let tn = (b.min[a] - o[a]) * inv, tf = (b.max[a] - o[a]) * inv, s = -1;
    if (tn > tf) { [tn, tf] = [tf, tn]; s = 1; }
    if (tn > t0) { t0 = tn; axis = a; sign = s; }
    if (tf < t1) t1 = tf;
    if (t0 > t1) return null;
  }
  return axis ? { t: t0, axis, sign } : null;
}
function raySphere(o, d, c, r, tMax) {
  const ox = o.x - c.x, oy = o.y - c.y, oz = o.z - c.z, b = ox * d.x + oy * d.y + oz * d.z, disc = b * b - (ox * ox + oy * oy + oz * oz - r * r);
  if (disc < 0) return null; const t = -b - Math.sqrt(disc); return t >= 0 && t <= tMax ? t : null;
}
function rayCyl(o, d, cx, cz, r, y0, y1, tMax) { // a ray against an upright cylinder with caps: the nearest entry through its side, top or bottom
  const ox = o.x - cx, oz = o.z - cz, a = d.x * d.x + d.z * d.z; let best = null;
  if (a >= 1e-8) { const b = ox * d.x + oz * d.z, disc = b * b - a * (ox * ox + oz * oz - r * r);
    if (disc >= 0) { const t = (-b - Math.sqrt(disc)) / a, y = o.y + d.y * t; if (t >= 0 && t <= tMax && y >= y0 && y <= y1) best = t; } }
  if (d.y) for (const cy of [y0, y1]) { const t = (cy - o.y) / d.y, x = ox + d.x * t, z = oz + d.z * t; if (t >= 0 && t <= (best ?? tMax) && x * x + z * z <= r * r) best = t; } // steep shots (from above, or up from below) come in through a cap
  return best;
}
// Rays walk a 4 m grid of the map's fixed boxes (School has ~1800: testing every one per shot or sight check was most of the cost); barrels and range targets move, so they're tested every time
const CELL = 4; let grid = null, gridN = -1, gx0 = 0, gz0 = 0, gnx = 0, gnz = 0, moving = [], stamp = 0;
function buildGrid() {
  gridN = boxes.length; moving = boxes.filter(b => b.prop || b.target); gx0 = -BOUNDS.w / 2 - CELL; gz0 = -BOUNDS.d / 2 - CELL; gnx = Math.ceil(BOUNDS.w / CELL) + 2; gnz = Math.ceil(BOUNDS.d / CELL) + 2;
  grid = Array.from({ length: gnx * gnz }, () => []); const ci = (v, v0, n) => clamp(Math.floor((v - v0) / CELL), 0, n - 1);
  for (const b of boxes) if (!b.prop && !b.target) for (let i = ci(b.min.x, gx0, gnx); i <= ci(b.max.x, gx0, gnx); i++) for (let j = ci(b.min.z, gz0, gnz); j <= ci(b.max.z, gz0, gnz); j++) grid[i + j * gnx].push(b);
}
export function worldHit(o, d, tMax) {
  let best = null;
  if (d.y < 0) { const t = -o.y / d.y; if (t < tMax) { tMax = t; best = { t, normal: new V3(0, 1, 0), surf: 'concrete' }; } }
  const test = b => { const r = rayBox(o, d, b, tMax); if (r) { tMax = r.t; best = { t: r.t, normal: new V3().setComponent('xyz'.indexOf(r.axis), r.sign), surf: b.surf, box: b }; } };
  if (gridN !== boxes.length) buildGrid(); // a map is built once per page load; range targets add boxes later
  for (const b of moving) test(b);
  stamp++; // a box spanning several cells is tested once per ray
  let i = clamp(Math.floor((o.x - gx0) / CELL), 0, gnx - 1), j = clamp(Math.floor((o.z - gz0) / CELL), 0, gnz - 1);
  const sx = Math.sign(d.x), sz = Math.sign(d.z), dtx = sx ? CELL / Math.abs(d.x) : Infinity, dtz = sz ? CELL / Math.abs(d.z) : Infinity;
  let tx = sx ? (gx0 + (i + (sx > 0 ? 1 : 0)) * CELL - o.x) / d.x : Infinity, tz = sz ? (gz0 + (j + (sz > 0 ? 1 : 0)) * CELL - o.z) / d.z : Infinity; // ray distance to the next cell edge
  for (;;) {
    for (const b of grid[i + j * gnx]) if (b._ray !== stamp) { b._ray = stamp; test(b); }
    const exit = Math.min(tx, tz); if (exit >= tMax) break; // the nearest hit so far is inside this cell: nothing further on can beat it
    if (tx < tz) { i += sx; tx += dtx; } else { j += sz; tz += dtz; }
    if (i < 0 || j < 0 || i >= gnx || j >= gnz) break;
  }
  return best;
}
export const smokes = []; // live smoke clouds { at, r } (game/grenades.js grows and shrinks r): sight doesn't pass through them
const _sc = new V3(), _sd = new V3();
export const smoked = (a, b) => smokes.some(s => { _sc.copy(s.at).y += 1.2; _sd.subVectors(b, a); // ball around the cloud's middle
  const t = clamp(_sc.clone().sub(a).dot(_sd) / (_sd.lengthSq() || 1), 0, 1); return _sc.distanceTo(_sd.multiplyScalar(t).add(a)) < s.r; });
export const seen = (a, b) => los(a, b) && !smoked(a, b); // eyes (bots spotting, third-person reveal); bullets and blasts use los
export const los = (a, b) => { const d = new V3().subVectors(b, a), len = d.length(); d.divideScalar(len); return !worldHit(a, d, len - .2); };

const _head = new V3(), _top = new V3();
// where the head really is: the model's head bone (bots lean into their aim, crouch, slide), so a shot at the face you
// see counts; no model drawn (you, in first person) → straight above the feet
export function headAt(c, s = c.h / MOVE.stand) {
  const m = c.mesh, u = m?.userData, B = u?.B;
  if (!m?.visible || !B?.Head) return _head.set(c.pos.x, c.pos.y + 1.62 * s, c.pos.z);
  const top = u.headTop ||= m.getObjectByName('mixamorigHeadTop_End');
  B.Head.getWorldPosition(_head);
  if (top) _head.lerp(top.getWorldPosition(_top), .5); else _head.y += .1; // head bone sits at the neck: the skull's middle is halfway to the top
  return _head;
}
// the future server boundary: (origin, direction, shooter) → authoritative hit result (a server will need its own head pose: headAt reads the drawn model)
const exitT = (o, d, b) => Math.min(...['x', 'y', 'z'].map(a => d[a] ? Math.max((b.min[a] - o[a]) / d[a], (b.max[a] - o[a]) / d[a]) : Infinity)); // where a ray leaves a box
export function resolveShot(o, d, shooter, range = 220, pen = 0) { // pen: thickest cover (m) the round goes through
  const hit = worldHit(o, d, range) || { t: range };
  if (pen && hit.box && !hit.box.target) { const ex = exitT(o, d, hit.box); if (ex - hit.t <= pen + .01) { // thin enough: out the other side, on to whatever is next
    const far = worldHit(o.clone().addScaledVector(d, ex + .01), d, range - ex); hit.wallT = hit.t; hit.wallN = hit.normal; hit.wallSurf = hit.surf;
    Object.assign(hit, far ? { t: ex + .01 + far.t, normal: far.normal, surf: far.surf, box: far.box } : { t: range, normal: null, surf: null, box: null }); } }
  for (const c of chars) {
    if (c === shooter || !c.alive) continue;
    const s = c.h / MOVE.stand, px = c.pos.x, pz = c.pos.z, py = c.pos.y;
    const toC = (px - o.x) * d.x + (pz - o.z) * d.z; if (toC < 0 || toC > hit.t + 1) continue;
    let t, part = null;
    if ((t = raySphere(o, d, headAt(c, s), match.bigHead ? .29 : .16, hit.t)) !== null) { hit.t = t; part = 'head'; }
    if ((t = rayCyl(o, d, px, pz, .27, py + .92 * s, py + 1.48 * s, hit.t)) !== null) { hit.t = t; part = 'body'; }
    if ((t = rayCyl(o, d, px, pz, .21, py, py + .92 * s, hit.t)) !== null) { hit.t = t; part = 'limb'; }
    if (part) { hit.target = c; hit.part = part; hit.normal = null; }
  }
  hit.point = o.clone().addScaledVector(d, hit.t); if (hit.wallT != null && hit.t < hit.wallT) hit.wallT = null; hit.through = hit.wallT != null && !!hit.target; // (a target behind the wall it went through; one in front of it: no wall involved)
  return hit;
}
export function coneDir(dir, half) {
  if (half <= 0) return dir.clone();
  const r = half * Math.sqrt(Math.random()), th = Math.random() * Math.PI * 2;
  const right = new V3().crossVectors(dir, Math.abs(dir.y) > .99 ? new V3(1, 0, 0) : new V3(0, 1, 0)).normalize();
  const up = new V3().crossVectors(right, dir);
  return dir.clone().addScaledVector(right, Math.tan(r) * Math.cos(th)).addScaledVector(up, Math.tan(r) * Math.sin(th)).normalize();
}
export const fromAngles = (yaw, pitch) => new V3(-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch));
