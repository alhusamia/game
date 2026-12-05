// First-person arms (Sketchfab "First Person hands rigged", David Fischer, CC BY): a real skinned arm mesh dressed as gloves + camo sleeves.
// Every frame both hands are put on the gun with two-bone IK (shoulder → elbow → wrist), turned to grip it, fingers closed round it.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { A } from './scene.js';
import { CAMO } from './viewmodel.js';

export const arms = { root: null, R: null, L: null }, SHOULDER = new THREE.Vector3(0, -.2, -.2); // (forward of the eye: a viewmodel cheat, they are off screen) // shoulder midpoint in camera space
const V = (x, y, z) => new THREE.Vector3(x, y, z), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _a = V(), _b = V(), _c = V(), _m = new THREE.Matrix4();
const bone = (g, n) => { let f = null; g.traverse(o => { if (!f && o.isBone && o.name.startsWith(n)) f = o; }); return f; };
const wpos = (o, v = V()) => o.getWorldPosition(v);
function side(g, s) { // one arm's bones + its rest-pose hand frame (fingers direction, index side) in world space
  const B = n => bone(g, n + s), b = { upper: B('upper_arm'), fore: B('forearm'), foreEnd: bone(g, 'forearm' + s + '_end'), hand: B('hand'), fingers: [] }; b.wrist = b.hand.parent; // the hand hangs off a free wrist bone (not the arm chain): it is placed directly
  for (const f of ['index', 'middle', 'ring', 'pinky']) b.fingers.push([1, 2, 3].map(k => B(`f_${f}0${k}`)));
  b.thumb = [1, 2, 3].map(k => B(`thumb0${k}`)); b.rest = new Map(); g.traverse(o => { if (o.isBone) b.rest.set(o, o.quaternion.clone()); });
  b.upLen = wpos(b.upper).distanceTo(wpos(b.fore)); b.foreLen = wpos(b.fore).distanceTo(wpos(b.foreEnd));
  const h = wpos(b.hand), f = wpos(b.fingers[1][0]).sub(h).normalize(), x = wpos(b.fingers[0][0]).sub(wpos(b.fingers[3][0])).normalize();
  b.wristOff = b.fore.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(b.wrist.getWorldQuaternion(new THREE.Quaternion())); // the wrist's rest turn relative to the forearm
  b.restFrame = new THREE.Matrix4().makeBasis(f, x, V().crossVectors(f, x).normalize()); b.handRestQ = b.hand.getWorldQuaternion(new THREE.Quaternion());
  return b;
}
export const armsReady = new GLTFLoader().loadAsync(A['models/guns/hands/scene.gltf']).then(gl => {
  const g = gl.scene, sleeve = new THREE.Color(0x56604a), glove = new THREE.Color(0x1d1e1c);
  g.traverse(o => { if (!o.isSkinnedMesh) return; o.frustumCulled = false; o.castShadow = false;
    const si = o.geometry.attributes.skinIndex, sw = o.geometry.attributes.skinWeight, bones = o.skeleton.bones, col = new Float32Array(si.count * 3); // glove where the hand / finger bones drive the skin
    for (let i = 0; i < si.count; i++) { let gl = 0; for (let k = 0; k < 4; k++) { const n = bones[si.getComponent(i, k)]?.name || ''; if (/hand|palm|f_|thumb/.test(n)) gl += sw.getComponent(i, k); }
      (gl > .5 ? glove : sleeve).toArray(col, i * 3); }
    o.geometry.setAttribute('color', new THREE.BufferAttribute(col, 3)); o.material = new THREE.MeshStandardMaterial({ vertexColors: true, map: CAMO[0], roughness: .85, metalness: 0 }); }); // camo print on the sleeves (the dark glove colour mutes it on the hands)
  g.scale.setScalar(.024); g.updateMatrixWorld(true); // modelled in centimetres, and slight: scaled to an adult's reach (upper arm ~30 cm)
  arms.root = g; arms.R = side(g, 'R'); arms.L = side(g, 'L'); g.visible = false;
  for (const b of [arms.R, arms.L]) b.hand.scale.setScalar(.8); // the rig is scaled up for reach (arms ~1.26x): the hands back to real size
  const mid = wpos(arms.R.upper).add(wpos(arms.L.upper)).multiplyScalar(.5), hands = wpos(arms.R.hand).add(wpos(arms.L.hand)).multiplyScalar(.5).sub(mid); // rest pose: where the shoulders are, which way the arms reach
  arms.yaw = Math.atan2(hands.x, hands.z) + Math.PI; arms.mid = mid; // turn so the arms reach along -z (forward), shoulders at SHOULDER
}).catch(() => {});
// reach: put the wrist at `t` (world), elbow bending toward `pole` (world direction)
function reach(b, t, pole) {
  for (const o of [b.upper, b.fore]) o.quaternion.copy(b.rest.get(o));
  arms.root.updateMatrixWorld(true);
  const s = wpos(b.upper), d = _a.copy(t).sub(s), L = Math.min(d.length(), (b.upLen + b.foreLen) * .999), dir = d.normalize();
  const cos = (b.upLen * b.upLen + L * L - b.foreLen * b.foreLen) / (2 * b.upLen * L), ang = Math.acos(THREE.MathUtils.clamp(cos, -1, 1));
  const n = _b.copy(pole).addScaledVector(dir, -pole.dot(dir)).normalize(), elbow = _c.copy(s).addScaledVector(dir, Math.cos(ang) * b.upLen).addScaledVector(n, Math.sin(ang) * b.upLen);
  aim(b.upper, b.fore, elbow); aim(b.fore, b.foreEnd, t);
  arms.root.updateMatrixWorld(true); b.wrist.position.copy(b.wrist.parent.worldToLocal(wpos(b.foreEnd))); // the free wrist bone sits where the forearm ends, turned with it
  b.fore.getWorldQuaternion(_q); b.wrist.parent.getWorldQuaternion(_q2); b.wrist.quaternion.copy(_q2.invert().multiply(_q)).multiply(b.wristOff);
}
function aim(o, child, target) { // turn bone o so its child lies toward target
  arms.root.updateMatrixWorld(true); const p = wpos(o), from = wpos(child, V()).sub(p).normalize(), to = V().subVectors(target, p).normalize();
  _q.setFromUnitVectors(from, to); o.parent.getWorldQuaternion(_q2); const inv = _q2.clone().invert(); o.quaternion.premultiply(inv.multiply(_q).multiply(_q2));
}
// hand frame: fingers along `f`, index side along `x` (world); curl: finger bend (rad per joint), thumb: thumb bend
function grip(b, f, x, curl, thumb) {
  x.negate(); // this rig names index / pinky the other way round: flip the measured index side
  f.normalize(); x.addScaledVector(f, -x.dot(f)).normalize(); // (orthonormal)
  const want = new THREE.Matrix4().makeBasis(f, x, V().crossVectors(f, x).normalize()), rot = new THREE.Quaternion().setFromRotationMatrix(want.multiply(_m.copy(b.restFrame).transpose()));
  const q = rot.multiply(b.handRestQ); b.hand.parent.getWorldQuaternion(_q2); b.hand.quaternion.copy(_q2.invert().multiply(q));
  for (const ch of b.fingers) ch.forEach((o, k) => { o.quaternion.copy(b.rest.get(o)).multiply(_q.setFromAxisAngle(V(1, 0, 0), curl * (k ? 1 : .8))); });
  b.thumb.forEach((o, k) => { o.quaternion.copy(b.rest.get(o)).multiply(_q.setFromAxisAngle(V(1, 0, 0), thumb * (k ? 1 : .5))); });
}
// gun: the viewmodel gun (its glove points and the support-hand object), camera-space parent; pistol: right hand only
export function poseArms(gun, { pistol = false, free = false, item = null, curlR = 1.05, curlL = .75 } = {}) { // item: the knife / grenade group the right hand holds instead of the gun
  if (!arms.root) return; const u = gun.userData, g = arms.root; g.visible = true;
  if (g.parent !== gun.parent) gun.parent.add(g);
  g.rotation.set(0, -arms.yaw, 0); g.position.copy(SHOULDER).sub(arms.mid.clone().applyEuler(g.rotation)); g.updateMatrixWorld(true); // shoulders just below and behind the eye
  gun.updateMatrixWorld(true); const gq = gun.getWorldQuaternion(new THREE.Quaternion()), G = v => V(...v).applyQuaternion(gq);
  const tR = gun.localToWorld(V(...u.glove[0])), right = G([1, 0, 0]), down = G([0, -1, 0]), fwd = G([0, 0, -1]);
  const fR = V().copy(fwd).multiplyScalar(.6).addScaledVector(right, -.45).addScaledVector(down, -.45).normalize(); tR.addScaledVector(fR, -.07).addScaledVector(right, .025); // hand along the grip's rake: wrist low and behind, knuckles up-front, palm on the right side of the grip
  if (item) { // the hand wraps what the item holds (knife handle along its z, blade toward -z; the grenade body): fingers round it, index finger toward the blade, wrist on the +x side
    item.updateMatrixWorld(true); item.traverse(o => { if (o.userData.fist) o.visible = false; });
    const iq = item.getWorldQuaternion(new THREE.Quaternion()), I = v => V(...v).applyQuaternion(iq), at = item.userData.holdAt || [0, 0, 0];
    reach(arms.R, item.localToWorld(V(at[0] + .055, at[1] - .02, at[2] + .01)), V().copy(right).add(down).normalize()); grip(arms.R, I([-1, .3, 0]), I(item.userData.holdX || [0, .6, 1]), item.userData.curl ?? 1.35, .9); // (handle diagonal across the palm: the blade rises above the knuckles)
  } else { reach(arms.R, tR, V().copy(right).add(down).normalize()); grip(arms.R, fR, V().copy(fwd).negate().addScaledVector(down, -1), curlR, .6); }
  const lh = u.lhand, onGun = lh && lh.visible && !pistol && !free, up = G([0, 1, 0]), sL = wpos(arms.L.upper), max = (arms.L.upLen + arms.L.foreLen) * .96;
  if (pistol && !free) { // pistol: two hands — the support hand wraps the firing hand from the left, thumb forward
    const tL = gun.localToWorld(V(...u.glove[0])).addScaledVector(right, -.05).addScaledVector(down, .015);
    reach(arms.L, tL, V().copy(right).negate().add(down).normalize()); grip(arms.L, V().copy(right).addScaledVector(fwd, .2), V().copy(fwd).addScaledVector(up, .4), curlL + .25, .3);
  } else if (onGun) { // rifles: the support hand on the handguard
    const tL = lh.getWorldPosition(V()); for (let k = 0; k < 20 && tL.distanceTo(sL) > max; k++) tL.addScaledVector(fwd, -.02); // out of reach: slide back along it
    const fL = V().copy(right).multiplyScalar(.85).addScaledVector(up, .3).addScaledVector(fwd, .3).normalize(); tL.addScaledVector(right, -.04).addScaledVector(down, .1); // cupped from below: wrist under the left edge, fingers wrapping up the far side, thumb along the near side
    reach(arms.L, tL, V().copy(right).negate().add(down).normalize()); grip(arms.L, fL, V().copy(fwd), curlL + .15, .4);
  } else reach(arms.L, gun.localToWorld(V(-.25, -.45, .1)), down); // free hand (knife, grenade): dropped out of view
}
export function hideArms() { if (arms.root) arms.root.visible = false; }
