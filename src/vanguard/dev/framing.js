// Dev-only (vanguard.html?framing, then `await framingReport()` in the console): checks how every long gun is framed at the hip
// at 4:3, 16:9 and 21:9 — the stock off-screen, grip and muzzle on it, gun ≤ 25 % and arms ≤ 12 % of the screen — and that the
// sights sit on screen centre when aiming. Prints JSON and puts a red FAIL banner up on any failure.
import * as THREE from 'three';
import { PRIMARIES, stats } from '../config/weapons.js';
import { SLOT, W, equip, rifle } from '../game/loadout.js';
import { arms } from '../render/arms.js';
import { gunBox } from '../render/gun-models.js';
import { camera, composer, renderer } from '../render/scene.js';
import { vmCam, vmScene } from '../render/viewmodel.js';

const SIZES = [[1280, 960, '4:3'], [1280, 720, '16:9'], [1280, 548, '21:9']];
const frames = n => new Promise(r => { const f = () => (--n > 0 ? requestAnimationFrame(f) : r()); requestAnimationFrame(f); });
const ndc = (p, o) => p.clone().applyMatrix4(o.matrixWorld).project(vmCam);
const on = p => Math.abs(p.x) <= 1 && Math.abs(p.y) <= 1 && p.z < 1; // (z ≥ 1: behind the camera)
// the stock: the share of the model's vertices more than 8 cm behind the grip (gun space +z) that land on screen
function stockOnScreen(w, z0) {
  const inv = new THREE.Matrix4().copy(w.matrixWorld).invert(), v = new THREE.Vector3(), l = new THREE.Vector3(); let n = 0, seen = 0;
  (w.userData.real?.root || w).traverseVisible(o => { if (!o.isMesh || o.material.visible === false) return; const a = o.geometry.attributes.position;
    for (let i = 0; i < a.count; i += 3) { o.getVertexPosition(i, v).applyMatrix4(o.matrixWorld); if (l.copy(v).applyMatrix4(inv).z < z0) continue; n++; if (on(v.project(vmCam))) seen++; } });
  return n ? seen / n : 0;
}
// share of the screen an object covers: drawn alone, flat white, into a small target, pixels counted
const RT = new THREE.WebGLRenderTarget(160, 120), WHITE = new THREE.MeshBasicMaterial({ color: 0xffffff });
function cover(obj) {
  RT.setSize(160, Math.round(160 / vmCam.aspect)); const vis = new Map();
  vmScene.traverse(o => { if (o.isMesh || o.isSkinnedMesh) { vis.set(o, o.visible); o.visible = false; } });
  obj.traverse(o => { if (vis.has(o)) o.visible = vis.get(o); });
  const bg = vmScene.background, ov = vmScene.overrideMaterial; vmScene.background = new THREE.Color(0); vmScene.overrideMaterial = WHITE;
  renderer.setRenderTarget(RT); renderer.clear(); renderer.render(vmScene, vmCam); renderer.setRenderTarget(null);
  vmScene.background = bg; vmScene.overrideMaterial = ov; for (const [o, v] of vis) o.visible = v;
  const px = new Uint8Array(RT.width * RT.height * 4); renderer.readRenderTargetPixels(RT, 0, 0, RT.width, RT.height, px);
  let n = 0; for (let i = 0; i < px.length; i += 4) if (px[i] > 127) n++; return n / (RT.width * RT.height);
}
export async function framingReport(tick = frames) {
  const out = [], fails = [], was = [innerWidth, innerHeight];
  for (const [w, h, name] of SIZES) {
    renderer.setSize(w, h); composer.setSize(w, h); for (const c of [camera, vmCam]) { c.aspect = w / h; c.updateProjectionMatrix(); }
    for (const id of PRIMARIES) {
      const g = stats(id); SLOT[0] = { G: g, mag: g.mag, reserve: g.reserve }; equip(0); W.adsHeld = false; W.reloadT = W.switchT = W.inspectT = 0; await tick(40);
      const u = rifle.userData, b = gunBox(rifle), c = b.getCenter(new THREE.Vector3());
      const stock = stockOnScreen(rifle, u.glove[0][2] + .08), grip = ndc(new THREE.Vector3(...u.glove[0]), rifle), muzzle = ndc(new THREE.Vector3(c.x, u.muzzle.y, b.min.z), rifle);
      const gun = cover(u.real?.root || rifle), sleeve = arms.root ? cover(arms.root) : 0;
      W.adsHeld = true; await tick(60); const sight = ndc(new THREE.Vector3(0, -u.pose.ads[1], 0), rifle); W.adsHeld = false; await tick(30);
      const sightPx = Math.hypot(sight.x * w / 2, sight.y * h / 2);
      const r = { aspect: name, id, stock: +stock.toFixed(3), gun: +gun.toFixed(3), sleeve: +sleeve.toFixed(3), sightPx: +sightPx.toFixed(2) };
      r.fail = [stock > .01 && 'stock on screen', !on(grip) && 'grip off screen', !on(muzzle) && 'muzzle off screen', gun > .25 && 'gun > 25%', sleeve > .12 && 'arms > 12%', sightPx > 1 && 'sight off centre'].filter(Boolean);
      out.push(r); if (r.fail.length) fails.push(`${name} ${id}: ${r.fail.join(', ')}`);
    }
  }
  renderer.setSize(...was); composer.setSize(...was); for (const c of [camera, vmCam]) { c.aspect = was[0] / was[1]; c.updateProjectionMatrix(); }
  let ban = document.getElementById('framingFail'); if (fails.length) { ban ||= document.body.appendChild(Object.assign(document.createElement('pre'), { id: 'framingFail' })); Object.assign(ban.style, { position: 'fixed', top: 0, left: 0, right: 0, zIndex: 99999, background: '#b00', color: '#fff', margin: 0, padding: '8px', font: '12px monospace' }); ban.textContent = 'FRAMING FAIL\n' + fails.join('\n'); } else ban?.remove();
  console.log('framing', JSON.stringify(out)); return { pass: !fails.length, fails, out };
}
window.framingReport = framingReport; window.stockOnScreen = stockOnScreen; window.gunCover = cover;
