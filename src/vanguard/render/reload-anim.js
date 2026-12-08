// Viewmodel actions: reloads, weapon switching and the knife. Reloads: per weapon family the gun tilts, the support hand fetches the magazine / shells and works the action,
// timed to the reload sounds (mag out at 15 %, in at magInAt, charge at 88 % of the reload).
import * as THREE from 'three';
import { clamp } from '../core/util.js';
import { GRENADE, MELEE } from '../config/tuning.js';
import { SHELL, grenadeArm, knifeArm, setNadeKind } from './viewmodel.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z), ss = x => x * x * (3 - 2 * x);
const seg = (pr, a, b) => ss(clamp((pr - a) / (b - a), 0, 1));
const bump = (pr, at, w) => { const t = (pr - at) / w; return t > 0 && t < 1 ? Math.sin(t * Math.PI) * (1 - t) * 1.5 : 0; }; // a quick jolt (a mag seating, a slide slamming)
const shake = (pr, at, w) => { const t = (pr - at) / w; return t > 0 && t < 1 ? Math.sin(t * Math.PI * 3) * (1 - t) * (1 - t) : 0; }; // a jolt that rings out over 1.5 swings (weight)
function feel(out, pr, at, back, k = 1) { // the gun answers the hands: a tug as the mag is stripped, a hard seat that rings out, an overshoot as it drops back to the aim
  const tug = bump(pr, at, .1), seat = shake(pr, back + (1 - back) * .35, (1 - back) * .65);
  out[1] -= .012 * tug * k; out[3] -= .05 * tug * k; out[5] -= .08 * tug * k;
  out[1] += .004 * seat; out[3] += .035 * seat; out[5] += .02 * seat;
}
function along(pr, pts, out) { // eased travel through waypoints [[pr, position], ...]
  if (pr <= pts[0][0]) return out.copy(pts[0][1]);
  for (let i = 1; i < pts.length; i++) if (pr <= pts[i][0]) return out.copy(pts[i - 1][1]).lerp(pts[i][1], seg(pr, pts[i - 1][0], pts[i][0]));
  return out.copy(pts[pts.length - 1][1]);
}
const R0y = u => u.magY; // top of the magwell (the bolt catch sits just above it)
const SLAP = { ar: 1, dmr: 1 }; // AR-pattern: an empty mag locks the bolt open; a palm on the bolt catch sends it home
const STYLE = { pistol: 'pistol', sg: 'tube', sr: 'bolt', lmg: 'box' }; // everything else: a rifle / SMG box magazine
const DROP = [.15, .3];

function chLeft(u, r, box, c, chRest) { // where the hand takes a left-side charging handle: the real model's own handle if it has one, else ahead of the magwell
  const ch = u.real?.ch; if (!ch) return V(box.min.x - .02, chRest.y, c.z - .1);
  const b = new THREE.Box3().setFromObject(ch).applyMatrix4(r.matrixWorld.clone().invert()); return V(b.min.x - .025, (b.min.y + b.max.y) / 2, (b.min.z + b.max.z) / 2);
}
function rig(r) { // anchor points in the gun's own space, measured once per gun
  const u = r.userData; if (u.R) return u.R;
  u.mag.position.y = u.magY; u.mag.rotation.set(0, 0, 0); r.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(u.mag).applyMatrix4(r.matrixWorld.clone().invert()), c = box.getCenter(V());
  const grip = V(box.min.x - .014, c.y - (box.max.y - box.min.y) * .2, c.z), chRest = u.ch.position.clone(); // the hand holds the mag by its left side (stays in view)
  return u.R = { rest: V(...u.glove[1]), grip, magRest: u.mag.position.clone(), chRest, below: grip.clone().add(V(-.06, -.17, .05)), pre: grip.clone().add(V(-.01, -.07, .01)), // (below: the fresh mag comes from low in view, not from off-screen)
    ch: chLeft(u, r, box, c, chRest), chR: V(.03, chRest.y + .01, c.z - .03), // charging handle: left side, forward (SCAR, MP5, Vector); chR: right side (the LMG's) — the hand reaches over the receiver
    catch: V(box.min.x - .02, R0y(u) + .035, c.z - .01), top: V(c.x, box.max.y + .075, c.z), port: V(0, -.038, -.17), fetch: V(-.06, -.17, .06), h: V() };
}

export function reloadAnim(r, G, W) { // poses magazine, action and support hand; returns the gun's offset [x, y, z, rx, ry, rz]
  const u = r.userData, R = rig(r), hand = u.lhand, out = [0, 0, 0, 0, 0, 0], pistol = G.id === 'pistol'; u.rWork = null;
  if (W.reloadT <= 0) { // at rest (an empty pistol's slide stays locked back)
    u.mag.position.copy(R.magRest); u.mag.rotation.set(0, 0, 0); u.mag.visible = true;
    if (G.id !== 'sr') u.ch.position.z = R.chRest.z + (pistol ? (W.mag === 0 ? .028 : W.kick * .02) : 0);
    if (hand) { hand.position.copy(R.rest); hand.rotation.set(0, 0, 0); hand.visible = !pistol; }
    if (u.handShell) u.handShell.visible = false; return out;
  }
  const pr = 1 - W.reloadT / W.reloadDur, ins = G.magInAt, E = W.reloadEmpty, style = STYLE[G.id] || 'rifle', h = R.h, pts = [];
  let carry = [], drop = E || pistol; // carry: [from, to] windows where the magazine rides in the hand
  if (style === 'tube') { // shotgun: roll it over, thumb shells one by one into the tube under the receiver, rack the pump if it was empty
    const n = Math.max(1, W.shells || 1), step = (ins - .1) / n, k = (pr - .1) / step, f = k - Math.floor(k), back = E ? .93 : .85, inP = seg(pr, 0, .1) * (1 - seg(pr, back, 1));
    const sb = k > 0 && k < n ? bump(pr, .1 + (Math.floor(k) + .78) * step, .06) : 0, rack = E ? shake(pr, .87, .08) : 0; // each shell thumbed home nudges the gun; the pump rack kicks it
    out.splice(0, 6, -.08 * inP, .05 * inP + .008 * sb - .006 * rack, -.04 * inP + .01 * rack, .15 * inP - .025 * sb + .05 * rack, .08 * inP, -.95 * inP + .05 * sb); // rolled port-up toward the left hand, held out (pulled in, the stock filled the view)
    feel(out, pr, -1, back);
    pts.push([0, R.rest], [.08, R.fetch]);
    // each shell: up from the pouch into view under the receiver, lined up under the loading port nose-first, then the thumb drives it up
    // and forward into the tube; the hand drops back for the next. Waypoints are where the shell goes (the hand carries it at SHELL)
    const at = d => R.port.clone().add(d).sub(SHELL), low = at(V(-.005, -.06, .05)), under = at(V(0, -.016, .012)), home = at(V(0, .012, -.045));
    for (let i = 0; i < n; i++) { const t0 = .1 + i * step; pts.push([t0, R.fetch], [t0 + step * .4, low], [t0 + step * .6, under], [t0 + step * .82, home]); }
    const pump = E ? seg(pr, .84, .87) * (1 - seg(pr, .88, .91)) : 0;
    pts.push([ins + .1, R.rest]); along(pr, pts, h); // (the hand rides the pump through the rack: render/arms.js)
    u.mag.position.z = u.pumpZ + pump * .07; // u.mag is the pump on the shotgun
    if (u.handShell) u.handShell.visible = pr > .1 && pr < ins && f > .12 && f < .84; // in the fingers from the pouch until it's in the tube
  } else if (style === 'pistol') { // tip it up, the mag drops from the grip, the other hand brings a fresh one up and slaps it in, slide slams home
    const back = E ? .93 : .84, inP = seg(pr, 0, .12) * (1 - seg(pr, back, 1)), j = shake(pr, ins, .14), sl = E ? shake(pr, .88, .1) : 0; // j: the palm drives the mag home; sl: the slide slams
    out.splice(0, 6, -.04 * inP, .07 * inP + .02 * j + .01 * sl, -.02 * inP + .012 * sl, .13 * inP - .12 * j - .1 * sl, .25 * inP, -.35 * inP + .06 * j); // up, muzzle high, grip toward the left hand
    feel(out, pr, .12, back, .6);
    pts.push([0, R.below], [.3, R.below], [.52, R.pre], [ins, R.grip], [ins + .05, R.grip], [ins + .2, R.below]); along(pr, pts, h);
    carry = [.3, ins]; u.ch.position.z = R.chRest.z + (E ? .028 * (1 - seg(pr, .88, .9)) : 0);
    hand.visible = pr > .25 && pr < ins + .2;
  } else { // rifle / SMG / LMG / bolt gun: roll it, strip the mag (an empty one falls), fetch a new one, seat it, then work the action
    const box = style === 'box', bolt = style === 'bolt', chAt = box ? R.chR : R.ch, back = E ? .93 : .82, inP = seg(pr, 0, .12) * (1 - seg(pr, back, 1)), j = shake(pr, ins, .13), jc = E ? shake(pr, .885, .09) : 0;
    const look = .03 * Math.sin(Math.PI * seg(pr, .3, .56)); // the gun turns a touch toward the hand as the fresh mag comes up (eyes on the magwell)
    out.splice(0, 6, -.05 * inP, .02 * j + .012 * jc + .025 * inP, -.05 * inP + .015 * jc, .2 * inP + look - .07 * j - .05 * jc, .04 * inP + look, (box ? -.25 : -.38) * inP + .06 * j); // canted and tipped so the magwell faces the left hand; held out, never pulled into the camera
    feel(out, pr, .12, back);
    pts.push([0, R.rest], [.11, R.grip], [.15, R.grip], [.3, R.below], [.42, R.below], [.56, R.pre]); let hold = R.grip; // hold: where the hand waits once the mag is in
    if (box) { // LMG: swap the box, then slap the feed cover shut; the palm hits the cover from its left edge rather than reaching over the top (the arm would cover the view)
      const side = R.top.clone().add(V(-.05, -.06, 0)), roll = seg(pr, .6, .67) * (1 - seg(pr, ins + .05, ins + .14));
      out[5] += .12 * roll; out[3] += .06 * roll; out[1] -= .03 * roll; // a little lift toward the hand
      pts.push([.62, R.grip], [.67, side.clone().add(V(-.02, .03, 0))], [ins, side], [ins + .04, side]); carry = [.15, .62]; drop = false; hold = side; }
    else { pts.push([ins, R.grip], [ins + .04, R.grip]); carry = [drop ? DROP[1] : .15, ins]; }
    if (E && SLAP[G.id]) pts.push([.84, R.catch.clone().add(V(-.03, -.07, .02))], [.88, R.catch], [.9, R.catch.clone().add(V(-.02, -.04, .01))], [.99, R.rest]); // slap the bolt catch (from below: a reach across would sweep the arm over the view)
    else if (E && !bolt) { const pulled = chAt.clone(); pulled.z += .05; pts.push([.83, chAt], [.86, chAt], [.89, pulled], [.98, R.rest]); u.ch.position.z = R.chRest.z + .05 * seg(pr, .86, .89) * (1 - seg(pr, .89, .9)); } // pull the charging handle, let it fly
    else pts.push([Math.min(back + .04, .9), hold], [.98, R.rest]); // the hand stays on the mag until the gun comes back down, then goes back to the handguard with it
    // (back to the handguard while the gun was still raised and canted in, the arm lay straight across the lower left of the view)
    if (bolt && E) { const lift = seg(pr, .8, .83) * (1 - seg(pr, .92, .95)), travel = seg(pr, .83, .86) * (1 - seg(pr, .89, .92)); // bolt up, back, forward, down
      u.ch.position.z = R.chRest.z + .055 * travel; u.ch.rotation.z = 1.1 * lift; out[5] += .2 * lift;
      u.rWork = { k: seg(pr, .74, .8) * (1 - seg(pr, .93, .98)), at: [.07, -.06 + .025 * lift, .03 + .055 * travel] }; } // the right hand comes off the grip, lifts the bolt, runs it back and home (wrist behind the knob)
    along(pr, pts, h);
  }
  hand.position.copy(h); hand.rotation.set(0, 0, .25 * clamp(h.distanceTo(R.rest) / .04, 0, 1)); // the wrist turns in as the hand leaves the handguard (no snap)
  if (style !== 'tube') { // the magazine: home, flung clear, riding in the hand, or seated again
    const m = u.mag; m.visible = true; m.rotation.set(0, 0, 0);
    if (pr >= carry[0] && pr < carry[1]) { // carried; a rifle mag is hooked in nose-first at an angle, then rocked back until it clicks
      m.position.copy(R.magRest).add(h).sub(R.grip); const hook = style === 'rifle' || style === 'bolt';
      m.rotation.x = hook ? -.12 - .3 * seg(pr, .42, .56) + .42 * seg(pr, .56, ins) : -.12 * (1 - seg(pr, .52, ins)); m.rotation.z = .15 * (1 - seg(pr, .45, ins));
    } else if (drop && pr >= DROP[0] && pr < DROP[1]) { const t = (pr - DROP[0]) * W.reloadDur; m.position.copy(R.magRest); m.position.y -= .1 * t + 5 * t * t; const fl = pistol ? .2 : 1; m.position.x -= .55 * t * fl; m.position.z += .12 * t; m.rotation.set(2 * t, 0, -7 * t * fl); } // flicked out to the left, tumbling (a pistol's just drops)
    else if (pr >= DROP[1] && pr < carry[0]) m.visible = false;
    else m.position.copy(R.magRest);
  }
  return out;
}

// the head goes with the hands: tips down toward the gun as it's brought in, dips as the mag is stripped, nods as the new one seats,
// jolts as the action is worked. Radians [pitch, yaw, roll] on the camera (the viewmodel has its own camera, so only the world moves)
export function reloadCam(G, W) {
  if (!(W.reloadT > 0)) return [0, 0, 0];
  const pr = 1 - W.reloadT / W.reloadDur, E = W.reloadEmpty, inP = seg(pr, 0, .15) * (1 - seg(pr, E ? .93 : .84, 1));
  const tug = bump(pr, .13, .12), seat = shake(pr, G.magInAt, .18), act = E ? shake(pr, .88, .14) : 0;
  return [-.022 * inP - .008 * tug + .012 * seat + .01 * act, -.006 * inP + .004 * seat, -.015 * inP + .006 * seat - .008 * act];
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

// inspect (T, or on its own after standing idle): the gun swings in and turns to show its right side, rolls over to show
// the left, comes back, and the support hand gives the magazine a tap. Keys: [progress, [x, y, z, pitch, yaw, roll]] on top of the pose.
export const INSPECT = {
  long: { dur: 3.2, sounds: [[.1, 'in'], [.5, 'out']], keys: [[0, [0, 0, 0, 0, 0, 0]], [.16, [-.07, .04, .07, .1, .55, .75]], [.42, [-.08, .045, .075, .14, .6, .8]],
    [.56, [-.05, .045, .06, .18, .3, -1.15]], [.76, [-.055, .05, .065, .2, .32, -1.2]], [.88, [0, -.015, .02, .04, .05, .08]], [1, [0, 0, 0, 0, 0, 0]]] },
  pistol: { dur: 2.4, sounds: [[.08, 'in'], [.48, 'out']], keys: [[0, [0, 0, 0, 0, 0, 0]], [.18, [-.06, .04, .06, .15, .5, 1.1]], [.44, [-.065, .045, .065, .18, .55, 1.15]],
    [.58, [.02, .03, .02, .1, -.4, .25]], [.8, [.022, .033, .02, .12, -.44, .28]], [1, [0, 0, 0, 0, 0, 0]]] },
};
export const inspectKind = G => G.id === 'pistol' ? 'pistol' : 'long';
export function inspectAnim(r, G, W) {
  const out = [0, 0, 0, 0, 0, 0]; if (!(W.inspectT > 0)) return out;
  const kind = inspectKind(G), K = INSPECT[kind].keys, pr = clamp(W.inspectT / INSPECT[kind].dur, 0, 1);
  let i = 1; while (i < K.length - 1 && pr > K[i][0]) i++;
  const t = seg(pr, K[i - 1][0], K[i][0]), a = K[i - 1][1], b = K[i][1];
  for (let j = 0; j < 6; j++) out[j] = a[j] + (b[j] - a[j]) * t;
  const hand = r.userData.lhand; // a palm tap on the magazine near the end (rifles and SMGs)
  if (hand && kind === 'long' && pr > .82 && pr < .96) { const R = rig(r), k = Math.sin((pr - .82) / .14 * Math.PI); hand.position.copy(R.rest).lerp(R.pre, k * .8); }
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
  u.nade.visible = pr < GRENADE.releaseAt; setNadeKind(u.nade, W.grenKind === 'smoke'); const ring = u.nade.userData.ring, k = seg(pr, .22, .3); // the pin: yanked out and away
  ring.position.set(.024 + k * .12, .052 + k * .05, -k * .04); ring.visible = pr < .32;
  return out;
}
