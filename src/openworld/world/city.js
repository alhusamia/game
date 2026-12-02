// The city grid, beach, sea, coral reef and treasure chests.
import * as THREE from 'three';
import { SEABED, SEA_X1, SHORE, WATER_Y, X0, X1, Z0, Z1 } from '../config.js';
import { pick, rnd } from '../core/util.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { addStatic, box, canvasTex, flushStatic, plane, scene, std } from '../render/scene.js';

const B = (w, h, d) => new THREE.BoxGeometry(w, h, d), Cyl = (t, b, h, s = 10) => new THREE.CylinderGeometry(t, b, h, s);
const speckle = (g, W, H, n, lo, hi, a = .5) => { for (let i = 0; i < n; i++) { const v = lo + Math.random() * (hi - lo) | 0; g.fillStyle = `rgba(${v},${v},${v},${a})`; g.fillRect(Math.random() * W, Math.random() * H, 2, 2); } };
const dummy = new THREE.Object3D();
const placed = (geo, x, y, z, rx = 0, ry = 0, rz = 0, order = 'XYZ') => { dummy.position.set(x, y, z); dummy.rotation.set(rx, ry, rz, order); dummy.updateMatrix(); return geo.applyMatrix4(dummy.matrix); };

// ---- ground: asphalt with lane markings and crosswalks (one 40 m tile centred on an intersection) ----
const roadTex = canvasTex(1024, 1024, (g, W) => {
  const s = W / 40, mid = W / 2, half = 6 * s;
  g.fillStyle = '#2b2d31'; g.fillRect(0, 0, W, W); speckle(g, W, W, 40000, 25, 80, .55);
  for (let i = 0; i < 10; i++) { g.fillStyle = 'rgba(15,15,18,.3)'; g.beginPath(); g.ellipse(Math.random() * W, Math.random() * W, rnd(20, 60), rnd(8, 25), rnd(0, 3), 0, 7); g.fill(); }
  for (const r of [0, 1]) {
    g.save(); g.translate(mid, mid); g.rotate(r * Math.PI / 2); g.translate(-mid, -mid);
    for (const [a, b] of [[0, mid - half - 3.6 * s], [mid + half + 3.6 * s, W]]) {
      g.fillStyle = 'rgba(240,196,40,.85)'; g.fillRect(a, mid - .28 * s, b - a, .12 * s); g.fillRect(a, mid + .16 * s, b - a, .12 * s);
      g.fillStyle = 'rgba(235,235,235,.75)'; g.fillRect(a, mid - 5.4 * s, b - a, .14 * s); g.fillRect(a, mid + 5.26 * s, b - a, .14 * s);
    }
    g.fillStyle = 'rgba(240,240,240,.8)';
    for (const x0 of [mid - half - 3.2 * s, mid + half + .6 * s]) for (let y = mid - half + .5 * s; y < mid + half - .5 * s; y += s) g.fillRect(x0, y, 2.6 * s, .5 * s);
    g.restore();
  }
});
roadTex.repeat.set((X1 - X0 + 10) / 40, (Z1 - Z0 + 10) / 40); roadTex.offset.set(.375, .375); // tile centres land on intersections
plane(X1 - X0 + 10, Z1 - Z0 + 10, std(0xffffff, { map: roadTex, roughness: .9 }), (X0 + X1) / 2, 0, 0);
const sandTex = canvasTex(256, 256, (g, W) => { g.fillStyle = '#e9d3a0'; g.fillRect(0, 0, W, W); speckle(g, W, W, 9000, 170, 255, .35); });
sandTex.repeat.set(12, 60);
plane(SHORE - X1 + 5, Z1 - Z0 + 10, std(0xffffff, { map: sandTex, roughness: 1 }), (X1 + SHORE) / 2 + 2.5, 0.02, 0);
const bedTex = sandTex.clone(); bedTex.repeat.set(30, 80);
plane(SEA_X1 - SHORE, Z1 - Z0 + 10, std(0xc9b98a, { map: bedTex }), (SHORE + SEA_X1) / 2, SEABED, 0);
const cliff = box(1, -SEABED, Z1 - Z0 + 10, std(0xd8c690)); cliff.position.set(SHORE, SEABED / 2, 0); scene.add(cliff);

// ---- sea: tileable procedural wave normals, scrolled every frame, reflecting the sky ----
const waterN = canvasTex(256, 256, (g, W) => {
  const waves = Array.from({ length: 12 }, () => [Math.round(rnd(-5, 5)) || 1, Math.round(rnd(-5, 5)), rnd(0, 6.3), rnd(.4, 1)]);
  const h = (x, y) => waves.reduce((s, [a, b, p, amp]) => s + amp * Math.sin(2 * Math.PI * (a * x + b * y) / W + p), 0);
  const img = g.createImageData(W, W);
  for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) {
    const dx = (h(x + 1, y) - h(x - 1, y)) * 2, dy = (h(x, y + 1) - h(x, y - 1)) * 2, l = Math.hypot(dx, dy, 1), i = (y * W + x) * 4;
    img.data[i] = (-dx / l * .5 + .5) * 255; img.data[i + 1] = (-dy / l * .5 + .5) * 255; img.data[i + 2] = (1 / l * .5 + .5) * 255; img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
}, false);
waterN.repeat.set(14, 18);
const water = new THREE.Mesh(new THREE.PlaneGeometry(SEA_X1 - 130, Z1 - Z0 + 10),
  new THREE.MeshStandardMaterial({ color: 0x0b6a87, transparent: true, opacity: .84, roughness: .05, metalness: .15, normalMap: waterN, normalScale: new THREE.Vector2(.3, .3), side: THREE.DoubleSide }));
water.rotation.x = -Math.PI / 2; water.position.set((130 + SEA_X1) / 2, WATER_Y, 0); scene.add(water);
const foam = new THREE.Mesh(new THREE.PlaneGeometry(2.5, Z1 - Z0 + 10), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: .5, depthWrite: false }));
foam.rotation.x = -Math.PI / 2; foam.position.set(SHORE + 1.2, WATER_Y + .02, 0); scene.add(foam);

// ---- building facades: colour, lit-window and glass-gloss maps share one 4x4-window layout ----
function facade(kind) {
  const W = 512, S = 128, lit = Array.from({ length: 16 }, () => Math.random() < .42 ? pick(['#ffcf87', '#ffe0ad', '#d6e8ff', '#ffb466']) : null);
  const win = (x, y) => kind === 'tower' ? [x + 3, y + 3, S - 6, S - 26] : [x + 28, y + 24, 72, 74];
  const cells = fn => { for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) fn(i * S, j * S, j * 4 + i); };
  const map = canvasTex(W, W, g => {
    g.fillStyle = '#f4f2ee'; g.fillRect(0, 0, W, W); speckle(g, W, W, 14000, 180, 255, .3);
    cells((x, y) => {
      const [wx, wy, ww, wh] = win(x, y), gr = g.createLinearGradient(x, y, x + S, y + S);
      gr.addColorStop(0, kind === 'tower' ? '#4d6f8c' : '#4a6176'); gr.addColorStop(.5, kind === 'tower' ? '#243a4f' : '#1e2a36'); gr.addColorStop(1, '#33475a');
      if (kind === 'tower') {
        g.fillStyle = '#6d7782'; g.fillRect(x, y + S - 24, S, 24); g.fillStyle = gr; g.fillRect(wx, wy, ww, wh);
        g.fillStyle = '#a9b2bb'; g.fillRect(x, y, 3, S); g.fillRect(x + S / 2 - 1, y, 2, S - 24);
      } else {
        g.fillStyle = 'rgba(0,0,0,.08)'; g.fillRect(x, y + S - 8, S, 8);
        g.fillStyle = '#7d848c'; g.fillRect(wx - 4, wy - 4, ww + 8, wh + 8);
        g.fillStyle = gr; g.fillRect(wx, wy, ww, wh);
        g.fillStyle = '#7d848c'; g.fillRect(wx + ww / 2 - 2, wy, 4, wh); g.fillRect(wx, wy + 26, ww, 3);
        g.fillStyle = '#d4cfc6'; g.fillRect(wx - 8, wy + wh + 4, ww + 16, 6);
        g.fillStyle = 'rgba(0,0,0,.07)'; g.fillRect(wx - 4, wy + wh + 10, ww + 8, 18); // rain streaks under the sill
      }
      g.fillStyle = 'rgba(255,255,255,.1)'; g.beginPath(); g.moveTo(wx, wy + wh * .7); g.lineTo(wx + ww * .5, wy); g.lineTo(wx + ww * .7, wy); g.lineTo(wx, wy + wh); g.fill();
    });
  });
  const emissiveMap = canvasTex(W, W, g => {
    g.fillStyle = '#000'; g.fillRect(0, 0, W, W);
    cells((x, y, n) => { if (!lit[n]) return; const [wx, wy, ww, wh] = win(x, y); g.fillStyle = lit[n]; g.fillRect(wx, wy, ww, wh); if (Math.random() < .4) { g.fillStyle = '#000'; g.fillRect(wx, wy, ww * rnd(.2, .5), wh); } });
  });
  const roughnessMap = canvasTex(W, W, g => { g.fillStyle = 'rgb(0,235,0)'; g.fillRect(0, 0, W, W); cells((x, y) => { g.fillStyle = 'rgb(0,28,0)'; g.fillRect(...win(x, y)); }); }, false);
  return { map, emissiveMap, roughnessMap };
}
const FAC = { res: facade('res'), tower: facade('tower') }, winMats = [], matCache = {};
const facadeMat = (kind, color) => matCache[kind + color] ||= (winMats.push(std(color, { ...FAC[kind], emissive: 0xffffff, emissiveIntensity: 0, roughness: 1, metalness: kind === 'tower' ? .35 : 0 })), winMats.at(-1));
function facadeBox(w, h, d) { // UVs in metres / 12 so every building shares one material; random offsets vary which windows glow
  const g = B(w, h, d), uv = g.attributes.uv, ou = Math.floor(rnd(0, 4)) / 4, ov = Math.floor(rnd(0, 4)) / 4, dims = [[d, h], [d, h], 0, 0, [w, h], [w, h]];
  for (let f = 0; f < 6; f++) for (let i = 0; i < 4; i++) { const j = f * 4 + i; if (dims[f]) uv.setXY(j, uv.getX(j) * dims[f][0] / 12 + ou, uv.getY(j) * dims[f][1] / 12 + ov); else uv.setXY(j, .003, .003); }
  return g;
}

export const colliders = [], buildings = [], doors = [];
export const palette = [0xf7d2d8, 0xbfe3df, 0xf6e6bf, 0xd6ccef, 0xf2efe8, 0xe8b9a8, 0xc8e2bf, 0xf5d0ae];
const towerCols = [0xbcd4e6, 0xa8c8c8, 0xd0d8e0, 0x9fb7d0];
export const neon = [0xff3fa4, 0x3ff5ff, 0xffe14a, 0x9b5cff];
const neonMats = neon.map(c => new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(2.2) }));
export const parks = [];
const M = {
  concrete: std(0xd9d4ca, { roughness: .9 }), roof: std(0x6e6a66, { roughness: 1 }), metal: std(0x9aa0a6, { roughness: .45, metalness: .7 }),
  dark: std(0x2a2d31, { roughness: .6, metalness: .5 }), wood: std(0x7a5a3a, { roughness: .9 }), trunk: std(0x8a6a44, { roughness: 1 }),
  leaf: std(0x3f8f45, { roughness: .8, flatShading: true }), tree: std(0x4f8a3a, { roughness: .9, flatShading: true }), grass: std(0x6fae5a, { roughness: 1 }),
  shop: std(0x18232d, { roughness: .05, metalness: .5, emissive: 0xffc890, emissiveIntensity: 0 }), lamp: std(0x222222, { emissive: 0xffd9a0, emissiveIntensity: 0 }),
  red: std(0xc0392b, { roughness: .5 }), bin: std(0x2f4a3a, { roughness: .6, metalness: .3 }), beacon: new THREE.MeshBasicMaterial({ color: new THREE.Color(0xff2020).multiplyScalar(3) }),
};
const awnings = [0xb83a3a, 0x2e6fb8, 0x2f8a55, 0xd08a20, 0x33414f, 0x8a3a8a].map(c => std(c, { roughness: .8, side: THREE.DoubleSide }));
const paver = canvasTex(256, 256, (g, W) => { g.fillStyle = '#c9c3b6'; g.fillRect(0, 0, W, W); speckle(g, W, W, 5000, 150, 230, .4); g.strokeStyle = 'rgba(80,75,70,.45)'; g.lineWidth = 3; for (let i = 0; i <= 4; i++) { g.beginPath(); g.moveTo(i * 64, 0); g.lineTo(i * 64, W); g.moveTo(0, i * 64); g.lineTo(W, i * 64); g.stroke(); } });
paver.repeat.set(7, 7); M.walk = std(0xffffff, { map: paver, roughness: .95 });

const SIGNS = { mart: ['24/7 MART', '#1fbf6a', '#fff'], lounge: ['NEON LOUNGE', '#1a0b2e', '#ff4fd8'], home: ['APARTMENTS', '#2b3a4a', '#ffd88a'] };
const signMats = Object.fromEntries(Object.entries(SIGNS).map(([k, [text, bg, fg]]) => {
  const t = canvasTex(512, 128, (g, W, H) => { g.fillStyle = bg; g.fillRect(0, 0, W, H); g.strokeStyle = fg; g.lineWidth = 6; g.strokeRect(8, 8, W - 16, H - 16); g.fillStyle = fg; g.font = 'bold 64px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, W / 2, H / 2 + 4); });
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return [k, std(0xffffff, { map: t, emissiveMap: t, emissive: 0xffffff, emissiveIntensity: .6 })];
}));
export const doorGlass = std(0x302010, { roughness: .1, metalness: .3, emissive: 0xffc080, emissiveIntensity: .8 });

function palm(x, z, s = 1) {
  addStatic(placed(Cyl(.16 * s, .3 * s, 7 * s, 7), 0, 3.5 * s, 0, 0, 0, .08), M.trunk, x, 0, z);
  for (let i = 0; i < 8; i++) {
    const leaf = new THREE.ConeGeometry(.45 * s, 3.6 * s, 4); leaf.scale(1, 1, .25); leaf.translate(0, 1.6 * s, 0);
    addStatic(placed(leaf, 0, 7 * s, 0, 1.75 + rnd(-.2, .25), i * Math.PI / 4 + rnd(-.2, .2), 0, 'YXZ'), M.leaf, x, 0, z);
  }
}
function tree(x, z) {
  addStatic(Cyl(.12, .16, 2.6, 6), M.trunk, x, 1.5, z);
  addStatic(new THREE.IcosahedronGeometry(rnd(1, 1.25), 1), M.tree, x, 3.5, z);
  colliders.push({ x0: x - .35, x1: x + .35, z0: z - .35, z1: z + .35 });
  addStatic(B(1.2, .4, 1.2), M.concrete, x, .4, z);
}
const doorTypes = ['mart', 'lounge', 'home']; let doorN = 0;
for (let bx = X0; bx < X1; bx += 40) for (let bz = Z0; bz < Z1; bz += 40) {
  const cx = bx + 20, cz = bz + 20;
  addStatic(B(28, .2, 28), M.walk, cx, .1, cz);
  for (const t of [-7, 7]) { tree(cx + t, cz - 13.1); tree(cx + 13.1, cz + t); }
  addStatic(Cyl(.18, .2, .7, 10), M.red, cx - 12.8, .55, cz + 6); addStatic(Cyl(.32, .28, 1, 10), M.bin, cx + 6, .7, cz + 13);
  if (Math.random() < .15) {
    addStatic(B(26, .05, 26), M.grass, cx, .22, cz);
    for (let i = 0; i < 5; i++) palm(cx + rnd(-10, 10), cz + rnd(-10, 10), rnd(.8, 1.2));
    parks.push([bx + 6, bz + 6]);
    continue;
  }
  let wantDoor = Math.random() < .55;
  for (const ox of [-7, 7]) for (const oz of [-7, 7]) {
    if (Math.random() < .2) continue;
    const w = 3 * pick([2, 3, 3]), d = 3 * pick([2, 3, 3]), x = cx + ox, z = cz + oz, sx = Math.sign(ox);
    const floors = Math.random() < .25 ? Math.floor(rnd(9, 15)) : Math.floor(rnd(2, 8)), h = floors * 3;
    const kind = h > 26 && Math.random() < .65 ? 'tower' : 'res';
    addStatic(facadeBox(w, h, d), facadeMat(kind, pick(kind === 'tower' ? towerCols : palette)), x, h / 2, z);
    // rooftop
    addStatic(B(w + .3, .5, d + .3), M.concrete, x, h - .05, z); addStatic(B(w - .4, .2, d - .4), M.roof, x, h + .2, z);
    if (Math.random() < .3) addStatic(B(w + .36, .12, d + .36), pick(neonMats), x, h - .45, z);
    for (let i = 0, n = Math.floor(rnd(1, 4)); i < n; i++) addStatic(B(1.4, .9, 1.1), M.metal, x + rnd(-w / 2 + 1.5, w / 2 - 1.5), h + .75, z + rnd(-d / 2 + 1.5, d / 2 - 1.5));
    if (kind === 'res' && Math.random() < .35) { const tx = x - sx * (w / 2 - 2); addStatic(Cyl(1.1, 1.1, 1.8, 14), M.wood, tx, h + 2.6, z); addStatic(new THREE.ConeGeometry(1.2, .7, 14), M.wood, tx, h + 3.85, z); for (const [a, b] of [[-.7, -.7], [.7, -.7], [-.7, .7], [.7, .7]]) addStatic(B(.12, 1.5, .12), M.dark, tx + a, h + 1, z + b); }
    if (h > 30) { addStatic(Cyl(.06, .08, 6, 6), M.metal, x, h + 3.2, z); addStatic(new THREE.SphereGeometry(.18, 8, 6), M.beacon, x, h + 6.3, z); }
    // street level: shop glass, cornice and awning on the side facing the road
    const fx = x + sx * (w / 2 + .06);
    addStatic(B(.14, 3, d - 1.2), M.shop, fx, 1.7, z); addStatic(B(.4, .4, d), M.concrete, x + sx * (w / 2 + .2), 3.4, z);
    addStatic(placed(B(1.6, .06, d - 1.6), 0, 0, 0, 0, 0, -sx * .32), pick(awnings), x + sx * (w / 2 + .8), 3.05, z);
    if (wantDoor) { // enterable building: lit door, sign, door marker
      wantDoor = false;
      const type = doorTypes[doorN++ % 3];
      addStatic(B(.22, 2.9, 2.3), M.dark, x + sx * (w / 2 + .1), 1.65, z); addStatic(B(.26, 2.6, 1.8), doorGlass, x + sx * (w / 2 + .1), 1.5, z);
      addStatic(B(.16, 1, 4.2), signMats[type], x + sx * (w / 2 + .5), 4.25, z);
      doors.push({ type, pos: new THREE.Vector3(x + sx * (w / 2 + 1.2), 0, z), out: sx });
    }
    colliders.push({ x0: x - w / 2, x1: x + w / 2, z0: z - d / 2, z1: z + d / 2 });
  }
}
for (let i = 0; i < 40; i++) palm(rnd(127, 147), rnd(-195, 195), rnd(.9, 1.3));
// street lamps on every intersection corner, with soft light pools at night
const pools = [];
for (let gx = X0; gx <= X1; gx += 40) for (let gz = Z0; gz <= Z1; gz += 40) {
  const lx = gx + 7.2, lz = gz + 7.2; if (lx > X1 || lz > Z1) continue;
  addStatic(Cyl(.08, .12, 6.6, 8), M.dark, lx, 3.3, lz); addStatic(B(2.4, .1, .12), M.dark, lx - 1.2, 6.45, lz);
  addStatic(B(.8, .16, .4), M.dark, lx - 2.4, 6.4, lz); addStatic(B(.6, .05, .3), M.lamp, lx - 2.4, 6.3, lz);
  pools.push(placed(new THREE.PlaneGeometry(13, 13), lx - 2.4, .05, lz, -Math.PI / 2));
}
// sea floor decoration
const coralMats = [0xff6f91, 0xffa94d, 0xb197fc, 0x63e6be, 0xffd43b].map(c => std(c, { flatShading: true }));
for (let i = 0; i < 160; i++) addStatic(i % 2 ? new THREE.ConeGeometry(rnd(.3, .8), rnd(1, 3), 5) : new THREE.DodecahedronGeometry(rnd(.4, 1.2)), pick(coralMats), rnd(SHORE + 3, SEA_X1 - 5), SEABED + .5, rnd(-195, 195));
buildings.push(...flushStatic()); // the batched city is also what bullets hit
const poolTex = canvasTex(128, 128, (g, W) => { const r = g.createRadialGradient(W / 2, W / 2, 0, W / 2, W / 2, W / 2); r.addColorStop(0, 'rgba(255,210,150,1)'); r.addColorStop(1, 'rgba(255,210,150,0)'); g.fillStyle = r; g.fillRect(0, 0, W, W); });
const poolMat = new THREE.MeshBasicMaterial({ map: poolTex, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
scene.add(new THREE.Mesh(mergeGeometries(pools), poolMat));

export const chests = [];
for (let i = 0; i < 10; i++) {
  const c = box(1.2, .8, .8, std(0xd4a017, { emissive: 0xffb000, emissiveIntensity: .8, metalness: .6 }));
  c.position.set(rnd(SHORE + 8, SEA_X1 - 10), SEABED + .4, rnd(-180, 180)); scene.add(c); chests.push(c);
}

export function updateCity(dt, t, night) {
  for (const m of winMats) m.emissiveIntensity = night * .55;
  M.shop.emissiveIntensity = .03 + night * .3; M.lamp.emissiveIntensity = night * 9; poolMat.opacity = night * .45;
  doorGlass.emissiveIntensity = .3 + night * .5; for (const m of Object.values(signMats)) m.emissiveIntensity = .25 + night * .45;
  waterN.offset.set(t * .004, t * .007); foam.material.opacity = .35 + .25 * Math.sin(t * 1.3);
}
