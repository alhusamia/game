// Renderer, scene, camera, lights and mesh helpers.
import * as THREE from 'three';
import { SKY } from '../config.js';

export const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
document.body.prepend(renderer.domElement);
export const scene = new THREE.Scene();
scene.background = SKY.clone(); scene.fog = new THREE.Fog(SKY, 60, 260);
export const camera = new THREE.PerspectiveCamera(70, innerWidth / innerHeight, 0.1, 450);
addEventListener('resize', () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); });

scene.add(new THREE.HemisphereLight(0xffffff, 0x8a7a60, 1.1));
export const sun = new THREE.DirectionalLight(0xfff0d0, 2.2);
sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -70, right: 70, top: 70, bottom: -70, far: 250 });
scene.add(sun, sun.target);

export const box = (w, h, d, mat) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.castShadow = m.receiveShadow = true; return m; };
export const std = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, ...extra });
export const plane = (w, d, mat, x, y, z) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat); m.rotation.x = -Math.PI / 2; m.position.set(x, y, z); m.receiveShadow = true; scene.add(m); return m; };
