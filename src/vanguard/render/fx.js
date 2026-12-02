// Tracers, bullet decals, particles, shell casings, damage numbers, hit markers.
import * as THREE from 'three';
import { SND } from '../audio/sound.js';
import { match, view } from '../core/state.js';
import { $, V3, angDiff, rnd } from '../core/util.js';
import { player } from '../game/characters.js';
import { rifle } from '../game/loadout.js';
import { scene, std } from './scene.js';
import { vmScene } from './viewmodel.js';

// =====================================================================
// FX: tracers, decals, particles, shells, damage numbers, hitmarkers
// =====================================================================
export const tracers = Array.from({ length: 32 }, () => { const g = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3));
  const l = new THREE.Line(g, new THREE.LineBasicMaterial({ color: 0xffe8a8, transparent: true })); l.visible = false; l.frustumCulled = false; scene.add(l); l.userData.life = 0; return l; });
let tracerI = 0;
export function tracer(a, b) { const l = tracers[tracerI++ % 32], p = l.geometry.attributes.position; p.setXYZ(0, a.x, a.y, a.z); p.setXYZ(1, b.x, b.y, b.z); p.needsUpdate = true; l.visible = true; l.userData.life = .06; }
const decalTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 32; const x = c.getContext('2d'); const g = x.createRadialGradient(16, 16, 0, 16, 16, 16);
  g.addColorStop(0, 'rgba(10,10,10,.95)'); g.addColorStop(.35, 'rgba(25,25,25,.7)'); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(0, 0, 32, 32); return new THREE.CanvasTexture(c); })();
export const decals = Array.from({ length: 64 }, () => { const m = new THREE.Mesh(new THREE.PlaneGeometry(.14, .14), new THREE.MeshBasicMaterial({ map: decalTex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
  m.visible = false; scene.add(m); m.userData.born = 0; return m; });
let decalI = 0;
export function decal(p, n) { const m = decals[decalI++ % 64]; m.position.copy(p).addScaledVector(n, .01); m.lookAt(p.clone().add(n)); m.rotation.z = rnd(0, 6); m.visible = true; m.material.opacity = 1; m.userData.born = match.time; }
const partGeo = new THREE.BoxGeometry(.05, .05, .05), partMats = {};
export const parts = Array.from({ length: 256 }, () => { const m = new THREE.Mesh(partGeo); m.visible = false; scene.add(m); m.userData = { v: new V3(), life: 0, max: 1 }; return m; });
let partI = 0;
const FXC = { concrete: [0xb8b4aa, 8, 2.5], metal: [0xffc860, 9, 5], wood: [0x8a6440, 7, 3], flesh: [0xa01822, 10, 2] };
export function burst(p, n, surf) {
  const [col, count, speed] = FXC[surf] || FXC.concrete, mat = partMats[col] ||= new THREE.MeshBasicMaterial({ color: col });
  for (let i = 0; i < count; i++) {
    const m = parts[partI++ % 256]; m.material = mat; m.position.copy(p); m.visible = true; m.scale.setScalar(surf === 'flesh' ? 1.6 : 1);
    m.userData.v.set(rnd(-1, 1), rnd(-.2, 1.2), rnd(-1, 1)).multiplyScalar(speed); if (n) m.userData.v.addScaledVector(n, speed * .8);
    m.userData.life = m.userData.max = rnd(.25, .5);
  }
}
export const shells = Array.from({ length: 32 }, () => { const m = new THREE.Mesh(new THREE.CylinderGeometry(.006, .006, .03, 6), std(0xc8a040, { metalness: .8, roughness: .3 })); m.visible = false; vmScene.add(m); m.userData = { v: new V3(), life: 0 }; return m; });
let shellI = 0;
export function shell() { const s = shells[shellI++ % 32], p = new V3(.02, .03, .02); rifle.localToWorld(p); s.position.copy(p); s.userData.v.set(rnd(.8, 1.3), rnd(.6, 1), rnd(-.2, .2)); s.userData.life = .4; s.visible = true; }
export const numPool = [];
export function dmgNumber(p, n, head, killed) {
  const el = numPool.find(e => e.life <= 0) || (() => { const e = { el: document.createElement('div'), life: 0 }; $('nums').append(e.el); numPool.push(e); return e; })();
  el.el.textContent = n; el.el.style.color = killed ? '#EF4444' : head ? '#F5A623' : '#F2F3F5'; el.el.style.fontSize = head ? '19px' : '15px';
  el.p = p.clone(); el.life = .6;
}

export function hitmarker(kind) { const h = $('hitm'); h.className = kind; view.hitT = .12; SND.hit(kind); }

export function showDmgDir(by) { const ang = angDiff(Math.atan2(-(by.pos.x - player.pos.x), -(by.pos.z - player.pos.z)), player.yaw); $('dmgDir').style.transform = `rotate(${-ang}rad)`; view.dirT = 1; }
