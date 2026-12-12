// Spray (T): your tag painted on the wall in front of you, one per player (online: everyone sees everyone's, net/sync.js).
import * as THREE from 'three';
import { S } from '../core/settings.js';
import { scene } from './scene.js';

const tags = new Map(); // player key -> their tag mesh
export const SPRAY_COLS = { red: '#b8200f', yellow: '#d89a00', green: '#13852c', blue: '#1748b8', white: '#e6e8ea', black: '#0d0e10' };
function tagTex(name, colName) { // a stencilled roundel: ring, initials, the name under it, with overspray specks
  const c = document.createElement('canvas'); c.width = c.height = 256; const x = c.getContext('2d'), col = SPRAY_COLS[colName] || '#b8200f';
  x.strokeStyle = col; x.lineWidth = 14; x.beginPath(); x.arc(128, 116, 84, 0, 7); x.stroke();
  const ini = name.split(/\s+/).filter(Boolean).map(w => w[0]).join('').slice(0, 2).toUpperCase() || 'V';
  x.fillStyle = col; x.font = '900 92px system-ui, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(ini, 128, 120);
  x.font = '800 26px system-ui, sans-serif'; x.fillText(name.toUpperCase().slice(0, 14), 128, 228);
  for (let i = 0; i < 260; i++) { const a = Math.random() * 6.3, d = 70 + Math.random() * 50; x.globalAlpha = Math.random() * .5; x.fillRect(128 + Math.cos(a) * d, 116 + Math.sin(a) * d, 2, 2); }
  return new THREE.CanvasTexture(c);
}
export function spray(point, normal, name, key = 0, colName = S.sprayCol) {
  let mesh = tags.get(key); if (mesh && mesh.userData.col !== colName + name) { mesh.removeFromParent(); mesh.geometry.dispose(); mesh.material.map.dispose(); mesh.material.dispose(); mesh = null; } // (a new colour picked mid-match: a new tag)
  if (!mesh) { mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshStandardMaterial({ map: tagTex(name, colName), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, roughness: .95 })); mesh.userData.col = colName + name; scene.add(mesh); tags.set(key, mesh); }
  mesh.position.copy(point).addScaledVector(normal, .012); mesh.lookAt(point.clone().add(normal)); mesh.visible = true;
}
export const clearSpray = () => { for (const m of tags.values()) m.visible = false; };
