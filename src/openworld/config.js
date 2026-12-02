// World bounds, shoreline / water levels and sky colours.
import * as THREE from 'three';

// ---- world layout ----
export const X0 = -200, X1 = 120, Z0 = -200, Z1 = 200; // city (roads every 40 units)
export const SHORE = 150, WATER_Y = -0.4, SEABED = -12, SEA_X1 = 300;
export const SKY = new THREE.Color(0x8fd3ff), UNDER = new THREE.Color(0x0a4a6a);
