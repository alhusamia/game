// Ladders: climbable strips against a deck edge or wall. You climb with W / S (jump lets go; falling into one grabs it); bots climb when their route says so.
import * as THREE from 'three';
import { MAP } from './maps.js';
import { propGeos, tint } from './builder.js';

// MAP.ladders: [x, z, bottom y, top y, nx, nz] — (x, z) is where the climber hangs; (nx, nz) points away from the deck, so the deck is on the -n side
export const LADDERS = (MAP.ladders || []).map(([x, z, y0, y1, nx, nz]) => ({ x, z, y0, y1, nx, nz }));
for (const L of LADDERS) { // two rails (running past the top, to hold on to) and rungs every 30 cm, against the deck / wall face
  const wx = L.x - L.nx * .32, wz = L.z - L.nz * .32, side = [L.nz, -L.nx], len = L.y1 - L.y0 + 1.1;
  for (const s of [-.24, .24]) propGeos.push(tint(new THREE.BoxGeometry(.05, len, .05).translate(wx + side[0] * s, L.y0 + len / 2, wz + side[1] * s), 0x5d6166));
  for (let y = L.y0 + .3; y < L.y1; y += .3) propGeos.push(tint(new THREE.CylinderGeometry(.018, .018, .48, 6).rotateZ(Math.PI / 2).rotateY(Math.atan2(side[0], side[1]) + Math.PI / 2).translate(wx, y, wz), 0x787c80));
}
export function ladderAt(c) { for (const L of LADDERS) if (Math.hypot(c.pos.x - L.x, c.pos.z - L.z) < .6 && c.pos.y > L.y0 - .2 && c.pos.y < L.y1 + .05) return L; return null; }
export function climb(c, L, dir, h) { // move along the ladder (dir 1 up, -1 down, 0 hang); true once the climber has stepped off
  c.vy = 0; c.vel.set(0, 0, 0); const k = Math.min(1, h * 10); c.pos.x += (L.x - c.pos.x) * k; c.pos.z += (L.z - c.pos.z) * k; c.pos.y += dir * 3 * h;
  if (dir > 0 && c.pos.y >= L.y1) { c.pos.set(L.x - L.nx * .8, L.y1 + .01, L.z - L.nz * .8); c.onGround = true; return true; } // over the top onto the deck
  if (dir < 0 && c.pos.y <= L.y0) { c.pos.y = L.y0; c.onGround = true; return true; }
  c.onGround = false; return false;
}
