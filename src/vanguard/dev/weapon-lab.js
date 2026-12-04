// Weapon lab (dev only): every gun in a studio side view and in its first-person hip pose, for checking model changes.
// Open /weapon-lab.html on the dev server; ?w=ar,sr picks guns, &att=optic:holo,barrel:supp adds attachments.
import * as THREE from 'three';
import { renderer, assetsReady, envTex } from '../render/scene.js';
import { makeWeapon } from '../render/weapon-models.js';
import { PRIMARIES } from '../config/weapons.js';
import { gunsReady, realGun, wearReal } from '../render/gun-models.js';
import { armsReady, poseArms } from '../render/arms.js';
const REAL = q => q.get("real"); // ?real=1: the real model over a see-through ghost of the code-built gun (for fitting)

const q = new URLSearchParams(location.search);
const ids = q.get('w')?.split(',') ?? [...PRIMARIES, 'pistol'];
const att = q.get('att') ? Object.fromEntries(q.get('att').split(',').map(s => s.split(':'))) : {};
const W = 1600, CW = W / 2, CH = 420, H = CH * ids.length;
renderer.setPixelRatio(1); renderer.setSize(W, H); renderer.setScissorTest(true); renderer.shadowMap.enabled = false;

// same lights as the first-person layer (render/viewmodel.js)
const studio = new THREE.Scene(); studio.background = new THREE.Color(0x2a2d31);
studio.add(new THREE.HemisphereLight(0xe0e8f4, 0x60584c, 1.4), new THREE.AmbientLight(0x9aa3b0, .4));
{ const s = new THREE.DirectionalLight(0xffe2c0, 2.1); s.position.set(-1, 2, 1); studio.add(s); const r = new THREE.DirectionalLight(0xdfe8ff, 1.4); r.position.set(1.5, 1, -2); studio.add(r); }
const side = new THREE.PerspectiveCamera(24, CW / CH, .01, 20), fp = new THREE.PerspectiveCamera(55, CW / CH, .01, 10);

function label(text, x, y) { const d = document.createElement('div'); d.className = 'lbl'; d.innerHTML = text; d.style.left = x + 8 + 'px'; d.style.top = y + 8 + 'px'; document.body.append(d); }

await assetsReady; await gunsReady; await armsReady; studio.environment = envTex; studio.environmentIntensity = .7;
const box = new THREE.Box3(), c = new THREE.Vector3(), sz = new THREE.Vector3();
ids.forEach((id, row) => {
  const g = makeWeapon(id, att); studio.add(g);
  if (q.get('arms')) wearReal(g, id); // ?arms=1: the game's look — real gun, real arms in the first-person view
  else if (REAL(q)) { g.traverse(o => { if (o.isMesh) o.material = new THREE.MeshBasicMaterial({ color: 0x46e0ff, wireframe: true, transparent: true, opacity: .25 }); }); const r = realGun(id, g.userData.muzzle, g.userData.sightY); if (r) g.add(r.root); }
  box.setFromObject(g).getCenter(c); box.getSize(sz); // left side, slightly from the front and above
  const d = Math.max(sz.z / side.aspect, sz.y) / 2 / Math.tan(side.fov * Math.PI / 360) * 1.08 + sz.x;
  side.position.copy(c).add(new THREE.Vector3(-1, .22, -.32).normalize().multiplyScalar(d)); side.lookAt(c);
  const y = H - (row + 1) * CH; renderer.setViewport(0, y, CW, CH); renderer.setScissor(0, y, CW, CH); renderer.render(studio, side);
  const u = g.userData; if (q.get('ads')) { g.position.set(...u.pose.ads); g.rotation.set(0, 0, 0); } else { g.position.set(...u.pose.hip); g.rotation.set(...u.hipRot); } // in-game hip placement (?ads=1: aiming down sights)
  if (q.get("arms")) { const lh = new THREE.Object3D(); lh.position.set(...u.glove[1]); g.add(lh); u.lhand = lh; studio.updateMatrixWorld(true); poseArms(g, { pistol: id === "pistol" }); window.__lastGun = g;
    const cc = g.localToWorld(new THREE.Vector3(0, -.03, u.glove[1][2] * .5)), v = q.get("view") || "right", dir = { right: [1, .35, .15], left: [-1, .35, .15], below: [.3, -1, .2], top: [.2, 1, .3] }[v];
    side.position.copy(cc).add(new THREE.Vector3(...dir).normalize().multiplyScalar(.75)); side.lookAt(cc); renderer.setViewport(0, y, CW, CH); renderer.setScissor(0, y, CW, CH); renderer.render(studio, side); } // close-up of the hands on the held gun
  renderer.setViewport(CW, y, CW, CH); renderer.setScissor(CW, y, CW, CH); renderer.render(studio, fp);
  studio.remove(g); label(`<b>${id}</b> · side`, 0, row * CH); label(`<b>${id}</b> · first person`, CW, row * CH);
});
window.__labReady = true;
