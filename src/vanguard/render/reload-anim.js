// Viewmodel actions: reloads, weapon switching and the knife. Reloads: per weapon family the gun tilts, the support hand fetches the magazine / shells and works the action,
// timed to the reload sounds (mag out at 15 %, in at magInAt, charge at 88 % of the reload).
import * as THREE from 'three';
import { clamp } from '../core/util.js';
import { GRENADE, MELEE } from '../config/tuning.js';
import { grenadeArm, knifeArm } from './viewmodel.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z), ss = x => x * x * (3 - 2 * x);
const seg = (pr, a, b) => ss(clamp((pr - a) / (b - a), 0, 1));
const bump = (pr, at, w) => { const t = (pr - at) / w; return t > 0 && t < 1 ? Math.sin(t * Math.PI) * (1 - t) * 1.5 : 0; }; // a quick jolt (a mag seating, a slide slamming)
function along(pr, pts, out) { // eased travel through waypoints [[pr, position], ...]
  if (pr <= pts[0][0]) return out.copy(pts[0][1]);
  for (let i = 1; i < pts.length; i++) if (pr <= pts[i][0]) return out.copy(pts[i - 1][1]).lerp(pts[i][1], seg(pr, pts[i - 1][0], pts[i][0]));
  return out.copy(pts[pts.length - 1][1]);
}
const R0y = u => u.magY; // top of the magwell (the bolt catch sits just above it)
const SLAP = { ar: 1, dmr: 1 }; // AR-pattern: an empty mag locks the bolt open; a palm on the bolt catch sends it home
const STYLE = { pistol: 'pistol', sg: 'tube', sr: 'bolt', lmg: 'box' }; // everything else: a rifle / SMG box magazine
const DROP = [.15, .3]; // an empty mag falls free between these points (then that same mesh comes back up as the new one)

function rig(r) { // anchor points in the gun's own space, measured once per gun
  const u = r.userData; if (u.R) return u.R;
  u.mag.position.y = u.magY; u.mag.rotation.set(0, 0, 0); r.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(u.mag).applyMatrix4(r.matrixWorld.clone().invert()), c = box.getCenter(V());
  const grip = V(box.min.x - .014, c.y - (box.max.y - box.min.y) * .2, c.z), chRest = u.ch.position.clone(); // the hand holds the mag by its left side (stays in view)
  return u.R = { rest: V(...u.glove[1]), grip, magRest: u.mag.position.clone(), chRest, below: grip.clone().add(V(-.06, -.17, .05)), pre: grip.clone().add(V(-.01, -.07, .01)), // (below: the fresh mag comes from low in view, not from off-screen)
    ch: V(.03, chRest.y + .01, c.z - .03), // the hand reaches over to rack the charging handle on the right of the receiver (at the rear it would fill the view)
    catch: V(box.min.x - .02, R0y(u) + .035, c.z - .01), top: V(c.x, box.max.y + .075, c.z), port: V(0, -.06, -.02), fetch: V(-.06, -.17, .06), h: V() };
}

export function reloadAnim(r, G, W) { // poses magazine, action and support hand; returns the gun's offset [x, y, z, rx, ry, rz]
  const u = r.userData, R = rig(r), hand = u.lhand, out = [0, 0, 0, 0, 0, 0], pistol = G.id === 'pistol';
  if (W.reloadT <= 0) { // at rest (an empty pistol's slide stays locked back)
    u.mag.position.copy(R.magRest); u.mag.rotation.set(0, 0, 0); u.mag.visible = true;
    if (G.id !== 'sr') u.ch.position.z = R.chRest.z + (pistol ? (W.mag === 0 ? .028 : W.kick * .02) : 0);
    if (hand) { hand.position.copy(R.rest); hand.rotation.set(0, 0, 0); hand.visible = !pistol; }
    if (u.handShell) u.handShell.visible = false; return out;
  }
  const pr = 1 - W.reloadT / W.reloadDur, ins = G.magInAt, E = W.reloadEmpty, style = STYLE[G.id] || 'rifle', h = R.h, pts = [];
  let carry = [], drop = E || pistol; // carry: [from, to] windows where the magazine rides in the hand
  if (style === 'tube') { // shotgun: roll it over, thumb shells one by one into the tube under the receiver, rack the pump if it was empty
    const n = Math.max(1, W.shells || 1), step = (ins - .1) / n, k = (pr - .1) / step, f = k - Math.floor(k), inP = seg(pr, 0, .1) * (1 - seg(pr, E ? .93 : .85, 1));
    out.splice(0, 6, -.02 * inP, .02 * inP + .006 * bump(pr, .1 + Math.ceil(clamp(k, 0, n)) * step, .04), -.04 * inP, .15 * inP, .08 * inP, -.6 * inP); // rolled port-up toward the left hand, held out (pulled in, the stock filled the view)
    pts.push([0, R.rest], [.08, R.fetch]);
    const pre = R.port.clone().add(V(-.01, -.05, .04));
    for (let i = 0; i < n; i++) { const ti = .1 + (i + 1) * step; pts.push([ti - step * .55, R.fetch], [ti - step * .2, pre], [ti, R.port]); }
    const pump = E ? seg(pr, .84, .87) * (1 - seg(pr, .88, .91)) : 0;
    pts.push([ins + .1, R.rest]); along(pr, pts, h); h.z += pump * .07;
    u.mag.position.z = u.pumpZ + pump * .07; // u.mag is the pump on the shotgun
    if (u.handShell) u.handShell.visible = pr > .1 && pr < ins && f > .3;
  } else if (style === 'pistol') { // tip it up, the mag drops from the grip, the other hand brings a fresh one up and slaps it in, slide slams home
    const inP = seg(pr, 0, .12) * (1 - seg(pr, E ? .93 : .84, 1));
    out.splice(0, 6, -.04 * inP, .07 * inP + .012 * bump(pr, ins, .06), -.02 * inP, .25 * inP - .06 * bump(pr, ins, .06) - (E ? .05 * bump(pr, .88, .05) : 0), .25 * inP, -.35 * inP); // up, muzzle high, grip toward the left hand
    pts.push([0, R.below], [.3, R.below], [.52, R.pre], [ins, R.grip], [ins + .05, R.grip], [ins + .2, R.below]); along(pr, pts, h);
    carry = [.3, ins]; u.ch.position.z = R.chRest.z + (E ? .028 * (1 - seg(pr, .88, .9)) : 0);
    hand.visible = pr > .25 && pr < ins + .2;
  } else { // rifle / SMG / LMG / bolt gun: roll it, strip the mag (an empty one falls), fetch a new one, seat it, then work the action
    const box = style === 'box', bolt = style === 'bolt', back = E ? .93 : .82, inP = seg(pr, 0, .12) * (1 - seg(pr, back, 1)), j = bump(pr, ins, .06), jc = E ? bump(pr, .89, .05) : 0;
    out.splice(0, 6, -.01 * inP, .012 * j + .01 * jc - .01 * inP, -.05 * inP, .2 * inP - .04 * j - .03 * jc, .04 * inP, (box ? -.25 : -.38) * inP); // canted and tipped so the magwell faces the left hand; held out, never pulled into the camera
    pts.push([0, R.rest], [.11, R.grip], [.15, R.grip], [.3, R.below], [.42, R.below], [.56, R.pre]);
    if (box) { pts.push([.62, R.grip], [.67, R.top.clone().add(V(0, .03, 0))], [ins, R.top], [ins + .04, R.top]); carry = [.15, .62]; drop = false; } // LMG: swap the box, then slap the feed cover shut
    else { pts.push([ins, R.grip], [ins + .04, R.grip]); carry = [drop ? DROP[1] : .15, ins]; }
    if (E && SLAP[G.id]) pts.push([.84, R.catch.clone().add(V(-.03, -.07, .02))], [.88, R.catch], [.9, R.catch.clone().add(V(-.02, -.04, .01))], [.96, R.rest]); // slap the bolt catch (from below: a reach across would sweep the arm over the view)
    else if (E && !bolt) { const pulled = R.ch.clone(); pulled.z += .05; pts.push([.83, R.ch], [.86, R.ch], [.89, pulled], [.95, R.rest]); u.ch.position.z = R.chRest.z + .05 * seg(pr, .86, .89) * (1 - seg(pr, .89, .9)); } // pull the charging handle, let it fly
    else pts.push([back - .02, R.rest]);
    if (bolt && E) { const lift = seg(pr, .8, .83) * (1 - seg(pr, .92, .95)), travel = seg(pr, .83, .86) * (1 - seg(pr, .89, .92)); // bolt up, back, forward, down
      u.ch.position.z = R.chRest.z + .055 * travel; u.ch.rotation.z = 1.1 * lift; out[5] += .2 * lift; }
    along(pr, pts, h);
  }
  hand.position.copy(h); hand.rotation.set(0, 0, hand.position.distanceTo(R.rest) > .02 ? .25 : 0);
  if (style !== 'tube') { // the magazine: home, falling free, riding in the hand, or seated again
    const m = u.mag; m.visible = true; m.rotation.set(0, 0, 0);
    if (pr >= carry[0] && pr < carry[1]) m.position.copy(R.magRest).add(h).sub(R.grip), m.rotation.x = -.12;
    else if (drop && pr >= DROP[0] && pr < DROP[1]) { const t = (pr - DROP[0]) * W.reloadDur; m.position.copy(R.magRest); m.position.y -= .25 * t + 4.9 * t * t; m.position.x -= .1 * t; m.rotation.x = 2.5 * t; }
    else if (pr >= DROP[1] && pr < carry[0]) m.visible = false;
    else m.position.copy(R.magRest);
  }
  return out;
}

// weapon switch: the old gun is put away (a long gun swings down and aside on its sling, a pistol drops to the hip, the support hand lets go first),
// the new one is brought up from low and settles with a slight overshoot (support hand arrives last). The swap itself happens at the halfway point.
const HOLSTER = { long: [.06, -.2, .04, -.55, -.5, .6], pistol: [.07, -.21, .08, -.9, -.2, -.3] }, DRAW = { long: [-.08, -.19, .05, -.6, .5, -.7], pistol: [.05, -.2, .06, -1.1, -.3, .4] };
const back = t => { const c = 1.4, x = t - 1; return 1 + (c + 1) * x * x * x + c * x * x; }; // ease-out with a small overshoot
export function switchAnim(r, G, W) {
  const out = [0, 0, 0, 0, 0, 0]; if (W.switchT <= 0) return out;
  const u = 1 - W.switchT / W.switchDur, kind = G.id === 'pistol' ? 'pistol' : 'long', hand = r.userData.lhand, R = r.userData.R;
  let k, pose, hk;
  if (u < .5) { k = ss(u / .5); pose = HOLSTER[kind]; hk = seg(u, 0, .25); }
  else { const t = clamp((u - .5) / (kind === 'pistol' ? .4 : .5), 0, 1); k = 1 - back(t); pose = DRAW[kind]; hk = 1 - seg(u, .68, .95); }
  for (let i = 0; i < 6; i++) out[i] = pose[i] * k;
  if (hand && R && kind === 'long') hand.position.copy(R.rest).add(V(-.02, -.14, .08).multiplyScalar(hk));
  return out;
}

// knife: the gun dips out of the way while the other arm comes up; a slash (right to left, blade flat) and a stab (straight thrust) alternate.
// Keys: [progress, [x, y, z], [pitch, yaw, roll]] in camera space; the blade lands at MELEE.hitAt.
const OFF = [[.3, -.5, -.05], [-.4, .3, -.6]];
const MOVES = {
  slash: [[0, ...OFF], [.16, [.26, -.1, -.32], [.1, -.95, -1.35]], [.24, [.22, -.1, -.36], [.08, -.8, -1.35]], [MELEE.hitAt + .04, [-.02, -.15, -.44], [0, .95, -1.45]],
    [.42, [-.14, -.2, -.36], [-.1, 1.25, -1.5]], [.75, ...OFF]], // wind up at the right with the tip out, sweep flat across to the left
  stab: [[0, ...OFF], [.17, [.13, -.17, -.22], [.35, .2, -.3]], [.24, [.11, -.16, -.2], [.42, .22, -.3]], [MELEE.hitAt + .03, [.1, -.1, -.52], [.12, .38, -.25]],
    [.4, [.11, -.11, -.48], [.14, .36, -.25]], [.72, ...OFF]], // thrust from the right with the blade angled in, so it reads beside the fist
};
export function meleeAnim(W) { // returns the gun's offset; poses the knife arm
  const out = [0, 0, 0, 0, 0, 0]; if (W.meleeT <= 0) { knifeArm.visible = false; return out; }
  const pr = 1 - W.meleeT / MELEE.time, keys = MOVES[W.meleeN % 2 ? 'slash' : 'stab'], down = seg(pr, 0, .1) * (1 - seg(pr, .62, .95));
  out.splice(0, 6, .05 * down, -.16 * down, .03 * down, -.55 * down, -.2 * down, -.45 * down); // the gun dips away to the lower right
  let i = 1; while (i < keys.length - 1 && pr > keys[i][0]) i++;
  const [t0, p0, r0] = keys[i - 1], [t1, p1, r1] = keys[i], f = seg(pr, t0, t1);
  knifeArm.position.set(...p0.map((v, j) => v + (p1[j] - v) * f)); knifeArm.rotation.set(...r0.map((v, j) => v + (r1[j] - v) * f)); knifeArm.visible = true;
  return out;
}

// grenade: the gun dips, the other hand brings the frag up, the ring is yanked out (25 %), the arm winds back over the shoulder and
// throws overarm (released at GRENADE.releaseAt), follows through low and drops away. Keys as for the knife.
const NADE = [[0, [.3, -.5, -.05], [-.4, .3, -.6]], [.16, [.13, -.15, -.3], [.25, .15, -.25]], [.24, [.12, -.14, -.3], [.3, .15, -.3]], [.3, [.13, -.15, -.31], [.22, .12, -.22]],
  [.48, [.24, .03, -.1], [-.95, .25, -.35]], [GRENADE.releaseAt, [.1, 0, -.52], [.55, .05, -.2]], [.72, [-.04, -.28, -.45], [1.05, 0, -.2]], [.97, [.3, -.5, -.05], [-.4, .3, -.6]]];
export function grenadeAnim(W) {
  const out = [0, 0, 0, 0, 0, 0], u = grenadeArm.userData; if (W.grenT <= 0) { grenadeArm.visible = false; return out; }
  const pr = 1 - W.grenT / GRENADE.time, down = seg(pr, 0, .1) * (1 - seg(pr, .7, .97));
  out.splice(0, 6, .05 * down, -.17 * down, .03 * down, -.6 * down, -.2 * down, -.45 * down);
  let i = 1; while (i < NADE.length - 1 && pr > NADE[i][0]) i++;
  const [t0, p0, r0] = NADE[i - 1], [t1, p1, r1] = NADE[i], f = seg(pr, t0, t1);
  grenadeArm.position.set(...p0.map((v, j) => v + (p1[j] - v) * f)); grenadeArm.rotation.set(...r0.map((v, j) => v + (r1[j] - v) * f)); grenadeArm.visible = true;
  u.nade.visible = pr < GRENADE.releaseAt; const ring = u.nade.userData.ring, k = seg(pr, .22, .3); // the pin: yanked out and away
  ring.position.set(.024 + k * .12, .052 + k * .05, -k * .04); ring.visible = pr < .32;
  return out;
}
