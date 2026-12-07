// Renderer, world scene, camera, lights, post-processing and asset loading (HDR sky, soldier model).
import * as THREE from 'three';
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { S } from '../core/settings.js';
import { $, DEG } from '../core/util.js';

// =====================================================================
// RENDERER, WORLD SCENE, VIEWMODEL SCENE, HERO SCENE
// =====================================================================
export const renderer = new THREE.WebGLRenderer({ canvas: $('game'), antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5)); // post-processing is costly on retina screens
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = .95;
export const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0xd9d4cc, 40, 300); // aerial perspective: the skyline sits in haze instead of looking pasted on (each map's MAP.light can move it)
scene.environmentIntensity = .7; scene.backgroundIntensity = .85; // defaults; each map's MAP.light overrides
export const camera = new THREE.PerspectiveCamera(70, innerWidth / innerHeight, .05, 1500);
camera.rotation.order = 'YXZ';
export const hipVfov = () => 2 * Math.atan(Math.tan(S.fov * DEG / 2) / camera.aspect) / DEG;
// real HDR sky photo (Poly Haven, CC0) is the background AND lights the scene; the sun light is aimed from the photo's sun
export const A = new Proxy({}, { get: (_, k) => `${import.meta.env.BASE_URL}assets/${k}` });
export const sun = new THREE.DirectionalLight(0xffe4c4, 2.4);
sun.position.set(-40, 50, 30); sun.castShadow = true; sun.shadow.mapSize.set(4096, 4096); sun.shadow.bias = -.0002; sun.shadow.normalBias = .03;
scene.add(new THREE.HemisphereLight(0xe8eef5, 0x8a7a66, .55)); // warm bounce so shade reads soft, not muddy
export let envTex = null;
export const assetsReady = Promise.all([
  new RGBELoader().setDataType(THREE.FloatType).loadAsync(A['sky/sky_2k.hdr']).then(hdr => {
    hdr.mapping = THREE.EquirectangularReflectionMapping; envTex = hdr;
    scene.background = hdr; scene.environment = hdr; // (intensities: set per map, world/maps.js)
    const { width: Wd, height: Ht, data } = hdr.image; let best = 0, bi = 0;
    for (let i = 0; i < Wd * Ht; i++) { const l = data[i * 4] + data[i * 4 + 1] + data[i * 4 + 2]; if (l > best) { best = l; bi = i; } }
    const u = (bi % Wd + .5) / Wd, v = 1 - (Math.floor(bi / Wd) + .5) / Ht, lat = (v - .5) * Math.PI, lon = (u - .5) * 2 * Math.PI;
    sun.position.set(Math.cos(lon) * Math.cos(lat), Math.max(Math.sin(lat), .45), Math.sin(lon) * Math.cos(lat)).normalize().multiplyScalar(90); // keep shadows short enough to read
  }),
  new GLTFLoader().loadAsync(A['models/operator/Operator.glb']).then(g => { soldierGLTF = g; }), // "Modern Tactical Soldier" (ItsKrish7, CC BY), simplified and rigged to the game's skeleton + clips
  new GLTFLoader().loadAsync(A['models/operator/Swat.glb']).then(g => { swatGLTF = g; }), // "S.W.A.T. Operator" (Mateusz Woliński, CC BY), refit to the same skeleton (its clips come from Operator.glb)
]);
export let soldierGLTF = null, swatGLTF = null;
Object.assign(sun.shadow.camera, { left: -52, right: 52, top: 52, bottom: -52, near: 1, far: 200 }); // (big maps widen this: world/maps.js)
scene.add(sun);
export const flashLight = new THREE.PointLight(0xffc070, 0, 9, 2); scene.add(flashLight);
export const std = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: .8, ...extra });
export const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const gtao = new GTAOPass(scene, camera, innerWidth, innerHeight); gtao.updateGtaoMaterial({ radius: .6, distanceExponent: 1.2, thickness: 1.5, scale: 1 }); composer.addPass(gtao);
gtao.overrideVisibility = function () { // GTAO's own pass (three 0.170) in one walk: remember visibility, hide what AO must ignore — lines / points, alpha-cut foliage and decals (noAO), effects (smoke, fire, tracers); drawn as solid quads they leave dark squares
  const cache = this._visibilityCache; scene.traverse(o => { cache.set(o, o.visible); if (o.isPoints || o.isLine || o.userData.noAO || o.isSprite || (o.material && o.material.transparent && !o.material.depthWrite)) o.visible = false; }); };
composer.addPass(new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), .3, .5, 1.6)); // only very bright things glow: flashes, lamps
composer.addPass(new OutputPass());
