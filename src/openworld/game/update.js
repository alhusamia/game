// Per-frame update: movement, driving, swimming, wanted level, HUD.
import * as THREE from 'three';
import { aiCar, animCar, cars, setCarLights } from '../actors/cars.js';
import { animHuman, npcs } from '../actors/people.js';
import { city, engine, siren, waves } from '../audio/ambience.js';
import { AC, chord, noise, out, tone } from '../audio/sound.js';
import { SEABED, SEA_X1, SHORE, WATER_Y, X0, X1, Z0, Z1 } from '../config.js';
import { ps } from '../core/state.js';
import { $, clamp, rnd } from '../core/util.js';
import { k, tap } from '../input/input.js';
import { camGoal, fwd, move, right } from '../main.js';
import { player, spawn } from '../player/player.js';
import { shoot, tmp, tmp2 } from '../player/shooting.js';
import { clearPolice, copAI, crime, policeCar, stars, updateWanted } from '../police/wanted.js';
import { burst, knock, scare, updateFx } from '../render/effects.js';
import { camera, headlight, scene } from '../render/scene.js';
import { clock, tod, updateSky } from '../render/sky.js';
import { drawMap } from '../ui/minimap.js';
import { chests, updateCity } from '../world/city.js';
import { collide } from '../world/collision.js';
import { BASE_Y, NAMES, clampCam, interiorAction, leave, updateInterior } from '../world/interiors.js';

let lastStep = 0;
export function gunshot(vol = .45) { noise(.2, { freq: 3200, to: 300, vol }); tone(120, .15, { to: 50, vol: vol * .8 }); }
export function crash(vol = .4) { noise(.45, { freq: 1500, to: 200, vol }); tone(80, .3, { to: 40, vol: vol * .8 }); }
export function respawn() {
  leave(); clearPolice();
  ps.drunk = 0; ps.dead = false; ps.health = 100; ps.oxy = 1; ps.mode = 'foot'; ps.car = null; player.visible = true;
  player.position.copy(spawn); ps.vy = 0; player.rotation.x = 0;
}

export function update(dt, t) {
  fwd.set(-Math.sin(ps.yaw), 0, -Math.cos(ps.yaw)); right.set(Math.cos(ps.yaw), 0, -Math.sin(ps.yaw));
  const ix = (k('KeyD') ? 1 : 0) - (k('KeyA') ? 1 : 0), iz = (k('KeyW') ? 1 : 0) - (k('KeyS') ? 1 : 0);
  const P = player.position, parts = player.userData.parts;
  let prompt = '';

  if (ps.mode === 'foot') {
    move.set(0, 0, 0).addScaledVector(fwd, iz).addScaledVector(right, ix);
    const moving = move.lengthSq() > 0; if (moving) move.normalize();
    const running = k('ShiftLeft', 'ShiftRight');
    if (tap('KeyC', 'ControlLeft') && running && moving && ps.onGround && ps.slideT <= 0) { ps.slideT = .8; ps.slideDir.copy(move); noise(.75, { freq: 2600, to: 500, type: 'bandpass', vol: .16 }); }
    let speed = running ? 10 : 4.5;
    if (ps.slideT > 0) { ps.slideT -= dt; move.copy(ps.slideDir); speed = 4 + 12 * (ps.slideT / .8); }
    else if (!moving) speed = 0;
    P.addScaledVector(move, speed * dt);
    collide(P, .4, ps.inside?.room.colliders);
    if (tap('Space') && ps.onGround) { ps.vy = 7.5; ps.onGround = false; tone(260, .15, { to: 480, type: 'triangle', vol: .06 }); }
    ps.vy -= 22 * dt; P.y += ps.vy * dt;
    const ground = ps.inside ? BASE_Y : P.x < X1 + 5 ? .2 : 0;
    if (P.y <= ground) { P.y = ground; ps.vy = 0; ps.onGround = true; }
    if (P.x > SHORE) { ps.mode = 'swim'; ps.vy = 0; noise(.9, { freq: 1600, to: 250, vol: .35 }); }

    const aiming = ps.firing || ps.fireCd > 0;
    if (aiming) ps.facing = ps.yaw + Math.PI; else if (moving) ps.facing = Math.atan2(move.x, move.z);
    player.rotation.y += Math.atan2(Math.sin(ps.facing - player.rotation.y), Math.cos(ps.facing - player.rotation.y)) * Math.min(1, dt * 14);
    player.rotation.x = ps.slideT > 0 ? -1.1 : 0;
    ps.phase += dt * speed * 1.7;
    if (Math.floor(ps.phase / Math.PI) !== lastStep) { lastStep = Math.floor(ps.phase / Math.PI); if (ps.onGround && speed && ps.slideT <= 0) noise(.06, { freq: running ? 1800 : 1200, type: 'bandpass', vol: running ? .12 : .07, q: 1.5 }); }
    animHuman(player, ps.phase, ps.slideT > 0 ? .9 : speed ? clamp(speed / 10, .4, 1) : 0);
    if (aiming) { parts.armR.rotation.x = -Math.PI / 2 - ps.pitch; parts.elbowR.rotation.x = 0; }
    if (ps.punchT > 0) { ps.punchT -= dt; parts.armL.rotation.x = -Math.PI / 2; parts.elbowL.rotation.x = 0; }

    ps.fireCd -= dt;
    if (ps.firing && ps.fireCd <= 0 && !ps.inside) { shoot(); ps.fireCd = .14; } // no gunfire indoors
    if (tap('KeyF') && !ps.inside) {
      noise(.15, { freq: 1000, to: 400, type: 'bandpass', vol: .12 });
      ps.punchT = .25;
      const face = new THREE.Vector3(Math.sin(player.rotation.y), 0, Math.cos(player.rotation.y));
      for (const n of npcs) {
        tmp.subVectors(n.mesh.position, P); tmp.y = 0;
        if (tmp.length() < 2.4 && tmp.normalize().dot(face) > .3) knock(n, tmp, 9);
      }
    }
    const near = cars.filter(c => !c.dead && c.mesh.position.distanceTo(P) < 3.8).sort((a, b) => a.mesh.position.distanceTo(P) - b.mesh.position.distanceTo(P))[0];
    const act = interiorAction(P);
    if (act) { prompt = act.text; if (tap('KeyE')) act.run(); }
    else if (near) {
      prompt = 'Press E to drive';
      if (tap('KeyE')) { if (near.police) { near.police = false; crime(1); } ps.mode = 'car'; ps.car = near; ps.car.ai = false; tone(150, .08, { vol: .2 }); tone(120, .08, { vol: .2, delay: .12 }); noise(.5, { freq: 200, to: 900, vol: .15, delay: .2 }); ps.car.heading = ps.car.mesh.rotation.y; player.visible = false; scare(P, 10); }
    }
    camGoal.copy(P).addScaledVector(fwd, -5.5 * Math.cos(ps.pitch)).add(right.clone().multiplyScalar(1.2));
    camGoal.y = P.y + 2.4 - Math.sin(ps.pitch) * 5.5;
    if (ps.inside) clampCam(camGoal);
    camera.position.lerp(camGoal, Math.min(1, dt * 14));
    tmp.copy(P).addScaledVector(fwd, 10).add(right.clone().multiplyScalar(1.2)); tmp.y = P.y + 1.6 + Math.sin(ps.pitch) * 10;
    camera.lookAt(tmp);
  } else if (ps.mode === 'swim') {
    move.set(0, 0, 0).addScaledVector(fwd, iz).addScaledVector(right, ix);
    const moving = move.lengthSq() > 0; if (moving) move.normalize();
    P.addScaledVector(move, (k('ShiftLeft') ? 6.5 : 3.5) * dt);
    const surface = WATER_Y - 1.1;
    if (k('KeyC', 'ControlLeft')) P.y -= 4 * dt; else if (k('Space')) P.y += 4 * dt; else P.y += .35 * dt;
    P.y = clamp(P.y, SEABED + .4, surface);
    if (P.y < -1.5 && P.x < SHORE + .6) P.x = SHORE + .6;
    P.x = clamp(P.x, X0, SEA_X1 - 2); P.z = clamp(P.z, Z0 + 1, Z1 - 1);
    if (P.x < SHORE && P.y >= surface - .3) { ps.mode = 'foot'; P.y = .5; noise(.4, { freq: 1200, to: 400, vol: .2 }); }
    if (P.y < surface - .5 && Math.random() < dt * 2) tone(400 + Math.random() * 500, .08, { to: 1300, vol: .04 }); // bubbles
    if (moving) ps.facing = Math.atan2(move.x, move.z);
    player.rotation.y += Math.atan2(Math.sin(ps.facing - player.rotation.y), Math.cos(ps.facing - player.rotation.y)) * Math.min(1, dt * 6);
    player.rotation.x = 1.3; ps.phase += dt * 6; animHuman(player, ps.phase, .5);
    if (P.y < surface - .5) { ps.oxy -= dt / 25; } else ps.oxy = Math.min(1, ps.oxy + dt / 2);
    if (ps.oxy <= 0) { ps.oxy = 0; ps.health -= 12 * dt; }
    for (let i = chests.length - 1; i >= 0; i--) if (chests[i].position.distanceTo(P) < 2.2) {
      ps.money += 500; chord([988, 1319, 1568, 1976], .07, { type: 'triangle', vol: .2 }); burst(chests[i].position, 0xffd43b, 24, 5); scene.remove(chests[i]); chests.splice(i, 1);
    }
    camGoal.copy(P).addScaledVector(fwd, -6 * Math.cos(ps.pitch)); camGoal.y = P.y + 2 - Math.sin(ps.pitch) * 6;
    camera.position.lerp(camGoal, Math.min(1, dt * 10));
    tmp.copy(P).addScaledVector(fwd, 10); tmp.y = P.y + 1 + Math.sin(ps.pitch) * 10; camera.lookAt(tmp);
  } else if (ps.mode === 'car') {
    const c = ps.car;
    if (k('KeyW')) c.speed = Math.min(40, c.speed + 20 * dt);
    else if (k('KeyS')) c.speed = c.speed > 0 ? c.speed - 35 * dt : Math.max(-12, c.speed - 14 * dt);
    else c.speed *= 1 - .7 * dt;
    if (k('Space')) c.speed *= 1 - 3 * dt;
    c.heading += ix * -1 * dt * 2 * clamp(c.speed / 12, -1, 1);
    const cf = tmp2.set(Math.sin(c.heading), 0, Math.cos(c.heading));
    const pos = c.mesh.position;
    pos.addScaledVector(cf, c.speed * dt);
    if (collide(pos, 1.7)) { if (Math.abs(c.speed) > 12) { burst(pos.clone().addScaledVector(cf, 2).setY(1), 0xffffff, 8, 4); crash(); } c.speed *= -.3; }
    if (pos.x > SHORE - 3) { pos.x = SHORE - 3; c.speed = 0; }
    for (const o of cars) if (o !== c) {
      tmp.subVectors(o.mesh.position, pos); tmp.y = 0; const d = tmp.length();
      if (d < 3.6) { pos.addScaledVector(tmp.normalize(), -(3.6 - d)); if (Math.abs(c.speed) > 10) { burst(pos.clone().setY(1), 0xffd080, 6, 4); crash(.3); } c.speed *= -.3; }
    }
    for (const n of npcs) {
      tmp.subVectors(n.mesh.position, pos); tmp.y = 0;
      if (!n.dead && n.knock <= 0 && tmp.length() < 2.4 && Math.abs(c.speed) > 4) knock(n, tmp.add(cf.clone().multiplyScalar(2)), Math.abs(c.speed) * .7);
      else if (tmp.length() < 12 && Math.abs(c.speed) > 6) n.fear = Math.max(n.fear, 2);
    }
    c.mesh.rotation.y = c.heading; c.mesh.rotation.z = -ix * clamp(c.speed / 40, -1, 1) * .05;
    animCar(c, dt, -ix, (k('KeyS') && c.speed > 0) || k('Space'));
    headlight.intensity = tod.night * 90; headlight.position.copy(pos).addScaledVector(cf, 2.4).setY(.9);
    headlight.target.position.copy(pos).addScaledVector(cf, 22).setY(0);
    P.copy(pos);
    prompt = 'E: get out · Space: handbrake';
    if (tap('KeyE')) {
      ps.mode = 'foot'; player.visible = true; ps.car = null; headlight.intensity = 0; animCar(c, 0); tone(150, .08, { vol: .2 });
      P.copy(pos).add(new THREE.Vector3(Math.cos(c.heading), 0, -Math.sin(c.heading)).multiplyScalar(2.4)); P.y = .2;
      collide(P, .4); ps.facing = player.rotation.y = c.heading;
    }
    camGoal.copy(pos).addScaledVector(cf, -10).setY(pos.y + 4.5);
    camera.position.lerp(camGoal, Math.min(1, dt * 5));
    camera.lookAt(tmp.copy(pos).addScaledVector(cf, 5).setY(1.5));
    ps.yaw = c.heading + Math.PI; // keeps camera direction when you step out
  }

  // world simulation
  updateWanted(dt, ps.inside ? ps.inside.door.pos : P);
  for (const c of cars) { if (c.ai && !c.dead) aiCar(c, dt); else if (c.police && !c.dead && c !== ps.car) { policeCar(c, dt, t); animCar(c, dt); } }
  updateInterior(dt, t);
  for (const n of npcs) {
    const m = n.mesh;
    if (n.dead) { m.rotation.x += (-Math.PI / 2 - m.rotation.x) * Math.min(1, dt * 8); m.position.y = .25; continue; }
    if (n.knock > 0) {
      n.knock -= dt; m.position.addScaledVector(n.vel, dt); n.vel.multiplyScalar(1 - 2.5 * dt); n.vel.y -= 14 * dt;
      m.position.y = Math.max(.2, m.position.y + n.vel.y * dt); collide(m.position, .4);
      m.rotation.x += (-Math.PI / 2 - m.rotation.x) * Math.min(1, dt * 10); continue;
    }
    m.rotation.x = 0; m.position.y = .2;
    if (n.cop && stars() > 0) { copAI(n, dt); if (ps.dead) return; continue; }
    n.fear -= dt; n.timer -= dt;
    if (n.fear > 0) n.dir = Math.atan2(m.position.x - P.x, m.position.z - P.z);
    else if (n.timer < 0) { n.dir += rnd(-2, 2); n.timer = rnd(2, 6); }
    const sp = n.fear > 0 ? 5.5 : 1.4;
    m.position.x += Math.sin(n.dir) * sp * dt; m.position.z += Math.cos(n.dir) * sp * dt;
    if (collide(m.position, .4) || m.position.x > SHORE - 2) { n.dir += Math.PI + rnd(-.5, .5); m.position.x = Math.min(m.position.x, SHORE - 2); }
    m.rotation.y = n.dir; n.phase += dt * sp * 1.8; animHuman(m, n.phase, sp > 2 ? 1 : .5);
  }
  for (const ch of chests) ch.rotation.y += dt;
  updateFx(dt);

  // sky, sun (follows the player so shadows stay crisp), night lights
  const under = camera.position.y < WATER_Y && !ps.inside;
  updateSky(dt, P, under, !!ps.inside); updateCity(dt, t, tod.night); setCarLights(tod.night);
  if (ps.drunk > 0) { ps.drunk -= dt; const a = Math.min(1, ps.drunk / 6); camera.rotation.z += Math.sin(t * 1.3) * .07 * a; camera.fov = 68 + Math.sin(t * .9) * 4 * a; camera.updateProjectionMatrix(); }
  // ambience: muffled underwater, waves near the beach, city hum, engine, siren
  out.frequency.setTargetAtTime(under ? 500 : 20000, AC.currentTime, .1);
  const sea = clamp(1 - (130 - P.x) / 90, 0, 1), swell = .6 + .4 * Math.sin(t * .8);
  waves.set(ps.inside ? 0 : .14 * sea * swell, 300 + 250 * swell); city.set(ps.inside ? .008 : P.x < X1 ? .05 : .015);
  engine.set(ps.mode === 'car' ? .07 : 0, 300 + Math.abs(ps.car?.speed || 0) * 25, 45 + Math.abs(ps.car?.speed || 0) * 3);
  let dn = 999; for (const c of cars) if (c.police && !c.dead) dn = Math.min(dn, c.mesh.position.distanceTo(P));
  siren.set(stars() && dn < 130 ? .1 * (1 - dn / 130) : 0, 3000, 825 + 175 * Math.sin(t * 5));

  if (ps.health <= 0) {
    tone(300, 1.3, { to: 55, type: 'sawtooth', vol: .2 });
    ps.dead = true; document.exitPointerLock?.();
    $('sub').textContent = 'You blacked out…'; $('play').textContent = 'Respawn'; $('screen').style.display = 'grid';
  }
  $('money').textContent = '$' + ps.money.toLocaleString();
  $('hp').style.width = clamp(ps.health, 0, 100) + '%';
  $('oxyWrap').style.display = ps.mode === 'swim' ? 'block' : 'none'; $('oxy').style.width = ps.oxy * 100 + '%';
  $('info').textContent = ps.mode === 'car' ? `${Math.round(Math.abs(ps.car.speed) * 3.6)} km/h` : `Chests left: ${chests.length}`;
  $('clock').textContent = clock();
  $('place').textContent = ps.inside ? NAMES[ps.inside.door.type].replace(/^the /, '') : ps.mode === 'swim' ? 'Coral Reef' : P.x > X1 + 4 ? 'Coral Beach' : 'Downtown';
  $('cross').style.display = ps.mode === 'foot' ? 'block' : 'none';
  $('prompt').style.display = prompt ? 'block' : 'none'; $('prompt').textContent = prompt;
  drawMap();
}
