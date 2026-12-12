// Snow: soldiers leave footprints that stay ~25 s (you can follow a track).
import * as THREE from 'three';
import { match, view } from '../core/state.js';
import { chars } from '../game/characters.js';
import { snow } from '../world/maps.js';
import { scene } from './scene.js';

const N = 160, LIFE = 25;
const sole = () => { const c = document.createElement('canvas'); c.width = 32; c.height = 64; const x = c.getContext('2d'); x.fillStyle = '#fff'; x.beginPath(); x.ellipse(16, 42, 13, 20, 0, 0, 7); x.fill(); x.beginPath(); x.ellipse(16, 11, 10, 9, 0, 0, 7); x.fill(); return new THREE.CanvasTexture(c); }; // a boot sole: the tread and the heel (canvas top = the back of the print, after rotateX)
const mesh = snow ? new THREE.InstancedMesh(new THREE.PlaneGeometry(.11, .26).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x262b33, map: sole(), transparent: true, opacity: .55, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }), N) : null;
const born = new Float32Array(N).fill(-99), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), P = new THREE.Vector3(), S = new THREE.Vector3(1, 1, 1), Y = new THREE.Vector3(0, 1, 0);
let i = 0, fadeT = 0;
view.snowy = !!mesh; // (audio/guns.js: footsteps crunch)
if (mesh) { mesh.frustumCulled = false; mesh.count = N; for (let k = 0; k < N; k++) mesh.setMatrixAt(k, M.makeScale(0, 0, 0)); scene.add(mesh); }
export function printsStep(dt) {
  if (!mesh) return;
  for (const c of chars) {
    if (!c.alive || !c.onGround || c.pos.y > 6) continue; // (not on rooftops' snowless tops: keep it to the ground floor)
    const u = c._pr ??= { x: c.pos.x, z: c.pos.z, side: 1 }, d = Math.hypot(c.pos.x - u.x, c.pos.z - u.z);
    if (d > 3) { u.x = c.pos.x; u.z = c.pos.z; continue; } // respawned or teleported
    if (d < .75) continue;
    const yaw = Math.atan2(c.pos.x - u.x, c.pos.z - u.z); u.x = c.pos.x; u.z = c.pos.z; u.side = -u.side;
    P.set(c.pos.x + Math.cos(yaw) * .12 * u.side, c.pos.y + .015, c.pos.z - Math.sin(yaw) * .12 * u.side); Q.setFromAxisAngle(Y, yaw);
    mesh.setMatrixAt(i, M.compose(P, Q, S)); born[i] = match.time; i = (i + 1) % N; mesh.instanceMatrix.needsUpdate = true;
  }
  if ((fadeT += dt) > .5) { fadeT = 0; for (let k = 0; k < N; k++) if (born[k] > -99 && (match.time - born[k] > LIFE || match.time < born[k])) { born[k] = -99; mesh.setMatrixAt(k, M.makeScale(0, 0, 0)); mesh.instanceMatrix.needsUpdate = true; } } // old prints go (all at the same strength until then: one material)
}
