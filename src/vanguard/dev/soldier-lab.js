// Soldier lab (dev only): the soldier model from several angles, both teams, in game-like daylight (?look=swat for the second look).
import * as THREE from 'three';
import { renderer, assetsReady, envTex } from '../render/scene.js';
import { makeSoldier, poseSoldier } from '../render/soldiers.js';

const VIEWS = [ // [team, camera yaw around the soldier, height, distance, look-at height, title]
  [0, .5, 1.3, 3.3, .95, 'friendly · front'], [0, 2.6, 1.4, 3.3, .95, 'friendly · back'],
  [1, -.45, 1.3, 3.3, .95, 'enemy · front'], [1, 1.57, 1.3, 3.1, .95, 'enemy · side'], [0, .35, 1.6, 1.25, 1.45, 'friendly · close-up'],
];
const W = 1400, CW = W / 2, CH = 520, H = CH * Math.ceil(VIEWS.length / 2);
renderer.setPixelRatio(1); renderer.setSize(W, H); renderer.setScissorTest(true);

const studio = new THREE.Scene(); studio.background = new THREE.Color(0xc9ccd0);
const sun = new THREE.DirectionalLight(0xffe4c4, 2.4); sun.position.set(-3, 5, 4); sun.castShadow = true; studio.add(sun, new THREE.HemisphereLight(0xe8eef5, 0x8a7a66, .55));
const ground = new THREE.Mesh(new THREE.CircleGeometry(4, 48), new THREE.MeshStandardMaterial({ color: 0x9a948a, roughness: .95 })); ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; studio.add(ground);
const cam = new THREE.PerspectiveCamera(35, CW / CH, .05, 50);
function label(text, x, y) { const d = document.createElement('div'); d.className = 'lbl'; d.innerHTML = text; d.style.left = x + 8 + 'px'; d.style.top = y + 8 + 'px'; document.body.append(d); }

await assetsReady; studio.environment = envTex; studio.environmentIntensity = .7;
const made = {};
function soldier(team) { // posed once: idle frame + low-ready rifle hold, moved from the game scene into the studio
  if (made[team]) return made[team];
  const m = makeSoldier(team, new URLSearchParams(location.search).get('look') || 'op'), u = m.userData, mv = new URLSearchParams(location.search).get('move'); // ?move=0.8: walking with the legs turned 0.8 rad (negative = left, add &back for reverse)
  if (mv !== null) { u.act.Idle.setEffectiveWeight(0); u.act.Walk.setEffectiveWeight(1); u.legYaw = +mv; if (location.search.includes('back')) u.act.Walk.timeScale = -1; }
  u.mixer.update(.6);
  poseSoldier({ mesh: m, yaw: 0, pitch: 0, alive: true, target: null, pos: new THREE.Vector3() }, 1);
  studio.add(m, u.gun); u.muzzle.visible = false; m.visible = u.gun.visible = false; return made[team] = m;
}
VIEWS.forEach(([team, a, h, d, ly, title], i) => {
  const m = soldier(team); m.visible = m.userData.gun.visible = true;
  cam.position.set(Math.sin(a) * d, h, -Math.cos(a) * d); cam.lookAt(0, ly, 0);
  const x = (i % 2) * CW, y = H - (Math.floor(i / 2) + 1) * CH; renderer.setViewport(x, y, CW, CH); renderer.setScissor(x, y, CW, CH); renderer.render(studio, cam);
  m.visible = m.userData.gun.visible = false; label(`<b>${title}</b>`, x, Math.floor(i / 2) * CH);
});
window.__labReady = true;
