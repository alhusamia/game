// Day / night cycle: physical sky, sun & moon light, fog, stars, reflections.
import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { UNDER } from '../config.js';
import { bloom, camera, hemi, renderer, scene, sun } from './scene.js';

export const tod = { h: 16.6, night: 0 }; // game hour; one hour lasts 20 real seconds
const HOUR = 1 / 20;
const sky = new Sky(); sky.scale.setScalar(400); sky.renderOrder = -2;
sky.material.depthTest = sky.material.depthWrite = false; scene.add(sky);
const U = sky.material.uniforms; U.mieCoefficient.value = .004; U.mieDirectionalG.value = .82;
// a second sky (same material) in its own scene is baked into the reflection map every few game minutes
const envScene = new THREE.Scene(), envSky = new Sky(); envSky.material = sky.material; envSky.scale.setScalar(100); envScene.add(envSky);
const pmrem = new THREE.PMREMGenerator(renderer); let envRT = null, envH = -99;

const starGeo = new THREE.BufferGeometry(), sp = [];
for (let i = 0; i < 1400; i++) { const v = new THREE.Vector3().randomDirection(); v.y = Math.abs(v.y) + .03; v.normalize().multiplyScalar(380); sp.push(v.x, v.y, v.z); }
starGeo.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3));
const stars = new THREE.Points(starGeo, new THREE.PointsMaterial({ color: 0xffffff, size: 1.6, sizeAttenuation: false, transparent: true, fog: false, depthWrite: false }));
scene.add(stars);

const dir = new THREE.Vector3(), cDay = new THREE.Color(0xb7d3e8), cGold = new THREE.Color(0xf0a878), cNight = new THREE.Color(0x0b1226);
const sunWhite = new THREE.Color(0xfff2dc), sunGold = new THREE.Color(0xffa060), moon = new THREE.Color(0x9db4ff);
const hemiDay = new THREE.Color(0xdfeeff), hemiNight = new THREE.Color(0x3a4a78), c = new THREE.Color(), c2 = new THREE.Color();
const ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export const clock = () => { const m = Math.floor(tod.h * 60); return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; };
export function skip(hours) { tod.h = (tod.h + hours) % 24; }

export function updateSky(dt, P, under, inside) {
  tod.h = (tod.h + dt * HOUR) % 24;
  // 14 h of daylight (05:30-19:30) then 10 h of night; sunrise over the sea (+x), sunset behind the city
  const a = tod.h >= 5.5 && tod.h <= 19.5 ? (tod.h - 5.5) / 14 * Math.PI : Math.PI * (1 + ((tod.h - 19.5 + 24) % 24) / 10);
  dir.set(Math.cos(a), Math.sin(a), .35).normalize();
  const elev = dir.y, day = ss(-.06, .22, elev), gold = ss(.38, .02, elev) * ss(-.1, .02, elev);
  tod.night = 1 - ss(-.14, .06, elev);
  U.sunPosition.value.copy(dir); U.rayleigh.value = 1.2 + 2.2 * gold; U.turbidity.value = 5 + 6 * gold;
  if (elev > -.04) { sun.position.copy(P).addScaledVector(dir, 120); sun.color.copy(sunWhite).lerp(sunGold, gold); sun.intensity = 2.7 * day; }
  else { sun.position.copy(P).addScaledVector(dir, -120); sun.position.y = P.y + Math.max(40, -dir.y * 120); sun.color.copy(moon); sun.intensity = .28 * tod.night; }
  sun.target.position.copy(P);
  hemi.color.copy(hemiNight).lerp(hemiDay, day); hemi.intensity = (inside ? .35 : 1) * (.3 + .75 * day);
  scene.environmentIntensity = (inside ? .25 : 1) * (.12 + .5 * day);
  renderer.toneMappingExposure = .78 + .3 * tod.night;
  bloom.strength = inside ? .6 : .2 + .5 * tod.night;
  sky.visible = stars.visible = !under; sky.position.copy(camera.position); stars.position.copy(camera.position);
  stars.material.opacity = tod.night;
  c.copy(cNight).lerp(c2.copy(cDay).lerp(cGold, gold), day);
  if (under) { scene.background = UNDER; scene.fog.color.copy(UNDER); scene.fog.near = 2; scene.fog.far = 45; }
  else { scene.background = c; scene.fog.color.copy(c); scene.fog.near = 90; scene.fog.far = 330; }
  if (Math.abs(tod.h - envH) > .2) { // refresh sky reflections (~12 game minutes)
    envH = tod.h; envRT?.dispose(); envRT = pmrem.fromScene(envScene, 0, .1, 200); scene.environment = envRT.texture;
  }
}
