// Maps made from a downloaded 3D model: the model is the look; its collision boxes, spawns and flags are baked offline
// into world/mapdata/<id>.json from the same fitted geometry (fitModel), so what you see is what you bump into.
import * as THREE from 'three';

// m: { k: scale (model units → m), center: [x, z] model point that lands on the map centre, rotY, lift (m),
//      hide: name parts to leave out; squash: [below, to] — heights under `below` (model units) are pressed into `to` metres (kerbs / plinths, not steps) }
export function fitModel(root, m) {
  root.rotation.y = m.rotY || 0; root.updateMatrixWorld(true);
  const out = new THREE.Group(), v = new THREE.Vector3(), [cx, cz] = m.center || [0, 0], [below, to] = m.squash || [0, 0], k = m.k || 1;
  const Y = y => (below && y < below ? Math.max(0, y) / below * to : to + (y - below) * k) + (m.lift ?? .03);
  root.traverse(o => {
    if (!o.isMesh || (m.hide || []).some(h => (o.parent?.name || o.name).includes(h))) return; // hide: parts left out (closed-off facades, fences)
    const g = o.geometry.clone(), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld); p.setXYZ(i, (v.x - cx) * k, Y(v.y), (v.z - cz) * k); }
    g.deleteAttribute('normal'); g.computeVertexNormals(); g.computeBoundingBox(); g.computeBoundingSphere();
    const mesh = new THREE.Mesh(g, o.material); mesh.name = o.name; mesh.userData.src = o.parent?.name || o.name; mesh.castShadow = mesh.receiveShadow = true; out.add(mesh);
  });
  return out;
}
