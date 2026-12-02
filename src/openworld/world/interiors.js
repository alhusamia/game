// Enterable buildings: a 24/7 mart, a nightclub and an apartment, built once far below the city.
import * as THREE from 'three';
import { animHuman, makeHuman } from '../actors/people.js';
import { chord, noise, tone } from '../audio/sound.js';
import { ps } from '../core/state.js';
import { $, pick, rnd } from '../core/util.js';
import { player } from '../player/player.js';
import { crime } from '../police/wanted.js';
import { addStatic, camera, canvasTex, flushStatic, lamps, scene, std } from '../render/scene.js';
import { skip } from '../render/sky.js';
import { doors } from './city.js';

export const BASE_Y = -100;
const B = (w, h, d) => new THREE.BoxGeometry(w, h, d);
export const NAMES = { mart: '24/7 Mart', lounge: 'Neon Lounge', home: 'the Apartments' };
const glow = (c, k = 3) => new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k) });
const tiles = (a, b, n = 4, line = 'rgba(0,0,0,.15)') => canvasTex(256, 256, (g, W) => {
  const s = W / n; for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { g.fillStyle = (i + j) % 2 ? a : b; g.fillRect(i * s, j * s, s, s); }
  g.strokeStyle = line; g.lineWidth = 2; for (let i = 0; i <= n; i++) { g.beginPath(); g.moveTo(i * s, 0); g.lineTo(i * s, W); g.moveTo(0, i * s); g.lineTo(W, i * s); g.stroke(); }
});

function room(type, ox, W, D, H, floorMat, wallMat, ceilMat = std(0xf4f2ee, { roughness: .9 })) {
  const group = new THREE.Group(); group.position.set(ox, BASE_Y, 0); group.visible = false; scene.add(group); group.updateMatrixWorld();
  const r = { type, group, W, D, H, ox, colliders: [], actions: [], lights: [], update: null };
  r.solid = (x, z, w, d) => r.colliders.push({ x0: ox + x - w / 2, x1: ox + x + w / 2, z0: z - d / 2, z1: z + d / 2 });
  addStatic(B(W, .2, D), floorMat, 0, -.1, 0); addStatic(B(W, .2, D), ceilMat, 0, H + .1, 0);
  addStatic(B(W, H, .3), wallMat, 0, H / 2, D / 2 + .15); addStatic(B(W, H, .3), wallMat, 0, H / 2, -D / 2 - .15);
  addStatic(B(.3, H, D), wallMat, W / 2 + .15, H / 2, 0); addStatic(B(.3, H, D), wallMat, -W / 2 - .15, H / 2, 0);
  r.solid(0, D / 2 + .5, W + 2, 1); r.solid(0, -D / 2 - .5, W + 2, 1); r.solid(W / 2 + .5, 0, 1, D + 2); r.solid(-W / 2 - .5, 0, 1, D + 2);
  const dark = std(0x23262b, { metalness: .5, roughness: .4 });
  addStatic(B(2.2, 2.9, .12), dark, 0, 1.45, -D / 2 + .02); addStatic(B(1.8, 2.6, .14), std(0xdfeeff, { emissive: 0xcfe6ff, emissiveIntensity: 1.2 }), 0, 1.3, -D / 2 + .03);
  addStatic(B(W, .12, .04), std(0x2a2a2a), 0, .06, D / 2 - .02); addStatic(B(.04, .12, D), std(0x2a2a2a), W / 2 - .02, .06, 0); addStatic(B(.04, .12, D), std(0x2a2a2a), -W / 2 + .02, .06, 0);
  r.spawn = new THREE.Vector3(ox, BASE_Y, -D / 2 + 2.3);
  r.actions.push({ x: ox, z: -D / 2 + .9, r: 1.3, text: () => 'E: leave', run: () => leave() });
  return r;
}
const rooms = {};

// ---- 24/7 MART ----
{
  const r = rooms.mart = room('mart', -60, 20, 16, 4.2, std(0xffffff, { map: Object.assign(tiles('#eeeeea', '#d9dad6'), { repeat: new THREE.Vector2(5, 4) }), roughness: .25 }), std(0xf1efe9, { roughness: .9 }));
  const brand = std(0x1fbf6a, { roughness: .6 }), metal = std(0xb9bec4, { metalness: .6, roughness: .4 });
  for (const [x, z, w, d] of [[0, 7.98, 20, .04], [9.98, 0, .04, 16], [-9.98, 0, .04, 16]]) addStatic(B(w, .5, d), brand, x, 2.9, z);
  const prod = [0xe63946, 0xf1c40f, 0x2a9d8f, 0x457b9d, 0xf4a261, 0x9b5de5, 0xffffff, 0x8ac926].map(c => std(c, { roughness: .5 }));
  for (const gx of [-5, -1, 3]) {
    addStatic(B(1.1, 1.9, 8), metal, gx, .95, 1); r.solid(gx, 1, 1.3, 8.2);
    for (const side of [-1, 1]) for (const y of [.25, .7, 1.15, 1.6]) {
      addStatic(B(.35, .03, 8), metal, gx + side * .7, y, 1);
      for (let z = -2.8; z < 4.8;) { const w = rnd(.18, .34), h = rnd(.16, .34); addStatic(B(.26, h, w), pick(prod), gx + side * .68, y + h / 2 + .015, z + w / 2); z += w + .04; }
    }
  }
  // fridges along the back wall
  addStatic(B(12, 2.5, .9), std(0x2b2f36, { metalness: .5, roughness: .35 }), 1, 1.25, 7.5); r.solid(1, 7.5, 12, 1);
  addStatic(B(11.6, 2.1, .05), std(0xeaf6ff, { emissive: 0xdff2ff, emissiveIntensity: 1.6, transparent: true, opacity: .55 }), 1, 1.3, 7.02);
  for (let x = -4.6; x < 6.8; x += .32) for (const y of [.55, 1.15, 1.75]) addStatic(new THREE.CylinderGeometry(.07, .07, .32, 8), pick(prod), x, y, 7.4);
  // checkout counter with register
  const wood = std(0x7a5236, { roughness: .6 });
  addStatic(B(1.1, 1.05, 4), wood, 6.5, .52, -4.5); addStatic(B(1.2, .06, 4.1), std(0x222222, { roughness: .3 }), 6.5, 1.07, -4.5); r.solid(6.5, -4.5, 1.3, 4.2);
  addStatic(B(.45, .3, .4), std(0x333333), 6.4, 1.25, -5.2); addStatic(B(.3, .2, .03), glow(0x30ff90, 2), 6.2, 1.5, -5.2);
  addStatic(B(.4, 2.4, 4), wood, 9.6, 1.2, -4.5);
  for (let z = -6.2; z < -2.8; z += .22) for (const y of [1.3, 1.7, 2.1]) addStatic(B(.15, .3, .18), pick(prod), 9.3, y, z);
  for (const x of [-6, 0, 6]) addStatic(B(1, .06, 10), glow(0xffffff, 1.6), x, 4.17, 0);
  flushStatic(r.group);
  const clerk = makeHuman(0x1fbf6a, 0x222222); clerk.position.set(-60 + 7.6, BASE_Y, -4.5); clerk.rotation.y = -Math.PI / 2; r.group.attach(clerk);
  let robbedT = 0;
  r.lights = [[-6, 3.8, 0, 0xf4f8ff, 9], [2, 3.8, 0, 0xf4f8ff, 9], [6, 3.8, -5, 0xfff0dd, 6]];
  r.actions.push({ x: -60 + 5.6, z: -4.5, r: 1.8, text: () => robbedT > 0 ? 'The register is empty' : 'E: rob the register', run: () => {
    if (robbedT > 0) return;
    const cash = Math.round(rnd(300, 900) / 10) * 10; ps.money += cash; robbedT = 180; crime(2);
    chord([523, 659, 784], .06, { type: 'square', vol: .1 }); noise(.4, { freq: 2500, to: 600, vol: .2 });
    toast(`Robbed $${cash} — the clerk hit the alarm!`);
  } });
  r.actions.push({ x: -60 + 1, z: 6.3, r: 2.2, text: () => ps.money >= 5 ? 'E: buy a soda — $5 (+25 health)' : 'You need $5 for a soda', run: () => {
    if (ps.money < 5 || ps.health >= 100) return;
    ps.money -= 5; ps.health = Math.min(100, ps.health + 25); toast('Refreshing. +25 health'); noise(.25, { freq: 4000, to: 1500, type: 'highpass', vol: .12 }); tone(660, .1, { delay: .2, vol: .08 });
  } });
  r.update = (dt, t) => {
    robbedT = Math.max(0, robbedT - dt);
    const p = clerk.userData.parts, up = robbedT > 170 ? 1 : 0; // hands up right after the robbery
    animHuman(clerk, t * 2, 0);
    p.armL.rotation.x = p.armR.rotation.x = -Math.PI * .95 * up; p.armL.rotation.z = -.3 * up; p.armR.rotation.z = .3 * up;
  };
}

// ---- NEON LOUNGE ----
{
  const r = rooms.lounge = room('lounge', 0, 22, 18, 5, std(0x101016, { roughness: .12, metalness: .4 }), std(0x1c1226, { roughness: .8 }), std(0x0a0a10, { roughness: .9 }));
  const strips = [0xff3fa4, 0x3ff5ff].map(c => glow(c, 3.5));
  addStatic(B(22, .08, .06), strips[0], 0, 3.6, 8.96); addStatic(B(.06, .08, 18), strips[1], 10.96, 3.6, 0); addStatic(B(.06, .08, 18), strips[1], -10.96, 3.6, 0);
  addStatic(B(22, .08, .06), strips[1], 0, .3, 8.96); addStatic(B(.06, .08, 18), strips[0], -10.96, .3, 0);
  // bar along the right wall
  const barMat = std(0x2a1a14, { roughness: .4 }), top = std(0x0c0c0c, { roughness: .1, metalness: .6 });
  addStatic(B(1.1, 1.1, 9), barMat, 8, .55, 1); addStatic(B(1.3, .08, 9.2), top, 8, 1.12, 1); r.solid(8, 1, 1.4, 9.3);
  addStatic(B(.2, 2.2, 9), glow(0xffa040, 1.4), 10.85, 2.2, 1);
  const bottle = [0x3a7d44, 0x8a3b12, 0xd8d0c0, 0x1d4e89, 0xa0182d].map(c => std(c, { roughness: .1, metalness: .2, transparent: true, opacity: .85 }));
  for (let z = -3.2; z < 5.3; z += .25) for (const y of [1.6, 2.3, 3]) addStatic(new THREE.CylinderGeometry(.06, .07, .34, 8), pick(bottle), 10.5, y, z);
  for (let z = -2.5; z < 5; z += 1.6) { addStatic(new THREE.CylinderGeometry(.22, .22, .08, 12), std(0xb8343f), 6.9, .8, z); addStatic(new THREE.CylinderGeometry(.04, .04, .78, 6), std(0x999999, { metalness: 1, roughness: .3 }), 6.9, .39, z); }
  // DJ booth and speakers
  addStatic(B(4, 1.1, 1.2), std(0x111111, { roughness: .3 }), -1, .55, 7.4); r.solid(-1, 7.4, 4.2, 1.4);
  for (const x of [-2.2, .2]) addStatic(new THREE.CylinderGeometry(.35, .35, .05, 20), glow(0x3ff5ff, 2), x, 1.13, 7.4);
  for (const x of [-4.5, 2.5]) { addStatic(B(1.2, 2.4, 1), std(0x15151a), x, 1.2, 7.8); r.solid(x, 7.8, 1.3, 1.1); for (const y of [.7, 1.7]) addStatic(new THREE.CylinderGeometry(.35, .35, .05, 20).rotateX(Math.PI / 2), std(0x050505), x, y, 7.28); }
  // booths on the left
  for (const z of [-4, 1]) { addStatic(B(1.4, .9, 3), std(0x5b1a3a, { roughness: .7 }), -9.8, .45, z); addStatic(B(.9, .75, 1.4), top, -8.4, .38, z); r.solid(-9.3, z, 2.6, 3); }
  flushStatic(r.group);
  const floorTiles = new THREE.InstancedMesh(B(1.36, .06, 1.36), new THREE.MeshBasicMaterial(), 36);
  for (let i = 0; i < 36; i++) floorTiles.setMatrixAt(i, new THREE.Matrix4().makeTranslation((i % 6 - 2.5) * 1.4 - 1, .03, (Math.floor(i / 6) - 2.5) * 1.4 + 1));
  r.group.add(floorTiles);
  const dancers = Array.from({ length: 7 }, (_, i) => { const m = makeHuman(); m.position.set(-1 + rnd(-3.5, 3.5), BASE_Y + .06, 1 + rnd(-3.5, 3.5)); m.rotation.y = rnd(0, 6.3); r.group.attach(m); return { m, ph: rnd(0, 6), spin: rnd(-.4, .4) }; });
  const bartender = makeHuman(0x111111, 0x111111); bartender.position.set(9.6, BASE_Y, 1); bartender.rotation.y = -Math.PI / 2; r.group.attach(bartender);
  r.lights = [[-1, 4.4, 1, 0xff3fa4, 9], [3, 4.4, -3, 0x3ff5ff, 7], [8, 3.5, 1, 0xffa040, 4]];
  r.actions.push({ x: 6.6, z: 1, r: 2, text: () => ps.money >= 15 ? 'E: order a drink — $15' : 'You need $15 for a drink', run: () => {
    if (ps.money < 15) return;
    ps.money -= 15; ps.health = Math.min(100, ps.health + 10); ps.drunk = Math.min(40, ps.drunk + 18); toast('Cheers! 🍸');
    noise(.2, { freq: 3000, type: 'highpass', vol: .1 }); chord([440, 554], .1, { type: 'triangle', vol: .08 });
  } });
  let beatT = 0, beat = 0; const col = new THREE.Color();
  r.update = (dt, t) => {
    if ((beatT -= dt) <= 0) {
      beatT += .46; beat++;
      tone(58, .28, { to: 38, vol: .4 }); if (beat % 2) noise(.04, { freq: 9000, type: 'highpass', vol: .05 });
      if (beat % 4 === 2) noise(.16, { freq: 1800, type: 'bandpass', vol: .14 });
      tone([110, 110, 131, 98][Math.floor(beat / 4) % 4], .38, { type: 'sawtooth', vol: .05 });
      for (let i = 0; i < 36; i++) floorTiles.setColorAt(i, col.setHSL((beat * .13 + i * .07 * (beat % 3)) % 1, 1, Math.random() < .3 ? .03 : .42).multiplyScalar(1.3));
      floorTiles.instanceColor.needsUpdate = true;
      lamps[0].color.setHSL(beat * .17 % 1, 1, .55); lamps[1].color.setHSL((beat * .17 + .5) % 1, 1, .55);
    }
    for (const d of dancers) {
      const p = d.m.userData.parts, k = Math.abs(Math.sin(t * 6.8 + d.ph));
      d.m.position.y = .06 + k * .07; // local to the room group d.m.rotation.y += d.spin * dt;
      animHuman(d.m, t * 6.8 + d.ph, .25);
      p.armL.rotation.x = -2.4 + Math.sin(t * 3.4 + d.ph) * .6; p.armR.rotation.x = -2.4 - Math.sin(t * 3.4 + d.ph) * .6;
      p.armL.rotation.z = -.35; p.armR.rotation.z = .35; p.kneeL.rotation.x = p.kneeR.rotation.x = k * .35;
    }
    animHuman(bartender, t, 0); bartender.userData.parts.armR.rotation.x = -.8 + Math.sin(t * 4) * .3;
  };
}

// ---- APARTMENT (safehouse) ----
{
  const planks = canvasTex(256, 256, (g, W) => { for (let i = 0; i < 8; i++) { g.fillStyle = `hsl(28,${35 + Math.random() * 15}%,${32 + Math.random() * 10}%)`; g.fillRect(0, i * 32, W, 32); g.fillStyle = 'rgba(0,0,0,.25)'; g.fillRect(0, i * 32, W, 2); g.fillRect(Math.random() * W, i * 32, 2, 32); } });
  planks.repeat.set(3, 3);
  const r = rooms.home = room('home', 60, 14, 11, 3.2, std(0xffffff, { map: planks, roughness: .55 }), std(0xe9dfcf, { roughness: .95 }));
  const fabric = std(0x2f6f73, { roughness: 1 }), wood = std(0x6b4a30, { roughness: .6 }), white = std(0xf5f3ef, { roughness: .9 });
  addStatic(B(4.2, .02, 3), std(0x9b4d3a, { roughness: 1 }), -2, .01, 0);
  addStatic(B(3.2, .45, 1), fabric, -2, .33, 2.6); addStatic(B(3.2, .7, .3), fabric, -2, .7, 3.05); for (const x of [-3.7, -.3]) addStatic(B(.25, .6, 1), fabric, x, .45, 2.6); r.solid(-2, 2.7, 3.6, 1.2);
  addStatic(B(1.4, .06, .8), wood, -2, .45, 0); for (const [x, z] of [[-2.6, -.3], [-1.4, -.3], [-2.6, .3], [-1.4, .3]]) addStatic(B(.06, .42, .06), wood, x, .21, z); r.solid(-2, 0, 1.4, .8);
  addStatic(B(2.2, .5, .5), wood, -2, .25, -5.15); addStatic(B(1.9, 1.1, .06), std(0x050505, { roughness: .2 }), -2, 1.2, -5.2);
  const screen = std(0x000000, { emissive: 0x6fa8ff, emissiveIntensity: 1.5 }); addStatic(B(1.8, 1, .02), screen, -2, 1.2, -5.16); r.solid(-2, -5.15, 2.2, .6);
  addStatic(B(2.2, .35, 3), wood, 4.6, .18, 3.9); addStatic(B(2, .25, 2.8), white, 4.6, .48, 3.9); addStatic(B(2.2, .9, .1), wood, 4.6, .6, 5.4);
  addStatic(B(1.2, .14, .5), white, 4.6, .65, 4.95); addStatic(B(2.05, .08, 1.8), std(0xc85a54, { roughness: 1 }), 4.6, .62, 3.3); r.solid(4.6, 3.9, 2.3, 3.1);
  addStatic(B(.6, .5, .5), wood, 6.2, .25, 5.1); addStatic(new THREE.CylinderGeometry(.15, .2, .3, 12), std(0xffe6b0, { emissive: 0xffc070, emissiveIntensity: 2 }), 6.2, .75, 5.1);
  addStatic(new THREE.CylinderGeometry(.25, .2, .5, 12), std(0xd9d2c5), 6.4, .25, -4.9); addStatic(new THREE.IcosahedronGeometry(.6, 1), std(0x3f7f3a, { flatShading: true }), 6.4, 1, -4.9); r.solid(6.4, -4.9, .6, .6);
  for (let i = 0; i < 4; i++) addStatic(B(1.8, .04, .35), wood, -5.2, .5 + i * .5, 5.3);
  for (let i = 0; i < 4; i++) for (let x = -6; x < -4.4;) { const w = rnd(.06, .12), h = rnd(.25, .4); addStatic(B(w, h, .25), std(pick([0x8a2a2a, 0x2a4a8a, 0xd9b24a, 0x2a6a4a, 0x444444])), x, .52 + i * .5 + h / 2, 5.3); x += w + .015; }
  const skyline = canvasTex(512, 256, (g, W, H) => {
    const sky = g.createLinearGradient(0, 0, 0, H); sky.addColorStop(0, '#0b1330'); sky.addColorStop(1, '#3a2850'); g.fillStyle = sky; g.fillRect(0, 0, W, H);
    for (let x = 0; x < W;) { const w = rnd(25, 60), h = rnd(60, 200); g.fillStyle = '#0a0d18'; g.fillRect(x, H - h, w, h); for (let y = H - h + 8; y < H - 6; y += 12) for (let wx = x + 5; wx < x + w - 6; wx += 9) if (Math.random() < .35) { g.fillStyle = pick(['#ffd28a', '#ffe9c0', '#a8d0ff']); g.fillRect(wx, y, 4, 6); } x += w + 2; }
  });
  addStatic(B(4, 2, .05), std(0xffffff, { map: skyline, emissiveMap: skyline, emissive: 0xffffff, emissiveIntensity: 1.1 }), 2, 1.7, 5.47);
  addStatic(B(4.2, .1, .15), white, 2, .66, 5.4);
  addStatic(new THREE.SphereGeometry(.25, 16, 8), std(0xffffff, { emissive: 0xfff0d0, emissiveIntensity: 2 }), 0, 3, 0);
  flushStatic(r.group);
  r.lights = [[0, 2.7, 0, 0xffe0b0, 5], [5, 2, 4, 0xffc890, 2.5], [-2, 1.3, -4.6, 0x6fa8ff, 1.5]];
  r.actions.push({ x: 60 + 3.1, z: 3.6, r: 1.8, text: () => 'E: sleep — heal and skip 8 hours', run: () => {
    ps.health = 100; ps.drunk = 0; skip(8); flash(1.6); toast('You slept for 8 hours. Fully healed.'); chord([392, 494, 587, 784], .15, { type: 'sine', vol: .1, dur: .6 });
  } });
  r.update = (dt, t) => { screen.emissive.setHSL(.6 + Math.sin(t * 3) * .05, .6, .45 + Math.sin(t * 13) * .08 * Math.sin(t * 2.3)); };
}

export const toast = m => { const e = $('toast'); e.textContent = m; e.classList.remove('show'); void e.offsetWidth; e.classList.add('show'); };
function flash(s = .6) { const f = $('fade'); f.style.transition = 'none'; f.style.opacity = 1; f.offsetWidth; f.style.transition = `opacity ${s}s ease`; f.style.opacity = 0; }
function setLights(r) { lamps.forEach((l, i) => { const L = r?.lights[i]; l.intensity = L ? L[4] : 0; if (L) { l.position.set(r.ox + L[0], BASE_Y + L[1], L[2]); l.color.set(L[3]); } }); }
function snapCam(P) { camera.position.set(P.x - Math.sin(ps.yaw) * -4, P.y + 2.2, P.z - Math.cos(ps.yaw) * -4); }

function enter(door) {
  const r = rooms[door.type]; ps.inside = { room: r, door }; r.group.visible = true; setLights(r);
  player.position.copy(r.spawn); ps.vy = 0; player.rotation.y = ps.facing = 0; ps.yaw = Math.PI; snapCam(player.position);
  flash(); noise(.25, { freq: 900, to: 300, vol: .15 });
}
export function leave() {
  if (!ps.inside) return;
  const { room: r, door } = ps.inside; r.group.visible = false; setLights(null); ps.inside = null;
  player.position.copy(door.pos).setY(.2); ps.facing = player.rotation.y = door.out * Math.PI / 2; ps.yaw = door.out * Math.PI / 2; snapCam(player.position); // camera on the street side, looking back at the door
  flash(); noise(.25, { freq: 900, to: 300, vol: .15 });
}
// what pressing E would do right now (enter a door outside, or a room action inside)
export function interiorAction(P) {
  if (!ps.inside) { const d = doors.find(d => Math.hypot(d.pos.x - P.x, d.pos.z - P.z) < 2.2); return d && { text: `E: enter ${NAMES[d.type]}`, run: () => enter(d) }; }
  const a = ps.inside.room.actions.find(a => Math.hypot(a.x - P.x, a.z - P.z) < a.r);
  return a && { text: a.text(), run: a.run };
}
export function updateInterior(dt, t) { if (ps.inside) ps.inside.room.update?.(dt, t); }
// keeps the third-person camera inside the walls
export function clampCam(v) {
  const r = ps.inside.room;
  v.x = Math.min(r.ox + r.W / 2 - .3, Math.max(r.ox - r.W / 2 + .3, v.x)); v.z = Math.min(r.D / 2 - .3, Math.max(-r.D / 2 + .3, v.z));
  v.y = Math.min(BASE_Y + r.H - .3, Math.max(BASE_Y + .4, v.y));
}
