// Visual-only set dressing: trims, windows, foliage, skyline, floor.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { rnd } from '../core/util.js';
import { ANISO, TEX, scan } from '../render/materials.js';
import { scene } from '../render/scene.js';
import { SURF, addBox, boxes, deco, dressList, geoBy, lampGeos, propGeos, tint } from './builder.js';
import { floorGrime, groundGrime, weather } from './weathering.js';
import { MAP, MAP_ID } from './maps.js';

// ---------- set dressing: architecture trim, container ribs, crate frames, windows, planters, trees, skyline ----------
// visual only (solid = false) except the planters, so lanes / sightlines / bot navigation stay exactly as before
const leafGeos = [], barkGeos = [];
for (const { x, z, w, d, h, surf, color, y0 } of [...dressList]) {
  const long = w >= d, L = long ? w : d, T = long ? d : w;
  const along = (s, off = 0) => long ? [x + s, z + off] : [x + off, z + s];
  if (surf === 'concrete') {
    deco(x, y0 + h, z, w + .16, .14, d + .16, 'paint', 0xa59f94);           // capping slab
    deco(x, y0, z, w + .08, .22, d + .08, 'paint', 0x4a4844);                // dark plinth / baseboard
    if (h >= 2.4 && L >= 5) {
      const step = h >= 6 ? 6 : 3;
      for (let s = -L / 2 + step / 2; s < L / 2; s += step) { const [px, pz] = along(s); deco(px, y0, pz, long ? .45 : T + .22, h, long ? T + .22 : .45, 'paint', 0x958f85); }
    }
    if (h >= 6) { // perimeter: a ribbon of windows + a horizontal band, on the inner face only
      const inward = long ? -Math.sign(z) : -Math.sign(x), face = T / 2 + .03;
      { const [bx, bz] = along(0, inward * face); deco(bx, 2.9, bz, long ? L : .1, .18, long ? .1 : L, 'paint', 0xa59f94); }
      for (let s = -L / 2 + 6; s < L / 2 - 1; s += 6) {
        const [gx, gz] = along(s, inward * (T / 2 + .01)); deco(gx, 3.6, gz, long ? 3.6 : .04, 1.6, long ? .04 : 3.6, 'glass', 0x2a3846);
        for (const yy of [3.5, 5.2]) { const [fx, fz] = along(s, inward * face); deco(fx, yy, fz, long ? 3.9 : .12, .12, long ? .12 : 3.9, 'paint', 0x3c3d3f); }
        for (const ss of [-1.9, 0, 1.9]) { const [fx, fz] = along(s + ss, inward * face); deco(fx, 3.6, fz, long ? .1 : .12, 1.6, long ? .12 : .1, 'paint', 0x3c3d3f); }
      }
    }
  } else if (surf === 'container') { // corrugated ribs, top/bottom rails, corner posts, door lock bars
    for (const side of [-1, 1]) {
      for (let s = -L / 2 + .25; s < L / 2 - .1; s += .32) { const [rx, rz] = along(s, side * (T / 2 + .03)); deco(rx, y0 + .14, rz, long ? .1 : .06, h - .28, long ? .06 : .1, 'container', color); }
      for (const yy of [y0, y0 + h - .14]) { const [rx, rz] = along(0, side * (T / 2 + .04)); deco(rx, yy, rz, long ? L + .02 : .1, .14, long ? .1 : L + .02, 'metal', 0x2e3236); }
      for (const e of [-1, 1]) { const [cx, cz] = along(e * (L / 2 - .07), side * (T / 2 - .07)); deco(cx, y0, cz, .16, h + .02, .16, 'metal', 0x2e3236); }
    }
    for (const bar of [-.7, -.25, .25, .7]) { const [lx, lz] = along(L / 2 + .04, bar); deco(lx, y0 + .2, lz, long ? .05 : .05, h - .4, long ? .05 : .05, 'metal', 0x8a8f94); }
  } else if (surf === 'wood' && h <= 2) { // crate frame: proud boards on every edge + a cross brace
    const t = .09, X = w / 2, Z = d / 2;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) deco(x + sx * (X - t / 2 + .01), y0, z + sz * (Z - t / 2 + .01), t, h, t, 'wood', 0x5a4128);
    for (const yy of [y0, y0 + h - t]) for (const sz of [-1, 1]) { deco(x, yy, z + sz * (Z + .005), w, t, t, 'wood', 0x5a4128); deco(x + sz * (X + .005), yy, z, t, t, d, 'wood', 0x5a4128); }
  }
}
// clutter along wall bases: pallets, rubble, cones, tyres (visual only, low, hugging walls so lanes stay clear)
const clutterGeos = [];
for (const { x, z, w, d, h, surf, y0 } of dressList) {
  if (surf !== 'concrete' || y0 > 0 || h < 1) continue;
  const long = w >= d, L = long ? w : d, T = long ? d : w, sides = h >= 6 ? [long ? -Math.sign(z) : -Math.sign(x)] : [-1, 1];
  for (let k = 0; k < Math.floor(L / 5); k++) {
    const sd = sides[k % sides.length], s0 = rnd(-L / 2 + .8, L / 2 - .8), off = sd * (T / 2 + rnd(.35, .6)), [px, pz] = long ? [x + s0, z + off] : [x + off, z + s0], kind = Math.random();
    if (kind < .3) { deco(px, 0, pz, long ? 1.2 : 1, .14, long ? 1 : 1.2, 'wood', 0x8a7052); if (Math.random() < .4) deco(px, .14, pz, long ? 1.2 : 1, .14, long ? 1 : 1.2, 'wood', 0x7d6449); }
    else if (kind < .6) for (let r = 0; r < 4; r++) { const sz = rnd(.12, .32); deco(px + rnd(-.4, .4), 0, pz + rnd(-.3, .3), sz, sz * rnd(.5, .9), sz * rnd(.7, 1.3), 'concrete', 0x8a857c); }
    else if (kind < .8) { clutterGeos.push(tint(new THREE.CylinderGeometry(.03, .17, .5, 12).translate(px, .27, pz), 0xe0561f), tint(new THREE.BoxGeometry(.38, .04, .38).translate(px, .02, pz), 0x2a2a2a), tint(new THREE.CylinderGeometry(.115, .145, .07, 12).translate(px, .33, pz), 0xeeeeee)); }
    else for (let t = 0; t < (Math.random() < .5 ? 1 : 2); t++) clutterGeos.push(tint(new THREE.TorusGeometry(.3, .11, 8, 18).rotateX(Math.PI / 2).translate(px, .11 + t * .22, pz), 0x1c1c1c));
  }
}
// palms: canvas-drawn fronds (alpha-tested), bent planes around a curved trunk
const leafTex = (() => {
  const c = document.createElement('canvas'); c.width = 128; c.height = 512; const g = c.getContext('2d');
  for (let y = 10; y < 500; y += 9) {
    const l = 58 * Math.sin(Math.PI * y / 512) + 4;
    for (const sd of [-1, 1]) { g.fillStyle = `hsl(${95 + rnd(-10, 10)},${42 + rnd(-6, 6)}%,${30 + rnd(-5, 7)}%)`; g.beginPath(); g.moveTo(64, y); g.quadraticCurveTo(64 + sd * l * .6, y + 4, 64 + sd * l, y + 26); g.lineTo(64 + sd * l * .86, y + 30); g.quadraticCurveTo(64 + sd * l * .45, y + 14, 64, y + 10); g.fill(); }
  }
  g.strokeStyle = '#4d5f2c'; g.lineWidth = 5; g.beginPath(); g.moveTo(64, 0); g.lineTo(64, 512); g.stroke();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = ANISO; return t;
})();
function palm(x, z, hgt) {
  const dir = rnd(0, 6.28), segs = 7; let px = x, pz = z;
  for (let i = 0; i < segs; i++) {
    const r = .24 - i * .018, sh = hgt / segs, bend = (i / segs) ** 2 * .9;
    const nx = x + Math.cos(dir) * bend, nz = z + Math.sin(dir) * bend;
    barkGeos.push(tint(new THREE.CylinderGeometry(r - .015, r, sh + .03, 9).translate((px + nx) / 2, sh * (i + .5), (pz + nz) / 2), i % 2 ? 0x8a7560 : 0x7a6652));
    px = nx; pz = nz;
  }
  for (let k = 0; k < 11; k++) {
    const len = rnd(2.6, 3.4), g = new THREE.PlaneGeometry(1.1, len, 1, 10), p = g.attributes.position, droop = rnd(1.2, 1.9);
    for (let i = 0; i < p.count; i++) { const t = (p.getY(i) + len / 2) / len; p.setXYZ(i, p.getX(i) * (1 - t * .3), .6 * t - droop * t * t, -t * len); }
    g.rotateX(rnd(-.15, .25)).rotateY(k / 11 * Math.PI * 2 + rnd(-.2, .2)).translate(px, hgt, pz);
    leafGeos.push(tint(g, new THREE.Color().setHSL(rnd(.22, .27), .3, rnd(.75, .95)).getHex()));
  }
}
// planters against the outer walls (solid, but only in dead corners away from lanes and spawns)
for (const [x, z] of MAP.planters) for (const s of [1, -1]) {
  addBox(x * s, z * s, 1.8, 1, .7, 'paint', 0x8f8a80); deco(x * s, .7, z * s, 1.6, .04, .8, 'paint', 0x3b2e22);
  palm(x * s, z * s, rnd(4.2, 5.4));
}
// skyline: warehouses and tall palms outside the walls, so the horizon reads as a place instead of empty sky
for (const s of [1, -1]) {
  for (const [x, z, w, d, h] of [[-58, -20, 14, 22, 15], [-60, 14, 12, 18, 11], [-20, -50, 26, 14, 13], [18, -54, 20, 16, 18], [52, -48, 16, 14, 9]]) {
    const X = x * s, Z = z * s; deco(X, 0, Z, w, h, d, 'concrete', 0x9a948a); deco(X, h, Z, w + .3, .4, d + .3, 'paint', 0x6f6a62);
    for (let yy = 1.3; yy < h - 1.6; yy += 3.2) for (const f of [-1, 1]) {
      for (let t = -w / 2 + 1.4; t < w / 2 - 1; t += 2.4) { deco(X + t, yy, Z + f * (d / 2 + .02), 1.2, 1.5, .04, 'glass', 0x26323c); deco(X + t, yy - .12, Z + f * (d / 2 + .06), 1.4, .12, .12, 'paint', 0x7a746a); }
      for (let t = -d / 2 + 1.4; t < d / 2 - 1; t += 2.4) { deco(X + f * (w / 2 + .02), yy, Z + t, .04, 1.5, 1.2, 'glass', 0x26323c); deco(X + f * (w / 2 + .06), yy - .12, Z + t, .12, .12, 1.4, 'paint', 0x7a746a); }
    }
    deco(X - w * .2, h + .4, Z, 2.2, 1.2, 1.6, 'metal', 0x8d9196); deco(X + w * .25, h + .4, Z + d * .2, 1.6, .9, 1.6, 'metal', 0x8d9196); deco(X + w * .1, h + .4, Z - d * .25, 2.4, 2.4, 2.4, 'concrete', 0x8f897f); // AC units, stair housing
  }
  for (const [x, z] of [[-45, -34], [-30, -36], [-6, -35], [12, -36], [34, -35], [46, -26], [47, 4], [45, 22]]) palm(x * s, z * s, rnd(8, 11.5));
}
{ const lm = new THREE.MeshStandardMaterial({ map: leafTex, alphaTest: .5, side: THREE.DoubleSide, roughness: .75, vertexColors: true });
  const leaves = new THREE.Mesh(mergeGeometries(leafGeos), lm); leaves.castShadow = leaves.receiveShadow = true;
  leaves.customDepthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: leafTex, alphaTest: .5 }); // leafy shadows, not rectangles
  const bark = new THREE.Mesh(mergeGeometries(barkGeos), new THREE.MeshStandardMaterial({ vertexColors: true, normalMap: TEX.wood.normalMap, roughness: .95 })); bark.castShadow = bark.receiveShadow = true;
  scene.add(leaves, bark); }
for (const [surf, list] of Object.entries(geoBy)) {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, ...TEX[surf], roughness: SURF[surf].rough ?? 1, metalness: SURF[surf].metal });
  if (surf !== 'glass') weather(mat, { concrete: 1, paint: .8, wood: .7, metal: .7, container: .6 }[surf]);
  const m = new THREE.Mesh(mergeGeometries(list), mat);
  m.castShadow = m.receiveShadow = true; scene.add(m);
}
{ const p = new THREE.Mesh(mergeGeometries(propGeos), weather(new THREE.MeshStandardMaterial({ vertexColors: true, ...TEX.metal, roughness: 1, metalness: .55 }), .6));
  const cl = new THREE.Mesh(mergeGeometries(clutterGeos), weather(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .7 }), .5)); cl.castShadow = cl.receiveShadow = true; scene.add(cl);
  p.castShadow = p.receiveShadow = true; scene.add(p);
  scene.add(new THREE.Mesh(mergeGeometries(lampGeos), new THREE.MeshStandardMaterial({ color: 0xfff1d6, emissive: 0xffe2b0, emissiveIntensity: 6 }))); }
// aerial perspective: the skyline 40-80 m out sits in haze instead of looking pasted on
scene.fog.near = 40; scene.fog.far = 300;
// floating dust in the light
export const dust = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(Float32Array.from({ length: 900 }, (_, i) => i % 3 === 0 ? rnd(-40, 40) : i % 3 === 1 ? rnd(.2, 7) : rnd(-30, 30)), 3)),
  new THREE.PointsMaterial({ color: 0xfff2dc, size: .03, transparent: true, opacity: .3, depthWrite: false }));
scene.add(dust);
{ // floor: concrete slabs + painted lane lines
  const fm = scan('worn_concrete_floor'); for (const t of Object.values(fm)) t.repeat.set(82 / 4, 62 / 4); // 4 m per repeat
  const slab = (() => { // clean poured slabs (4 m), gentle tone variation + speckle; the scan keeps only its bumps and wear
    const c = document.createElement('canvas'); c.width = c.height = 1024; const g = c.getContext('2d'), n = MAP.floor.n, px = 1024 / n;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { g.fillStyle = `hsl(${MAP.floor.hue},${MAP.floor.sat + rnd(-2, 2)}%,${MAP.floor.l + rnd(-4, 4)}%)`; g.fillRect(i * px, j * px, px, px); }
    for (let k = 0; k < 9000; k++) { g.fillStyle = `rgba(${Math.random() < .5 ? '0,0,0' : '255,255,255'},${rnd(.02, .06)})`; g.fillRect(rnd(0, 1024), rnd(0, 1024), rnd(1, 3), rnd(1, 3)); }
    for (let k = 0; k < 14; k++) { const x = rnd(0, 1024), y = rnd(0, 1024), r = rnd(30, 120), gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, 'rgba(60,50,40,.07)'); gr.addColorStop(1, 'rgba(60,50,40,0)'); g.fillStyle = gr; g.fillRect(x - r, y - r, 2 * r, 2 * r); }
    g.fillStyle = 'rgba(40,36,32,.55)'; for (let i = 0; i <= n; i++) { const sw = n > 8 ? 2 : 3; g.fillRect(i * px - 1, 0, sw, 1024); g.fillRect(0, i * px - 1, 1024, sw); }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = ANISO; t.repeat.set(82 / 16, 62 / 16); return t; })();
  const f = new THREE.Mesh(new THREE.PlaneGeometry(82, 62), groundGrime(new THREE.MeshStandardMaterial({ map: slab, normalMap: fm.normalMap, roughnessMap: fm.roughnessMap, roughness: .78 }), floorGrime(boxes))); // sealed floor + baked grime, stains, cracks, puddles
  f.rotation.x = -Math.PI / 2; f.receiveShadow = true; scene.add(f);
  const lineGeos = [], paint = (x, z, w, d, color) => lineGeos.push(tint(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2).translate(x, .006, z), color)); // merged into one mesh below
  if (MAP_ID === 'foundry') for (const z of [-20, 20]) paint(0, z, 56, .15, 0xd4ad2a);
  for (const s of [1, -1]) for (const [x, z, w, d, c] of MAP.paint || []) paint(x * s, z * s, w, d, c);
  for (const s of [1, -1]) { // spawn bays + walkway edges
    for (let z = -27; z <= 27; z += 4.5) paint(-35 * s, z, 5, .1, 0xe8e4dc);
    paint(-32.6 * s, 0, .12, 56, 0xe8e4dc); if (MAP_ID === 'foundry') paint(0, -6.5 * s, 18, .12, 0xe8e4dc);
  }
  { const l = new THREE.Mesh(mergeGeometries(lineGeos), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .5, polygonOffset: true, polygonOffsetFactor: -2 })); l.receiveShadow = true; scene.add(l); } // all lane lines: one draw
  if (MAP_ID === 'foundry') { const c = document.createElement('canvas'); c.width = 256; c.height = 32; const g = c.getContext('2d'); g.fillStyle = '#d9a820'; g.fillRect(0, 0, 256, 32); g.fillStyle = '#1d1d1d';
    for (let i = -32; i < 256; i += 32) { g.beginPath(); g.moveTo(i, 32); g.lineTo(i + 16, 32); g.lineTo(i + 32, 0); g.lineTo(i + 16, 0); g.fill(); }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; t.repeat.x = 6;
    for (const [x, z, w, d] of [[0, -2.55, 5.4, .5], [0, 2.55, 5.4, .5], [-2.55, 0, .5, 4.6], [2.55, 0, .5, 4.6]]) { // hazard border round the mid block
      const m = new THREE.Mesh(new THREE.PlaneGeometry(Math.max(w, d), Math.min(w, d)), new THREE.MeshStandardMaterial({ map: t, roughness: .55, polygonOffset: true, polygonOffsetFactor: -2 }));
      m.rotation.x = -Math.PI / 2; if (d > w) m.rotation.z = Math.PI / 2; m.position.set(x, .007, z); m.receiveShadow = true; scene.add(m); } }
}
