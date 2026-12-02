// The city grid, beach, sea, coral reef and treasure chests.
import * as THREE from 'three';
import { SEABED, SEA_X1, SHORE, WATER_Y, X0, X1, Z0, Z1 } from '../config.js';
import { pick, rnd } from '../core/util.js';
import { box, plane, scene, std } from '../render/scene.js';

// ground, beach, sea
plane(X1 - X0 + 10, Z1 - Z0 + 10, std(0x3a3a44), (X0 + X1) / 2, 0, 0);
plane(SHORE - X1 + 5, Z1 - Z0 + 10, std(0xf0d9a0), (X1 + SHORE) / 2 + 2.5, 0.02, 0);
plane(SEA_X1 - SHORE, Z1 - Z0 + 10, std(0xd8c690), (SHORE + SEA_X1) / 2, SEABED, 0);
const cliff = box(1, -SEABED, Z1 - Z0 + 10, std(0xd8c690)); cliff.position.set(SHORE, SEABED / 2, 0); scene.add(cliff);
const water = new THREE.Mesh(new THREE.PlaneGeometry(SEA_X1 - 130, Z1 - Z0 + 10),
  new THREE.MeshStandardMaterial({ color: 0x1fa6c9, transparent: true, opacity: .72, roughness: .1, metalness: .3, side: THREE.DoubleSide }));
water.rotation.x = -Math.PI / 2; water.position.set((130 + SEA_X1) / 2, WATER_Y, 0); scene.add(water);

// window texture shared by all buildings
const wc = document.createElement('canvas'); wc.width = wc.height = 64;
const wx = wc.getContext('2d'); wx.fillStyle = '#fff'; wx.fillRect(0, 0, 64, 64);
wx.fillStyle = '#5a7a9a'; for (const x of [8, 36]) for (const y of [10, 38]) wx.fillRect(x, y, 20, 18);
const winTex = new THREE.CanvasTexture(wc); winTex.wrapS = winTex.wrapT = THREE.RepeatWrapping; winTex.colorSpace = THREE.SRGBColorSpace;

export const colliders = [], buildings = [];
export const palette = [0xf7c8d4, 0xa8e6e2, 0xfde7b0, 0xc9b8f2, 0xffffff, 0xf4a6a6, 0xb5e8b0, 0xffd1a1];
export const neon = [0xff3fa4, 0x3ff5ff, 0xffe14a, 0x9b5cff];
export const parks = [];
function palm(x, z, s = 1) {
  const g = new THREE.Group();
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(.18 * s, .3 * s, 7 * s, 6), std(0x8a6a44)); trunk.position.y = 3.5 * s; trunk.rotation.z = .08; g.add(trunk);
  for (let i = 0; i < 6; i++) {
    const leaf = new THREE.Mesh(new THREE.ConeGeometry(.5 * s, 3.4 * s, 4), std(0x3f9f4a, { flatShading: true }));
    leaf.position.set(0, 7 * s, 0); leaf.rotation.set(1.9, i * Math.PI / 3, 0, 'YXZ'); leaf.translateY(1.5 * s); g.add(leaf);
  }
  g.traverse(m => m.castShadow = true); g.position.set(x, 0, z); scene.add(g);
}
for (let bx = X0; bx < X1; bx += 40) for (let bz = Z0; bz < Z1; bz += 40) {
  const cx = bx + 20, cz = bz + 20;
  const walk = box(28, .2, 28, std(0xc9c1b0)); walk.position.set(cx, .1, cz); walk.castShadow = false; scene.add(walk);
  if (Math.random() < .15) {
    const grass = box(26, .05, 26, std(0x6fbf6a)); grass.position.set(cx, .22, cz); scene.add(grass);
    for (let i = 0; i < 4; i++) palm(cx + rnd(-10, 10), cz + rnd(-10, 10), rnd(.8, 1.2));
    parks.push([bx + 6, bz + 6]);
    continue;
  }
  for (const ox of [-7, 7]) for (const oz of [-7, 7]) {
    if (Math.random() < .25) continue;
    const w = rnd(9, 12), d = rnd(9, 12), h = rnd(6, 42), x = cx + ox, z = cz + oz;
    const tex = winTex.clone(); tex.repeat.set(Math.round(w / 3), Math.round(h / 3)); tex.needsUpdate = true;
    const b = box(w, h, d, std(pick(palette), { map: tex, roughness: .8 })); b.position.set(x, h / 2, z); scene.add(b);
    const trim = new THREE.Mesh(new THREE.BoxGeometry(w + .2, .4, d + .2), new THREE.MeshBasicMaterial({ color: pick(neon) }));
    trim.position.set(x, h, z); scene.add(trim);
    buildings.push(b);
    colliders.push({ x0: x - w / 2, x1: x + w / 2, z0: z - d / 2, z1: z + d / 2 });
  }
}
for (let i = 0; i < 40; i++) palm(rnd(127, 147), rnd(-195, 195), rnd(.9, 1.3));

// sea floor decoration + treasure
const coralCols = [0xff6f91, 0xffa94d, 0xb197fc, 0x63e6be, 0xffd43b];
for (let i = 0; i < 160; i++) {
  const c = new THREE.Mesh(i % 2 ? new THREE.ConeGeometry(rnd(.3, .8), rnd(1, 3), 5) : new THREE.DodecahedronGeometry(rnd(.4, 1.2)), std(pick(coralCols), { flatShading: true }));
  c.position.set(rnd(SHORE + 3, SEA_X1 - 5), SEABED + .5, rnd(-195, 195)); scene.add(c);
}
export const chests = [];
for (let i = 0; i < 10; i++) {
  const c = box(1.2, .8, .8, std(0xd4a017, { emissive: 0xffb000, emissiveIntensity: .8, metalness: .6 }));
  c.position.set(rnd(SHORE + 8, SEA_X1 - 10), SEABED + .4, rnd(-180, 180)); scene.add(c); chests.push(c);
}
