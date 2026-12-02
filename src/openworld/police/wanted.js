// Wanted level, police cars and cops, arrests.
import * as THREE from 'three';
import { DIRS, addCar, cars } from '../actors/cars.js';
import { animHuman, makeHuman, npcs } from '../actors/people.js';
import { chord, tone } from '../audio/sound.js';
import { SHORE, WATER_Y, X0, X1, Z0, Z1 } from '../config.js';
import { ps } from '../core/state.js';
import { $, clamp, pick, rnd } from '../core/util.js';
import { crash, gunshot } from '../game/update.js';
import { makeGun, player } from '../player/player.js';
import { tmp } from '../player/shooting.js';
import { burst, tracer } from '../render/effects.js';
import { box, scene, std } from '../render/scene.js';
import { collide } from '../world/collision.js';

// ---- police & wanted level ----
let heat = 0, lostT = 0, policeSpawnT = 0, hurtCd = 0, seen = false, starsHtml = '';
export const stars = () => Math.floor(heat);
export function crime(amount) { heat = Math.min(5.99, heat + amount); lostT = 0; }
const targetPos = () => ps.inside ? ps.inside.door.pos : (ps.mode === 'car' ? ps.car.mesh : player).position; // inside a building, cops wait at its door
const hiddenUnderwater = () => ps.mode === 'swim' && player.position.y < WATER_Y - 1.6;
function makeCop(x, z) {
  const m = makeHuman(0x1f3a8a, 0x111827);
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(.13, .13, .09, 14), std(0x111827)); cap.position.set(0, 1.86, 0); m.add(cap);
  const brim = box(.2, .02, .12, std(0x111827)); brim.position.set(0, 1.82, .12); m.add(brim);
  const g = makeGun(m.userData.parts.handR);
  m.position.set(x, .2, z);
  const n = { type: 'npc', cop: true, mesh: m, dir: 0, timer: 0, phase: 0, knock: 0, vel: new THREE.Vector3(), fear: 0, dead: false, shootCd: rnd(.5, 1.5), gun: g };
  m.userData.ent = n; npcs.push(n);
}
function spawnPoliceCar() {
  const T = targetPos();
  for (let i = 0; i < 40; i++) {
    const x = X0 + 40 * Math.floor(rnd(0, 9)), z = Z0 + 40 * Math.floor(rnd(0, 11)), d = Math.hypot(x - T.x, z - T.z);
    if (d < 60 || d > 140) continue;
    const c = addCar(x, z, false, pick(DIRS), 'sedan');
    c.police = true; c.hp = 8; c.deployed = false; c.direct = false; c.bodyMat.color.set(0xf4f4f4);
    const stripe = box(1.98, .22, 3, std(0x1f3a8a)); stripe.position.set(0, .62, -.1); c.mesh.add(stripe);
    const bar = box(1.1, .08, .3, std(0x111111)); bar.position.set(0, c.mesh.userData.roofY + .1, -.25); c.mesh.add(bar);
    c.lights = [0xff2030, 0x2050ff].map((col, j) => {
      const l = new THREE.Mesh(new THREE.BoxGeometry(.5, .14, .26), new THREE.MeshBasicMaterial({ color: col }));
      l.position.set(j ? .27 : -.27, c.mesh.userData.roofY + .2, -.25); c.mesh.add(l); return l;
    });
    return;
  }
}
export function policeCar(c, dt, t) {
  const on = Math.floor(t * 6) % 2;
  c.lights[0].material.color.set(on ? 0xff2030 : 0x330000).multiplyScalar(on ? 4 : 1); c.lights[1].material.color.set(on ? 0x000033 : 0x2050ff).multiplyScalar(on ? 1 : 4);
  const T = targetPos(), pos = c.mesh.position, dist = Math.hypot(T.x - pos.x, T.z - pos.z);
  const chasing = stars() > 0 && T.x < SHORE + 2; // they can't follow you into the sea
  if (!c.direct && chasing && dist < 30) c.direct = true;
  if (c.direct) {
    let goal = T;
    if (!chasing || dist > 45) { // drive back to the nearest intersection, then rejoin the road grid
      goal = new THREE.Vector3(clamp(Math.round((pos.x - X0) / 40) * 40 + X0, X0, X1), 0, clamp(Math.round((pos.z - Z0) / 40) * 40 + Z0, Z0, Z1));
      if (Math.hypot(goal.x - pos.x, goal.z - pos.z) < 3) { c.direct = false; c.lx = goal.x; c.lz = goal.z; c.dir = pick(DIRS); return; }
    }
    const want = Math.atan2(goal.x - pos.x, goal.z - pos.z), diff = Math.atan2(Math.sin(want - c.heading), Math.cos(want - c.heading));
    c.heading += clamp(diff, -2.5 * dt, 2.5 * dt);
    const stop = chasing && ps.mode !== 'car' && dist < 10;
    c.speed += ((stop ? 0 : chasing ? 28 : 12) - c.speed) * Math.min(1, dt * 2);
    pos.x += Math.sin(c.heading) * c.speed * dt; pos.z += Math.cos(c.heading) * c.speed * dt;
    if (collide(pos, 1.7)) c.speed *= .5;
    for (const o of cars) if (o !== c && o !== ps.car) { // don't pile up on other cars
      tmp.set(pos.x - o.mesh.position.x, 0, pos.z - o.mesh.position.z); const d = tmp.length();
      if (d < 3.6 && d > 0) pos.addScaledVector(tmp.normalize(), 3.6 - d);
    }
    pos.x = Math.min(pos.x, SHORE - 3);
    c.mesh.rotation.y = c.heading;
    if (stop && !c.deployed && c.speed < 3) {
      c.deployed = true;
      for (const s of [-1, 1]) makeCop(pos.x + Math.cos(c.heading) * 2.4 * s, pos.z - Math.sin(c.heading) * 2.4 * s);
    }
    if (ps.mode === 'car' && dist < 3.8) { // ramming you
      tmp.set(T.x - pos.x, 0, T.z - pos.z).normalize(); T.addScaledVector(tmp, 3.8 - dist); c.speed *= -.3;
      if (hurtCd <= 0) { crash(); ps.health -= 6; hurtCd = .8; burst(T.clone().setY(1), 0xffd080, 8, 4); }
    }
  } else {
    // follow the roads, turning toward you at each intersection (shortcut: ignores other traffic)
    const [dx, dz] = c.dir, axis = dx ? 'lx' : 'lz', d = dx || dz, prev = c[axis];
    c.speed += ((chasing ? 24 : 10) - c.speed) * Math.min(1, dt * 1.5);
    const next = prev + d * c.speed * dt;
    if (Math.floor((prev - X0) / 40) !== Math.floor((next - X0) / 40)) {
      c[axis] = 40 * Math.max(Math.floor((prev - X0) / 40), Math.floor((next - X0) / 40)) + X0;
      const opts = DIRS.filter(([ex, ez]) => c.lx + ex * 40 >= X0 && c.lx + ex * 40 <= X1 && c.lz + ez * 40 >= Z0 && c.lz + ez * 40 <= Z1);
      const score = ([ex, ez]) => Math.hypot(c.lx + ex * 40 - T.x, c.lz + ez * 40 - T.z) + (ex === -dx && ez === -dz ? 30 : 0);
      c.dir = chasing ? opts.sort((a, b) => score(a) - score(b))[0] : pick(opts);
      c.lx += c.dir[0] * .01; c.lz += c.dir[1] * .01;
    } else c[axis] = next;
    c.heading = Math.atan2(c.dir[0], c.dir[1]);
    pos.set(c.lx, 0, c.lz);
    c.mesh.rotation.y += Math.atan2(Math.sin(c.heading - c.mesh.rotation.y), Math.cos(c.heading - c.mesh.rotation.y)) * Math.min(1, dt * 8);
  }
}
export function copAI(n, dt) {
  const m = n.mesh, T = targetPos(), dx = T.x - m.position.x, dz = T.z - m.position.z, dist = Math.hypot(dx, dz);
  const arresting = stars() <= 1 && ps.mode === 'foot';
  n.dir = Math.atan2(dx, dz); m.rotation.y = n.dir;
  const sp = dist > (arresting ? 1 : 9) ? 5.5 : 0;
  m.position.x += Math.sin(n.dir) * sp * dt; m.position.z += Math.cos(n.dir) * sp * dt;
  collide(m.position, .4); m.position.x = Math.min(m.position.x, SHORE - 1);
  n.phase += dt * sp * 1.8; animHuman(m, n.phase, sp ? 1 : 0);
  m.userData.parts.armR.rotation.x = -Math.PI / 2; m.userData.parts.elbowR.rotation.x = 0;
  n.shootCd -= dt;
  if (!arresting && !ps.inside && stars() >= 2 && dist < 32 && !hiddenUnderwater() && n.shootCd <= 0) {
    n.shootCd = rnd(1.2, 2);
    n.gun.getWorldPosition(tmp);
    const hit = Math.random() < .12 + stars() * .05;
    const end = T.clone(); end.y += 1.2;
    if (!hit) end.add(new THREE.Vector3(rnd(-2, 2), rnd(-1, 1), rnd(-2, 2)));
    tracer(tmp.clone(), end); gunshot(.35 * clamp(1 - dist / 60, .15, 1));
    if (hit) { tone(200, .1, { type: 'square', vol: .08 }); ps.health -= ps.mode === 'car' ? 3 : 5; burst(end, 0xff4060, 4, 3); }
  }
  if (arresting && dist < 1.4) arrest();
}
export function clearPolice() {
  heat = 0; lostT = 0; policeSpawnT = 0;
  for (const c of cars) if (c.police) scene.remove(c.mesh);
  for (const n of npcs) if (n.cop) scene.remove(n.mesh);
  cars.splice(0, cars.length, ...cars.filter(c => !c.police));
  npcs.splice(0, npcs.length, ...npcs.filter(n => !n.cop));
}
function arrest() {
  const fine = Math.floor(ps.money * .25); ps.money -= fine;
  chord([392, 330, 262], .22, { type: 'square', vol: .1, dur: .4 });
  ps.dead = true; document.exitPointerLock?.();
  $('sub').textContent = `Arrested! You paid a $${fine.toLocaleString()} fine.`; $('play').textContent = 'Continue'; $('screen').style.display = 'grid';
}
let lastStars = 0;
export function updateWanted(dt, P) {
  hurtCd -= dt;
  seen = stars() > 0 && !hiddenUnderwater() &&
    (cars.some(c => c.police && !c.dead && c.mesh.position.distanceTo(P) < 60) ||
     npcs.some(n => n.cop && !n.dead && n.knock <= 0 && n.mesh.position.distanceTo(P) < 60));
  if (seen) lostT = 0;
  else if (heat > 0 && (lostT += dt) > 10) { heat = Math.max(0, stars() - 1); lostT = 0; }
  if (stars() > 0 && (policeSpawnT -= dt) <= 0 && cars.filter(c => c.police && !c.dead).length < Math.min(1 + stars(), 5)) { spawnPoliceCar(); policeSpawnT = 4; }
  const far = stars() ? 180 : 80;
  for (let i = cars.length - 1; i >= 0; i--) if (cars[i].police && cars[i].mesh.position.distanceTo(P) > far) { scene.remove(cars[i].mesh); cars.splice(i, 1); }
  for (let i = npcs.length - 1; i >= 0; i--) if (npcs[i].cop && npcs[i].mesh.position.distanceTo(P) > far) { scene.remove(npcs[i].mesh); npcs.splice(i, 1); }
  if (stars() > lastStars) { tone(880, .12, { type: 'square', vol: .09 }); tone(880, .12, { type: 'square', vol: .09, delay: .18 }); }
  else if (stars() < lastStars) tone(660, .3, { to: 440, type: 'triangle', vol: .1 });
  lastStars = stars();
  const html = [0, 1, 2, 3, 4].map(i => `<span class="${i < stars() ? 'on' : 'off'}">★</span>`).join('');
  const key = html + seen;
  if (key !== starsHtml) { starsHtml = key; $('stars').innerHTML = html; $('stars').className = stars() && !seen ? 'flash' : ''; }
}
