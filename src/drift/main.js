import * as THREE from 'three';

// ---------- sound: synthesized with Web Audio, no files needed ----------
const AC = new (window.AudioContext || window.webkitAudioContext)();
const out = AC.createBiquadFilter(); out.type = 'lowpass'; out.frequency.value = 20000; // also used to muffle sound underwater
const master = AC.createGain(); out.connect(master); master.connect(AC.destination);
const muteBtn = document.createElement('button'); muteBtn.id = 'mute'; muteBtn.title = 'Sound on/off (M)'; document.body.append(muteBtn);
let muted = localStorage.getItem('muted') === '1';
const applyMute = () => { master.gain.value = muted ? 0 : .6; muteBtn.textContent = muted ? '🔇' : '🔊'; };
muteBtn.onclick = () => { muted = !muted; localStorage.setItem('muted', muted ? '1' : '0'); applyMute(); muteBtn.blur(); };
addEventListener('keydown', e => { if (e.code === 'KeyM' && !e.repeat) muteBtn.onclick(); });
applyMute();
const unlock = () => { if (AC.state !== 'running') AC.resume(); }; // browsers only allow sound after a click or key press
addEventListener('pointerdown', unlock); addEventListener('keydown', unlock);
const noiseBuf = AC.createBuffer(1, AC.sampleRate * 2, AC.sampleRate);
{ const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
function env(g, t, vol, attack, dur) { g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + attack); g.gain.exponentialRampToValueAtTime(.0001, t + dur); }
function tone(freq, dur = .2, { to, type = 'sine', vol = .25, delay = 0, attack = .005 } = {}) {
  if (muted || AC.state !== 'running') return;
  const t = AC.currentTime + delay, o = AC.createOscillator(), g = AC.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t); if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
  env(g, t, vol, attack, dur); o.connect(g).connect(out); o.start(t); o.stop(t + dur + .05);
}
function noise(dur = .3, { freq = 1000, to, type = 'lowpass', vol = .3, delay = 0, attack = .005, q = 1 } = {}) {
  if (muted || AC.state !== 'running') return;
  const t = AC.currentTime + delay, s = AC.createBufferSource(), f = AC.createBiquadFilter(), g = AC.createGain();
  s.buffer = noiseBuf; s.loop = true; f.type = type; f.Q.value = q;
  f.frequency.setValueAtTime(freq, t); if (to) f.frequency.exponentialRampToValueAtTime(to, t + dur);
  env(g, t, vol, attack, dur); s.connect(f).connect(g).connect(out); s.start(t, Math.random()); s.stop(t + dur + .05);
}
const chord = (notes, gap = .08, o = {}) => notes.forEach((n, i) => tone(n, o.dur || .3, { ...o, delay: i * gap }));
// a continuous sound (engine, wind, siren...) whose volume / filter / pitch is steered every frame
function loop(kind, { type = 'sawtooth', filter = 'lowpass', freq = 100, cutoff = 800, q = 1 } = {}) {
  const src = kind === 'noise' ? AC.createBufferSource() : AC.createOscillator();
  if (kind === 'noise') { src.buffer = noiseBuf; src.loop = true; } else { src.type = type; src.frequency.value = freq; }
  const f = AC.createBiquadFilter(); f.type = filter; f.frequency.value = cutoff; f.Q.value = q;
  const g = AC.createGain(); g.gain.value = 0;
  src.connect(f).connect(g).connect(out); src.start();
  return { set(vol, cut, fr) { const t = AC.currentTime; g.gain.setTargetAtTime(vol, t, .08); if (cut) f.frequency.setTargetAtTime(cut, t, .08); if (fr && src.frequency) src.frequency.setTargetAtTime(fr, t, .08); } };
}
const $ = id => document.getElementById(id);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const seeded = s => () => (s = (s * 16807) % 2147483647) / 2147483647;
const fmt = t => `${Math.floor(t / 60)}:${(t % 60).toFixed(2).padStart(5, '0')}`;

const WORLDS = [
  { name: 'Sunset Isles', desc: 'Warm skies, wide gaps', sky: 0xf39a6b, fog: [40, 230], hemi: [0xffd7a8, 0x40305a, 1.3], sun: 0xffb070, rock: 0x8a6a8c, top: 0x6fbf6a, seed: 7, disc: 0xfff1c4, curve: 1 },
  { name: 'Night Storm', desc: 'Rain, lightning, tight turns', sky: 0x141a33, fog: [25, 160], hemi: [0x6070b0, 0x101020, .9], sun: 0x8090ff, rock: 0x3a3f55, top: 0x2f5a4a, seed: 21, disc: 0xdde4ff, storm: true, curve: 1.3 },
  { name: 'Crystal Canyon', desc: 'Glowing crystals everywhere', sky: 0x2a1350, fog: [30, 190], hemi: [0xd0a0ff, 0x200a40, 1.1], sun: 0xff80ff, rock: 0x4a2a6a, top: 0x8ff0ff, seed: 42, disc: 0xffc8ff, crystal: true, curve: 1.6 },
];
const UPGRADES = { speed: ['Top speed', 'Faster cruising'], handling: ['Handling', 'Sharper turns'], boost: ['Boost tank', 'Boost for longer'] };
const COST = [60, 150, 300];
const save = Object.assign({ coins: 0, up: { speed: 0, handling: 0, boost: 0 }, best: {}, ghost: {} }, JSON.parse(localStorage.getItem('skyforge') || '{}'));
const persist = () => localStorage.setItem('skyforge', JSON.stringify(save));
let worldIdx = 0;
const wind = loop('noise', { filter: 'bandpass', cutoff: 600, q: .7 }), engine = loop('osc', { type: 'sawtooth', freq: 70, cutoff: 400 });
let wasBoost = false;

// ---------- renderer ----------
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
document.body.prepend(renderer.domElement);
const camera = new THREE.PerspectiveCamera(60, innerWidth / innerHeight, .1, 700);
addEventListener('resize', () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); });
const keys = new Set();
addEventListener('keydown', e => { if (e.code.startsWith('Arrow') || e.code === 'Space') e.preventDefault(); keys.add(e.code); });
addEventListener('keyup', e => keys.delete(e.code));
addEventListener('blur', () => keys.clear());
const k = (...c) => c.some(x => keys.has(x));

// ---------- menu ----------
function showMenu() {
  state = 'menu';
  $('hud').style.display = $('help').style.display = 'none'; $('result').style.display = 'none';
  $('menu').style.display = 'grid';
  $('coinTotal').textContent = `🪙 ${save.coins} coins`;
  $('worlds').innerHTML = WORLDS.map((w, i) =>
    `<button class="world ${i === worldIdx ? 'sel' : ''}" data-i="${i}"><b>${w.name}</b><small>${w.desc}</small><small>Best: ${save.best[i] ? fmt(save.best[i]) : '—'}</small></button>`).join('');
  $('ups').innerHTML = Object.entries(UPGRADES).map(([key, [name, desc]]) => {
    const lv = save.up[key], max = lv >= 3;
    return `<div class="up"><b>${name}</b><small>${desc}</small><div class="pips">${'■'.repeat(lv)}${'□'.repeat(3 - lv)}</div>
      <button data-up="${key}" ${max || save.coins < COST[lv] ? 'disabled' : ''}>${max ? 'Maxed' : `Buy · ${COST[lv]} 🪙`}</button></div>`;
  }).join('');
  for (const b of document.querySelectorAll('.world')) b.onclick = () => { worldIdx = +b.dataset.i; tone(600, .08, { type: 'triangle', vol: .12 }); showMenu(); };
  for (const b of document.querySelectorAll('[data-up]')) b.onclick = () => {
    const key = b.dataset.up; chord([660, 880, 1320], .05, { type: 'triangle', vol: .15 }); save.coins -= COST[save.up[key]]; save.up[key]++; persist(); showMenu();
  };
  // menu backdrop: slow fly-by of the selected world
  buildWorld(WORLDS[worldIdx]);
}
$('go').onclick = () => startRace();
$('retry').onclick = () => startRace();
$('toMenu').onclick = () => showMenu();

// ---------- world ----------
const N = 30, GAP = 60, START_Z = -80;
let scene, W, ship, ghostShip, rings, coins, islands, rain, flashT, hemi;
function coursePoint(i, s, c) {
  return new THREE.Vector3(c * (16 * Math.sin(i * .45 + s) + 8 * Math.sin(i * 1.1 + s * 3)), 8 * Math.sin(i * .3 + s * 2) + 3 * Math.sin(i * .9), START_Z - i * GAP);
}
function makeShip(opacity = 1) {
  const g = new THREE.Group(), t = opacity < 1;
  const m = (c, e = 0) => new THREE.MeshStandardMaterial({ color: c, emissive: e, emissiveIntensity: .9, metalness: .6, roughness: .3, transparent: t, opacity });
  const body = new THREE.Mesh(new THREE.ConeGeometry(.5, 2.4, 8), m(t ? 0x9fd0ff : 0xeef0ff)); body.rotation.x = -Math.PI / 2; g.add(body);
  const wing = new THREE.Mesh(new THREE.BoxGeometry(4, .08, .9), m(0x6a4cff, 0x3a1cff)); wing.position.z = .4; g.add(wing);
  const fin = new THREE.Mesh(new THREE.BoxGeometry(.08, .7, .6), m(0x6a4cff, 0x3a1cff)); fin.position.set(0, .35, .8); g.add(fin);
  const trail = new THREE.Mesh(new THREE.ConeGeometry(.25, 2.5, 8), new THREE.MeshBasicMaterial({ color: 0x9fd0ff, transparent: true, opacity: t ? .2 : .6 }));
  trail.rotation.x = Math.PI / 2; trail.position.z = 2.2; g.add(trail); g.userData.trail = trail;
  return g;
}
function buildWorld(w) {
  W = w; scene = new THREE.Scene(); camera.clear();
  scene.background = new THREE.Color(w.sky); scene.fog = new THREE.Fog(w.sky, ...w.fog);
  hemi = new THREE.HemisphereLight(...w.hemi); scene.add(hemi);
  const sun = new THREE.DirectionalLight(w.sun, 2.2); sun.position.set(-30, 40, -50); scene.add(sun);
  const disc = new THREE.Mesh(new THREE.SphereGeometry(w.storm ? 9 : 18), new THREE.MeshBasicMaterial({ color: w.disc, fog: false }));
  disc.position.set(-60, 30, -450); camera.add(disc); scene.add(camera);
  const r = seeded(w.seed);
  // rings + coins along the course
  rings = []; coins = [];
  for (let i = 0; i < N; i++) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(3.2, .28, 10, 36), new THREE.MeshStandardMaterial({ color: 0xffe066, emissive: 0xffaa00, emissiveIntensity: .4 }));
    ring.position.copy(coursePoint(i, w.seed, w.curve)); scene.add(ring); rings.push(ring);
    if (i === N - 1) { ring.material.color.set(0xffffff); ring.scale.setScalar(1.3); }
    if (i < N - 1) for (const f of [.33, .66]) {
      const a = coursePoint(i, w.seed, w.curve), b = coursePoint(i + 1, w.seed, w.curve);
      const c = new THREE.Mesh(new THREE.CylinderGeometry(.55, .55, .12, 16), new THREE.MeshStandardMaterial({ color: 0xffd700, emissive: 0xaa7700, metalness: .8, roughness: .2 }));
      c.rotation.x = Math.PI / 2; c.position.lerpVectors(a, b, f); c.position.x += (r() - .5) * 6; c.position.y += (r() - .5) * 4;
      scene.add(c); coins.push(c);
    }
  }
  // islands / crystals, kept away from the flight line
  islands = [];
  const rockMat = new THREE.MeshStandardMaterial({ color: w.rock, flatShading: true });
  const topMat = new THREE.MeshStandardMaterial({ color: w.top, flatShading: true, emissive: w.crystal ? w.top : 0, emissiveIntensity: w.crystal ? .6 : 0 });
  const endZ = START_Z - N * GAP - 120;
  for (let i = 0; i < 230; i++) {
    const s = 2 + r() * 6, z = 20 + r() * (endZ - 20);
    const line = coursePoint((START_Z - z) / GAP, w.seed, w.curve);
    let x = -90 + r() * 180, y = -40 + r() * 75;
    const dx = x - line.x, dy = y - line.y, d = Math.hypot(dx, dy);
    if (d < s + 8) { x = line.x + (dx / (d || 1)) * (s + 9); y = line.y + (dy / (d || 1)) * (s + 9); }
    const g = new THREE.Group();
    if (w.crystal) {
      const c = new THREE.Mesh(new THREE.OctahedronGeometry(s), topMat); c.scale.y = 1.6; g.add(c);
    } else {
      const rock = new THREE.Mesh(new THREE.ConeGeometry(s, s * 1.6, 7), rockMat); rock.rotation.x = Math.PI; g.add(rock);
      const top = new THREE.Mesh(new THREE.CylinderGeometry(s * 1.02, s, .6, 7), topMat); top.position.y = s * .8; g.add(top);
    }
    g.position.set(x, y, z); g.rotation.y = r() * 6; g.userData.r = s * .9; scene.add(g); islands.push(g);
  }
  rain = null;
  if (w.storm) {
    const pts = new Float32Array(3000 * 3);
    for (let i = 0; i < pts.length; i += 3) { pts[i] = (Math.random() - .5) * 80; pts[i + 1] = (Math.random() - .5) * 60; pts[i + 2] = -Math.random() * 120; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pts, 3));
    rain = new THREE.Points(g, new THREE.PointsMaterial({ color: 0xaab8ff, size: .15, transparent: true, opacity: .7 }));
    scene.add(rain);
  }
  flashT = 3;
  ship = makeShip(); scene.add(ship);
  ghostShip = null;
  camera.position.set(0, 3, 12); camera.lookAt(0, 0, -20); camera.fov = 60; camera.updateProjectionMatrix();
}

// ---------- race ----------
let state = 'menu', raceT, countdown, nextRing, penalty, hull, hitCd, speed, boost, got, rec, recT, ghost, prevZ, toastT = 0;
const vel = new THREE.Vector2(), camTarget = new THREE.Vector3();
function toast(msg, color = '#fff') { $('toast').textContent = msg; $('toast').style.color = color; toastT = 1.2; }
function startRace() {
  buildWorld(WORLDS[worldIdx]);
  $('menu').style.display = $('result').style.display = 'none';
  $('hud').style.display = 'block'; $('help').style.display = 'block';
  state = 'race'; raceT = 0; countdown = 3; nextRing = 0; penalty = 0; hull = 3; hitCd = 0; got = 0;
  speed = 0; boost = 1; vel.set(0, 0); rec = []; recT = 0; prevZ = 0;
  ghost = save.ghost[worldIdx] || null;
  if (ghost) { ghostShip = makeShip(.35); scene.add(ghostShip); }
  tone(440, .15, { type: 'square', vol: .1 });
  highlight();
}
function highlight() {
  rings.forEach((r, i) => { r.material.emissiveIntensity = i === nextRing ? 2 : i < nextRing ? .1 : .4; });
}
function finish(crashed) {
  state = 'result';
  save.coins += got;
  const total = raceT + penalty;
  let record = false;
  if (!crashed && (!save.best[worldIdx] || total < save.best[worldIdx])) {
    record = true; save.best[worldIdx] = total; save.ghost[worldIdx] = rec;
  }
  persist();
  if (crashed) tone(300, .9, { to: 60, type: 'sawtooth', vol: .2 });
  else chord(record ? [523, 659, 784, 1047, 1319] : [523, 659, 784], .12, { type: 'triangle', vol: .2, dur: .5 });
  $('resTitle').textContent = crashed ? 'Crashed!' : record ? 'New record!' : 'Finished!';
  $('resTime').textContent = crashed ? `Made it through ${nextRing} of ${N} rings` : `${fmt(total)}${penalty ? `  (incl. +${penalty}s missed rings)` : ''}`;
  $('resInfo').textContent = `+${got} coins collected · Best: ${save.best[worldIdx] ? fmt(save.best[worldIdx]) : '—'}`;
  $('result').style.display = 'grid'; $('hud').style.display = $('help').style.display = 'none';
}

const clock = new THREE.Clock();
renderer.setAnimationLoop(() => {
  const dt = Math.min(clock.getDelta(), .05), t = clock.elapsedTime;
  toastT -= dt; $('toast').style.opacity = clamp(toastT, 0, 1);
  if (state === 'race') update(dt, t);
  else if (scene) {
    wind.set(.04, 500); engine.set(0); // idle camera drift for menu / results
    camera.position.set(Math.sin(t * .2) * 10, 4 + Math.sin(t * .3) * 2, 20 - (t * 8) % 600);
    camera.lookAt(0, 0, camera.position.z - 30);
    ship.position.set(Math.sin(t * .5) * 4, Math.sin(t * .7) * 1.5, camera.position.z - 12); ship.rotation.z = -Math.cos(t * .5) * .3;
  }
  if (scene) { animateWorld(dt, t); renderer.render(scene, camera); }
});

function animateWorld(dt, t) {
  for (const r of rings) r.rotation.z += dt * .8;
  for (const c of coins) c.rotation.z += dt * 3;
  if (rain) {
    const p = rain.geometry.attributes.position;
    for (let i = 0; i < p.count; i++) { let y = p.getY(i) - 40 * dt; if (y < -30) y += 60; p.setY(i, y); }
    p.needsUpdate = true; rain.position.set(camera.position.x, camera.position.y, camera.position.z);
  }
  if (W.storm) {
    flashT -= dt;
    const flash = flashT < .12 && flashT > 0;
    hemi.intensity = flash ? 4 : W.hemi[2];
    scene.background.set(flash ? 0x8890c0 : W.sky);
    if (flashT < 0) { flashT = 3 + Math.random() * 5; noise(3, { freq: 400, to: 50, vol: .6, attack: .05, delay: .15 }); }
  }
}

function update(dt, t) {
  const up = save.up;
  if (countdown > 0) {
    const before = Math.ceil(countdown);
    countdown -= dt;
    if (Math.ceil(countdown) !== before) countdown > 0 ? tone(440, .15, { type: 'square', vol: .1 }) : tone(880, .5, { type: 'square', vol: .12 });
    wind.set(.04, 400); engine.set(.04, 300, 55);
    $('big').textContent = countdown > 0 ? Math.ceil(countdown) : 'GO!';
    if (countdown <= 0) setTimeout(() => $('big').textContent = '', 500);
    camera.position.set(0, 2.5, 9); camera.lookAt(0, 0, -12);
    return;
  }
  raceT += dt;
  const cruise = 34 + up.speed * 5, boosting = k('ShiftLeft', 'ShiftRight') && boost > 0;
  const cap = 1 + up.boost * .4;
  boost = clamp(boost + (boosting ? -.55 / cap : .06) * dt, 0, 1);
  speed += ((boosting ? cruise + 28 : cruise) - speed) * dt * 1.6;
  const agility = 4 + up.handling * 1.4, lat = 20 + up.handling * 4;
  const ix = (k('KeyD', 'ArrowRight') ? 1 : 0) - (k('KeyA', 'ArrowLeft') ? 1 : 0);
  const iy = (k('KeyW', 'ArrowUp') ? 1 : 0) - (k('KeyS', 'ArrowDown') ? 1 : 0);
  vel.x += (ix * lat - vel.x) * dt * agility; vel.y += (iy * lat * .75 - vel.y) * dt * agility;
  prevZ = ship.position.z;
  ship.position.x = clamp(ship.position.x + vel.x * dt, -70, 70);
  ship.position.y = clamp(ship.position.y + vel.y * dt, -30, 30);
  ship.position.z -= speed * dt;
  ship.rotation.z = -vel.x * .045; ship.rotation.x = vel.y * .03;
  ship.userData.trail.scale.y = speed / 34;
  wind.set(.06 + speed / 500, 300 + speed * 12); engine.set(.05, 300 + speed * 8 + (boosting ? 700 : 0), 50 + speed * 1.2);
  if (boosting && !wasBoost) noise(.7, { freq: 300, to: 2400, type: 'bandpass', vol: .25, q: 1.5 });
  wasBoost = boosting;

  camTarget.set(ship.position.x * .85, ship.position.y + 2.5, ship.position.z + 9);
  camera.position.lerp(camTarget, 1 - Math.exp(-dt * 6));
  camera.lookAt(ship.position.x, ship.position.y, ship.position.z - 12);
  camera.fov = 60 + (speed - 34) * .45; camera.updateProjectionMatrix();

  // record ghost every 0.05s
  recT += dt;
  while (recT >= .05) { recT -= .05; rec.push(+ship.position.x.toFixed(1), +ship.position.y.toFixed(1), +ship.position.z.toFixed(1)); }
  if (ghostShip) {
    const f = raceT / .05, i = Math.floor(f) * 3;
    if (i + 5 < ghost.length) {
      const a = f % 1;
      ghostShip.position.set(ghost[i] + (ghost[i + 3] - ghost[i]) * a, ghost[i + 1] + (ghost[i + 4] - ghost[i + 1]) * a, ghost[i + 2] + (ghost[i + 5] - ghost[i + 2]) * a);
    } else ghostShip.visible = false;
  }

  // rings: checked when the ship crosses each ring's plane
  const ring = rings[nextRing];
  if (ring && prevZ > ring.position.z && ship.position.z <= ring.position.z) {
    if (Math.hypot(ring.position.x - ship.position.x, ring.position.y - ship.position.y) < 3.5) {
      boost = Math.min(1, boost + .25); speed += 10; ring.material.color.set(0x7dffb0); toast('Nice!', '#7dffb0'); chord([880, 1109, 1319], .06, { vol: .16, type: 'triangle' });
    } else { penalty += 2; tone(180, .35, { to: 90, type: 'square', vol: .1 }); ring.material.color.set(0xff4060); toast('Missed ring  +2s', '#ff7088'); }
    nextRing++; highlight();
    if (nextRing === N) return finish(false);
  }
  for (let i = coins.length - 1; i >= 0; i--) if (coins[i].position.distanceTo(ship.position) < 2.4) {
    scene.remove(coins[i]); coins.splice(i, 1); got++; tone(1320, .12, { to: 1980, type: 'triangle', vol: .12 });
  }
  hitCd -= dt;
  for (const m of islands) {
    if (hitCd <= 0 && Math.abs(m.position.z - ship.position.z) < 12 && m.position.distanceTo(ship.position) < m.userData.r + .8) {
      hull--; hitCd = 1.2; speed = 12; noise(.6, { freq: 900, to: 100, vol: .5 }); tone(90, .4, { to: 40, vol: .5 }); toast(hull ? 'Hull damaged!' : 'Hull destroyed!', '#ff7088');
      if (hull <= 0) return finish(true);
    }
  }
  ship.visible = hitCd > 0 ? Math.floor(t * 12) % 2 === 0 : true;
  $('hud').innerHTML = `${W.name}<br>⏱ ${fmt(raceT + penalty)}${save.best[worldIdx] ? ` <small style="opacity:.7">best ${fmt(save.best[worldIdx])}</small>` : ''}<br>
    Ring ${Math.min(nextRing + 1, N)} / ${N}<br>Hull ${'♥'.repeat(hull)}<br>🪙 ${got}<br>Boost<div class="bar"><i style="width:${boost * 100}%"></i></div>`;
}

showMenu();
