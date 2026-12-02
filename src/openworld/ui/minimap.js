// Minimap.
import { cars } from '../actors/cars.js';
import { SEA_X1, SHORE, X0, X1, Z0, Z1 } from '../config.js';
import { ps } from '../core/state.js';
import { $ } from '../core/util.js';
import { player } from '../player/player.js';
import { chests, colliders, doors, parks } from '../world/city.js';

// ---- minimap ----
const MW = SEA_X1 - X0, MH = Z1 - Z0;
const mapBg = document.createElement('canvas'); mapBg.width = MW; mapBg.height = MH;
{ const g = mapBg.getContext('2d');
  g.fillStyle = '#4a4a55'; g.fillRect(0, 0, MW, MH);
  g.fillStyle = '#efd9a0'; g.fillRect(X1 - X0 + 5, 0, SHORE - X1 - 5, MH);
  g.fillStyle = '#2aa6d0'; g.fillRect(SHORE - X0, 0, SEA_X1 - SHORE, MH);
  g.fillStyle = '#7ccf74'; for (const [x, z] of parks) g.fillRect(x - X0, z - Z0, 28, 28);
  g.fillStyle = '#e8e4f0'; for (const b of colliders) g.fillRect(b.x0 - X0, b.z0 - Z0, b.x1 - b.x0, b.z1 - b.z0); }
const mctx = $('map').getContext('2d');
export function drawMap() {
  const p = ps.inside ? ps.inside.door.pos : (ps.mode === 'car' ? ps.car.mesh : player).position, R = 110;
  mctx.save(); mctx.clearRect(0, 0, 180, 180);
  mctx.beginPath(); mctx.arc(90, 90, 90, 0, 7); mctx.clip();
  mctx.fillStyle = '#2aa6d0'; mctx.fillRect(0, 0, 180, 180);
  mctx.translate(90, 90); mctx.rotate(ps.yaw); mctx.scale(180 / (2 * R), 180 / (2 * R));
  mctx.drawImage(mapBg, -(p.x - X0), -(p.z - Z0));
  for (const c of cars) { mctx.fillStyle = c.dead ? '#000' : '#ff4f6b'; mctx.fillRect(c.mesh.position.x - p.x - 2, c.mesh.position.z - p.z - 2, 4, 4); }
  mctx.fillStyle = '#6ee7ff'; for (const d of doors) { mctx.beginPath(); mctx.arc(d.pos.x - p.x, d.pos.z - p.z, 3.5, 0, 7); mctx.fill(); }
  mctx.fillStyle = '#ffd43b'; for (const c of chests) mctx.fillRect(c.position.x - p.x - 2, c.position.z - p.z - 2, 4, 4);
  mctx.restore();
  mctx.fillStyle = '#fff'; mctx.beginPath(); mctx.moveTo(90, 80); mctx.lineTo(97, 98); mctx.lineTo(90, 94); mctx.lineTo(83, 98); mctx.fill();
}
