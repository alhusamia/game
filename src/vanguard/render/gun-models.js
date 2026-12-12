// Real gun models (Sketchfab, CC BY — authors credited on the deploy screen), loaded once and fitted onto each weapon's rig:
// turned barrel-forward, scaled to real length, placed by its own measured muzzle and bore, moving parts (magazine, bolt / slide) mapped.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { A } from './scene.js';

// rot: Euler (x, y, z) that turns the model barrel-forward (-z) and top-up (+y); len: real overall length (m);
// hide: parts that aren't the gun (display props, scopes we replace); mag / ch: the node or bone that is the magazine / bolt-charging handle;
// grip / fore: where the firing hand holds the pistol grip and the support hand the handguard, [y, z] gun-local (m), measured off the model's side profile; pitch: tilt that levels the iron sights (rad); top: how far the sight line sits below the model's highest point (m) — the model is placed so that line is the rig's sight line
export const GUNS = {
  ar: { file: 'ar', rot: [0, 0, 0], len: .9, hide: ['acog', 'gps', 'belt', 'bullets'], mag: 'magazine', ch: 'bolt_carrier', top: .006, pitch: .05, grip: [-.12, -.05], fore: [-.005, -.42] },
  br: { file: 'br', skins: true, rot: [0, Math.PI / 2, 0], barrel: 'Barrel_Low', len: .99, hide: ['BulletCapsule_Low', 'BulletTip_Low', 'BulletCapsule_Low001', 'BulletTip_Low001'], mag: 'Magazine_Low', ch: 'Charge_Low', top: .012, grip: [-.14, .14], fore: [-.025, -.27], nudge: [.015, -.02, -.01], sight: 'Sight2Stuck_Low' }, // nudge: per-gun hip offset on top of the shared grip spot (its big stock)
  smg: { file: 'smg', rot: [0, Math.PI, 0], len: .7, hide: ['part_pile', 'Plane'], top: .01, grip: [-.1, .25], fore: [-.07, -.01] },
  smg2: { file: 'smg2', rot: [0, Math.PI, 0], len: .63, hide: ['frontGrip_low', 'tape_low', 'cable_low', 'light_low'], mag: 'mag_low', ch: 'handle_low', top: .016, grip: [-.075, .1], fore: [-.04, -.14], adsZ: -.27 }, // Kriss Vector style; its foregrip and weapon light hidden (the game's attachments go on instead)
  lmg: { file: 'lmg', rot: [0, Math.PI, 0], len: 1.04, hide: [], top: .03, optic: true, grip: [-.1, -.03], fore: [-.085, -.4], magZ: [-.29, -.19] }, // magZ: its ammo pouch's span (one mesh with the gun: the pistol grip is deeper) // optic: a low-power magnified sight on the model, its eyepiece opaque — aiming looks through it (low-power scope view)
  dmr: { file: 'dmr', rot: [0, Math.PI / 2, 0], len: 1.08, hide: ['Scope_3', 'LenseF_5', 'LenseR_6', 'Bipod_4'], mag: 'Mag_1', ch: 'Reciever_2', top: .012, keepScope: true, rail: .052, grip: [-.1, -.07], fore: [.035, -.42], nudge: [0, 0, .03] }, // HK G28; its own scope and bipod hidden: the game's scope stays, the rifle sits under it (nudge: the hip pose pulled 3 cm closer, which keeps its long stock off screen at 4:3)
  sr: { file: 'sr', rot: [0, Math.PI, 0], len: 1.3, hide: ['night', 'body_silent1_ingame', 'case_ingame', 'case_ingame001', 'case_ingame002', 'case_ingame003', 'case_ingame004', 'case_ingame005', 'bullet_ingame', 'bullet_ingame001', 'bullet_ingame002', 'bullet_ingame003', 'bullet_ingame004', 'bullet_ingame005'], mag: 'body_magazine2_ingame', ch: 'body_stick1_ingame', top: .03, grip: [-.08, .05], fore: [-.03, -.33], nudge: [.012, 0, 0] }, // its suppressor and night-vision clip-on hidden (the game adds its own suppressor)
  sg: { file: 'sg', rot: [0, Math.PI / 2, 0], len: 1.0, hide: [], top: .004, grip: [-.065, .14], fore: [-.03, -.37], pump: [[-.509, -.331], [-.412, -.137]] }, // pump: its forend and the two action bars
  pistol: { file: 'pistol', rot: [0, -Math.PI / 2, 0], len: .216, hide: [], ch: 'joint_slide_02', top: .003 },
};
const loaded = {};
export const gunsReady = Promise.all(Object.entries(GUNS).map(([id, c]) => new GLTFLoader().loadAsync(A[`models/guns/${c.file}/scene.glb`]).then(g => { loaded[id] = g.scene; }).catch(() => {})));
export const hasReal = id => !!loaded[id];
// skins (per class): a real model's furniture (the tan / olive pixels of its texture, found by hue) recoloured, its shading and wear kept; metal untouched.
// One colour, or several laid out as a camouflage pattern. Worn by one copy of the gun (its own material), so bots keep the factory finish.
export const SKINS = { fde: { name: 'Factory FDE', sw: 0xb9a27c }, black: { name: 'Blackout', c: [0x2e2f31] }, green: { name: 'Ranger green', c: [0x4d5541] }, grey: { name: 'Wolf grey', c: [0x5d6064] },
  arctic: { name: 'Arctic', c: [0xa9aba6] }, woodland: { name: 'Woodland', c: [0x56603e, 0x7a6c46, 0x2f2d25, 0x8c8a64] },
  crimson: { name: 'Crimson', c: [0x7a1f1c], lv: 5 }, gold: { name: 'Gold', c: [0xb8860b], lv: 8 } }; // lv: earned at that weapon level (its kills)
export const hasSkins = id => !!(GUNS[id]?.skins && loaded[id]);
const factory = {}, skinMats = new Map();
function factoryMat(id) { if (!(id in factory)) { let m = null; loaded[id]?.traverse(o => { if (!m && o.isMesh && o.material.map) m = o.material; }); factory[id] = m; } return factory[id]; }
function skinMat(id, skin) { // built once per gun + skin (a 1024² pass, ~0.2 s)
  const key = id + skin; if (skinMats.has(key)) return skinMats.get(key);
  const mat = factoryMat(id), f = mat.map, cols = SKINS[skin].c;
  const W = f.image.width, H = f.image.height, cv = Object.assign(document.createElement('canvas'), { width: W, height: H }), cx = cv.getContext('2d'); cx.drawImage(f.image, 0, 0);
  const d = cx.getImageData(0, 0, W, H), p = d.data, rgb = cols.map(c => [(c >> 16 & 255) / 255, (c >> 8 & 255) / 255, (c & 255) / 255]), M = new Float32Array(W * H), L = new Float32Array(W * H);
  const ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  let sum = 0, n = 0;
  for (let i = 0; i < W * H; i++) { const r = p[i * 4] / 255, g = p[i * 4 + 1] / 255, b = p[i * 4 + 2] / 255, mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, c = mx - mn;
    const sat = c / (1 - Math.abs(2 * l - 1) + 1e-6); let h = 0; if (c > 1e-6) h = mx === r ? ((g - b) / c + 6) % 6 : mx === g ? (b - r) / c + 2 : (r - g) / c + 4; h *= 60;
    const m = ss(.03, .1, sat) * ss(8, 18, h) * (1 - ss(80, 95, h)) * ss(.06, .14, l); M[i] = m; L[i] = l; if (m > .5) { sum += l; n++; } }
  const ref = n ? sum / n : .5, G = 24, R = Float32Array.from({ length: (G + 1) ** 2 * 2 }, (_, k) => { const v = Math.sin(k * 127.1 + 311.7) * 43758.5453; return v - Math.floor(v); }); // (a fixed pattern: same camo every load)
  const noise = (x, y, o) => { const gx = x * G, gy = y * G, ix = Math.floor(gx), iy = Math.floor(gy), fx = gx - ix, fy = gy - iy, at = (a, b) => R[o + (b % (G + 1)) * (G + 1) + (a % (G + 1))], sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
    return (at(ix, iy) * (1 - sx) + at(ix + 1, iy) * sx) * (1 - sy) + (at(ix, iy + 1) * (1 - sx) + at(ix + 1, iy + 1) * sx) * sy; };
  for (let y = 0, i = 0; y < H; y++) for (let x = 0; x < W; x++, i++) { const m = M[i]; if (m < .01) continue;
    // k: the factory's light lower / darker upper evened out (one finish), its wear kept
    let t = rgb[0]; if (rgb.length > 1) { const v = noise(x / W, y / H, 0) * .7 + noise(x / W * 2.3, y / H * 2.3, (G + 1) ** 2) * .3; t = rgb[v < .38 ? 0 : v < .52 ? 1 : v < .64 ? 2 : 3]; }
    const k = Math.min(1.4, 1 + (L[i] / ref - 1) * .45); for (let j = 0; j < 3; j++) p[i * 4 + j] = (p[i * 4 + j] / 255 * (1 - m) + Math.min(1, t[j] * k) * m) * 255; }
  cx.putImageData(d, 0, 0); const t = new THREE.CanvasTexture(cv); for (const k of ['flipY', 'colorSpace', 'wrapS', 'wrapT', 'anisotropy', 'channel']) t[k] = f[k];
  const sm = mat.clone(); sm.map = t; skinMats.set(key, sm); return sm;
}
export function wearSkin(obj, id, skin) { // a built gun (viewmodel, menu, gunsmith) in this class's skin; the factory one if none / not skinnable
  const base = factoryMat(id); if (!base) return obj; const mat = hasSkins(id) && SKINS[skin]?.c ? skinMat(id, skin) : base;
  obj.traverse(o => { if (o.isMesh && (o.material === base || o.material.userData.skinOf === id)) o.material = mat; }); mat.userData.skinOf = id; return obj;
}
export const realOptic = id => !!(GUNS[id]?.optic && loaded[id]);
const _b = new THREE.Box3(), _s = new THREE.Vector3();
function barrelFix(b, root) { // the barrel mesh's long axis (principal component of its vertices) → turn that onto -z
  root.updateMatrixWorld(true); const inv = root.matrixWorld.clone().invert(), pts = [], v = new THREE.Vector3(), m = new THREE.Vector3();
  b.traverse(o => { if (!o.isMesh) return; const p = o.geometry.attributes.position; for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld).applyMatrix4(inv); pts.push(v.clone()); m.add(v); } });
  m.divideScalar(pts.length); let d = new THREE.Vector3(0, 0, -1);
  for (let it = 0; it < 30; it++) { const n = new THREE.Vector3(); for (const p of pts) { const q = p.clone().sub(m); n.addScaledVector(q, q.dot(d)); } d = n.normalize(); } // power iteration
  if (d.z > 0) d.negate(); return new THREE.Quaternion().setFromUnitVectors(d, new THREE.Vector3(0, 0, -1));
}
const shown = (o, top) => { for (let p = o; p && p !== top; p = p.parent) if (!p.visible) return false; return true; }; // hidden parents hide their meshes too
// a fitted copy: barrel along -z, muzzle end at the rig's muzzle (gun-local z), sight line on the rig's sight line, real length; returns { root, mag, ch } (mag / ch: the moving parts, if any)
export function realGun(id, muzzle, sightY) {
  const c = GUNS[id], src = loaded[id]; if (!src) return null;
  const model = SkeletonUtils.clone(src), root = new THREE.Group(), roll = new THREE.Group(), turn = new THREE.Group(); turn.add(model); roll.add(turn); root.add(roll); turn.rotation.set(...c.rot);
  model.traverse(o => { if (c.hide.some(h => o.name === h || o.name.startsWith(h + '_'))) o.visible = false; if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false; } });
  roll.rotation.x = c.pitch ?? 0; // pitch: rear and front sights level (negative lifts the rear)
  if (c.barrel) roll.quaternion.copy(barrelFix(model.getObjectByName(c.barrel), root)); // a gun aimed off-axis in its file: line its barrel up with -z
  root.updateMatrixWorld(true); _b.makeEmpty(); model.traverse(o => { if (o.isMesh && shown(o, model)) _b.expandByObject(o, true); }); _b.getSize(_s);
  const k = c.len / _s.z; turn.scale.setScalar(k); root.updateMatrixWorld(true); _b.makeEmpty(); model.traverse(o => { if (o.isMesh && shown(o, model)) _b.expandByObject(o, true); });
  roll.position.set(-(_b.min.x + _b.max.x) / 2 + muzzle.x, sightY - (_b.max.y - c.top), muzzle.z - _b.min.z); // muzzle end on the rig's muzzle, centred on the bore
  if (c.barrel) { root.updateMatrixWorld(true); const bb = new THREE.Box3().setFromObject(model.getObjectByName(c.barrel)); roll.position.x += muzzle.x - (bb.min.x + bb.max.x) / 2; } // centred on its barrel, not its (lopsided) outline
  const find = n => n && model.getObjectByName(n);
  return { root, mag: find(c.mag), ch: find(c.ch), size: _s.clone().multiplyScalar(k) };
}

// a code-built gun wearing the real model: its own meshes go, except attachments (suppressor, optics, grips; the DMR's scope), hands and flash;
// the magazine / bolt groups stay as invisible stand-ins the reload animations move, and syncReal() moves the real parts with them
const GRIP_AT = [.27, -.165, -.45], HIP_ROT = [.03, .14, -.06]; // camera space, hip carry: the firing hand in the lower right corner, close, so the gun shows from the grip forward and the stock is off-screen
const SPRINT_AT = [.12, -.23, -.52]; // sprint: the grip carried in, lower and further out (both hands stay in view)
const _inv = new THREE.Matrix4(), _v = new THREE.Vector3();
export function gunBox(w) { // the gun's box in its own space (muzzle toward −z, the stock's rear is the +z face), from its vertices (some models' stored bounds are far too big); the real model if it wears one
  const b = new THREE.Box3(); w.updateMatrixWorld(true); _inv.copy(w.matrixWorld).invert();
  (w.userData.real?.root || w).traverseVisible(o => { if (!o.isMesh || o.material.visible === false) return; const a = o.geometry.attributes.position;
    for (let i = 0; i < a.count; i += 2) b.expandByPoint(o.getVertexPosition(i, _v).applyMatrix4(o.matrixWorld).applyMatrix4(_inv)); }); // (skinned models: where the vertex is drawn)
  return b;
}
function stockX(w) { // camera-space x of the butt's top rear (on the gun's centreline) at the hip pose
  const b = gunBox(w), p = new THREE.Vector3(0, b.max.y, b.max.z).applyEuler(new THREE.Euler(...w.userData.hipRot)); return p.x + w.userData.pose.hip[0];
}
// attachments on a real model: the game builds them for its own (code-built) gun, so each is moved onto the real one —
// muzzle parts onto the real barrel's end, grips under the real handguard, optics seated on its top (a riser mount if the top is low; lifted, and
// the aim point with them, if it is high); long / short barrels get visible parts (a real model's barrel can't be resized: extension + brake /
// compact compensator); extended / fast magazines lengthen / double up the real magazine (or, on a one-mesh gun, a baseplate extension / pull tab)
const MOUNT = new THREE.MeshStandardMaterial({ color: 0x1e1f21, metalness: .6, roughness: .45 }), POLYM = new THREE.MeshStandardMaterial({ color: 0x18191a, roughness: .75 }),
  TAB = new THREE.MeshStandardMaterial({ color: 0xb3261e, roughness: .6 }), _rv = new THREE.Vector3();
function fitAtts(w, real, id) {
  const u = w.userData, att = u.attIds || {}, c = GUNS[id]; w.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(w.matrixWorld).invert(), each = (o, f) => o.traverseVisible(m => { if (!m.isMesh || m.material.visible === false) return;
    const p = m.geometry.attributes.position; for (let i = 0; i < p.count; i += 2) f(m.getVertexPosition(i, _rv).applyMatrix4(m.matrixWorld).applyMatrix4(inv)); });
  const R = []; each(real, v => R.push(v.x, v.y, v.z)); const pts = f => { for (let i = 0; i < R.length; i += 3) f(R[i], R[i + 1], R[i + 2]); };
  const box = list => { const b = new THREE.Box3(); for (const o of list) each(o, v => b.expandByPoint(v)); return b; }, slot = s => w.children.filter(o => o.userData.slot === s);
  const move = (list, d) => { for (const o of list) o.position.add(d); }, add = (geo, mat, x, y, z, s, parent = w) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; Object.assign(m.userData, { att: 'att', slot: s }); parent.add(m); return m; };
  const by = u.muzzle.y;
  // the bore's end: the front-most points near the bore line
  let fz = 1; pts((x, y, z) => { if (Math.abs(x) < .02 && Math.abs(y - by) < .03 && z < fz) fz = z; });
  let fx = 0, fy = 0, n = 0; pts((x, y, z) => { if (Math.abs(x) < .02 && Math.abs(y - by) < .03 && z < fz + .006) { fx += x; fy += y; n++; } }); if (n) { fx /= n; fy /= n; } else fy = by;
  const ROT = Math.PI / 2, C = (r1, r2, l) => new THREE.CylinderGeometry(r1, r2, l, 20).rotateX(ROT);
  if (att.barrel === 'long') { add(C(.0085, .0085, .07), MOUNT, fx, fy, fz - .035, 'muzzle'); add(C(.0135, .0135, .045), MOUNT, fx, fy, fz - .0925, 'muzzle'); for (const k of [0, 1, 2]) for (const sx of [-1, 1]) add(new THREE.BoxGeometry(.004, .011, .007), POLYM, fx + sx * .013, fy, fz - .078 - k * .012, 'muzzle'); }
  if (att.barrel === 'short') add(C(.0145, .0125, .032), MOUNT, fx, fy, fz - .016, 'muzzle');
  const mz = slot('muzzle'); if (mz.length) { const b = box(mz); if (att.barrel === 'supp' || att.barrel === 'comp') move(mz, new THREE.Vector3(fx - (b.min.x + b.max.x) / 2, fy - (b.min.y + b.max.y) / 2, fz + .004 - b.max.z)); u.muzzle.set(fx, fy, box(mz).min.z); } else u.muzzle.set(fx, fy, fz); // (the flash leaves the real barrel)
  // grips: under the real handguard, just ahead of the support hand — moved forward off the magazine / any deep part (an MP5's hand sits on its magwell)
  const gr = slot('under'); if (gr.length && c?.fore) { let tz = c.fore[1] - .03; const deep = z0 => { let d = false; pts((x, y, z) => { if (!d && Math.abs(x) < .03 && y < by - .12 && z > z0 - .03 && z < z0 + .05) d = true; }); return d; };
    while (deep(tz) && tz > fz + .06) tz -= .01;
    let bot = 1; pts((x, y, z) => { if (Math.abs(x) < .03 && Math.abs(z - tz) < .015 && y < by && y > by - .12 && y < bot) bot = y; });
    if (bot < 1) { const b = box(gr); move(gr, new THREE.Vector3(-(b.min.x + b.max.x) / 2, bot + .004 - b.max.y, tz - (b.min.z + b.max.z) / 2)); add(new THREE.BoxGeometry(.026, .02, b.max.z - b.min.z + .012), MOUNT, 0, bot, tz, 'under'); } } // + its rail clamp
  // optics: kept on the sight line (lowering one would put the front sight post in the dot). Sunk into a tall top: lifted, the aim point with it;
  // above a low top: a riser mount (rail clamp, a slim post, a top plate) fills the gap, as real co-witness risers do
  const op = slot('optic'); if (op.length) { const b = box(op); let top = -1; pts((x, y, z) => { if (z > b.min.z && z < b.max.z && Math.abs(x) < .02 && y < b.min.y + .03 && y > top) top = y; });
    const gap = b.min.y - top, d = b.max.z - b.min.z, cz = (b.min.z + b.max.z) / 2;
    if (top > -.5 && gap < -.004) { move(op, new THREE.Vector3(0, -gap, 0)); u.pose = { ...u.pose, ads: [u.pose.ads[0], u.pose.ads[1] + gap, u.pose.ads[2]] }; }
    else if (top > -.5 && gap > .004) { const clamp = Math.min(.008, gap * .4); add(new THREE.BoxGeometry(.03, clamp, d * .8), MOUNT, 0, top + clamp / 2, cz, 'optic');
      if (gap > .012) { add(new THREE.BoxGeometry(.014, gap - clamp, d * .4), MOUNT, 0, top + (gap + clamp) / 2, cz, 'optic'); add(new THREE.BoxGeometry(.024, .004, d * .7), MOUNT, 0, b.min.y - .002, cz, 'optic'); }
      else add(new THREE.BoxGeometry(.024, gap - clamp + .002, d * .7), MOUNT, 0, top + (gap + clamp) / 2, cz, 'optic'); } }
  // magazines: a real magazine part is lengthened (extended) or doubled up with a clamp (fast: a second magazine taped alongside);
  // a gun whose magazine is part of one mesh gets a baseplate extension / red pull tab under its magazine's bottom face
  const part = real.userData.magPart, named = part && !part.isBone && !!box([part]).max.y;
  if (named && (att.mag === 'ext' || att.mag === 'fast')) { const mb = box([part]);
    if (att.mag === 'ext') { const m = new THREE.Matrix4().multiplyMatrices(inv, part.matrixWorld), e = [0, 1, 2].map(i => new THREE.Vector3().setFromMatrixColumn(m, i)), i = e.reduce((a, v, k) => Math.abs(v.y) / v.length() > Math.abs(e[a].y) / e[a].length() ? k : a, 0);
      part.scale.setComponent(i, part.scale.getComponent(i) * 1.35); w.updateMatrixWorld(true); const nb = box([part]);
      const a = part.parent.worldToLocal(w.localToWorld(new THREE.Vector3(0, nb.max.y, nb.max.z))), t = part.parent.worldToLocal(w.localToWorld(new THREE.Vector3(0, mb.max.y, mb.max.z))); part.position.add(t.sub(a)); }
    else { const k = part.clone(), h = mb.max.y - mb.min.y, dx = mb.max.x - mb.min.x + .004, dy = -.35 * h, cy = mb.min.y + .3 * h; // (the spare hangs a third lower: clear of the receiver)
      // the clamp hugs the magazine where it sits, square to it: thickness from the bottom face, place and tilt from the two ends (a tilted or curved
      // magazine's box runs far along the gun, and a low-poly one has no vertices mid-way to measure)
      const lo = new THREE.Box3(), hi = new THREE.Box3(); each(part, v => { if (v.y < mb.min.y + .02) lo.expandByPoint(v); if (v.y > mb.max.y - .02) hi.expandByPoint(v); });
      const zl = (lo.min.z + lo.max.z) / 2, zh = (hi.min.z + hi.max.z) / 2, cz = zl + (zh - zl) * .3, cd = lo.max.z - lo.min.z + .006, tilt = Math.atan2(zh - zl, h);
      part.parent.add(k);
      k.position.add(part.parent.worldToLocal(w.localToWorld(new THREE.Vector3(dx, dy, 0))).sub(part.parent.worldToLocal(w.localToWorld(new THREE.Vector3())))); w.updateMatrixWorld(true); part.attach(k);
      const cl = add(new THREE.BoxGeometry(2 * dx + .006, .02, cd), POLYM, (mb.min.x + mb.max.x + dx) / 2, cy, cz, 'mag'); cl.rotation.x = tilt; cl.updateMatrixWorld(); part.attach(cl); } }
  else if (att.mag === 'ext' || att.mag === 'fast') { const sb = new THREE.Box3().setFromObject(u.mag); sb.applyMatrix4(inv);
    const [z0, z1] = c.magZ ?? [sb.min.z - .06, sb.max.z + .06], near = (x, z) => Math.abs(x) < .06 && z > z0 && z < z1; let bot = 1; pts((x, y, z) => { if (near(x, z) && y < by - .05 && y < bot) bot = y; });
    if (bot < 1) { const F = []; pts((x, y, z) => { if (near(x, z) && y < bot + .02) F.push(x, y, z); }); const f = new THREE.Box3(); let my = 0, mz = 0, n = F.length / 3;
      for (let j = 0; j < F.length; j += 3) { f.expandByPoint(_rv.set(F[j], F[j + 1], F[j + 2])); my += F[j + 1] / n; mz += F[j + 2] / n; }
      let szz = 0, szy = 0; for (let j = 0; j < F.length; j += 3) { szz += (F[j + 2] - mz) ** 2; szy += (F[j + 2] - mz) * (F[j + 1] - my); } // the bottom face's slope (a curved magazine's is tilted)
      const th = -Math.atan(szz ? szy / szz : 0), g = new THREE.Group(); g.position.set((f.min.x + f.max.x) / 2, bot + .004, mz); g.rotation.x = th; w.add(g); const fw = Math.max(.02, f.max.x - f.min.x), fd = Math.max(.03, (f.max.z - f.min.z) * Math.cos(th));
      if (att.mag === 'ext') { add(new THREE.BoxGeometry(fw * .96, .05, fd * .94), POLYM, 0, -.025, 0, 'mag', g); add(new THREE.BoxGeometry(fw * 1.1, .009, fd * 1.04), MOUNT, 0, -.054, 0, 'mag', g); }
      else { add(new THREE.BoxGeometry(fw * 1.04, .008, fd * .98), TAB, 0, -.004, 0, 'mag', g); const t = add(new THREE.TorusGeometry(.016, .004, 6, 16, Math.PI), TAB, 0, -.008, 0, 'mag', g); t.rotation.set(Math.PI, Math.PI / 2, 0); }
      if (real.userData.magPart && u.mag) { w.updateMatrixWorld(true); real.userData.magPart.attach(g); } } }
}
// pump: a one-mesh model's sliding forend (and the action bars it drives) cut out as a part of its own, so the pump action moves it like a
// magazine: the mesh's separate pieces (islands of connected triangles) whose gun-space z span matches one of c.pump's [front, back] (±5 mm)
function cutPump(w, root, spans) {
  w.updateMatrixWorld(true); const inv = new THREE.Matrix4().copy(w.matrixWorld).invert(), v = new THREE.Vector3(); let mesh; root.traverse(o => { if (o.isMesh) mesh ??= o; });
  const g = mesh.geometry.clone(), p = g.attributes.position, ix = g.index.array, n = p.count, par = Int32Array.from({ length: n }, (_, i) => i);
  const find = i => { while (par[i] !== i) i = par[i] = par[par[i]]; return i; }, join = (a, b) => { par[find(a)] = find(b); };
  const at = new Map(); for (let i = 0; i < n; i++) { const k = `${p.getX(i).toFixed(4)},${p.getY(i).toFixed(4)},${p.getZ(i).toFixed(4)}`; at.has(k) ? join(i, at.get(k)) : at.set(k, i); } // (a seam's vertices are split: one spot, one piece)
  for (let t = 0; t < ix.length; t += 3) { join(ix[t], ix[t + 1]); join(ix[t], ix[t + 2]); }
  const span = new Map(); for (let i = 0; i < n; i++) { const z = v.fromBufferAttribute(p, i).applyMatrix4(mesh.matrixWorld).applyMatrix4(inv).z, r = find(i), s = span.get(r) ?? [9, -9]; span.set(r, [Math.min(s[0], z), Math.max(s[1], z)]); }
  const take = new Set([...span].filter(([, [a, b]]) => spans.some(([f, t]) => Math.abs(a - f) < .005 && Math.abs(b - t) < .005)).map(([r]) => r));
  const keep = [], cut = []; for (let t = 0; t < ix.length; t += 3) (take.has(find(ix[t])) ? cut : keep).push(ix[t], ix[t + 1], ix[t + 2]);
  const pg = g.clone(); g.setIndex(keep); pg.setIndex(cut); mesh.geometry = g; // (a copy: the loaded model's geometry is shared by every gun built from it)
  const pump = new THREE.Mesh(pg, mesh.material); pump.position.copy(mesh.position); pump.quaternion.copy(mesh.quaternion); pump.scale.copy(mesh.scale);
  pump.castShadow = pump.receiveShadow = true; pump.frustumCulled = false; mesh.parent.add(pump); return pump;
}
const ghost = o => o.traverse(m => { if (m.isMesh) { m.material = m.material.clone(); m.material.visible = false; } });
export function wearReal(w, id) {
  const u = w.userData, c = GUNS[id]; if (!c || !loaded[id]) return false; // no real model for this gun (yet): keep the code-built one
  const r = realGun(id, new THREE.Vector3(0, u.muzzle.y, u.bareZ ?? u.muzzle.z), c.rail ?? u.sightY); if (!r) return false;
  for (const o of [...w.children]) { const a = o.userData.att;
    if (o === u.mag || o === u.ch) ghost(o); else if (!(a === 'att' || (a === 'scope' && c.keepScope) || o.userData.hand || o.userData.keep)) o.removeFromParent(); }
  r.root.userData.real = true; w.add(r.root); w.updateMatrixWorld(true); u.real = r; r.root.userData.magPart = r.mag; fitAtts(w, r.root, id);
  for (const [k, at] of [[0, c.grip], [1, c.fore]]) if (at) { u.glove[k] = [u.glove[k][0], ...at]; const h = w.children.find(o => o.userData.hand && (k ? o === u.lhand : o !== u.lhand)); h?.position.set(...u.glove[k]); } // the hands go where this model's grip and handguard are
  if (c.grip && id !== 'pistol') { u.pose = { ...u.pose, hip: GRIP_AT.map((g, i) => g + (c.nudge?.[i] || 0) - u.glove[0][i]), sprint: SPRINT_AT.map((g, i) => g - u.glove[0][i]) }; u.hipRot = HIP_ROT; u.stockX = stockX(w); } // stockX: where the butt sits across the view (render/loop.js keeps it put at any screen shape) // every long gun carried the same way: its pistol grip at one spot low on the right
  if (c.sight && !w.children.some(o => o.userData.slot === 'optic')) { const b = new THREE.Box3().setFromObject(r.root.getObjectByName(c.sight)).applyMatrix4(_inv.copy(w.matrixWorld).invert());
    u.pose = { ...u.pose, ads: [u.pose.ads[0] - (b.min.x + b.max.x) / 2, u.pose.ads[1], u.pose.ads[2]] }; } // sight: its front sight post, when it isn't over the bore (the SCAR's sit 2 cm right): aiming on iron sights centres the post, not the barrel (an optic sits over the bore, clear of the post)
  if (c.adsZ) u.pose = { ...u.pose, ads: [u.pose.ads[0], u.pose.ads[1], c.adsZ] }; // aiming: how far ahead of the eye the gun sits (a short gun's stock must end up behind the eye, at the shoulder)
  if (c.pump) r.mag = cutPump(w, r.root, c.pump); // the code-built gun's pump (u.mag) is what the pump action moves; the real forend follows it
  for (const k of ['mag', 'ch']) if (r[k] && u[k]) r[k + 'Rest'] = { proxy: u[k].position.clone(), part: r[k].position.clone() };
  return true;
}
const _m = new THREE.Matrix4(), _p = new THREE.Vector3(), _q = new THREE.Vector3();
export function syncReal(w) { // the real magazine / bolt follow their stand-ins (bones are shrunk away when the stand-in is hidden)
  const u = w.userData, r = u.real; if (!r) return;
  for (const k of ['mag', 'ch']) { const part = r[k], proxy = u[k], rest = r[k + 'Rest']; if (!part || !proxy || !rest) continue;
    w.updateWorldMatrix(true, false); part.parent.updateWorldMatrix(true, false); _m.copy(part.parent.matrixWorld).invert().multiply(w.matrixWorld);
    _p.copy(rest.proxy).applyMatrix4(_m); _q.copy(proxy.position).applyMatrix4(_m); part.position.copy(rest.part).add(_q.sub(_p));
    if (part.isBone) part.scale.setScalar(proxy.visible ? 1 : 1e-4); else part.visible = proxy.visible; }
}
