// The player character and spawn point.
import * as THREE from 'three';
import { makeHuman } from '../actors/people.js';
import { box, std } from '../render/scene.js';

// ---- player ----
export const player = makeHuman(0xff4f8b, 0xf5f0e0);
export const gun = box(.09, .14, .45, std(0x222222, { metalness: .8 })); gun.position.set(0, -.68, .18); player.userData.parts.armR.add(gun);
export const spawn = new THREE.Vector3(120, 0, 0);
player.position.copy(spawn);
