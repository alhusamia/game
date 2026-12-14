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
// ?v=: the built game's asset version (vite.config.js: a hash of public/assets' file names + sizes). Assets are cached for a day, so a deploy that
// changes them must change their URLs too, or a cached old model could ask for textures that no longer exist; a code-only deploy keeps the cache
const AV = import.meta.env.VITE_ASSET_V ? `?v=${import.meta.env.VITE_ASSET_V}` : '';
export const A = new Proxy({}, { get: (_, k) => `${import.meta.env.BASE_URL}assets/${k}${k.endsWith('/') ? '' : AV}` }); // (a folder key, e.g. 'fx/', stays bare)
// .glb / .hdr also ship gzipped (scripts/gzip-assets.mjs): the Cloudflare host sends them uncompressed (~2x the bytes). The built game fetches the .gz and unpacks it here; anything odd → the plain file
async function unz(url) {
  if (!import.meta.env.PROD || typeof DecompressionStream === 'undefined') return url;
  try { const [path, q = ''] = url.split('?'), r = await fetch(`${path}.gz${q && '?' + q}`), b = r.ok && await r.blob(), m = b && new Uint8Array(await b.slice(0, 2).arrayBuffer());
    const head = m && String.fromCharCode(...m); // gzip bytes; or the file itself when the host already unpacked it (Content-Encoding), a glTF ('gl') or an HDR ('#?')
    return head === '\x1f\x8b' ? URL.createObjectURL(await new Response(b.stream().pipeThrough(new DecompressionStream('gzip'))).blob()) : head === 'gl' || head === '#?' ? URL.createObjectURL(b) : url; } catch { return url; }
}
const viaUnz = async (url, load) => { const u = await unz(url); try { return await load(u); } finally { if (u !== url) URL.revokeObjectURL(u); } };
const glbFiles = new THREE.LoadingManager(); glbFiles.setURLModifier(u => AV && !/^(blob|data):|\?/.test(u) ? u + AV : u); // a model's own texture files get the version too
export const loadGLB = url => viaUnz(url, u => new GLTFLoader(glbFiles).setResourcePath(url.split('?')[0].replace(/[^/]*$/, '')).loadAsync(u)); // (textures next to the model: found from the real folder, not the blob)
export const sun = new THREE.DirectionalLight(0xffe4c4, 2.4);
sun.position.set(-40, 50, 30); sun.castShadow = true; sun.shadow.mapSize.setScalar(S.gfx ? 4096 : 2048); sun.shadow.bias = -.0002; sun.shadow.normalBias = .03;
scene.add(new THREE.HemisphereLight(0xe8eef5, 0x8a7a66, .55)); // warm bounce so shade reads soft, not muddy
export let envTex = null;
export const assetsReady = Promise.all([
  viaUnz(A['sky/sky_2k.hdr'], u => new RGBELoader().setDataType(THREE.FloatType).loadAsync(u)).then(hdr => {
    hdr.mapping = THREE.EquirectangularReflectionMapping; envTex = hdr;
    scene.background = hdr; scene.environment = hdr; // (intensities: set per map, world/maps.js)
    const { width: Wd, height: Ht, data } = hdr.image; let best = 0, bi = 0;
    for (let i = 0; i < Wd * Ht; i++) { const l = data[i * 4] + data[i * 4 + 1] + data[i * 4 + 2]; if (l > best) { best = l; bi = i; } }
    const u = (bi % Wd + .5) / Wd, v = 1 - (Math.floor(bi / Wd) + .5) / Ht, lat = (v - .5) * Math.PI, lon = (u - .5) * 2 * Math.PI;
    sun.position.set(Math.cos(lon) * Math.cos(lat), Math.max(Math.sin(lat), .45), Math.sin(lon) * Math.cos(lat)).normalize().multiplyScalar(90); // keep shadows short enough to read
  }),
  loadGLB(A['models/operator/Swat.glb']).then(g => { soldierGLTF = g; }), // "S.W.A.T. Operator" (Mateusz Woliński, CC BY), refit to the game's mixamo skeleton
  loadGLB(A['models/operator/clips.glb']).then(g => { soldierClips = g.animations; }), // its Idle / Walk / Run (the game's mixamo clips, fitted to its legs: only the hips move, ×0.9)
]);
export let soldierGLTF = null, soldierClips = null;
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
