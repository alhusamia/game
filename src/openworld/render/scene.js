// Renderer, scene, camera, lights, post-processing and mesh helpers.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { SKY } from '../config.js';

export const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = .95;
document.body.prepend(renderer.domElement);
export const scene = new THREE.Scene();
scene.background = SKY.clone(); scene.fog = new THREE.Fog(SKY, 80, 320);
export const camera = new THREE.PerspectiveCamera(68, innerWidth / innerHeight, 0.1, 450);

export const hemi = new THREE.HemisphereLight(0xdfeeff, 0x8a7a60, 1);
scene.add(hemi);
export const sun = new THREE.DirectionalLight(0xfff0d0, 2.4);
sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -.0004; sun.shadow.normalBias = .04;
Object.assign(sun.shadow.camera, { left: -70, right: 70, top: 70, bottom: -70, far: 260 });
scene.add(sun, sun.target);
// pooled lights: a fixed count so materials never recompile (car headlight, interior lamps)
export const headlight = new THREE.SpotLight(0xfff2d8, 0, 60, .5, .6, 1.2); scene.add(headlight, headlight.target);
export const lamps = [0, 1, 2].map(() => { const l = new THREE.PointLight(0xffe2b0, 0, 26, 1.4); scene.add(l); return l; });

// post-processing: MSAA scene -> soft bloom on lights/neon -> tone map -> vignette
export const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(innerWidth, innerHeight, { type: THREE.HalfFloatType, samples: 4 }));
composer.addPass(new RenderPass(scene, camera));
export const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth / 2, innerHeight / 2), .4, .5, 1.25);
composer.addPass(bloom);
composer.addPass(new OutputPass());
composer.addPass(new ShaderPass({
  uniforms: { tDiffuse: { value: null } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
  fragmentShader: 'uniform sampler2D tDiffuse; varying vec2 vUv; void main(){ vec4 c = texture2D(tDiffuse, vUv); float d = distance(vUv, vec2(.5)); c.rgb *= mix(1., .62, smoothstep(.42, .9, d)); gl_FragColor = c; }',
}));
addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight); composer.setSize(innerWidth, innerHeight);
});

export const box = (w, h, d, mat) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.castShadow = m.receiveShadow = true; return m; };
export const std = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, ...extra });
export const plane = (w, d, mat, x, y, z) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat); m.rotation.x = -Math.PI / 2; m.position.set(x, y, z); m.receiveShadow = true; scene.add(m); return m; };
export const canvasTex = (w, h, draw, srgb = true) => {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t;
};

// static batching: thousands of props become one draw call per material
const batches = new Map();
export function addStatic(geo, mat, x = 0, y = 0, z = 0, ry = 0) {
  if (ry) geo.rotateY(ry);
  geo.translate(x, y, z);
  if (!batches.has(mat)) batches.set(mat, []);
  batches.get(mat).push(geo); return geo;
}
export function flushStatic(parent = scene, shadows = true) {
  const meshes = [];
  for (const [mat, geos] of batches) {
    const mixed = geos.some(g => !g.index); // polyhedra are non-indexed; merging needs all one kind
    const m = new THREE.Mesh(mergeGeometries(mixed ? geos.map(g => g.index ? g.toNonIndexed() : g) : geos), mat); m.castShadow = m.receiveShadow = shadows;
    parent.add(m); meshes.push(m); geos.forEach(g => g.dispose());
  }
  batches.clear(); return meshes;
}
