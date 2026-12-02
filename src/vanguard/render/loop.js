// Frame loop: fixed-step simulation, camera, viewmodel animation, adaptive resolution, rendering.
import * as THREE from 'three';
import { pad } from '../audio/sound.js';
import { MOVE } from '../config/tuning.js';
import { S } from '../core/settings.js';
import { match, view } from '../core/state.js';
import { $, DEG, V3, clamp, lerp, rnd } from '../core/util.js';
import { chars, eye, player } from '../game/characters.js';
import { KS, booms } from '../game/killstreaks.js';
import { G, POSE, W, rifle } from '../game/loadout.js';
import { H, step } from '../game/sim.js';
import { decals, parts, shells, tracers } from './fx.js';
import { heroCam, heroRifle, heroScene } from './hero.js';
import { camera, composer, flashLight, hipVfov, renderer, scene } from './scene.js';
import { poseSoldier } from './soldiers.js';
import { flash, vm, vmCam, vmScene } from './viewmodel.js';
import { updateHUD } from '../ui/hud.js';
import { dust } from '../world/dressing.js';

addEventListener('resize', () => {
  renderer.setSize(innerWidth, innerHeight); composer.setSize(innerWidth, innerHeight);
  for (const c of [camera, vmCam, heroCam]) { c.aspect = innerWidth / innerHeight; c.updateProjectionMatrix(); }
});

// =====================================================================
// RENDER LOOP
// =====================================================================
const clock = new THREE.Clock();
let acc = 0, bobT = 0, camY = 1.68, lastHud = '';
// adaptive resolution: if frames get slow (< ~45 fps) render fewer pixels, then creep back up once it is smooth again
const DYN = { scale: 1, max: Math.min(devicePixelRatio, 1.5), ema: 16, t: 0 };
function adaptRes(dt) {
  DYN.ema += (dt * 1000 - DYN.ema) * .05; if ((DYN.t += dt) < 1) return; DYN.t = 0;
  const s = clamp(DYN.ema > 22 ? DYN.scale - .1 : DYN.ema < 17.5 ? DYN.scale + .05 : DYN.scale, .55, 1);
  if (Math.abs(s - DYN.scale) < .01) return;
  DYN.scale = s; renderer.setPixelRatio(DYN.max * s); composer.setPixelRatio(DYN.max * s);
}
renderer.setAnimationLoop(() => {
  const dt = Math.min(clock.getDelta(), .05), menu = match.state === 'deploy' || match.state === 'loading';
  if (!menu) adaptRes(dt);
  pad.forEach((p, i) => p(menu || match.state === 'results' ? [.035, .02, .025, .01][i] : 0));
  if (menu) {
    heroRifle.rotation.y += dt * .2; heroRifle.position.y = .52 + Math.sin(clock.elapsedTime * 1.5) * .01;
    renderer.autoClear = true; renderer.setClearColor(0x08090B); renderer.render(heroScene, heroCam); return;
  }
  if (!match.paused && match.state !== 'results') { acc += dt; while (acc >= H) { step(H); acc -= H; } }
  const P = player;
  // camera
  if (KS.chopper && P.alive) { // on-rails orbit 32 m above Foundry
    const c = KS.chopper; camera.position.set(Math.cos(c.ang) * 24, 32 + Math.sin(c.ang * 2) * 1.5, Math.sin(c.ang) * 20);
    camera.rotation.set(c.pitch + (view.shake ? rnd(-1, 1) * view.shake * .002 : 0), c.yaw, 0);
    $('chopInfo').textContent = `${Math.ceil(c.t)} s · ${c.ammo}`;
  } else if (P.alive) {
    view.deathCam = null; camY = lerp(camY, P.h - .12, Math.min(1, dt * 14));
    camera.position.set(P.pos.x, P.pos.y + camY, P.pos.z);
    camera.rotation.set(P.pitch + (view.shake ? rnd(-1, 1) * view.shake * .003 : 0), P.yaw + (view.shake ? rnd(-1, 1) * view.shake * .003 : 0), 0);
  } else if (view.deathCam) {
    const kp = eye(view.deathCam.killer); camera.position.lerp(view.deathCam.from.clone().add(new V3(0, 1.2, 0)), dt * 2); camera.lookAt(kp);
  }
  view.shake = Math.max(0, view.shake - dt * 4);
  const ads = 1 - Math.pow(1 - W.ads, 2);
  camera.fov = lerp(hipVfov(), hipVfov() * G.adsFovRatio, ads); camera.updateProjectionMatrix();
  const scoped = G.scope && W.ads > .85 && P.alive; $('scope').style.display = scoped ? 'block' : 'none';

  // viewmodel pose: hip/ads/sprint + sway + bob + kick + reload
  const sp = Math.hypot(P.vel.x, P.vel.z); bobT += dt * (sp > .5 && P.onGround ? 8 * (sp / MOVE.walk) * .8 : 0);
  view.swayX *= Math.pow(.0001, dt * 1.6); view.swayY *= Math.pow(.0001, dt * 1.6);
  const sprintK = P.sprinting ? 1 : 0; vm.userData.sprint = lerp(vm.userData.sprint || 0, sprintK, dt * 10);
  const s = vm.userData.sprint, amp = (1 - ads * .85) * Math.min(sp / MOVE.walk, 1.5) * .012;
  const pose = [0, 1, 2].map(i => lerp(lerp(POSE.hip[i], POSE.ads[i], ads), POSE.sprint[i], s));
  W.kick = Math.max(0, W.kick - dt / .09);
  const sw = W.switchT > 0 ? Math.sin((1 - W.switchT / W.switchDur) * Math.PI) : 0; // lower then raise while swapping
  rifle.position.set(pose[0] + view.swayX + Math.sin(bobT) * amp, pose[1] + view.swayY - Math.abs(Math.cos(bobT)) * amp - sw * .3, pose[2] + W.kick * .04 * (1 - ads * .5));
  const hr = rifle.userData.hipRot || [0, 0, 0], hk = (1 - ads) * (1 - s), lat = (P.vel.x * Math.cos(P.yaw) - P.vel.z * Math.sin(P.yaw)) / MOVE.sprint, inert = 1 - ads * .8;
  let rx = W.kick * 1.5 * DEG + hr[0] * hk + view.swayY * 1.2 * inert, rz = s * .44 + hr[2] * hk - lat * .06 * inert + view.swayX * .8 * inert, ry = s * .6 + hr[1] * hk + view.swayX * 1.5 * inert; // canted at the hip, lags behind turns, leans into strafes
  if (W.reloadT > 0) { const pr = 1 - W.reloadT / W.reloadDur, d = Math.sin(Math.min(pr, 1) * Math.PI); rx -= d * .35; rz += d * .5; rifle.position.y -= d * .06;
    rifle.userData.mag.position.y = rifle.userData.magY - (G.id !== 'sg' && pr > .15 && pr < G.magInAt ? Math.sin((pr - .15) / (G.magInAt - .15) * Math.PI) * .25 : 0);
    rifle.userData.ch.position.z = rifle.userData.chZ + (W.reloadEmpty && pr > .85 && pr < .95 ? .06 : 0); }
  else { rifle.userData.mag.position.y = rifle.userData.magY; rifle.userData.ch.position.z = rifle.userData.chZ + (G.id === 'pistol' ? W.kick * .02 : 0); }
  if (G.id === 'sr' && W.reloadT <= 0) { const k = Math.sin(clamp(W.fireCd / (60 / G.rpm), 0, 1) * Math.PI); rifle.userData.ch.position.z = rifle.userData.chZ + k * .055; rifle.userData.ch.rotation.z = k * 1.1; } // work the bolt
  if (G.id === 'sg') { const c = clamp(W.fireCd / (60 / G.rpm), 0, 1); rifle.userData.mag.position.z = rifle.userData.pumpZ + Math.sin(c * Math.PI) * .07; } // pump action
  rifle.rotation.set(rx - sw * .6, ry, rz);
  view.flashT -= dt; if (view.flashT <= 0) flash.visible = false;
  flashLight.intensity = Math.max(0, flashLight.intensity - dt * 150);
  for (const sh of shells) if (sh.visible) { sh.userData.life -= dt; sh.userData.v.y -= 6 * dt; sh.position.addScaledVector(sh.userData.v, dt); sh.rotation.x += dt * 20; if (sh.userData.life <= 0) sh.visible = false; }

  // world fx
  for (const t of tracers) if (t.visible) { t.userData.life -= dt; t.material.opacity = t.userData.life / .06; if (t.userData.life <= 0) t.visible = false; }
  for (const p of parts) if (p.visible) { const u = p.userData; u.life -= dt; u.v.y -= 9 * dt; p.position.addScaledVector(u.v, dt); p.scale.multiplyScalar(.97); if (u.life <= 0) p.visible = false; }
  for (const d of decals) if (d.visible && match.time - d.userData.born > 18) { d.material.opacity = Math.max(0, 1 - (match.time - d.userData.born - 18) / 2); if (d.material.opacity <= 0) d.visible = false; }
  // soldiers
  for (const c of chars) {
    const m = c.mesh; if (!m || !m.visible) continue;
    const u = m.userData;
    if (c.alive) {
      m.position.copy(c.pos); m.rotation.set(0, c.yaw, 0); m.scale.set(1, c.h / MOVE.stand, 1);
      const v = Math.hypot(c.vel.x, c.vel.z), wRun = clamp((v - 3) / 2, 0, 1), wWalk = clamp(v / 1.5, 0, 1) * (1 - wRun);
      u.act.Idle.setEffectiveWeight(1 - wWalk - wRun); u.act.Walk.setEffectiveWeight(wWalk); u.act.Run.setEffectiveWeight(wRun);
      u.mixer.update(dt);
    }
    poseSoldier(c, dt);
    if (!c.alive) continue;
    c.flashT -= dt; const e = c.flashT > 0 ? 0x661111 : c.protectT > 0 ? 0x1a3a66 : 0; for (const mt of u.mats) mt.emissive.setHex(e);
  }
  const dp = dust.geometry.attributes.position; for (let i = 0; i < dp.count; i++) dp.setY(i, (dp.getY(i) + dt * .08) % 7.2); dp.needsUpdate = true;

  renderer.autoClear = true; if (S.gfx) composer.render(dt); else renderer.render(scene, camera);
  for (const sp of booms) if (sp.visible) { sp.userData.life -= dt; sp.material.opacity = sp.userData.life / .45; sp.scale.multiplyScalar(1 + dt * 1.5); if (sp.userData.life <= 0) sp.visible = false; }
  if (P.alive && match.state !== 'results' && !scoped && !KS.chopper) { renderer.autoClear = false; renderer.clearDepth(); renderer.render(vmScene, vmCam); }
  updateHUD(dt);
});
