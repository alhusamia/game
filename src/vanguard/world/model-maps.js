// Maps made from a downloaded 3D model: the model is the look; its collision boxes, spawns and flags are baked offline
// into world/mapdata/<id>.json from the same fitted geometry (fitModel), so what you see is what you bump into.
import * as THREE from 'three';

// the model maps: out = world/mapdata/<out>.json; size = play area (m, 4:3); navCell = bot nav grid (m, 2 by default); model = fitModel settings.
// Change one, then re-bake it on the dev server: http://localhost:5173/bake-map.html?map=<id> (dev/bake-map.js)
export const MODEL_MAPS = {
  slums: { out: 'slum', surf: 'wood', size: [112, 84], navCell: 1, model: { file: 'slum', k: 1, center: [14, 41.9], hide: ['CHS_plot', 'zataras', 'CHS_lavka_uzka_1', 'CHS_barel_8'] }, noCollide: ['kce_cable', 'CHS_lavka_uzka_1', 'CHS_barel_8'], flags: [[-25.5, 1.5], [-6.5, 3.5], [23.5, -0.5]] }, // its fences and barricade left out: they sealed the village off (one yard rail too, CHS_lavka_uzka_1: it fenced a 37 m² yard shut; and barrel CHS_barel_8, which narrowed a 1 m alley to 0.5 m; flags pinned where they were, the open yard drew B into it); its sagging power cables drawn but not baked (they stood as invisible walls)
  school: { out: 'school', surf: 'concrete', size: [96, 72], navCell: .5, voxel: .25, doors: [[-19.5, -25.3, -19, -24.95], [-28.3, -5.05, -27.45, -3.45], [-32.5, -3.55, -31.25, -2.45], [10.25, 9, 10.75, 9.25], [22.75, 6.75, 23, 7.5]], model: { file: 'school', k: 1.3, center: [27.4, -5.9] } }, // an unfinished brick school, roofless: classrooms and corridors with a yard all round; ×1.3 so its real 0.9 m doorways play at 1.2 m
  city: { out: 'city', surf: 'concrete', size: [128, 96], navCell: 1, model: { file: 'city', k: 12, center: [.37, .29], squash: [.065, .12], plate: true } }, // a 17 m diorama scaled ×12; its raised pavements pressed into kerbs
};

// noCollide: name parts drawn but left out of the collision bake (dev/bake-map.js); doors: [x0, z0, x1, z1] areas cleared from it (doorways the bake narrowed shut); flags: [[x, z] ×3] Domination flags pinned (else the bake picks open ground near x = -24 / 0 / 24)
// m: { k: scale (model units → m), center: [x, z] model point that lands on the map centre, rotY, lift (m),
//      hide: name parts to leave out; squash: [below, to] — heights under `below` (model units) are pressed into `to` metres (kerbs / plinths, not steps);
//      plate: the diorama's flat base plate (triangles over 60 m across) is sunk 5 cm — level with the roads it z-fought them in pale blocks }
export function fitModel(root, m) {
  root.rotation.y = m.rotY || 0; root.updateMatrixWorld(true);
  const out = new THREE.Group(), v = new THREE.Vector3(), [cx, cz] = m.center || [0, 0], [below, to] = m.squash || [0, 0], k = m.k || 1;
  const Y = y => (below && y < below ? Math.max(0, y) / below * to : to + (y - below) * k) + (m.lift ?? .03);
  root.traverse(o => {
    if (!o.isMesh || (m.hide || []).some(h => (o.parent?.name || o.name).includes(h))) return; // hide: parts left out (closed-off facades, fences)
    const g = o.geometry.clone(), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld); p.setXYZ(i, (v.x - cx) * k, Y(v.y), (v.z - cz) * k); }
    if (m.plate) sinkPlate(g);
    g.deleteAttribute('normal'); g.computeVertexNormals(); g.computeBoundingBox(); g.computeBoundingSphere();
    const mesh = new THREE.Mesh(g, o.material); mesh.name = o.name; mesh.userData.src = o.parent?.name || o.name; mesh.castShadow = mesh.receiveShadow = true; out.add(mesh);
  });
  return out;
}

// the base plate's triangles span the whole model; flat ones over 60 m across in x and z are lowered (the thin border strips sharing its corners, ~100 m out, tilt by those 5 cm)
function sinkPlate(g) {
  const p = g.attributes.position, ix = g.index, n = ix ? ix.count : p.count, at = j => ix ? ix.getX(j) : j, low = new Set();
  for (let f = 0; f < n; f += 3) { const t = [at(f), at(f + 1), at(f + 2)], xs = t.map(j => p.getX(j)), zs = t.map(j => p.getZ(j)), ys = t.map(j => p.getY(j));
    if (Math.max(...xs) - Math.min(...xs) > 60 && Math.max(...zs) - Math.min(...zs) > 60 && Math.max(...ys) - Math.min(...ys) < .01) t.forEach(j => low.add(j)); }
  for (const j of low) p.setY(j, p.getY(j) - .05);
}
