// Frag grenades on G: pull the pin, overarm throw, the grenade bounces off walls and floors, the fuse runs from the throw,
// then a blast that hurts everyone in sight of it (harder the closer), with fire, smoke and a scorch.
import { SND } from '../audio/sound.js';
import { GRENADE } from '../config/tuning.js';
import { S } from '../core/settings.js';
import { $, V3, clamp, rnd } from '../core/util.js';
import { view } from '../core/state.js';
import { chars, chest, eye, player } from './characters.js';
import { W } from './loadout.js';
import { damage } from './match.js';
import { explosion } from '../render/fx.js';
import { camera, scene } from '../render/scene.js';
import { makeGrenade } from '../render/viewmodel.js';
import { boxes } from '../world/builder.js';
import { fromAngles, los } from '../world/collision.js';
import { netNade } from '../net/sync.js';
import { nadeBody, nadeGone, nadeRead } from '../world/props.js';

export const nades = [];
const nv = new V3();
const R = .06; // collision radius of the grenade body
export function startThrow() {
  if (W.gren <= 0 || W.grenT > 0 || W.switchT > 0 || W.meleeT > 0 || !player.alive) return;
  W.grenT = GRENADE.time; W.grenPin = W.grenOut = false; W.reloadT = 0; W.firing = false;
}
export function addNade(o, vel, by, visual = false) { // visual: someone else's throw shown here; its damage is decided by the thrower's game and the host
  const mesh = makeGrenade(); mesh.position.copy(o); mesh.castShadow = true; scene.add(mesh);
  const spin = new V3(rnd(-12, 12), rnd(-6, 6), rnd(-12, 12)), body = visual ? null : nadeBody(o, vel, spin); // offline: a Jolt body (null online / before Jolt is in)
  nades.push({ pos: o.clone(), vel: vel.clone(), spin, fuse: GRENADE.fuse, by, mesh, quiet: 0, visual, body });
}
const inside = p => p.y < R || boxes.some(b => p.x > b.min.x - R && p.x < b.max.x + R && p.y > b.min.y - R && p.y < b.max.y + R && p.z > b.min.z - R && p.z < b.max.z + R);
export function grenadeStep(h) {
  if (W.grenT > 0 && player.alive) { // the throw: pin out at 25 %, released at the hitAt share (killed mid-throw: it never leaves the hand)
    W.grenT = Math.max(0, W.grenT - h); const pr = 1 - W.grenT / GRENADE.time;
    if (!W.grenPin && pr >= .22) { W.grenPin = true; SND.grenade?.('pin'); }
    if (!W.grenOut && pr >= GRENADE.releaseAt) {
      W.grenOut = true; W.gren--; const P = player, d = fromAngles(P.yaw, P.pitch), right = new V3(Math.cos(P.yaw), 0, -Math.sin(P.yaw)), o = eye(P).addScaledVector(d, .45).addScaledVector(right, .18).add(new V3(0, .05, 0));
      const vel = d.clone().multiplyScalar(GRENADE.speed).add(new V3(0, GRENADE.up, 0)).add(P.vel.clone().multiplyScalar(.5));
      addNade(o, vel, P); netNade(o, vel); // online: the others see the same throw
      SND.grenade?.('spoon');
    }
  }
  for (let i = nades.length - 1; i >= 0; i--) {
    const n = nades[i]; n.fuse -= h; n.quiet -= h;
    if (n.body) { // Jolt moved it last tick: follow it; a sharp change of velocity is a bounce (clunk)
      nadeRead(n.body, n.pos, n.mesh.quaternion, nv); const v = nv.distanceTo(n.vel); n.vel.copy(nv); n.mesh.position.copy(n.pos);
      if (v > 1.6 && n.quiet <= 0) { SND.grenade?.('bounce', n.pos, v); n.quiet = .08; }
      if (n.fuse <= 0) { blast(n); nadeGone(n.body); scene.remove(n.mesh); nades.splice(i, 1); } continue;
    }
    n.vel.y -= 16 * h;
    for (const ax of ['x', 'y', 'z']) { // move one axis at a time; bounce off whatever it hits (floors and walls lose most of the speed)
      const old = n.pos[ax]; n.pos[ax] += n.vel[ax] * h;
      if (inside(n.pos)) { n.pos[ax] = old; const v = Math.abs(n.vel[ax]);
        n.vel[ax] *= ax === 'y' ? -.32 : -.42; if (ax === 'y') { n.vel.x *= .6; n.vel.z *= .6; n.spin.multiplyScalar(.6); }
        if (v > 1.6 && n.quiet <= 0) { SND.grenade?.('bounce', n.pos, v); n.quiet = .08; } }
    }
    if (Math.abs(n.vel.y) < .6 && inside(n.pos.clone().setY(n.pos.y - .03))) { const f = Math.pow(.12, h); n.vel.x *= f; n.vel.z *= f; n.spin.multiplyScalar(f); } // rolling on the ground slows it
    n.mesh.position.copy(n.pos); n.mesh.rotation.x += n.spin.x * h; n.mesh.rotation.y += n.spin.y * h; n.mesh.rotation.z += n.spin.z * h;
    if (n.fuse <= 0) { blast(n); scene.remove(n.mesh); nades.splice(i, 1); }
  }
  const el = $('gcount'); if (el) { const t = `● `.repeat(W.gren).trim(); if (el.textContent !== t) el.textContent = t; }
}
function blast(n) {
  const at = n.pos.clone().setY(Math.max(.08, n.pos.y)); explosion(at, .8); SND.grenade?.('boom', at);
  for (const c of n.visual ? [] : chars) {
    if (!c.alive) continue; const d = chest(c).distanceTo(at); if (d > GRENADE.radius) continue;
    if (!los(at.clone().setY(at.y + .3), chest(c)) && !los(at.clone().setY(at.y + .3), eye(c))) continue; // a wall between you and the grenade saves you
    damage(c, Math.round(GRENADE.damage * Math.pow(1 - Math.max(0, d - GRENADE.kill) / (GRENADE.radius - GRENADE.kill), 1.2)), n.by, false, 'frag', at); // lethal close in, wounding out to the radius
  }
  const d = camera.position.distanceTo(at); if (S.shake && d < 30) view.shake = Math.max(view.shake, clamp(1.4 - d / 18, .15, 1.2)); // the blast shakes you
}
export function clearNades() { for (const n of nades) { scene.remove(n.mesh); if (n.body) nadeGone(n.body); } nades.length = 0; }
