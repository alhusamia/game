// Frame loop: fixed-step simulation, camera, viewmodel animation, adaptive resolution, rendering.
import * as THREE from 'three';
import { pad, setAmbience, setIndoor } from '../audio/sound.js';
import { MAP, rain, snow, torch } from '../world/maps.js';
import { birdsStep } from './birds.js';
import { stormStep } from './storm.js';
import { printsStep } from './prints.js';
import { MOVE } from '../config/tuning.js';
import { S, saveS } from '../core/settings.js';
import { match, view } from '../core/state.js';
import { $, V3, clamp, lerp, rnd } from '../core/util.js';
import { k, padStep } from '../input/input.js';
import { chars, eye, player } from '../game/characters.js';
import { MODE_ID } from '../config/modes.js';
import { KS, banner } from '../game/killstreaks.js';
import { G, POSE, W, cur, rifle } from '../game/loadout.js';
import { H, step } from '../game/sim.js';
import { GFX, decals, parts, puff, shell, shells, updateFx } from './fx.js';
import { efkDraw, efkUpdate } from './efk.js';
import { heroCam, renderHero } from './hero.js';
import { renderShowcase } from './showcase.js';
import { renderPodium } from './podium.js';
import { camera, composer, flashLight, hipVfov, renderer, scene, sun } from './scene.js';
import { poseSoldier } from './soldiers.js';
import { grenadeAnim, inspectAnim, meleeAnim, reloadAnim, reloadCam, switchAnim } from './reload-anim.js';
import { realOptic, syncReal } from './gun-models.js';
import { poseArms } from './arms.js';
import { resolveShot, worldHit } from '../world/collision.js';
import { flash, grenadeArm, knifeArm, vm, vmCam, vmFlashLight, vmScene } from './viewmodel.js';
import { updateHUD } from '../ui/hud.js';
import { killcamCam, killcamScale } from './killcam.js';
import { dust } from '../world/dressing.js';
import { NET } from '../net/net.js';
let shotWanted = false; addEventListener('keydown', e => { if (e.code === 'F2' && !e.repeat) { e.preventDefault(); shotWanted = true; } }); // F2: save a PNG of the game view (no HUD)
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
const CLIP = { Walk: 1.5, Run: 4.1 }; // ground speed of each soldier clip at 1× (m/s), measured from the SWAT soldier's planted feet
const LONG_SPRINT = [-.15, .35, .55], PISTOL_SPRINT = [.3, .1, .2]; // sprint carry (pitch, yaw, roll): long guns canted, muzzle dipped down-left; the pistol held up, close
// adaptive resolution: if frames get slow (< ~45 fps) render fewer pixels, then creep back up once it is smooth again
const DYN = { scale: 1, max: Math.min(devicePixelRatio, 1.5), ema: 16, t: 0, gfx: S.gfx };
function adaptRes(dt) {
  DYN.ema += (dt * 1000 - DYN.ema) * .05; if ((DYN.t += dt) < 1) return; DYN.t = 0;
  const lag = !S.fps && NET.client && NET.ping >= 150; // online: a high ping shows even with the FPS counter off
  $('fps').classList.toggle('lag', lag); $('fps').hidden = !S.fps && !S.clock && !lag; $('fps').textContent = [S.fps && `${Math.round(1000 / DYN.ema)} FPS` + (NET.client && NET.ping != null ? ` · ${NET.ping} ms` : ''), lag && `High ping · ${NET.ping} ms`, S.clock && new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })].filter(Boolean).join(' · '); // Settings → FPS counter (updated once a second)
  if (S.gfx && DYN.scale <= .55 && DYN.ema > 22) { S.gfx = false; saveS(); banner('RUNNING SLOW · HIGH QUALITY GRAPHICS OFF'); sun.shadow.mapSize.setScalar(2048); sun.shadow.map?.dispose(); sun.shadow.map = null; } // (and the low-graphics shadow map, 4x fewer pixels) // still slow at the lowest resolution: drop AO + bloom (they also draw the scene a second time); Settings turns it back on
  const s = clamp(DYN.ema > 22 ? DYN.scale - .1 : DYN.ema < 17.5 ? DYN.scale + .05 : DYN.scale, .55, 1);
  if (Math.abs(s - DYN.scale) < .01 && DYN.gfx === S.gfx) return;
  DYN.scale = s; DYN.gfx = S.gfx;
  // with post-processing the chain changes resolution (changing the canvas pixel ratio under it left the picture stuck in a corner); without it, the canvas itself
  if (S.gfx) { if (renderer.getPixelRatio() !== DYN.max) renderer.setPixelRatio(DYN.max); composer.setPixelRatio(DYN.max * s); } else renderer.setPixelRatio(DYN.max * s);
}
// shader warm-up: effect pools, decals, lens parts and their shadow variants stay hidden until first used, and three compiles a shader on first draw —
// a mid-fight hitch (0.8–4.6 s measured on a cold shader cache). One throwaway render at the start of each match, everything shown and unculled,
// compiles them all; the real frame is drawn over it in the same task, so it is never seen.
const LDOT = new THREE.Sprite(new THREE.SpriteMaterial({ color: 0xff2a1a, depthTest: false, transparent: true, sizeAttenuation: false, map: (() => { const c = document.createElement('canvas'); c.width = c.height = 16; const x = c.getContext('2d'), g = x.createRadialGradient(8, 8, 0, 8, 8, 8); g.addColorStop(0, '#fff'); g.addColorStop(.35, 'rgba(255,60,40,.9)'); g.addColorStop(1, 'rgba(255,0,0,0)'); x.fillStyle = g; x.fillRect(0, 0, 16, 16); return new THREE.CanvasTexture(c); })() })); LDOT.visible = false; scene.add(LDOT);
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
  { const f = torch && view.nvg && player.alive && match.state === 'live' && !KS.chopper && !KS.missile ? 'brightness(3.2) contrast(1.25) grayscale(1) sepia(1) hue-rotate(58deg) saturate(2.6)' : ''; if (renderer.domElement.style.filter !== f) renderer.domElement.style.filter = f; } // Night: night-vision goggles tint the whole view green
  if (menu) {
    warmed = false; if (match.state === 'loading') renderShowcase(raw); else renderHero(); return; // the weapon pick (render/showcase.js); the menu's enlarged print (render/hero.js)
  }
  if (match.state === 'results') { warmed = false; renderPodium(); return; } // the match is over: the top three on the podium, behind the results card
  padStep(Math.min(dt, .1)); // a gamepad, if one is connected (polled every frame, paused too: Menu resumes)
  if ((!match.paused || NET.on) && match.state !== 'results') { acc += dt; while (acc >= H) { step(H); acc -= H; } } // (an online match keeps running while you're in the pause menu)
  const bobT = W.prevBobT + (W.bobT - W.prevBobT) * (acc / H), mo = (S.motion ?? 100) / 100; // step phase, interpolated between sim steps (smooth at 120 / 144 Hz) · camera motion setting
  const P = player;
  // camera
  const kcCam = killcamCam(raw); // headshot bullet cam owns the camera
  const mates = match.watch ? chars.filter(c => c.alive && !c.isPlayer) : !P.alive && view.deathCam && MODE_ID === 'sd' && match.time - view.deathCam.t > 2.5 ? chars.filter(c => c.alive && c.team === P.team) : []; // S&D: out for the round, follow a teammate
  if (view.specStep && mates.length) view.specC = mates[(mates.indexOf(view.specC) + view.specStep + mates.length) % mates.length]; view.specStep = 0; // Fire / Aim: next / previous teammate
  const mate = mates.includes(view.specC) ? view.specC : (view.specC = mates[0]); // (the one you watched died: the next one)
  view.spec = mate ? mate.name : ''; if (mate) $('death').classList.add('hidden'); // (the killed-by card makes way)
  if (view.photo) { const f = view.photo, s = dt * (k('ShiftLeft') ? 14 : 5), fw = (k('KeyW') ? 1 : 0) - (k('KeyS') ? 1 : 0), rt = (k('KeyD') ? 1 : 0) - (k('KeyA') ? 1 : 0); // photo mode: fly the camera
    f.pos.x += (-Math.sin(f.yaw) * fw + Math.cos(f.yaw) * rt) * s; f.pos.z += (-Math.cos(f.yaw) * fw - Math.sin(f.yaw) * rt) * s; f.pos.y = clamp(f.pos.y + ((k('KeyE') ? 1 : 0) - (k('KeyQ') ? 1 : 0)) * s, .3, 60); camera.position.copy(f.pos); camera.rotation.set(f.pitch, f.yaw, 0); }
  else if (kcCam) { /* render/killcam.js placed it */ }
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
    const rc = reloadCam(G, W); // the head follows the reload
    camera.position.copy(eyeP); camera.rotation.set(P.pitch + (view.dy || 0) + shx + view.kickP + rc[0] * mo, P.yaw + (view.dx || 0) + shy + view.kickY + rc[1] * mo, roll + rc[2] * mo);
    view.tp = S.tp && !NET.on && W.ads < .5 && !G.scope; // Settings → Third person (offline): over the shoulder, first person again while aiming
    if (view.tp) { camera.updateMatrixWorld(); const off = new V3(.55, .25, 2.6).applyQuaternion(camera.quaternion), len = off.length(); off.divideScalar(len); const hit = worldHit(eyeP, off, len); camera.position.addScaledVector(off, Math.max(.2, (hit ? hit.t - .25 : len))); } // pulled in when a wall is behind you
    if (W.slideT > 0 && P.onGround && (view.slideDustT -= dt) <= 0) { view.slideDustT = .045; puff(new V3(P.pos.x, P.pos.y + .08, P.pos.z), 0xa59e92, { size: .25, grow: 2.2, life: .8, rise: .18, alpha: .4, v: new V3(-P.vel.x * .12, 0, -P.vel.z * .12) }); }
    if (view.land > .55 && view.land < .62) for (let i = 0; i < 3; i++) puff(new V3(P.pos.x + rnd(-.3, .3), P.pos.y + .05, P.pos.z + rnd(-.3, .3)), 0xa59e92, { size: .3, grow: 2, life: .7, rise: .1, alpha: .35 });
  } else if (mate) { // over the shoulder
    const e = eye(mate), back = new V3(Math.sin(mate.yaw), 0, Math.cos(mate.yaw)); camera.position.lerp(e.clone().addScaledVector(back, 2.4).setY(e.y + .5), Math.min(1, dt * 6)); camera.lookAt(e.addScaledVector(back, -8));
  } else if (view.deathCam) {
    const kp = eye(view.deathCam.killer); camera.position.lerp(view.deathCam.from.clone().add(new V3(0, 1.2, 0)), dt * 2); camera.lookAt(kp);
  }
  view.shake = Math.max(0, view.shake - dt * 4);
  const ads = 1 - Math.pow(1 - W.ads, 2);
  if (!kcCam) camera.fov = lerp(hipVfov(), hipVfov() * G.adsFovRatio * (G.scope && W.zoom2 ? .5 : 1), ads) + (S.speedFov ? (vm.userData.sprint || 0) * 4 + view.slideK * 7 : 0) * (1 - ads); camera.updateProjectionMatrix(); // speed widens the view
  const low = !G.scope && realOptic(G.id), scoped = (G.scope || low) && W.ads > .85 && P.alive && !kcCam; $('scope').style.display = scoped ? 'block' : 'none'; $('scope').classList.toggle('low', low); $('scope').classList.toggle('z2', !!W.zoom2); $('scope').classList.toggle('seen', !!S.zoomSeen); // a real model's built-in optic (the LMG's) aims through it too: its eyepiece is opaque, so the low-power view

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
  if (G.id === 'sg' && W.reloadT <= 0) { const c = clamp(W.fireCd / (60 / G.rpm), 0, 1); rifle.userData.mag.position.z = rifle.userData.pumpZ + Math.sin(c * Math.PI) * .07; } // pump action (render/arms.js: the support hand rides it)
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
  // your own soldier (seen only from a killstreak's view): hidden again once that ends; shoulders the gun except while sprinting
  const body = view.playerBody;
  if (body && P.alive && !KS.chopper && !KS.missile) {
    const bu = body.userData;
    if (view.tp) { P.mesh = body; body.visible = bu.gun.visible = true; bu.deadT = 0; } // third person: your own soldier, posed like the bots
    else if (P.mesh === body) { P.mesh = null; body.visible = bu.gun.visible = bu.muzzle.visible = false; }
    P.aimHold = !P.sprinting && W.slideT <= 0; P.slideK = view.slideK;
  }
  // soldiers
  for (const c of chars) {
    const m = c.mesh; if (!m || !m.visible) continue;
    const u = m.userData;
    if (c.alive) {
      const sk = c.slideK || 0; m.position.copy(c.pos); m.position.y -= .42 * sk; m.rotation.set(0, c.yaw, 0); m.scale.set(1, lerp(c.h / MOVE.stand, 1, sk), 1); // sliding: posed low, not squashed
      const v0 = sk > .5 ? 0 : Math.hypot(c.vel.x, c.vel.z), v = u.spd = lerp(u.spd ?? v0, v0, 1 - Math.exp(-dt / .1)); // (smoothed: a friend's reported speed jitters)
      // speed bands: each clip plays at the rate that matches its feet to the ground (walk 0.8–1.35×, run 0.8–1.85×: up to a 7.5 m/s sprint), walk and run cross-fade between their bands
      const wRun = clamp((v - CLIP.Walk * 1.35) / (CLIP.Run * .8 - CLIP.Walk * 1.35), 0, 1), wWalk = clamp(v / 1.5, 0, 1) * (1 - wRun);
      // directional legs: hips turn toward the actual movement (up to ~65°), backwards plays the cycle in reverse; poseSoldier keeps the torso on the aim
      const fwdV = -c.vel.x * Math.sin(c.yaw) - c.vel.z * Math.cos(c.yaw), sideV = c.vel.x * Math.cos(c.yaw) - c.vel.z * Math.sin(c.yaw), ang = Math.atan2(sideV, fwdV), back = v > .4 && Math.abs(ang) > 1.75; // (past 100°)
      u.legYaw = lerp(u.legYaw || 0, v > .4 ? clamp(back ? ang - Math.sign(ang) * Math.PI : ang, -1.15, 1.15) : 0, Math.min(1, dt * 8));
      u.bk = clamp((u.bk || 0) + (back ? dt : -dt) / .2, 0, 1); // forwards ↔ backwards cross-fades over 0.2 s
      const A = u.act; A.Idle.setEffectiveWeight(1 - wWalk - wRun); A.Walk.setEffectiveWeight(wWalk * (1 - u.bk)); A.WalkB.setEffectiveWeight(wWalk * u.bk); A.Run.setEffectiveWeight(wRun * (1 - u.bk)); A.RunB.setEffectiveWeight(wRun * u.bk);
      // sync group: the stronger clip leads at its band rate, the other follows at the same normalised phase
      const [L, F] = wRun >= wWalk ? ['Run', 'Walk'] : ['Walk', 'Run'], dl = A[L].getClip().duration, df = A[F].getClip().duration;
      A[L].timeScale = clamp(v / CLIP[L], .8, L === 'Run' ? 1.85 : 1.35); A[F].timeScale = A[L].timeScale * df / dl;
      const both = wWalk > 0 && wRun > 0; if (both && !u.synced) A[F].time = A[L].time / dl * df; u.synced = both;
      for (const n of ['Walk', 'Run']) { A[n + 'B'].timeScale = -A[n].timeScale; A[n + 'B'].time = A[n].getClip().duration - A[n].time; } // the reversed copy mirrors the forward phase
      u.mixer.update(dt);
    }
    if (u.B?.Head) u.B.Head.scale.setScalar(match.bigHead ? 1.8 : 1); // Big heads
    poseSoldier(c, dt);
    if (!c.alive) continue;
    c.flashT -= dt; const e = c.flashT > 0 ? 0x2a0707 : c.protectT > 0 ? 0x1a3a66 : 0; for (const mt of u.mats) mt.emissive.setHex(e); // hit: a faint warm tint, the blood and flinch do the talking
  }
  if ((LDOT.visible = G.att?.under === 'laser' && P.alive && W.ads < .5 && !view.tp && !KS.chopper && !KS.missile && cur === 0)) { const d = camera.getWorldDirection(new V3()), t = resolveShot(camera.position, d, P, 60).t; LDOT.visible = t < 60; LDOT.position.copy(camera.position).addScaledVector(d, t - .03); LDOT.scale.setScalar(.014); } // Laser: a red dot where you hip-fire
  if (torch) { torch.visible = P.alive && !KS.chopper && !KS.missile && !view.nvg; torch.position.copy(camera.position); camera.getWorldDirection(torch.target.position).multiplyScalar(10).add(camera.position); } // Night: the flashlight follows your aim
  birdsStep(dt); stormStep(); printsStep(dt);
  if (snow) { const p = snow.geometry.attributes.position.array, c = camera.position, t = match.time; snow.position.set(c.x, c.y - 5, c.z); for (let i = 0; i < p.length; i += 3) { let y = p[i + 1] - dt * 1.3; if (y < 0) y += 14; p[i + 1] = y; p[i] += Math.sin(t * .9 + i) * dt * .35; } snow.geometry.attributes.position.needsUpdate = true; } // Snow: slow flakes drifting side to side
  if (rain) { const p = rain.geometry.attributes.position.array, c = camera.position; rain.position.set(c.x, 0, c.z); for (let i = 0; i < p.length; i += 6) { let y = p[i + 1] - dt * 16; if (y < 0) y += 18; p[i + 1] = y; p[i + 4] = y - .7; } rain.position.y = c.y - 6; rain.geometry.attributes.position.needsUpdate = true; } // Rain: falling at 16 m/s, wrapping in the box
  const dp = dust.geometry.attributes.position; for (let i = 0; i < dp.count; i++) dp.setY(i, (dp.getY(i) + dt * .08) % 7.2); dp.needsUpdate = true;

  renderer.toneMappingExposure = MAP.light.exp; // the world's own exposure (world/maps.js); the gun and menus keep vmExp
  if (!warmed) { warmed = true; renderer.autoClear = true; warmShaders(); }
  renderer.autoClear = true;
  if (S.gfx) composer.render(dt); else { renderer.render(scene, camera); efkDraw(null); }
  renderer.toneMappingExposure = MAP.light.vmExp ?? MAP.light.exp;
  if (P.alive && !kcCam && !view.photo && match.state !== 'results' && !scoped && !view.tp && !KS.chopper && !KS.missile) { renderer.autoClear = false; renderer.clearDepth(); renderer.render(vmScene, vmCam); }
  if (shotWanted) { shotWanted = false; renderer.domElement.toBlob(b => { if (!b) return; const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = `vanguard-${new Date().toISOString().slice(0, 19).replace(/[T:]/g, '-')}.png`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); banner('SCREENSHOT SAVED'); }); } // (read straight after drawing, while the frame is still in the buffer)
  updateHUD(dt);
};
renderer.setAnimationLoop(frame);
let bgTick = null; document.addEventListener('visibilitychange', () => { bgTick?.terminate(); bgTick = null; if (document.hidden && NET.on) { bgTick = new Worker(URL.createObjectURL(new Blob(['setInterval(() => postMessage(0), 33)']))); bgTick.onmessage = frame; } }); // online (host or friend; a friend keeps sending, so the host doesn't see them as "no signal"): a hidden tab gets no animation frames, which froze the match for every friend; a worker's timer isn't slowed, so the game keeps running
if (import.meta.env.DEV) window.__frame = frame; // dev: step frames by hand when the browser has stopped animating a hidden page
