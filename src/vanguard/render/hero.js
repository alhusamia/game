// The rotating gun on the deploy screen.
import * as THREE from 'three';
import { assetsReady, envTex } from './scene.js';
import { makeWeapon } from './weapon-models.js';

 

// hero scene for the Deploy screen (key / fill / rim lights)
export const heroScene = new THREE.Scene();
assetsReady.then(() => { heroScene.environment = envTex; heroScene.environmentIntensity = .2; });
export const heroCam = new THREE.PerspectiveCamera(30, innerWidth / innerHeight, .1, 50); heroCam.position.set(0, .05, 3.4);
export let heroRifle = new THREE.Group(); heroScene.add(heroRifle);
export function setHero(wid, att) { const r = heroRifle.rotation.y; heroScene.remove(heroRifle); heroRifle = makeWeapon(wid, att); heroRifle.scale.setScalar(wid === 'pistol' ? 3.4 : 2.1); heroRifle.rotation.y = r || -Math.PI / 2; heroScene.add(heroRifle); }
{ const key = new THREE.DirectionalLight(0xf4f1ec, 3.2); key.position.set(-2, 3, 2);
  const fill = new THREE.DirectionalLight(0x9fc4ff, .8); fill.position.set(2, -1.5, 2);
  const rim = new THREE.DirectionalLight(0x4f9dff, 3); rim.position.set(0, 1, -3);
  heroScene.add(key, fill, rim, new THREE.AmbientLight(0x8a93a3, .8)); }
