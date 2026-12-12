// Weapon pickups (offline): a bot's gun falls where it dies; stand over it and press E to take it for the rest of this life (a full load, brought up like a swap).
import { MODE } from '../config/modes.js';
import { WEAPONS } from '../config/weapons.js';
import { rnd } from '../core/util.js';
import { NET } from '../net/net.js';
import { scene } from '../render/scene.js';
import { player } from './characters.js';
import { SLOT, ggNext, knives, onlyGun } from './loadout.js';
import { banner } from './killstreaks.js';

export const DROPS = [];
const gone = d => { scene.remove(d.mesh); DROPS.splice(DROPS.indexOf(d), 1); };
export function dropGun(v) {
  if (NET.on || v.isPlayer || MODE.practice || MODE.gg || MODE.sharp || MODE.oitc || MODE.inf || MODE.juggm || knives() || onlyGun()) return;
  const g = v.mesh?.userData.gun; if (!g || !WEAPONS[v.wid] || v.wid === 'pistol') return;
  const m = g.clone(); m.position.set(v.pos.x, v.pos.y + .06, v.pos.z); m.rotation.set(0, rnd(0, 6.3), Math.PI / 2); m.visible = true; scene.add(m);
  DROPS.push({ wid: v.wid, mesh: m, t: 20 }); if (DROPS.length > 8) gone(DROPS[0]);
}
export function dropStep(h) { for (const d of [...DROPS]) { if ((d.t -= h) <= 0) gone(d); else d.mesh.visible = d.t > 4 || d.t % .4 > .15; } } // the last 4 s: it blinks before it goes
export const nearDrop = () => player.alive && DROPS.find(d => d.wid !== SLOT[0].G.id && Math.hypot(d.mesh.position.x - player.pos.x, d.mesh.position.z - player.pos.z) < 1.5 && Math.abs(d.mesh.position.y - player.pos.y) < 1.2);
export function takeDrop() { const d = nearDrop(); if (!d) return false; ggNext(d.wid); SLOT[0].picked = 1; gone(d); banner(`PICKED UP · ${WEAPONS[d.wid].name.toUpperCase()}`); return true; }
export const clearDrops = () => { while (DROPS.length) gone(DROPS[0]); };
