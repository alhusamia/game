// Frame loop: fixed-step simulation, camera, viewmodel animation, adaptive resolution, rendering.
import * as THREE from 'three';
import { pad } from '../audio/sound.js';
import { MOVE } from '../config/tuning.js';
import { S } from '../core/settings.js';
import { match, view } from '../core/state.js';
import { $, V3, clamp, lerp, rnd } from '../core/util.js';
import { chars, chest, eye, player } from '../game/characters.js';
import { foe } from '../config/modes.js';
import { KS } from '../game/killstreaks.js';
import { G, POSE, W, rifle } from '../game/loadout.js';
import { H, step } from '../game/sim.js';
import { GFX, decals, parts, puff, shell, shells, updateFx } from './fx.js';
import { heroCam, renderHero } from './hero.js';
import { camera, composer, flashLight, hipVfov, renderer, scene } from './scene.js';
import { botRifle, poseSoldier } from './soldiers.js';
import { grenadeAnim, inspectAnim, meleeAnim, reloadAnim, switchAnim } from './reload-anim.js';
import { realOptic, syncReal } from './gun-models.js';
import { poseArms } from './arms.js';
import { fromAngles, los, worldHit } from '../world/collision.js';
import { flash, grenadeArm, knifeArm, vm, vmCam, vmFlashLight, vmScene } from './viewmodel.js';
import { updateHUD } from '../ui/hud.js';
import { killcamCam, killcamScale } from './killcam.js';
import { dust } from '../world/dressing.js';
import { NET } from '../net/net.js';

addEventListener('resize', () => {
  renderer.setSize(innerWidth, innerHeight); composer.setSize(innerWidth, innerHeight);
  for (const c of [camera, vmCam, heroCam]) { c.aspect = innerWidth / innerHeight; c.updateProjectionMatrix(); }
});

// =====================================================================
// RENDER LOOP
// =====================================================================
const clock = new THREE.Clock();
let acc = 0, bobT = 0, camY = 1.68;
// adaptive resolution: if frames get slow (< ~45 fps) render fewer pixels, then creep back up once it is smooth again
const DYN = { scale: 1, max: Math.min(devicePixelRatio, 1.5), ema: 16, t: 0 };
function adaptRes(dt) {
  DYN.ema += (dt * 1000 - DYN.ema) * .05; if ((DYN.t += dt) < 1) return; DYN.t = 0;
  const s = clamp(DYN.ema > 22 ? DYN.scale - .1 : DYN.ema < 17.5 ? DYN.scale + .05 : DYN.scale, .55, 1);
  if (Math.abs(s - DYN.scale) < .01) return;
  DYN.scale = s; composer.setPixelRatio(DYN.max * s); // only the post-processing chain changes resolution; changing the canvas pixel ratio mid-game left the picture stuck in a corner
}
renderer.setAnimationLoop(() => {
  const raw = Math.min(clock.getDelta(), .05), dt = raw * killcamScale(), menu = match.state === 'deploy' || match.state === 'loading'; // killcam: world time slows
  if (!menu) adaptRes(raw);
  pad.forEach((p, i) => p(menu || match.state === 'results' ? [.035, .02, .025, .01][i] : 0));
  if (menu) {
    renderHero(); return; // the deploy screen's enlarged print (render/hero.js)
  }
  if ((!match.paused || NET.on) && match.state !== 'results') { acc += dt; while (acc >= H) { step(H); acc -= H; } } // (an online match keeps running while you're in the pause menu)
  const P = player;
  // camera
  const kcCam = killcamCam(raw); // headshot bullet cam owns the camera
  if (kcCam) { /* render/killcam.js placed it */ }
  else if (KS.missile && P.alive) { const m = KS.missile; camera.position.copy(m.pos); camera.rotation.set(m.pitch, m.yaw, 0); $('chopInfo').textContent = `${Math.max(0, m.pos.y).toFixed(0)} m · ${W.firing ? 'BOOST' : ''}`; }
  else if (KS.chopper && P.alive) { // on-rails orbit 32 m above Foundry
    const c = KS.chopper; camera.position.set(Math.cos(c.ang) * 24, 32 + Math.sin(c.ang * 2) * 1.5, Math.sin(c.ang) * 20);
    camera.rotation.set(c.pitch + (view.shake ? rnd(-1, 1) * view.shake * .002 : 0), c.yaw, 0);
    $('chopInfo').textContent = `${Math.ceil(c.t)} s · ${c.ammo}`;
  } else if (P.alive) {
    view.deathCam = null; camY = lerp(camY, P.h - .12, Math.min(1, dt * 14));
    // feel: landing dip, head bob + roll while moving, lean into strafes and slides, roll punch when hit
    if (P.onGround && !view.wasGround) view.land = clamp(-view.fallV / 9, 0, 1); view.wasGround = P.onGround; if (!P.onGround) view.fallV = P.vy;
    view.land = Math.max(0, view.land - dt * 3); view.punch *= Math.pow(.004, dt); const kd = Math.pow(.0003, dt); view.kickP *= kd; view.kickY *= kd; // hit kick settles in ~250 ms
    const spd = Math.hypot(P.vel.x, P.vel.z), adsK = 1 - Math.pow(1 - W.ads, 2), sprintK = vm.userData.sprint || 0;
    view.bobA = lerp(view.bobA, P.onGround && spd > .5 && W.slideT <= 0 ? (1 - adsK * .8) * Math.min(spd / MOVE.walk, 1.6) : 0, Math.min(1, dt * 8));
    view.slideK = lerp(view.slideK, W.slideT > 0 ? 1 : 0, Math.min(1, dt * 10));
    const latV = (P.vel.x * Math.cos(P.yaw) - P.vel.z * Math.sin(P.yaw)) / MOVE.sprint;
    view.lean = lerp(view.lean, -latV * .03 - view.slideK * .1, Math.min(1, dt * 7));
    const bobY = -Math.abs(Math.sin(bobT)) * .03 * view.bobA, roll = Math.sin(bobT) * (.004 + sprintK * .007) * view.bobA + view.lean + view.punch;
    const eyeP = new V3(P.pos.x, P.pos.y + camY + bobY - view.land * .13, P.pos.z), shx = view.shake ? rnd(-1, 1) * view.shake * .003 : 0, shy = view.shake ? rnd(-1, 1) * view.shake * .003 : 0;
    view.tp = S.cam !== 'fp' && !(G.scope && W.ads > .5); // scoped weapons always aim through the scope
    if (view.tp) { // over-the-shoulder (right side, pulls in when aiming) or chase camera, pulled in front of walls
      const chase = S.cam === 'chase', f = fromAngles(P.yaw, P.pitch), r = new V3(Math.cos(P.yaw), 0, -Math.sin(P.yaw));
      const want = eyeP.clone().addScaledVector(r, chase ? .1 : lerp(.78, .55, adsK)).add(new V3(0, chase ? .55 : .12, 0)).addScaledVector(f, -(chase ? 4.2 : lerp(2.4, 1.3, adsK)));
      const d = want.clone().sub(eyeP), len = d.length(); d.divideScalar(len); const hit = worldHit(eyeP, d, len + .25);
      camera.position.copy(eyeP).addScaledVector(d, hit ? Math.max(.2, hit.t - .25) : len);
      camera.rotation.set(P.pitch + shx + view.kickP, P.yaw + shy + view.kickY, view.lean * .4 + view.punch);
    } else { camera.position.copy(eyeP); camera.rotation.set(P.pitch + shx + view.kickP, P.yaw + shy + view.kickY, roll); }
    if (W.slideT > 0 && P.onGround && (view.slideDustT -= dt) <= 0) { view.slideDustT = .045; puff(new V3(P.pos.x, P.pos.y + .08, P.pos.z), 0xa59e92, { size: .25, grow: 2.2, life: .8, rise: .18, alpha: .4, v: new V3(-P.vel.x * .12, 0, -P.vel.z * .12) }); }
    if (view.land > .55 && view.land < .62) for (let i = 0; i < 3; i++) puff(new V3(P.pos.x + rnd(-.3, .3), P.pos.y + .05, P.pos.z + rnd(-.3, .3)), 0xa59e92, { size: .3, grow: 2, life: .7, rise: .1, alpha: .35 });
  } else if (view.deathCam) {
    const kp = eye(view.deathCam.killer); camera.position.lerp(view.deathCam.from.clone().add(new V3(0, 1.2, 0)), dt * 2); camera.lookAt(kp);
  }
  view.shake = Math.max(0, view.shake - dt * 4);
  const ads = 1 - Math.pow(1 - W.ads, 2);
  if (!kcCam) camera.fov = lerp(hipVfov(), hipVfov() * G.adsFovRatio, ads) + ((vm.userData.sprint || 0) * 4 + view.slideK * 7) * (1 - ads); camera.updateProjectionMatrix(); // speed widens the view
  const scoped = (G.scope || realOptic(G.id)) && W.ads > .85 && P.alive && !kcCam; $('scope').style.display = scoped ? 'block' : 'none'; // (a real model with a built-in optic aims through it too)

  // viewmodel pose: hip/ads/sprint + sway + bob + kick + reload
  const sp = Math.hypot(P.vel.x, P.vel.z); bobT += dt * (sp > .5 && P.onGround ? 8 * (sp / MOVE.walk) * .8 : 0);
  view.swayX *= Math.pow(.0001, dt * 1.6); view.swayY *= Math.pow(.0001, dt * 1.6);
  const sprintK = P.sprinting ? 1 : 0; vm.userData.sprint = lerp(vm.userData.sprint || 0, sprintK, dt * 10);
  const s = vm.userData.sprint, amp = (1 - ads * .85) * Math.min(sp / MOVE.walk, 1.5) * .012;
  const pose = [0, 1, 2].map(i => lerp(lerp(POSE.hip[i], POSE.ads[i], ads), POSE.sprint[i], s));
  W.kick = Math.max(0, W.kick - dt / .09);
  const R = view.rec, n = Math.ceil(dt / .01); // recoil spring (slightly under-damped: a snap back with a hint of settle), sub-stepped to stay stable
  for (let i = 0; i < n; i++) for (const [x, v] of [['z', 'vz'], ['x', 'vx'], ['y', 'vy'], ['r', 'vr']]) { R[v] += (-420 * R[x] - 30 * R[v]) * dt / n; R[x] += R[v] * dt / n; }
  if (W.ejectAt && match.time >= W.ejectAt) { W.ejectAt = 0; shell(GFX[G.id]); } // bolt / pump worked: out comes the case
  rifle.position.set(pose[0] + view.swayX + Math.sin(bobT) * amp - view.slideK * .02, pose[1] + view.swayY - Math.abs(Math.cos(bobT)) * amp + clamp(-P.vy * .004, -.03, .03) * (1 - ads) - view.land * .05 - view.slideK * .03 + R.x * .06, pose[2] + R.z);
  const hr = rifle.userData.hipRot || [0, 0, 0], hk = (1 - ads) * (1 - s), lat = (P.vel.x * Math.cos(P.yaw) - P.vel.z * Math.sin(P.yaw)) / MOVE.sprint, inert = 1 - ads * .8;
  rifle.position.x -= lat * .016 * inert; // the gun lags against a strafe (diagonal runs read as a body moving, not a camera sliding)
  let rx = R.x + hr[0] * hk + view.swayY * 1.2 * inert, rz = s * .44 + hr[2] * hk - lat * .06 * inert + view.swayX * .8 * inert + view.slideK * .35 + Math.cos(bobT * 2) * .035 * s, ry = s * .6 + hr[1] * hk + view.swayX * 1.5 * inert + Math.sin(bobT) * .07 * s; // sprint: the gun swings with the stride // canted at the hip, lags behind turns, leans into strafes
  const ra = reloadAnim(rifle, G, W); // magazine, action and support hand (render/reload-anim.js)
  const sa = switchAnim(rifle, G, W); // putting one gun away, bringing the next up
  const ia = inspectAnim(rifle, G, W); // T: turning the gun over to look at it
  const ma = meleeAnim(W), ga = grenadeAnim(W); // the knife, a grenade throw
  for (const a of [ra, sa, ia, ma, ga]) { rifle.position.x += a[0]; rifle.position.y += a[1]; rifle.position.z += a[2]; rx += a[3]; ry += a[4]; rz += a[5]; }
  if (G.id === 'sr' && W.reloadT <= 0) { const k = Math.sin(clamp(W.fireCd / (60 / G.rpm), 0, 1) * Math.PI); rifle.userData.ch.position.z = rifle.userData.chZ + k * .055; rifle.userData.ch.rotation.z = k * 1.1; } // work the bolt
  if (G.id === 'sg' && W.reloadT <= 0) { const c = clamp(W.fireCd / (60 / G.rpm), 0, 1); rifle.userData.mag.position.z = rifle.userData.pumpZ + Math.sin(c * Math.PI) * .07; } // pump action
  rifle.rotation.set(rx, ry + R.y, rz + R.r); syncReal(rifle); // real model: magazine / bolt follow the animation
  vm.updateMatrixWorld(true); poseArms(rifle, { pistol: G.id === 'pistol' && !(W.reloadT > 0), near: G.id === 'pistol', item: W.meleeT > 0 ? knifeArm : W.grenT > 0 ? grenadeArm : null }); // real arms on the gun (the right hand takes the knife / grenade, the left keeps the lowered gun)
  view.flashT -= dt; if (view.flashT <= 0) flash.visible = false; else if (view.flashT < .018) flash.scale.setScalar(.55); // second frame: the flash already dying
  flashLight.intensity = Math.max(0, flashLight.intensity - dt * 150);
  if (vmFlashLight.intensity > 0) { flash.getWorldPosition(vmFlashLight.position); vmFlashLight.intensity = Math.max(0, vmFlashLight.intensity - dt * 45); }
  for (const sh of shells) if (sh.visible) { const u = sh.userData; u.life -= dt; u.v.y -= 9.8 * dt; sh.position.addScaledVector(u.v, dt); sh.rotation.x += u.w.x * dt; sh.rotation.y += u.w.y * dt; sh.rotation.z += u.w.z * dt; if (u.life <= 0) sh.visible = false; }

  // world fx
  updateFx(dt);
  for (const p of parts) if (p.visible) { const u = p.userData; u.life -= dt; u.v.y -= 9 * dt; p.position.addScaledVector(u.v, dt); p.scale.multiplyScalar(u.shrink ?? .97);
    if (p.position.y < .03 && u.v.y < 0) { p.position.y = .03; u.v.y *= -.3; u.v.x *= .6; u.v.z *= .6; } if (u.life <= 0) p.visible = false; } // debris bounces
  for (const d of decals) if (d.visible && match.time - d.userData.born > 18) { d.material.opacity = Math.max(0, 1 - (match.time - d.userData.born - 18) / 2); if (d.material.opacity <= 0) d.visible = false; }
  // your own soldier, seen in third person: same model as the bots, always shouldering the gun except while sprinting
  const body = view.playerBody;
  if (body && P.alive && !KS.chopper && !KS.missile) {
    const bu = body.userData;
    if (view.tp && P.mesh !== body) { P.mesh = body; body.visible = bu.gun.visible = true; bu.deadT = 0; }
    if (!view.tp && P.mesh === body) { P.mesh = null; body.visible = bu.gun.visible = bu.muzzle.visible = false; }
    if (view.tp && bu.gunId !== G.id) { scene.remove(bu.gun); bu.gun = botRifle(G.id); bu.gunId = G.id; scene.add(bu.gun); }
    P.aimHold = !P.sprinting && W.slideT <= 0; P.slideK = view.slideK;
  }
  // soldiers
  for (const c of chars) {
    const m = c.mesh; if (!m || !m.visible) continue;
    const u = m.userData;
    if (c.alive) {
      const sk = c.slideK || 0; m.position.copy(c.pos); m.position.y -= .42 * sk; m.rotation.set(0, c.yaw, 0); m.scale.set(1, lerp(c.h / MOVE.stand, 1, sk), 1); // sliding: posed low, not squashed
      const v = sk > .5 ? 0 : Math.hypot(c.vel.x, c.vel.z), wRun = clamp((v - 3) / 2, 0, 1), wWalk = clamp(v / 1.5, 0, 1) * (1 - wRun);
      u.act.Idle.setEffectiveWeight(1 - wWalk - wRun); u.act.Walk.setEffectiveWeight(wWalk); u.act.Run.setEffectiveWeight(wRun);
      // directional legs: hips turn toward the actual movement (up to ~65°), backwards plays the cycle in reverse; poseSoldier keeps the torso on the aim
      const fwdV = -c.vel.x * Math.sin(c.yaw) - c.vel.z * Math.cos(c.yaw), sideV = c.vel.x * Math.cos(c.yaw) - c.vel.z * Math.sin(c.yaw), ang = Math.atan2(sideV, fwdV), back = v > .4 && Math.abs(ang) > 1.9;
      u.legYaw = lerp(u.legYaw || 0, v > .4 ? clamp(back ? ang - Math.sign(ang) * Math.PI : ang, -1.15, 1.15) : 0, Math.min(1, dt * 8));
      u.act.Walk.timeScale = u.act.Run.timeScale = back ? -1 : 1;
      u.mixer.update(dt);
    }
    poseSoldier(c, dt);
    // third person: draw an enemy only if your soldier's own eyes could see it (the camera behind your shoulder must not
    // reveal people around corners). Rechecked 10× a second, kept 0.3 s after last sight. Other layers = not drawn, no shadow.
    if (!c.isPlayer) {
      let show = true;
      if (view.tp && P.alive && c.alive && foe(c, P)) {
        if ((u.losT = (u.losT || 0) - dt) <= 0) { u.losT = .1; const e = eye(P); if (los(e, eye(c)) || los(e, chest(c))) u.seenUntil = match.time + .3; }
        show = match.time < (u.seenUntil ?? -1);
      }
      if (u.shown !== show) { u.shown = show; m.traverse(o => o.layers.set(show ? 0 : 1)); }
      u.gun.traverse(o => o.layers.set(show ? 0 : 1)); u.muzzle.traverse(o => o.layers.set(show ? 0 : 1)); // the gun is swapped each match: set every frame
    }
    if (!c.alive) continue;
    c.flashT -= dt; const e = c.flashT > 0 ? 0x2a0707 : c.protectT > 0 ? 0x1a3a66 : 0; for (const mt of u.mats) mt.emissive.setHex(e); // hit: a faint warm tint, the blood and flinch do the talking
  }
  const dp = dust.geometry.attributes.position; for (let i = 0; i < dp.count; i++) dp.setY(i, (dp.getY(i) + dt * .08) % 7.2); dp.needsUpdate = true;

  renderer.autoClear = true; if (S.gfx) composer.render(dt); else renderer.render(scene, camera);
  if (P.alive && !kcCam && match.state !== 'results' && !scoped && !KS.chopper && !KS.missile && !view.tp) { renderer.autoClear = false; renderer.clearDepth(); renderer.render(vmScene, vmCam); }
  updateHUD(dt);
});
