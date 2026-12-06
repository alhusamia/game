// A ragdoll from a soldier's joint positions at the moment of death: 11 capsules (pelvis, chest, head, upper/lower arms, thighs, shins)
// joined by cone-limited ball joints, knees as one-way hinges. Plain [x, y, z] arrays in, Jolt bodies out (world/physics.js), so the
// node tests can drop one. P: named world points; right: the soldier's right (unit, horizontal).
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const len = a => Math.hypot(a[0], a[1], a[2]), norm = a => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const perp = (t, pick) => norm(add(pick, t, -dot(pick, t))); // pick made perpendicular to t
function fromY(d) { // quaternion turning +y onto the unit vector d
  const w = 1 + d[1]; if (w < 1e-6) return [1, 0, 0, 0];
  const q = [d[2], 0, -d[0], w], l = Math.hypot(...q); return q.map(x => x / l);
}
// [part, from, to, radius, mass, extend past `to` (m)]
const PARTS = [['pelvis', 'hips', 'spine', .12, 12, 0], ['chest', 'spine', 'neck', .14, 18, 0], ['head', 'head', 'top', .1, 5, 0],
  ...['L', 'R'].flatMap(s => [['arm' + s, 'arm' + s, 'fore' + s, .05, 2.5, 0], ['fore' + s, 'fore' + s, 'hand' + s, .045, 1.8, .08],
    ['thigh' + s, 'up' + s, 'leg' + s, .075, 8, 0], ['shin' + s, 'leg' + s, 'foot' + s, .055, 4, .04]])];

export function buildRagdoll(w, P, right) {
  const parts = {}, axis = {}, joints = [], fwd = cross([0, 1, 0], right);
  for (const [name, a, b, r, mass, ext] of PARTS) {
    const d = norm(sub(P[b], P[a])), end = add(P[b], d, ext), L = len(sub(end, P[a])), mid = add(P[a], sub(end, P[a]), .5);
    parts[name] = w.limb(mid, fromY(d), r, Math.max(.02, L / 2 - r * .6), { mass, friction: .8, bounce: .05, lin: .2, ang: .9 }); axis[name] = d;
  }
  const ball = (p1, p2, at, cone, swing, tw) => { const t = axis[p2]; joints.push(w.joint(parts[p1], parts[p2], at, t, perp(t, Math.abs(dot(t, right)) < .9 ? right : fwd), cone, swing, -tw, tw)); };
  ball('pelvis', 'chest', P.spine, .45, .45, .35); ball('chest', 'head', P.head, .7, .7, .7);
  for (const s of ['L', 'R']) {
    ball('chest', 'arm' + s, P['arm' + s], 1.3, 1.1, .9); ball('arm' + s, 'fore' + s, P['fore' + s], 1.2, 1.2, .3);
    ball('pelvis', 'thigh' + s, P['up' + s], .9, .6, .3);
    joints.push(w.hinge(parts['thigh' + s], parts['shin' + s], P['leg' + s], right, axis['shin' + s], -2.3, .05)); // the shin folds back, never forward
  }
  return { parts, joints };
}
export function dropRagdoll(w, rag) { for (const j of rag.joints) w.unjoin(j); for (const b of Object.values(rag.parts)) w.remove(b); }
