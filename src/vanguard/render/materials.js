// Photo-scanned PBR materials + procedural gun finishes.
import * as THREE from 'three';
import { A, renderer } from './scene.js';

// ---------- photo-scanned PBR materials (Poly Haven, CC0): color + normal + roughness ----------
export const ANISO = renderer.capabilities.getMaxAnisotropy(), tl = new THREE.TextureLoader();
export function scan(id, repeat = 1) {
  const t = k => { const x = tl.load(A[`tex/${id}_${k}.jpg`]); x.wrapS = x.wrapT = THREE.RepeatWrapping; x.anisotropy = ANISO; x.repeat.setScalar(repeat); if (k === 'color') x.colorSpace = THREE.SRGBColorSpace; return x; };
  return { map: t('color'), normalMap: t('normal'), roughnessMap: t('rough') };
}
export const TEX = { concrete: scan('concrete_panels'), metal: scan('rusty_metal_02'), container: scan('container_side'), wood: scan('weathered_planks'),
  plaster: scan('beige_wall_001'), brick: scan('brick_wall_006'), roof: scan('clay_roof_tiles_02'), block: scan('concrete_block_wall') }; // town plaster, brick plinths, clay roofs, block walls
TEX.paint = { normalMap: TEX.concrete.normalMap, roughnessMap: TEX.concrete.roughnessMap }; delete TEX.container.map; delete TEX.block.map; // containers / block walls: painted (vertex colour) over the scan's dents and block relief
export const TILE = { concrete: 5, metal: 2, container: 6, wood: 1.4, paint: 5, glass: 1, plaster: 2.5, brick: 1.6, roof: 2, block: 2.4 }; // metres per texture repeat
// fine grain for gun finishes: canvas noise used as bump + roughness variation (reads as anodizing / stippled polymer up close)
const grainTex = (n, contrast) => { const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d'), d = g.createImageData(256, 256);
  for (let i = 0; i < 256 * 256; i++) { const v = 128 + (Math.random() - .5) * contrast; d.data.set([v, v, v, 255], i * 4); } g.putImageData(d, 0, 0);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.setScalar(n); return t; };
export const GRAIN = grainTex(6, 60), STIPPLE = grainTex(14, 170);
export const GUNMETAL = new THREE.MeshStandardMaterial({ color: 0x222427, metalness: .6, roughness: .42, bumpMap: GRAIN, bumpScale: .6, roughnessMap: GRAIN });
export const GUNDARK = new THREE.MeshStandardMaterial({ color: 0x0b0c0d, metalness: .3, roughness: .7 }); // ports, slots, bore

export const POLY = new THREE.MeshStandardMaterial({ color: 0x1c1d1f, roughness: .68, bumpMap: STIPPLE, bumpScale: 1.2 }), TAN = new THREE.MeshStandardMaterial({ color: 0x8a7556, roughness: .72, bumpMap: STIPPLE, bumpScale: 1.2 }), RED = new THREE.MeshBasicMaterial({ color: 0xff3030 });
export const RECV = new THREE.MeshStandardMaterial({ color: 0x24262a, metalness: .3, roughness: .46, bumpMap: GRAIN, bumpScale: .4, roughnessMap: GRAIN }); // anodized aluminium
export const TUBE = RECV.clone(); TUBE.side = THREE.DoubleSide; // open optic tubes (you look through them)
export const LENS = new THREE.MeshStandardMaterial({ color: 0x7fb0d8, transparent: true, opacity: .16, roughness: .05, metalness: .6, depthWrite: false });
