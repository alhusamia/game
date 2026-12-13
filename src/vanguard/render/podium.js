// The match's end: the top three on a lit podium (1st in the middle on the tallest block, 2nd left, 3rd right), lit one by one (3rd, 2nd, 1st) with a tone each;
// All at low ready (a raised rifle points at the camera and vanishes into the chest). Names, place and K / D float over their heads (#podium). After the reveal (or a click / key) the results card comes in over it (ui/screens.js).
import * as THREE from 'three';
import { SND } from '../audio/sound.js';
import { FFA } from '../config/modes.js';
import { validAtt } from '../config/weapons.js';
import { S } from '../core/settings.js';
import { $, esc } from '../core/util.js';
import { CLASSES } from '../game/loadout.js';
import { wearSkin } from './gun-models.js';
import { scan } from './materials.js';
import { envTex, renderer } from './scene.js';
import { botRifle, makeSoldier, poseSoldier } from './soldiers.js';

const BG = 0x0d0f10, pScene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(30, 1, .1, 60);
pScene.background = new THREE.Color(BG); pScene.fog = new THREE.Fog(BG, 10, 18);
const SLOT = [{ x: 0, h: .62, yaw: Math.PI - .4, at: 1.9 }, { x: -1.3, h: .4, yaw: Math.PI - .3, at: 1.05 }, { x: 1.3, h: .24, yaw: Math.PI + .3, at: .3 }]; // 1st, 2nd, 3rd: block height, facing (a little in toward the middle), lit at (s)
const lights = [], pool = [[], []]; // pool: soldiers made for the podium, by team look (makeSoldier builds a team's patches in)
let built = false, shown = [], t0 = 0;
function build() {
  built = true; const m = scan('worn_concrete_floor', 3), conc = new THREE.MeshStandardMaterial({ ...m, color: 0x4c4a47, roughness: .9 });
  const floor = new THREE.Mesh(new THREE.CircleGeometry(7, 64), conc); floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; pScene.add(floor);
  const block = new THREE.MeshStandardMaterial({ color: 0x232527, roughness: .75 }), edge = new THREE.MeshBasicMaterial({ color: 0xd6452c }); // edge: --m-red (the winner's block)
  for (const [i, s] of SLOT.entries()) {
    const b = new THREE.Mesh(new THREE.BoxGeometry(1.15, s.h, 1.15), block); b.position.set(s.x, s.h / 2, 0); b.castShadow = b.receiveShadow = true; pScene.add(b);
    if (!i) { const e = new THREE.Mesh(new THREE.BoxGeometry(1.16, .045, .01), edge); e.position.set(s.x, s.h - .06, .58); pScene.add(e); } // a red band across the winner's block, just under the top
    const l = new THREE.SpotLight(0xfff0dc, 0, 9, .42, .55, 2); l.position.set(s.x * .6, 5.4, 2.2); l.target.position.set(s.x, s.h + .9, 0); l.castShadow = true; l.shadow.mapSize.set(512, 512); l.shadow.bias = -.0004;
    pScene.add(l, l.target); lights.push(l);
  }
  const rim = new THREE.DirectionalLight(0xbcd0ff, 1.6); rim.position.set(-2, 3, -4); pScene.add(rim, new THREE.HemisphereLight(0xc8d0d8, 0x101010, .12));
  pScene.environment = envTex; pScene.environmentIntensity = .1;
}
function soldier(team, n) { // the n-th of this look (n < 3), made the first time it's needed
  const p = pool[team]; if (!p[n]) { const g = makeSoldier(team), u = g.userData; pScene.add(g, u.muzzle); u.gun.removeFromParent(); u.muzzle.visible = false; g.traverse(o => { if (o.isMesh) o.castShadow = true; }); u.rest = u.bones.map(b => b.quaternion.clone()); p[n] = g; }
  return p[n];
}
// top: up to three characters, best first
export function showPodium(top) {
  if (!built) build();
  for (const g of [...pool[0], ...pool[1]]) { g.visible = false; g.userData.gun.visible = false; }
  const used = [0, 0]; t0 = performance.now() / 1000;
  shown = top.slice(0, 3).map((c, i) => {
    const look = c.team ? 1 : 0, g = soldier(look, used[look]++), u = g.userData;
    u.gun.removeFromParent(); const cl = c.isPlayer && (CLASSES[S.cls] || CLASSES[0]), att = cl && validAtt(cl.primary, cl.att), k = cl ? cl.primary + JSON.stringify(att) + cl.skin : c.wid || 'ar'; u.gun = (u.guns ||= {})[k] ||= cl ? wearSkin(botRifle(cl.primary, att), cl.primary, cl.skin) : botRifle(k); u.gun.visible = u.gun.castShadow = true; pScene.add(u.gun); g.visible = true; // (you: your class's gun in its skin, with its attachments; others: theirs, or an AR when not known, online · each podium soldier keeps the guns it has held: a new one every results screen piled up on the GPU)
    return { c, g, i, pose: { mesh: g, yaw: SLOT[i].yaw, pitch: -.55, alive: true, target: null, aimHold: false, pos: new THREE.Vector3(SLOT[i].x, SLOT[i].h, 0), slideK: 0, onGround: true, vel: new THREE.Vector3() }, lit: false };
  });
  $('podium').innerHTML = shown.map(({ c, i }) => `<div class="pod p${i + 1}"><b>${['1ST', '2ND', '3RD'][i]}</b><span class="${FFA ? '' : c.team ? 'tb' : 'ta'}">${esc(c.name)}</span><i class="mono">${c.kills} / ${c.deaths}</i></div>`).join('');
  lights.forEach(l => { l.intensity = 0; });
}
const _v = new THREE.Vector3(), ease = x => 1 - (1 - x) ** 3;
export function renderPodium() {
  const t = performance.now() / 1000 - t0, w = innerWidth, h = innerHeight, labels = $('podium').children;
  renderer.setScissorTest(false); renderer.setViewport(0, 0, w, h); renderer.setRenderTarget(null); renderer.autoClear = true; renderer.toneMappingExposure = 1;
  for (const s of shown) {
    const k = THREE.MathUtils.clamp((t - SLOT[s.i].at) / .35, 0, 1); lights[s.i].intensity = 130 * ease(k) * (s.i ? .8 : 1);
    if (k > 0 && !s.lit) { s.lit = true; s.i ? SND.countdown(s.i) : SND.go(); labels[s.i]?.classList.add('in'); }
    const p = s.pose, u = s.g.userData;
    s.g.position.copy(p.pos); s.g.rotation.set(0, p.yaw, 0); u.bones.forEach((b, j) => b.quaternion.copy(u.rest[j])); u.mixer.setTime(t * .9 + s.i); s.g.updateMatrixWorld(true); poseSoldier(p, 1 / 60); // idle, each a different moment of it
  }
  const a = w / h, d = Math.max(7.6, 2.5 / Math.tan(Math.atan(Math.tan(THREE.MathUtils.degToRad(15)) * a))), dz = d * (1 + .12 * (1 - ease(Math.min(1, t / 2.4)))); // fits the three across (narrow windows step back); a slow push in
  const m = ease(THREE.MathUtils.clamp((t - SLOT[0].at - .4) / 2.5, 0, 1)), ang = -.18 * m, r = dz * (1 - .22 * m); // once 1st is lit: a slow arc round the winner, closing in, settled as the card comes in
  cam.aspect = a; cam.updateProjectionMatrix(); cam.position.set(Math.sin(ang) * r, 1.85 + .05 * m, Math.cos(ang) * r); cam.lookAt(0, 1.5 + .12 * m, 0); // (room above for the names)
  renderer.render(pScene, cam);
  for (const s of shown) { const el = labels[s.i]; if (!el) continue; s.g.userData.B.HeadTop_End.getWorldPosition(_v); _v.y += .28; _v.project(cam); el.style.transform = `translate(${(_v.x + 1) / 2 * w}px,${(1 - _v.y) / 2 * h}px) translate(-50%,-100%)`; }
}
