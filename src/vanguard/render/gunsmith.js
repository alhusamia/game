// The loadout editor's gunsmith: the class's gun, built exactly as the game builds it (makeWeapon + the real model, with every chosen
// attachment fitted), turning slowly on the right of the screen; hovering an option fits it live. Also renders one picture per gun for the
// weapon cards (thumbs), drawn on the main canvas at the start of a menu frame and copied out before that frame's own render.
import * as THREE from 'three';
import { validAtt } from '../config/weapons.js';
import { makeWeapon } from './weapon-models.js';
import { gunsReady, wearReal, wearSkin } from './gun-models.js';
import { assetsReady, envTex, renderer } from './scene.js';

const BG = 0x0d0f10, CARD = 0x16191b; // = the menu's --m-bg / --m-bg-2
export const smithScene = new THREE.Scene();
const cam = new THREE.PerspectiveCamera(22, 1, .05, 50), thumbCam = new THREE.PerspectiveCamera(22, 2.5, .05, 50), holder = new THREE.Group();
cam.position.set(3.7, .5, 0); cam.lookAt(0, -.02, 0); thumbCam.position.set(1.18, .12, 0); thumbCam.lookAt(0, 0, 0); // the gun's right (ejection-port) side, muzzle to the right
{
  const key = new THREE.DirectionalLight(0xfff2e2, 3.4); key.position.set(3, 3, -1.5);
  const rim = new THREE.DirectionalLight(0xbcd0ff, 2.6); rim.position.set(-2.5, 1.5, 2.5);
  const under = new THREE.DirectionalLight(0xffffff, .6); under.position.set(1, -2, 0);
  smithScene.add(key, rim, under, new THREE.HemisphereLight(0xd8dde2, 0x202020, .5), holder);
}
assetsReady.then(() => { smithScene.environment = envTex; smithScene.environmentIntensity = .7; });

// a gun as the game builds it, centred, 1 m long (every gun fills the same frame), hands left off
export function gunModel(id, att = {}, skin = '') {
  const w = makeWeapon(id, validAtt(id, att)); wearReal(w, id); wearSkin(w, id, skin); w.traverse(o => { if (o.userData.hand) o.visible = false; });
  const b = new THREE.Box3(); w.updateMatrixWorld(true); w.traverseVisible(o => { if (o.isMesh && o.material.visible !== false) b.expandByObject(o, true); }); const g = new THREE.Group(); // (attachments included: a suppressor stays in frame)
  w.position.copy(b.getCenter(new THREE.Vector3())).negate(); g.add(w); g.scale.setScalar(1 / (b.max.z - b.min.z)); return g;
}
const built = {};
let cur = null, curKey = '', shownAt = 0, low = -.15;
export function showGun(id, att = {}, skin = '') { // (rebuilt only when the gun, its attachments or skin change)
  const k = id + JSON.stringify(Object.entries(att).sort()) + skin; if (k === curKey) return; curKey = k;
  if (cur) holder.remove(cur); cur = built[k] ||= gunModel(id, att, skin); cur.visible = true; holder.add(cur); // one build per combo shown: a new one on every click piled up on the GPU
  shownAt = performance.now() / 1000; low = new THREE.Box3().setFromObject(cur).min.y; // (the stand sits under the gun's lowest point)
}
// frame the gun (1 m long, at the origin) in the screen right of `left` px: no wider than `fill` of that room, never nearer than dMin; up: camera height per metre
// back; y: the point looked at; lift: + raises the gun (fraction of the screen height)
function fitCam(c, left, fill, dMin, up, y, lift) {
  const w = innerWidth, h = innerHeight, room = Math.max(200, w - left), d = Math.max(dMin, h / (2 * Math.tan(THREE.MathUtils.degToRad(c.fov / 2)) * fill * room));
  c.position.set(d, d * up, 0); c.lookAt(0, y, 0); c.aspect = w / h; c.setViewOffset(w, h, -(left + room / 2 - w / 2), h * lift, w, h); c.updateProjectionMatrix();
}
export function renderSmith() { // the drawer covers the left; the gun turns in the space on the right
  stand.visible = false; holder.position.y = 0; holder.scale.setScalar(1);
  const t = performance.now() / 1000, drawer = document.querySelector('#loadout .panel'); holder.rotation.set(0, Math.sin(t * .45) * .38, Math.sin(t * .3) * .03);
  fitCam(cam, drawer ? drawer.getBoundingClientRect().right : 0, .8, 3.7, .135, -.02, -.04); // (a fixed shot overflowed narrow screens: at 4:3 the gun ran under the drawer)
  smithScene.background = new THREE.Color(BG); renderer.render(smithScene, cam);
}

// the weapon pick's stand (deploy screen, render/showcase.js): a dark turntable with a lit red rim and a pool of light under it. A newly
// picked gun spins in and settles onto it, then sways slowly to show both ends; drawn over the map's art, in the space right of the pick panel
const stand = new THREE.Group(), standCam = new THREE.PerspectiveCamera(24, 1, .05, 50), RIM = new THREE.MeshBasicMaterial({ color: 0xe5482e, toneMapped: false }); // (= --m-red)
{
  const top = new THREE.Mesh(new THREE.CylinderGeometry(.34, .355, .03, 72), new THREE.MeshStandardMaterial({ color: 0x1a1c1e, metalness: 0, roughness: .8, envMapIntensity: .15 }));
  const ring = new THREE.Mesh(new THREE.TorusGeometry(.343, .004, 8, 96), RIM); ring.rotation.x = Math.PI / 2; ring.position.y = .016;
  const cv = Object.assign(document.createElement('canvas'), { width: 128, height: 128 }), g = cv.getContext('2d'), grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, 'rgba(255,240,225,.55)'); grad.addColorStop(.45, 'rgba(229,72,46,.16)'); grad.addColorStop(1, 'rgba(229,72,46,0)'); g.fillStyle = grad; g.fillRect(0, 0, 128, 128);
  const pool = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 1.5), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(cv), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
  pool.rotation.x = -Math.PI / 2; pool.position.y = -.02; stand.add(pool, top, ring); stand.visible = false; smithScene.add(stand);
}
const ease = x => 1 - (1 - x) ** 3;
export function renderStand(left = 0) { // left: px the pick panel covers; the gun is centred in the rest, a little above the middle
  const t = performance.now() / 1000, k = ease(Math.min(1, (t - shownAt) / 1.3));
  holder.rotation.set(0, .6 * Math.sin((t - shownAt) * .4) - Math.PI * 2 * (1 - k), .025 * Math.sin(t * .7)); // one full spin as it lands, then a slow sway round its side (a full turn kept showing it end-on)
  holder.scale.setScalar(.7 + .3 * k); holder.position.y = .06 * (1 - k) ** 2 + .012 * Math.sin(t * 1.4); // grows as it settles onto the stand (small while it turns end-on: in frame), then hovers a breath above it
  stand.visible = true; stand.position.y = low - .07; RIM.color.setRGB(.9 + 1.6 * (1 - k), .28 + .6 * (1 - k), .18 + .5 * (1 - k)); // the rim flares as it lands
  fitCam(standCam, left, .72, 2.5, .19, low * .5, .1);
  smithScene.background = null; renderer.render(smithScene, standCam);
}

// weapon-card pictures: id → JPEG data URL; silhouettes: id → white-on-clear PNG cropped to the gun (kill feed icons)
export const thumbs = {}, silhouettes = {};
function silhouette(ctx, W, H) { // pixels unlike the card's background corner turn white, the rest clear
  const img = ctx.getImageData(0, 0, W, H), d = img.data, bg = [d[0], d[1], d[2]]; let x0 = W, y0 = H, x1 = 0, y1 = 0;
  for (let i = 0; i < d.length; i += 4) { const a = Math.min(255, Math.max(0, (Math.abs(d[i] - bg[0]) + Math.abs(d[i + 1] - bg[1]) + Math.abs(d[i + 2] - bg[2]) - 6) * 25));
    d[i] = d[i + 1] = d[i + 2] = 255; d[i + 3] = a; if (a > 128) { const p = i / 4, x = p % W, y = p / W | 0; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; } }
  if (x1 < x0) return null; const c = Object.assign(document.createElement('canvas'), { width: x1 - x0 + 1, height: y1 - y0 + 1 }); c.getContext('2d').putImageData(img, -x0, -y0); return c.toDataURL();
}
let want = null, done; export const thumbsReady = new Promise(r => { done = r; });
export function requestThumbs(ids) { gunsReady.then(() => { want = ids; }); }
export function thumbFrame() { // called at the start of a menu frame: draw each gun into a corner of the canvas, copy it out; the frame's render then paints over it
  if (!want) return; const ids = want; want = null;
  const W = 320, H = 128, px = renderer.getPixelRatio(), cv = Object.assign(document.createElement('canvas'), { width: W, height: H }), ctx = cv.getContext('2d'), src = renderer.domElement;
  const keep = cur; if (keep) keep.visible = false; stand.visible = false; holder.position.y = 0; holder.scale.setScalar(1); holder.rotation.set(0, 0, 0); smithScene.background = new THREE.Color(CARD);
  renderer.setViewport(0, 0, W, H); renderer.setScissor(0, 0, W, H); renderer.setScissorTest(true);
  for (const id of ids) { if (thumbs[id]) continue; const g = gunModel(id); holder.add(g); renderer.render(smithScene, thumbCam); holder.remove(g);
    ctx.drawImage(src, 0, src.height - H * px, W * px, H * px, 0, 0, W, H); thumbs[id] = cv.toDataURL('image/jpeg', .85); silhouettes[id] = silhouette(ctx, W, H); }
  renderer.setScissorTest(false); renderer.setViewport(0, 0, innerWidth, innerHeight); if (keep) keep.visible = true; done();
}
