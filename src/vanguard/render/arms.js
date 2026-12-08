// First-person arms (Sketchfab "First Person arms", DJMaesen, CC BY): a real skinned, textured arm mesh (sleeves, fingerless gloves).
// Every frame both hands are put on the gun with two-bone IK (shoulder → elbow → wrist), turned to grip it, fingers closed round it.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { A } from './scene.js';

export const arms = { root: null, R: null, L: null }, SHOULDER = new THREE.Vector3(.07, -.29, -.33); // (shifted right with the lower CS-style hold: the support forearm rises from the bottom of the view, not across it from the left edge) (forward of and below the eye: a viewmodel cheat, still off screen; far enough forward that the support arm bends to reach a rifle handguard instead of stretching straight past the camera) // shoulder midpoint in camera space
const SHOULDER_NEAR = new THREE.Vector3(0, -.2, -.2); // the pistol sits 35 cm out: from further forward the support arm would come in from the side instead of wrapping the grip
const V = (x, y, z) => new THREE.Vector3(x, y, z), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _a = V(), _b = V(), _c = V(), _m = new THREE.Matrix4();
const bone = (g, n) => { let f = null; g.traverse(o => { if (!f && o.isBone && o.name.startsWith(n)) f = o; }); return f; };
const wpos = (o, v = V()) => o.getWorldPosition(v);
function side(g, s) { // one arm's bones (shoulder → elbow → wrist, the hand hangs off the forearm) + its rest-pose hand frame (fingers direction, index side) in world space
  const B = n => bone(g, `${s}_${n}`), b = { upper: B('arm'), fore: B('elbow'), hand: B('wrist'), fingers: ['point', 'middle', 'ring', 'pink'].map(f => [1, 2, 3].map(k => B(f + k))), thumb: [1, 2, 3].map(k => B('thumb' + k)) };
  b.rest = new Map(); g.traverse(o => { if (o.isBone) b.rest.set(o, o.quaternion.clone()); });
  b.upLen = wpos(b.upper).distanceTo(wpos(b.fore)); b.foreLen = wpos(b.fore).distanceTo(wpos(b.hand)); b.handLen = wpos(b.hand).distanceTo(wpos(B('middle4')));
  const h = wpos(b.hand), f = wpos(b.fingers[1][0]).sub(h).normalize(), x = wpos(b.fingers[0][0]).sub(wpos(b.fingers[3][0])).normalize();
  b.restFrame = new THREE.Matrix4().makeBasis(f, x, V().crossVectors(f, x).normalize()); b.handRestQ = b.hand.getWorldQuaternion(new THREE.Quaternion());
  return b;
}
const REACH = .8, HAND = .18, BEND = new THREE.Vector3(-1, 0, 0); // BEND: the finger joints' closing axis in this rig; // shoulder-to-wrist reach (m; a viewmodel stretch, ~1.3x real, so the support hand gets to the handguard) and wrist-to-fingertip
export const armsReady = new GLTFLoader().loadAsync(A['models/guns/arms/scene.glb']).then(gl => {
  const g = gl.scene; g.traverse(o => { if (o.isSkinnedMesh) { o.frustumCulled = false; o.castShadow = false; } });
  g.updateMatrixWorld(true); const raw = side(g, 'R'); g.scale.setScalar(REACH / (raw.upLen + raw.foreLen)); g.updateMatrixWorld(true);
  arms.R = side(g, 'R'); arms.L = side(g, 'L'); g.visible = false;
  for (const b of [arms.R, arms.L]) b.hand.scale.setScalar(HAND / b.handLen); // the rig stretched for reach: the hands back to real size
  const mid = wpos(arms.R.upper).add(wpos(arms.L.upper)).multiplyScalar(.5), hands = wpos(arms.R.hand).add(wpos(arms.L.hand)).multiplyScalar(.5).sub(mid); // rest pose: where the shoulders are, which way the arms reach
  arms.yaw = Math.atan2(hands.x, hands.z) + Math.PI; arms.mid = mid; arms.root = g; // (root last: poseArms runs only once both arms are set up) // turn so the arms reach along -z (forward), shoulders at SHOULDER
}).catch(e => console.error('arms', e));
// reach: put the wrist at `t` (world), elbow bending toward `pole` (world direction)
function reach(b, t, pole) {
  for (const o of [b.upper, b.fore]) o.quaternion.copy(b.rest.get(o));
  arms.root.updateMatrixWorld(true);
  const s = wpos(b.upper), d = _a.copy(t).sub(s), L = Math.min(d.length(), (b.upLen + b.foreLen) * .999), dir = d.normalize();
  const cos = (b.upLen * b.upLen + L * L - b.foreLen * b.foreLen) / (2 * b.upLen * L), ang = Math.acos(THREE.MathUtils.clamp(cos, -1, 1));
  const n = _b.copy(pole).addScaledVector(dir, -pole.dot(dir)).normalize(), elbow = _c.copy(s).addScaledVector(dir, Math.cos(ang) * b.upLen).addScaledVector(n, Math.sin(ang) * b.upLen);
  aim(b.upper, b.fore, elbow); aim(b.fore, b.hand, t);
}
function aim(o, child, target) { // turn bone o so its child lies toward target
  arms.root.updateMatrixWorld(true); const p = wpos(o), from = wpos(child, V()).sub(p).normalize(), to = V().subVectors(target, p).normalize();
  _q.setFromUnitVectors(from, to); o.parent.getWorldQuaternion(_q2); const inv = _q2.clone().invert(); o.quaternion.premultiply(inv.multiply(_q).multiply(_q2));
}
// hand frame: fingers along `f`, index side along `x` (world); curl: finger bend (rad per joint), thumb: thumb bend
function grip(b, f, x, curl, thumb) {
  f.normalize(); x.addScaledVector(f, -x.dot(f)).normalize(); // (orthonormal)
  const want = new THREE.Matrix4().makeBasis(f, x, V().crossVectors(f, x).normalize()), rot = new THREE.Quaternion().setFromRotationMatrix(want.multiply(_m.copy(b.restFrame).transpose()));
  const q = rot.multiply(b.handRestQ); b.hand.parent.getWorldQuaternion(_q2); b.hand.quaternion.copy(_q2.invert().multiply(q));
  for (const ch of b.fingers) ch.forEach((o, k) => { o.quaternion.copy(b.rest.get(o)).multiply(_q.setFromAxisAngle(BEND, curl * (k ? 1 : .8))); });
  b.thumb.forEach((o, k) => { o.quaternion.copy(b.rest.get(o)).multiply(_q.setFromAxisAngle(BEND, thumb * (k ? 1 : .5))); });
}
// gun: the viewmodel gun (its glove points and the support-hand object), camera-space parent; pistol: right hand only
export function poseArms(gun, { pistol = false, near = pistol, item = null, curlR = 1.05, curlL = .75 } = {}) { // near: a handgun, held close: shoulders further back (SHOULDER_NEAR) // item: the knife / grenade group the right hand holds instead of the gun
  if (!arms.root) return; const u = gun.userData, g = arms.root; g.visible = true;
  if (g.parent !== gun.parent) gun.parent.add(g);
  g.rotation.set(0, -arms.yaw, 0); g.position.copy(near ? SHOULDER_NEAR : SHOULDER).sub(arms.mid.clone().applyEuler(g.rotation)); g.updateMatrixWorld(true); // shoulders just below and behind the eye
  gun.updateMatrixWorld(true); const gq = gun.getWorldQuaternion(new THREE.Quaternion()), G = v => V(...v).applyQuaternion(gq);
  const tR = gun.localToWorld(V(...u.glove[0])), right = G([1, 0, 0]), down = G([0, -1, 0]), fwd = G([0, 0, -1]);
  const fR = V().copy(fwd).multiplyScalar(.6).addScaledVector(right, -.45).addScaledVector(down, -.45).normalize(); tR.addScaledVector(fR, -.07).addScaledVector(right, .025); // hand along the grip's rake: wrist low and behind, knuckles up-front, palm on the right side of the grip
  if (u.rWork) tR.lerp(gun.localToWorld(V(...u.rWork.at)), u.rWork.k); // the firing hand leaves the grip to work the action (a bolt gun's reload)
  if (item) { // the hand wraps what the item holds (knife handle along its z, blade toward -z; the grenade body): fingers round it, index finger toward the blade, wrist on the +x side
    item.updateMatrixWorld(true); item.traverse(o => { if (o.userData.fist) o.visible = false; });
    const iq = item.getWorldQuaternion(new THREE.Quaternion()), I = v => V(...v).applyQuaternion(iq), at = item.userData.holdAt || [0, 0, 0];
    reach(arms.R, item.localToWorld(V(at[0] + .055, at[1] - .02, at[2] + .01)), V().copy(right).add(down).normalize()); grip(arms.R, I([-1, .3, 0]), I(item.userData.holdX || [0, .6, 1]), item.userData.curl ?? 1.35, .9); // (handle diagonal across the palm: the blade rises above the knuckles)
  } else { reach(arms.R, tR, V().copy(right).add(down).normalize()); grip(arms.R, fR, V().copy(fwd).negate().addScaledVector(down, -1), curlR, .6); }
  const lh = u.lhand, onGun = lh && lh.visible && !pistol, up = G([0, 1, 0]), sL = wpos(arms.L.upper), max = (arms.L.upLen + arms.L.foreLen) * .96;
  if (pistol) { // pistol: two hands — the support hand wraps the firing hand from the left, thumb forward
    const tL = gun.localToWorld(V(...u.glove[0])).addScaledVector(right, -.05).addScaledVector(down, .015);
    reach(arms.L, tL, V().copy(right).negate().add(down).normalize()); grip(arms.L, V().copy(right).addScaledVector(fwd, .2), V().copy(fwd).addScaledVector(up, .4), curlL + .25, .3);
  } else if (onGun) { // rifles: the support hand on the handguard
    const tL = lh.getWorldPosition(V());
    const fL = V().copy(right).multiplyScalar(.85).addScaledVector(up, .3).addScaledVector(fwd, .3).normalize(), on = u.R ? 1 - THREE.MathUtils.smoothstep(lh.position.distanceTo(u.R.rest), .005, .06) : 1; tL.addScaledVector(right, -.04 * on).addScaledVector(down, (u.pumpZ == null ? .1 : .065) * on).addScaledVector(fwd, u.pumpZ == null ? 0 : u.pumpZ - u.mag.position.z); for (let k = 0; k < 20 && tL.distanceTo(sL) > max; k++) tL.addScaledVector(fwd, -.02); // out of reach: slide back along it (after the cupping offset, which can carry it past the arm's length) // (a pump gun: the hand rides its pump, and cups it less deep: a thin pump, not a handguard — 10 cm left it hanging under) // (reloading: the hand goes exactly where the mag / shell is; eased over 6 cm both ways — a switch snapped the wrist 10 cm as the hand came back, the arm sweeping across) // cupped from below: wrist under the left edge, fingers wrapping up the far side, thumb along the near side
    const k = u.R ? THREE.MathUtils.clamp((lh.position.distanceTo(u.R.rest) - .02) / .06, 0, 1) : 0; // eased over the first 6 cm the hand moves, so the elbow doesn't jump
    reach(arms.L, tL, V(-.55, -1, .05).normalize().lerp(V(-.35, -1, .15).normalize(), k).normalize()); grip(arms.L, fL, V().copy(fwd), curlL + .15, .4); // elbow low and out (camera space): the forearm rises from the bottom-left instead of lying across the view; reloading (gun rolled) it drops straight down
  } else reach(arms.L, gun.localToWorld(V(-.25, -.45, .1)), down); // support hand off the gun (its stand-in hidden): dropped out of view
}
