// Circle-vs-building collision.
import { SEA_X1, X0, Z0, Z1 } from '../config.js';
import { clamp } from '../core/util.js';
import { colliders } from './city.js';

// circle vs building boxes; pushes pos out, returns true on hit
export function collide(p, r, list = colliders) {
  let hit = false;
  for (const b of list) {
    if (p.x + r <= b.x0 || p.x - r >= b.x1 || p.z + r <= b.z0 || p.z - r >= b.z1) continue;
    const a = b.x1 - (p.x - r), c = (p.x + r) - b.x0, e = b.z1 - (p.z - r), f = (p.z + r) - b.z0, m = Math.min(a, c, e, f);
    if (m === a) p.x += a; else if (m === c) p.x -= c; else if (m === e) p.z += e; else p.z -= f;
    hit = true;
  }
  if (list === colliders) { p.x = clamp(p.x, X0 + 1, SEA_X1 - 2); p.z = clamp(p.z, Z0 + 1, Z1 - 1); }
  return hit;
}
