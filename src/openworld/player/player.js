// The player character and spawn point.
import * as THREE from 'three';
import { makeHuman } from '../actors/people.js';
import { box, std } from '../render/scene.js';

// a small pistol (slide + grip) held in a hand pivot
export function makeGun(hand) {
  const g = new THREE.Group(), mat = std(0x1c1d20, { metalness: .8, roughness: .35 });
  const slide = box(.05, .07, .26, mat); slide.position.set(0, .02, .08);
  const grip = box(.045, .13, .06, mat); grip.position.set(0, -.05, 0); grip.rotation.x = -.25;
  g.add(slide, grip); g.rotation.x = Math.PI / 2; hand.add(g); return g;
}
export const player = makeHuman(0xff4f8b, 0xf5f0e0);
export const gun = makeGun(player.userData.parts.handR);
export const spawn = new THREE.Vector3(120, 0, 0);
player.position.copy(spawn);
