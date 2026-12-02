// Shared player state (health, money, vehicle, swimming…).
import * as THREE from 'three';

// player state: written by input, the frame update, police and respawn, so it lives in one object
export const ps = { mode: 'foot', car: null, yaw: -Math.PI / 2, pitch: -.15, vy: 0, onGround: true, facing: Math.PI / 2, slideT: 0, slideDir: new THREE.Vector3(), phase: 0, health: 100, oxy: 1, money: 0, fireCd: 0, punchT: 0, firing: false, dead: false, inside: null, drunk: 0 };
