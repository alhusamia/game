// Frame loop: fixed-step simulation, camera, viewmodel animation, adaptive resolution, rendering.
import * as THREE from 'three';
import { pad, setAmbience, setIndoor } from '../audio/sound.js';
import { MAP } from '../world/maps.js';
import { MOVE } from '../config/tuning.js';
import { S, saveS } from '../core/settings.js';
import { match, view } from '../core/state.js';
import { $, V3, clamp, lerp, rnd } from '../core/util.js';
import { chars, chest, eye, player } from '../game/characters.js';
import { MODE_ID, foe } from '../config/modes.js';
import { KS, banner } from '../game/killstreaks.js';
import { G, POSE, W, rifle } from '../game/loadout.js';
import { H, step } from '../game/sim.js';
import { GFX, decals, parts, puff, shell, shells, updateFx } from './fx.js';
import { efkDraw, efkUpdate } from './efk.js';
import { heroCam, renderHero } from './hero.js';
import { renderShowcase } from './showcase.js';
import { camera, composer, flashLight, hipVfov, renderer, scene } from './scene.js';
import { botRifle, poseSoldier } from './soldiers.js';
import { grenadeAnim, inspectAnim, meleeAnim, reloadAnim, switchAnim } from './reload-anim.js';
import { realOptic, syncReal, wearSkin } from './gun-models.js';
import { poseArms } from './arms.js';
import { fromAngles, los, seen, worldHit } from '../world/collision.js';
import { flash, grenadeArm, knifeArm, vm, vmCam, vmFlashLight, vmScene } from './viewmodel.js';
import { updateHUD } from '../ui/hud.js';
import { killcamCam, killcamScale } from './killcam.js';
import { dust } from '../world/dressing.js';
import { NET } from '../net/net.js';
const SKY = new THREE.Vector3(0, 1, 0);

addEventListener('resize', () => {
  renderer.setSize(innerWidth, innerHeight); composer.setSize(innerWidth, innerHeight);
  for (const c of [camera, vmCam, heroCam]) { c.aspect = innerWidth / innerHeight; c.updateProjectionMatrix(); }
});

// =====================================================================
// RENDER LOOP
// =====================================================================
const clock = new THREE.Clock();
let acc = 0, camY = 1.68;
// critically damped spring toward `to` (x'' = ω²(to − x) − 2ωx'): no overshoot, ~90 % there in 3.9/ω s; sub-stepped so a long frame stays stable
function spring(o, k, to, w, dt) { const n = Math.ceil(dt / .004), h = dt / n; for (let i = 0; i < n; i++) { o[k + 'V'] = (o[k + 'V'] || 0) + (w * w * (to - o[k]) - 2 * w * (o[k + 'V'] || 0)) * h; o[k] += o[k + 'V'] * h; } }
const CLIP = { Walk: 1.7, Run: 4.4 }; // ground speed of each soldier clip at 1× (m/s), measured from the planted feet
const LONG_SPRINT = [-.15, .35, .55], PISTOL_SPRINT = [.3, .1, .2]; // sprint carry (pitch, yaw, roll): long guns canted, muzzle dipped down-left; the pistol held up, close
// adaptive resolution: if frames get slow (< ~45 fps) render fewer pixels, then creep back up once it is smooth again
const DYN = { scale: 1, max: Math.min(devicePixelRatio, 1.5), ema: 16, t: 0, gfx: S.gfx };
function adaptRes(dt) {
  DYN.ema += (dt * 1000 - DYN.ema) * .05; if ((DYN.t += dt) < 1) return; DYN.t = 0;
  if (S.gfx && DYN.scale <= .55 && DYN.ema > 22) { S.gfx = false; saveS(); banner('RUNNING SLOW · HIGH QUALITY GRAPHICS OFF'); } // still slow at the lowest resolution: drop AO + bloom (they also draw the scene a second time); Settings turns it back on
  const s = clamp(DYN.ema > 22 ? DYN.scale - .1 : DYN.ema < 17.5 ? DYN.scale + .05 : DYN.scale, .55, 1);
  if (Math.abs(s - DYN.scale) < .01 && DYN.gfx === S.gfx) return;
  DYN.scale = s; DYN.gfx = S.gfx;
  // with post-processing the chain changes resolution (changing the canvas pixel ratio under it left the picture stuck in a corner); without it, the canvas itself
  if (S.gfx) { if (renderer.getPixelRatio() !== DYN.max) renderer.setPixelRatio(DYN.max); composer.setPixelRatio(DYN.max * s); } else renderer.setPixelRatio(DYN.max * s);
}
// shader warm-up: effect pools, decals, lens parts and their shadow variants stay hidden until first used, and three compiles a shader on first draw —
// a mid-fight hitch (0.8–4.6 s measured on a cold shader cache). One throwaway render at the start of each match, everything shown and unculled,
// compiles them all; the real frame is drawn over it in the same task, so it is never seen.
let warmed = false;
function warmShaders() {
  const undo = [];
  for (const s of [scene, vmScene]) s.traverse(o => { if (!o.visible || o.frustumCulled) { undo.push([o, o.visible, o.frustumCulled]); o.visible = true; o.frustumCulled = false; } });
  if (S.gfx) composer.render(0); else renderer.render(scene, camera); // the same path as the frame (shaders differ when drawn to the screen)
  renderer.autoClear = false; renderer.render(vmScene, vmCam);
  for (const [o, v, f] of undo) { o.visible = v; o.frustumCulled = f; }
}
const frame = () => {
  const raw = Math.min(clock.getDelta(), .05), dt = raw * killcamScale(), menu = match.state === 'deploy' || match.state === 'loading'; // killcam: world time slows
  if (!menu) adaptRes(raw);
  pad.forEach((p, i) => p(menu || match.state === 'results' ? [.035, .02, .025, .01][i] : 0));
  setAmbience(!menu && match.state !== 'results');
  if (menu) {
    warmed = false; if (match.state === 'loading') renderShowcase(raw); else renderHero(); return; // the weapon pick (render/showcase.js); the menu's enlarged print (render/hero.js)
  }
  if ((!match.paused || NET.on) && match.state !== 'results') { acc += dt; while (acc >= H) { step(H); acc -= H; } } // (an online match keeps running while you're in the pause menu)
  const bobT = W.prevBobT + (W.bobT - W.prevBobT) * (acc / H), mo = (S.motion ?? 100) / 100; // step phase, interpolated between sim steps (smooth at 120 / 144 Hz) · camera motion setting
  const P = player;
  // camera
  const kcCam = killcamCam(raw); // headshot bullet cam owns the camera
  const mate = !P.alive && view.deathCam && MODE_ID === 'sd' && match.time - view.deathCam.t > 2.5 && chars.find(c => c.alive && c.team === P.team); // S&D: out for the round, follow a teammate
  view.spec = mate ? mate.name : ''; if (mate) $('death').classList.add('hidden'); // (the killed-by card makes way)
  if (kcCam) { /* render/killcam.js placed it */ }
  else if (KS.missile && P.alive) { const m = KS.missile; camera.position.copy(m.pos); camera.rotation.set(m.pitch, m.yaw, 0); $('chopInfo').textContent = `${Math.max(0, m.pos.y).toFixed(0)} m · ${W.firing ? 'BOOST' : ''}`; }
  else if (KS.chopper && P.alive) { // on-rails orbit 32 m above Foundry
    const c = KS.chopper; camera.position.set(Math.cos(c.ang) * 24, 32 + Math.sin(c.ang * 2) * 1.5, Math.sin(c.ang) * 20);
    camera.rotation.set(c.pitch + (view.shake ? rnd(-1, 1) * view.shake * .002 : 0), c.yaw, 0);
    $('chopInfo').textContent = `${Math.ceil(c.t)} s · ${c.ammo}`;
  } else if (P.alive) {
    view.deathCam = null; camY = lerp(camY, P.h - .12, Math.min(1, dt * 14));
    // feel: landing dip, head bob + roll while moving, lean into strafes and slides, roll punch when hit
    if (P.onGround && !view.wasGround) { view.land = clamp(-view.fallV / 9, 0, 1); if (view.land > .1) view.dipV = -(.02 + .04 * view.land) * 19.4 * Math.E; } view.wasGround = P.onGround; if (!P.onGround) view.fallV = P.vy; // landing: a 2–6 cm dip by fall speed (an impulse into the spring below: peak = v/(ωe))
    spring(view, 'dip', 0, 19.4, dt);
    view.land = Math.max(0, view.land - dt * 3); view.punch *= Math.pow(.004, dt); const kd = Math.pow(.0003, dt); view.kickP *= kd; view.kickY *= kd; // hit kick settles in ~250 ms
    const spd = Math.hypot(P.vel.x, P.vel.z), adsK = 1 - Math.pow(1 - W.ads, 2);
    view.bobA = lerp(view.bobA, P.onGround && spd > .5 && W.slideT <= 0 ? (1 - adsK * .8) * Math.min(spd / MOVE.walk, 1.6) : 0, Math.min(1, dt * 8));
    view.slideK = lerp(view.slideK, W.slideT > 0 ? 1 : 0, Math.min(1, dt * 10));
    const latV = (P.vel.x * Math.cos(P.yaw) - P.vel.z * Math.sin(P.yaw)) / MOVE.sprint;
    view.lean = lerp(view.lean, (clamp(-latV * .03, -.0105, .0105) - view.slideK * .1) * mo, Math.min(1, dt * 7)); // strafe lean at most 0.6°
    const bobY = -Math.abs(Math.sin(bobT)) * .006 * view.bobA * mo, roll = view.lean + view.punch; // the head barely moves (the gun carries the stride), and never rolls with it
    const eyeP = new V3(P.pos.x, P.pos.y + camY + bobY + view.dip * mo, P.pos.z), shx = view.shake ? rnd(-1, 1) * view.shake * .003 : 0, shy = view.shake ? rnd(-1, 1) * view.shake * .003 : 0;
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
  } else if (mate) { // over the shoulder
    const e = eye(mate), back = new V3(Math.sin(mate.yaw), 0, Math.cos(mate.yaw)); camera.position.lerp(e.clone().addScaledVector(back, 2.4).setY(e.y + .5), Math.min(1, dt * 6)); camera.lookAt(e.addScaledVector(back, -8));
  } else if (view.deathCam) {
    const kp = eye(view.deathCam.killer); camera.position.lerp(view.deathCam.from.clone().add(new V3(0, 1.2, 0)), dt * 2); camera.lookAt(kp);
  }
  view.shake = Math.max(0, view.shake - dt * 4);
  const ads = 1 - Math.pow(1 - W.ads, 2);
  if (!kcCam) camera.fov = lerp(hipVfov(), hipVfov() * G.adsFovRatio, ads) + ((vm.userData.sprint || 0) * 4 + view.slideK * 7) * (1 - ads); camera.updateProjectionMatrix(); // speed widens the view
  const low = !G.scope && realOptic(G.id), scoped = (G.scope || low) && W.ads > .85 && P.alive && !kcCam; $('scope').style.display = scoped ? 'block' : 'none'; $('scope').classList.toggle('low', low); // a real model's built-in optic (the LMG's) aims through it too: its eyepiece is opaque, so the low-power view

  // viewmodel pose: hip/ads/sprint + sway + bob + kick + reload
  const sp = Math.hypot(P.vel.x, P.vel.z);
  view.swayX *= Math.pow(.0001, dt * 1.6); view.swayY *= Math.pow(.0001, dt * 1.6);
  const vu = vm.userData, sprintK = P.sprinting ? 1 : 0; vu.sprint = vu.sprint || 0; spring(vu, 'sprint', sprintK, sprintK > vu.sprint ? 21.6 : 19.4, dt); // in 0.18 s, out 0.2 s
  const s = clamp(vu.sprint, 0, 1), amp = (1 - ads * .85) * Math.min(sp / MOVE.walk, 1) * lerp(.009, .016, s), sb = Math.sin(bobT); // figure-8: down at every footfall, side to side once per stride
  const pose = [0, 1, 2].map(i => lerp(lerp(POSE.hip[i], POSE.ads[i], ads), POSE.sprint[i], s));
  W.kick = Math.max(0, W.kick - dt / .09);
  const R = view.rec, n = Math.ceil(dt / .01); // recoil spring (slightly under-damped: a snap back with a hint of settle), sub-stepped to stay stable
  for (let i = 0; i < n; i++) for (const [x, v] of [['z', 'vz'], ['x', 'vx'], ['y', 'vy'], ['r', 'vr']]) { R[v] += (-420 * R[x] - 30 * R[v]) * dt / n; R[x] += R[v] * dt / n; }
  if (W.ejectAt && match.time >= W.ejectAt) { W.ejectAt = 0; shell(GFX[G.id]); } // bolt / pump worked: out comes the case
  rifle.position.set(pose[0] + view.swayX + sb * amp / 2 - view.slideK * .02, pose[1] + view.swayY - Math.abs(sb) * amp + clamp(-P.vy * .004, -.03, .03) * (1 - ads) - view.land * .05 - view.slideK * .03 + R.x * .06, pose[2] + R.z);
  const hr = rifle.userData.hipRot || [0, 0, 0], hk = (1 - ads) * (1 - s), lat = (P.vel.x * Math.cos(P.yaw) - P.vel.z * Math.sin(P.yaw)) / MOVE.sprint, inert = 1 - ads * .8;
  rifle.position.x -= lat * .016 * inert; // the gun lags against a strafe (diagonal runs read as a body moving, not a camera sliding)
  const sr = G.id === 'pistol' ? PISTOL_SPRINT : LONG_SPRINT;
  let rx = R.x + hr[0] * hk + view.swayY * 1.2 * inert + s * sr[0], rz = s * sr[2] + hr[2] * hk - lat * .06 * inert + view.swayX * .8 * inert + view.slideK * .35 + sb * (amp / 3 + .02 * s), ry = s * sr[1] + hr[1] * hk + view.swayX * 1.5 * inert + sb * .03 * s; // sprint: the gun swings with the stride // canted at the hip, lags behind turns, leans into strafes
  vu.act ??= 0; spring(vu, 'act', P.act > 0 ? 1 : 0, 14, dt); const ak = clamp(vu.act, 0, 1); rifle.position.y -= ak * .07; rifle.position.x += ak * .05; rx -= ak * .45; rz += ak * .45; // S&D: the gun dropped to one side while the hands work the bomb
  const ra = reloadAnim(rifle, G, W); // magazine, action and support hand (render/reload-anim.js)
  const sa = switchAnim(rifle, G, W); // putting one gun away, bringing the next up
  const ia = inspectAnim(rifle, G, W); // T: turning the gun over to look at it
  const ma = meleeAnim(W), ga = grenadeAnim(W); // the knife, a grenade throw
  for (const a of [ra, sa, ia, ma, ga]) { rifle.position.x += a[0]; rifle.position.y += a[1]; rifle.position.z += a[2]; rx += a[3]; ry += a[4]; rz += a[5]; }
  if (G.id === 'sr' && W.reloadT <= 0) { const k = Math.sin(clamp(W.fireCd / (60 / G.rpm), 0, 1) * Math.PI); rifle.userData.ch.position.z = rifle.userData.chZ + k * .055; rifle.userData.ch.rotation.z = k * 1.1; } // work the bolt
  if (G.id === 'sg' && W.reloadT <= 0) { const c = clamp(W.fireCd / (60 / G.rpm), 0, 1); rifle.userData.mag.position.z = rifle.userData.pumpZ + Math.sin(c * Math.PI) * .07; } // pump action
  vm.position.x = (rifle.userData.stockX || 0) * (vmCam.aspect / 1.6 - 1) * (1 - ads) * (1 - s); // other screen shapes: the whole hold (gun, arms, shoulders) slides so the butt stays where it is at 16:10; gone when aiming (sights stay centred) and sprinting
  rifle.rotation.set(rx, ry + R.y, rz + R.r); syncReal(rifle); // real model: magazine / bolt follow the animation
  vm.updateMatrixWorld(true); poseArms(rifle, { pistol: G.id === 'pistol' && !(W.reloadT > 0), near: G.id === 'pistol', item: W.meleeT > 0 ? knifeArm : W.grenT > 0 ? grenadeArm : null }); // real arms on the gun (the right hand takes the knife / grenade, the left keeps the lowered gun)
  view.flashT -= dt; if (view.flashT <= 0) flash.visible = false; else if (view.flashT < .018) flash.scale.setScalar(.55); // second frame: the flash already dying
  flashLight.intensity = Math.max(0, flashLight.intensity - dt * 150);
  if (vmFlashLight.intensity > 0) { flash.getWorldPosition(vmFlashLight.position); vmFlashLight.intensity = Math.max(0, vmFlashLight.intensity - dt * 45); }
  for (const sh of shells) if (sh.visible) { const u = sh.userData; u.life -= dt; u.v.y -= 9.8 * dt; sh.position.addScaledVector(u.v, dt); sh.rotation.x += u.w.x * dt; sh.rotation.y += u.w.y * dt; sh.rotation.z += u.w.z * dt; if (u.life <= 0) sh.visible = false; }

  // world fx
  updateFx(dt); efkUpdate(dt);
  setIndoor(!!MAP.indoor || !!worldHit(camera.position, SKY, 6)); // reverb: a roof within 6 m overhead = the small room
  for (const p of parts) if (p.visible) { const u = p.userData; u.life -= dt; u.v.y -= 9 * dt; p.position.addScaledVector(u.v, dt); p.scale.multiplyScalar(u.shrink ?? .97);
    if (p.position.y < .03 && u.v.y < 0) { p.position.y = .03; u.v.y *= -.3; u.v.x *= .6; u.v.z *= .6; } if (u.life <= 0) p.visible = false; } // debris bounces
  for (const d of decals) if (d.visible && match.time - d.userData.born > 18) { d.material.opacity = Math.max(0, 1 - (match.time - d.userData.born - 18) / 2); if (d.material.opacity <= 0) d.visible = false; }
  // your own soldier, seen in third person: same model as the bots, always shouldering the gun except while sprinting
  const body = view.playerBody;
  if (body && P.alive && !KS.chopper && !KS.missile) {
    const bu = body.userData;
    if (view.tp && P.mesh !== body) { P.mesh = body; body.visible = bu.gun.visible = true; bu.deadT = 0; }
    if (!view.tp && P.mesh === body) { P.mesh = null; body.visible = bu.gun.visible = bu.muzzle.visible = false; }
    if (view.tp && bu.gunId !== G.id + (G.skin || '')) { scene.remove(bu.gun); bu.gun = wearSkin(botRifle(G.id), G.id, G.skin); bu.gunId = G.id + (G.skin || ''); scene.add(bu.gun); }
    P.aimHold = !P.sprinting && W.slideT <= 0; P.slideK = view.slideK;
  }
  // soldiers
  for (const c of chars) {
    const m = c.mesh; if (!m || !m.visible) continue;
    const u = m.userData;
    if (c.alive) {
      const sk = c.slideK || 0; m.position.copy(c.pos); m.position.y -= .42 * sk; m.rotation.set(0, c.yaw, 0); m.scale.set(1, lerp(c.h / MOVE.stand, 1, sk), 1); // sliding: posed low, not squashed
      const v0 = sk > .5 ? 0 : Math.hypot(c.vel.x, c.vel.z), v = u.spd = lerp(u.spd ?? v0, v0, 1 - Math.exp(-dt / .1)); // (smoothed: a friend's reported speed jitters)
      // speed bands: each clip plays at the rate that matches its feet to the ground (0.8–1.35×), walk and run cross-fade between their bands
      const wRun = clamp((v - CLIP.Walk * 1.35) / (CLIP.Run * .8 - CLIP.Walk * 1.35), 0, 1), wWalk = clamp(v / 1.5, 0, 1) * (1 - wRun);
      // directional legs: hips turn toward the actual movement (up to ~65°), backwards plays the cycle in reverse; poseSoldier keeps the torso on the aim
      const fwdV = -c.vel.x * Math.sin(c.yaw) - c.vel.z * Math.cos(c.yaw), sideV = c.vel.x * Math.cos(c.yaw) - c.vel.z * Math.sin(c.yaw), ang = Math.atan2(sideV, fwdV), back = v > .4 && Math.abs(ang) > 1.75; // (past 100°)
      u.legYaw = lerp(u.legYaw || 0, v > .4 ? clamp(back ? ang - Math.sign(ang) * Math.PI : ang, -1.15, 1.15) : 0, Math.min(1, dt * 8));
      u.bk = clamp((u.bk || 0) + (back ? dt : -dt) / .2, 0, 1); // forwards ↔ backwards cross-fades over 0.2 s
      const A = u.act; A.Idle.setEffectiveWeight(1 - wWalk - wRun); A.Walk.setEffectiveWeight(wWalk * (1 - u.bk)); A.WalkB.setEffectiveWeight(wWalk * u.bk); A.Run.setEffectiveWeight(wRun * (1 - u.bk)); A.RunB.setEffectiveWeight(wRun * u.bk);
      // sync group: the stronger clip leads at its band rate, the other follows at the same normalised phase
      const [L, F] = wRun >= wWalk ? ['Run', 'Walk'] : ['Walk', 'Run'], dl = A[L].getClip().duration, df = A[F].getClip().duration;
      A[L].timeScale = clamp(v / CLIP[L], .8, 1.35); A[F].timeScale = A[L].timeScale * df / dl;
      const both = wWalk > 0 && wRun > 0; if (both && !u.synced) A[F].time = A[L].time / dl * df; u.synced = both;
      for (const n of ['Walk', 'Run']) { A[n + 'B'].timeScale = -A[n].timeScale; A[n + 'B'].time = A[n].getClip().duration - A[n].time; } // the reversed copy mirrors the forward phase
      u.mixer.update(dt);
    }
    poseSoldier(c, dt);
    // third person: draw an enemy only if your soldier's own eyes could see it (the camera behind your shoulder must not
    // reveal people around corners). Rechecked 10× a second, kept 0.3 s after last sight. Other layers = not drawn, no shadow.
    if (!c.isPlayer) {
      let show = true;
      if (view.tp && P.alive && c.alive && foe(c, P)) {
        if ((u.losT = (u.losT || 0) - dt) <= 0) { u.losT = .1; const e = eye(P); if (seen(e, eye(c)) || seen(e, chest(c))) u.seenUntil = match.time + .3; }
        show = match.time < (u.seenUntil ?? -1);
      }
      if (u.shown !== show) { u.shown = show; m.traverse(o => o.layers.set(show ? 0 : 1)); }
      u.gun.traverse(o => o.layers.set(show ? 0 : 1)); u.muzzle.traverse(o => o.layers.set(show ? 0 : 1)); // the gun is swapped each match: set every frame
    }
    if (!c.alive) continue;
    c.flashT -= dt; const e = c.flashT > 0 ? 0x2a0707 : c.protectT > 0 ? 0x1a3a66 : 0; for (const mt of u.mats) mt.emissive.setHex(e); // hit: a faint warm tint, the blood and flinch do the talking
  }
  const dp = dust.geometry.attributes.position; for (let i = 0; i < dp.count; i++) dp.setY(i, (dp.getY(i) + dt * .08) % 7.2); dp.needsUpdate = true;

  renderer.toneMappingExposure = MAP.light.exp; // the world's own exposure (world/maps.js); the gun and menus keep vmExp
  if (!warmed) { warmed = true; renderer.autoClear = true; warmShaders(); }
  renderer.autoClear = true;
  if (S.gfx) composer.render(dt); else { renderer.render(scene, camera); efkDraw(null); }
  renderer.toneMappingExposure = MAP.light.vmExp ?? MAP.light.exp;
  if (P.alive && !kcCam && match.state !== 'results' && !scoped && !KS.chopper && !KS.missile && !view.tp) { renderer.autoClear = false; renderer.clearDepth(); renderer.render(vmScene, vmCam); }
  updateHUD(dt);
};
renderer.setAnimationLoop(frame);
if (import.meta.env.DEV) window.__frame = frame; // dev: step frames by hand when the browser has stopped animating a hidden page
