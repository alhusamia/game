// Hands lab (dev only): the rigged first-person arms posed onto marker points (red = right-hand target, blue = left), seen from the side and front.
import * as THREE from 'three';
import { renderer, assetsReady, envTex } from '../render/scene.js';
import { arms, armsReady, poseArms } from '../render/arms.js';

const W = 1500, CW = W / 3, CH = 500; renderer.setPixelRatio(1); renderer.setSize(W, CH); renderer.setScissorTest(true); renderer.shadowMap.enabled = false;
const studio = new THREE.Scene(); studio.background = new THREE.Color(0x2a2d31);
studio.add(new THREE.HemisphereLight(0xe0e8f4, 0x60584c, 1.6)); { const s = new THREE.DirectionalLight(0xffe2c0, 2.1); s.position.set(-1, 2, 1); studio.add(s); }
await assetsReady; await armsReady; studio.environment = envTex;
const gun = new THREE.Group(); studio.add(gun); gun.position.set(.17, -.165, -.44); // a stand-in gun at the hip pose: grip and handguard points
gun.userData.glove = [[.01, -.1, .1], [-.01, -.045, -.25]]; const lh = new THREE.Object3D(); lh.position.set(...gun.userData.glove[1]); gun.add(lh); gun.userData.lhand = lh; lh.visible = true;
for (const [p, c] of [[gun.userData.glove[0], 0xff3030], [gun.userData.glove[1], 0x3070ff]]) { const m = new THREE.Mesh(new THREE.SphereGeometry(.012), new THREE.MeshBasicMaterial({ color: c })); m.position.set(...p); gun.add(m); }
gun.add(new THREE.Mesh(new THREE.BoxGeometry(.04, .05, .8).translate(0, 0, -.2), new THREE.MeshStandardMaterial({ color: 0x555555 })));
studio.updateMatrixWorld(true); poseArms(gun);
const cam = new THREE.PerspectiveCamera(40, CW / CH, .01, 20), c = new THREE.Vector3(.05, -.2, -.25);
[[1, .2, .1], [0, .1, 1], [0, 1, .01]].forEach((d, i) => { cam.position.copy(c).add(new THREE.Vector3(...d).normalize().multiplyScalar(1.1)); cam.lookAt(c);
  renderer.setViewport(i * CW, 0, CW, CH); renderer.setScissor(i * CW, 0, CW, CH); renderer.render(studio, cam); });
const wp = o => o.getWorldPosition(new THREE.Vector3()).toArray().map(v => +v.toFixed(3));
window.__info = { R: { hand: wp(arms.R.hand), wrist: wp(arms.R.wrist), fore: wp(arms.R.fore), foreEnd: wp(arms.R.foreEnd) }, L: { hand: wp(arms.L.hand), foreEnd: wp(arms.L.foreEnd) } };
window.__labReady = true;
