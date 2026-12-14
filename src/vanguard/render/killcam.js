// Headshot killcam (offline only): the world slows, the camera rides the bullet from your muzzle into the head,
// then circles the body as it falls in slow motion. Sounds (Freesound, CC0, trimmed): GaryQ 127846 "Slow-mo gunshot",
// modusmogulus 789222 "Fly-by whiz SFX (subsonic)", Pablobd 511194 "Headshot"; a synthesised stand-in plays if one fails to load.
import * as THREE from 'three';
import { audio, noise, tone } from '../audio/sound.js';
import { S } from '../core/settings.js';
import { view } from '../core/state.js';
import { V3, clamp, lerp } from '../core/util.js';
import { NET } from '../net/net.js';
import { headAt } from '../world/collision.js';
import { blood, parts, puffs, spark } from './fx.js';
import { A, camera, scene } from './scene.js';

const T = { slow: .35, fly: 1.15, after: 1.7 }; // real seconds: time bends · bullet flight · the fall
const KC = { t: 0, from: new V3(), to: new V3(), dir: new V3(), side: new V3(), up: new V3(), victim: null, hit: false, spin: 1 };

// the round: a copper jacket with a pointed tip (2× real size so it reads on screen) and a hot air streak behind it
const bullet = new THREE.Group(), copper = new THREE.MeshStandardMaterial({ color: 0xc8793a, metalness: .9, roughness: .25, emissive: 0x2a1004 });
const body = new THREE.Mesh(new THREE.CylinderGeometry(.0056, .0056, .03, 14), copper); body.rotation.x = Math.PI / 2;
const tip = new THREE.Mesh(new THREE.ConeGeometry(.0056, .018, 14), copper); tip.rotation.x = -Math.PI / 2; tip.position.z = -.024;
const streak = new THREE.Mesh(new THREE.CylinderGeometry(.004, .0005, 1, 8, 1, true), new THREE.MeshBasicMaterial({ color: 0xfff1d6, transparent: true, opacity: .35, blending: THREE.AdditiveBlending, depthWrite: false }));
streak.rotation.x = Math.PI / 2; streak.position.z = .5;
const rings = Array.from({ length: 5 }, () => { const r = new THREE.Mesh(new THREE.RingGeometry(.008, .01, 24), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false })); bullet.add(r); return r; });
bullet.add(body, tip, streak); bullet.visible = false; scene.add(bullet);

// letterbox bars, the HEADSHOT title, the white impact flash
const ov = document.createElement('div'); ov.id = 'kc'; ov.innerHTML = '<i></i><i></i><b>HEADSHOT</b><s></s><u>Space · skip</u>'; document.body.append(ov);
addEventListener('keydown', e => { if (view.kc && KC.t > .2 && (e.code === 'Space' || e.code === 'Enter')) KC.t = T.slow + T.fly + T.after; }); // skip: the next frame hands the camera back (not Esc: that pauses; not a click: that fires)

// sounds: recordings if downloaded, else a stand-in
const SND_FILES = { start: 'slowmo-shot.flac', fly: 'bullet-flyby.flac', impact: 'headshot.flac' }, bufs = {};
for (const [k, f] of Object.entries(SND_FILES)) fetch(A[`sounds/killcam/${f}`], { priority: 'low' }).then(r => r.ok ? r.arrayBuffer() : Promise.reject()).then(a => audio.AC.decodeAudioData(a)).then(b => { bufs[k] = b; }).catch(() => {});
function play(k, { vol = .9, rate = 1, delay = 0 } = {}) {
  const { AC, sfx } = audio; if (AC.state !== 'running') return;
  if (bufs[k]) { const s = AC.createBufferSource(), g = AC.createGain(); s.buffer = bufs[k]; s.playbackRate.value = rate; g.gain.value = vol; s.connect(g).connect(sfx); s.start(AC.currentTime + delay); return; }
  if (k === 'start') { tone(90, 1.2, { to: 38, vol: .35 }); noise(1, { freq: 900, to: 120, vol: .18 }); } // the shot, stretched: a deep falling boom
  else if (k === 'fly') noise(T.fly, { freq: 500, to: 2600, type: 'bandpass', q: 2.5, vol: .16, attack: .3 }); // air tearing, rising as it closes in
  else { tone(2900, .35, { type: 'triangle', vol: .16 }); tone(70, .5, { to: 40, vol: .4 }); noise(.25, { freq: 1600, vol: .3 }); } // helmet ring + body thump
}

export const killcamOn = () => view.kc;
export const killcamReady = () => !view.kc && !NET.on && S.killcam !== false; // a headshot kill now would get the bullet cam
export function startKillcam(from, to, victim, title = 'HEADSHOT', head = true) { // called by the shot that kills with a headshot (or wins the match: title FINAL KILL)
  if (!killcamReady()) return;
  for (const p of [...parts, ...puffs]) if (p.visible && p.position.distanceTo(to) < 1.5) p.visible = false; // the blood waits for the bullet
  KC.from.copy(from); KC.to.copy(to);
  if (victim && head) KC.to.copy(headAt(victim)); // the middle of the skull, not the hit point on its surface
  ov.querySelector('b').textContent = title;
  KC.dir.copy(to).sub(from).normalize(); KC.victim = victim; KC.t = 0; KC.hit = false; KC.spin = Math.random() < .5 ? -1 : 1;
  KC.side.crossVectors(KC.dir, new V3(0, 1, 0)).normalize(); KC.up.crossVectors(KC.side, KC.dir);
  view.kc = true; document.body.classList.add('kc'); ov.className = 'on'; play('start', { vol: .6 });
}
export function killcamScale() { // world-time multiplier: everything (bots, the fall, blood) runs at this speed
  if (!view.kc) return 1; const t = KC.t;
  if (t < T.slow) return lerp(1, .05, clamp(t / T.slow, 0, 1));
  if (t < T.slow + T.fly) return .015; // the world all but stops while the bullet is in the air
  const u = (t - T.slow - T.fly) / T.after; return lerp(.12, 1, u * u * u);
}
const _a = new V3(), _b = new V3(), _c = new V3(), _d = new V3();
export function killcamCam(rdt) { // returns true while the killcam owns the camera (the slow-down phase keeps your own eyes)
  if (!view.kc) return false;
  KC.t += rdt; const t = KC.t;
  if (t >= T.slow + T.fly + T.after) { view.kc = false; bullet.visible = false; document.body.classList.remove('kc'); ov.className = ''; return false; }
  const vu = KC.victim?.mesh?.userData; if (vu && !KC.hit) vu.deadT = 0; // the victim stands until the bullet lands
  if (t < T.slow) return false;
  if (t < T.slow + T.fly) { // ride the bullet: just behind it and off to one side, the camera slowly corkscrews round its path
    if (!bullet.visible) { bullet.visible = true; play('fly', { rate: .5, vol: .8, delay: T.fly - .8 }); ov.className = 'on fly'; } // whiz at half speed (deeper), timed to pass just before the hit
    const u = (t - T.slow) / T.fly, e = u * u * (3 - 2 * u), dist = KC.from.distanceTo(KC.to);
    bullet.position.lerpVectors(KC.from, KC.to, e); bullet.lookAt(KC.to); body.rotation.y += rdt * 30; // rifling spin
    streak.scale.y = clamp(dist * e, .05, 1.2); streak.position.z = streak.scale.y / 2;
    rings.forEach((r, i) => { const k = (u * 6 + i / rings.length) % 1; r.position.z = k * .5; r.scale.setScalar(1 + k * 3); r.material.opacity = .1 * (1 - k); }); // pressure rings shed behind it
    // first ride behind the bullet; for the last stretch cut wide to the side of the head so the bullet is seen going in
    const a = u * 1.4 * KC.spin, off = .1, w = clamp((u - .55) / .17, 0, 1), ws = w * w * (3 - 2 * w);
    _a.copy(KC.side).multiplyScalar(Math.cos(a) * off).addScaledVector(KC.up, Math.sin(a) * off + .02);
    const follow = _a.add(bullet.position).addScaledVector(KC.dir, -.32), sideCam = _c.copy(KC.to).addScaledVector(KC.side, 1.9 * KC.spin).addScaledVector(KC.up, .25).addScaledVector(KC.dir, -.55);
    camera.position.lerpVectors(follow, sideCam, ws);
    _b.copy(bullet.position).addScaledVector(KC.dir, .6).lerp(_d.copy(KC.to).addScaledVector(KC.dir, -.15), ws);
    camera.up.set(0, 1, 0); camera.lookAt(_b); camera.rotateZ(Math.sin(a) * .25 * (1 - ws));
    camera.fov = lerp(42, 34, ws); camera.updateProjectionMatrix(); return true;
  }
  if (!KC.hit) { // impact
    KC.hit = true; bullet.visible = false; play('impact'); ov.style.setProperty('--flash', S.flash / 100); ov.className = 'on hit';
    blood(KC.to, KC.dir, 2.4, true); blood(KC.to, KC.dir, 1.6, true); spark(KC.to, .45, .12);
  }
  const u = (t - T.slow - T.fly) / T.after, v = KC.victim?.pos || KC.to; // circle the fall, easing back and down to the body
  const a = 1.25 * KC.spin + u * .9 * KC.spin, r = lerp(1.1, 2.6, 1 - Math.pow(1 - u, 2));
  _b.set(lerp(KC.to.x, v.x, u), lerp(KC.to.y, v.y + .5, u), lerp(KC.to.z, v.z, u));
  _a.copy(KC.dir).multiplyScalar(-Math.cos(a) * r).addScaledVector(KC.side, Math.sin(a) * r);
  camera.position.copy(_b).add(_a).setY(_b.y + lerp(.15, .9, u)); camera.up.set(0, 1, 0); camera.lookAt(_b);
  camera.fov = lerp(40, 60, u); camera.updateProjectionMatrix(); return true;
}
