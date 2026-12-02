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
const rnd = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const best = JSON.parse(localStorage.getItem('emberkeep') || '{"wave":0,"kills":0}');
$('best').textContent = best.wave ? `Best: reached night ${best.wave} · ${best.kills} shadows banished` : '';

const TYPES = {
  walker: { hp: 2, speed: 2.4, size: .8, color: 0x5a00ff, reward: 3, dmg: 1 },
  runner: { hp: 1, speed: 4.8, size: .55, color: 0x00c8ff, reward: 3, dmg: 1 },
  flyer: { hp: 2, speed: 3, size: .7, color: 0x40ff9a, reward: 5, dmg: 1, fly: true },
  brute: { hp: 7, speed: 1.4, size: 1.4, color: 0xff2a6a, reward: 10, dmg: 3 },
  boss: { hp: 90, speed: .8, size: 2.8, color: 0xff0040, reward: 150, dmg: 10, boss: true },
};
const LAST_WAVE = 10, MAX_HP = 20;
const TURRET = { cost: [50, 100, 200], range: [10, 13, 16], rate: [1, .65, .42], dmg: [1, 1, 2], color: [0xffa040, 0xff5a20, 0xffffff] };

// ---------- scene ----------
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
document.body.prepend(renderer.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0d0b1f); scene.fog = new THREE.Fog(0x0d0b1f, 28, 70);
const camera = new THREE.PerspectiveCamera(55, innerWidth / innerHeight, .1, 300);
camera.position.set(0, 22, 19); camera.lookAt(0, 0, 1);
addEventListener('resize', () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); });

scene.add(new THREE.HemisphereLight(0x5060c0, 0x100810, .55));
const moonL = new THREE.DirectionalLight(0x8090ff, .5); moonL.position.set(10, 20, -10); scene.add(moonL);
const moon = new THREE.Mesh(new THREE.SphereGeometry(4), new THREE.MeshBasicMaterial({ color: 0xe8ecff, fog: false })); moon.position.set(-40, 40, -90); scene.add(moon);
{ const pts = new Float32Array(900); for (let i = 0; i < pts.length; i += 3) { const a = rnd(0, 6.28), e = rnd(.15, 1.3), r = 150; pts[i] = Math.cos(a) * Math.cos(e) * r; pts[i + 1] = Math.sin(e) * r; pts[i + 2] = Math.sin(a) * Math.cos(e) * r; }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pts, 3));
  scene.add(new THREE.Points(g, new THREE.PointsMaterial({ color: 0xffffff, size: .6, fog: false }))); }

const ground = new THREE.Mesh(new THREE.CircleGeometry(34, 64), new THREE.MeshStandardMaterial({ color: 0x2a2440, roughness: 1 }));
ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);
const stoneMat = new THREE.MeshStandardMaterial({ color: 0x4a4460, flatShading: true });
for (let i = 0; i < 50; i++) {
  const s = new THREE.Mesh(new THREE.DodecahedronGeometry(rnd(.4, 1.4)), stoneMat);
  const a = rnd(0, 6.28), d = rnd(10, 32); s.position.set(Math.cos(a) * d, 0, Math.sin(a) * d); s.castShadow = true; scene.add(s);
}
for (let i = 0; i < 14; i++) { // dead trees around the edge
  const a = rnd(0, 6.28), d = rnd(24, 32), tr = new THREE.Group();
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(.15, .35, 5), new THREE.MeshStandardMaterial({ color: 0x241a20 })); trunk.position.y = 2.5; tr.add(trunk);
  for (let j = 0; j < 3; j++) { const br = new THREE.Mesh(new THREE.CylinderGeometry(.05, .12, 2), trunk.material); br.position.set(0, 3 + j * .6, 0); br.rotation.z = rnd(-1.2, 1.2); br.rotation.y = rnd(0, 6); tr.add(br); }
  tr.position.set(Math.cos(a) * d, 0, Math.sin(a) * d); tr.traverse(m => m.castShadow = true); scene.add(tr);
}
const post = new THREE.Mesh(new THREE.CylinderGeometry(.25, .4, 2.2), new THREE.MeshStandardMaterial({ color: 0x3a2a20 })); post.position.y = 1.1; scene.add(post);
const flame = new THREE.Mesh(new THREE.SphereGeometry(.6, 16, 16), new THREE.MeshBasicMaterial({ color: 0xffa040 })); flame.position.y = 2.6; scene.add(flame);
const light = new THREE.PointLight(0xff9040, 70, 34, 1.5); light.position.y = 2.8; light.castShadow = true; scene.add(light);

// turret pedestals
const pedestals = [];
for (let i = 0; i < 8; i++) {
  const a = i / 8 * Math.PI * 2 + Math.PI / 8;
  const p = new THREE.Mesh(new THREE.CylinderGeometry(.9, 1.1, .6, 8), new THREE.MeshStandardMaterial({ color: 0x5a5470, flatShading: true }));
  p.position.set(Math.cos(a) * 7, .3, Math.sin(a) * 7); p.castShadow = p.receiveShadow = true; scene.add(p);
  p.userData = { level: 0, cd: 0, orb: null };
  pedestals.push(p);
}

// ---------- state ----------
let wave = 0, hp = MAX_HP, embers = 60, kills = 0, power = 0, phase = 'start', queue = [], spawnT = 0, boss = null;
const enemies = [], balls = [], bits = [];
const fire = loop('noise', { filter: 'lowpass', cutoff: 400 });

function burst(pos, color, n = 14, f = 6) {
  for (let i = 0; i < n; i++) {
    const p = new THREE.Mesh(new THREE.BoxGeometry(.18, .18, .18), new THREE.MeshBasicMaterial({ color }));
    p.position.copy(pos); p.userData = { v: new THREE.Vector3(rnd(-1, 1), rnd(0, 1.5), rnd(-1, 1)).multiplyScalar(f), life: .6 };
    scene.add(p); bits.push(p);
  }
}
let toastT = 0;
function toast(msg) { $('toast').innerHTML = msg; toastT = 2.2; }

function spawnEnemy(type, at) {
  const T = TYPES[type], g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: 0x1a1028, emissive: T.color, emissiveIntensity: .5, flatShading: true });
  const body = new THREE.Mesh(type === 'brute' || type === 'boss' ? new THREE.DodecahedronGeometry(T.size, 0) : new THREE.IcosahedronGeometry(T.size, 0), mat);
  body.castShadow = true; g.add(body);
  const eye = new THREE.MeshBasicMaterial({ color: T.boss ? 0xffee00 : 0xff2a4a });
  for (const x of [-.3, .3]) { const e = new THREE.Mesh(new THREE.SphereGeometry(T.size * .13), eye); e.position.set(x * T.size, T.size * .25, T.size * .88); g.add(e); }
  if (T.fly) for (const s of [-1, 1]) { const w = new THREE.Mesh(new THREE.BoxGeometry(1.2, .05, .5), mat); w.position.x = s * .9; g.add(w); g.userData.wings = (g.userData.wings || []).concat(w); }
  if (T.boss) { const crown = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.4, .8, 6, 1, true), new THREE.MeshBasicMaterial({ color: 0xffd36b, side: THREE.DoubleSide })); crown.position.y = T.size + .2; g.add(crown); }
  const a = rnd(0, 6.28);
  if (at) g.position.copy(at); else g.position.set(Math.cos(a) * 32, 0, Math.sin(a) * 32);
  const e = { type, T, mesh: g, mat, hp: T.hp * (1 + Math.max(0, wave - 5) * .15), maxHp: 0, phase: rnd(0, 6), flash: 0, summon: 4 };
  e.maxHp = e.hp; g.position.y = T.fly ? 3 : T.size;
  scene.add(g); enemies.push(e);
  if (T.boss) { boss = e; $('boss').style.display = 'block'; }
}
function waveQueue(n) {
  const q = [];
  for (let i = 0; i < 5 + n * 2; i++) q.push('walker');
  if (n >= 2) for (let i = 0; i < n * 2; i++) q.push('runner');
  if (n >= 3) for (let i = 0; i < n; i++) q.push('flyer');
  if (n >= 4) for (let i = 0; i < Math.floor(n / 2); i++) q.push('brute');
  for (let i = q.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [q[i], q[j]] = [q[j], q[i]]; }
  if (n === LAST_WAVE) q.splice(6, 0, 'boss');
  return q;
}
function hurt(e, dmg, at) {
  e.hp -= dmg; e.flash = .1;
  if (e.hp > 0) return tone(220, .08, { to: 130, type: 'triangle', vol: .1 });
  if (e.T.boss) { noise(2.5, { freq: 700, to: 40, vol: .7 }); tone(80, 2, { to: 30, type: 'sawtooth', vol: .3 }); }
  else { noise(.3, { freq: 2200, to: 250, vol: .18 }); tone(520, .25, { to: 90, type: 'sawtooth', vol: .06 }); }
  burst(e.mesh.position, e.T.color, e.T.boss ? 60 : 18, e.T.boss ? 12 : 6);
  scene.remove(e.mesh); enemies.splice(enemies.indexOf(e), 1);
  embers += e.T.reward; kills++;
  if (e === boss) { boss = null; $('boss').style.display = 'none'; }
}

// ---------- phases ----------
function startWave() {
  wave++; phase = 'wave'; queue = waveQueue(wave); spawnT = 1;
  $('shop').style.display = 'none';
  toast(wave === LAST_WAVE ? '👑 Night 10: the Shadow King rises' : `Night ${wave}`);
  if (wave === LAST_WAVE) { tone(55, 2.5, { type: 'sawtooth', vol: .3, attack: .4 }); tone(52, 2.5, { type: 'sawtooth', vol: .25, attack: .4, delay: .3 }); }
  else { tone(110, 1.3, { type: 'sawtooth', vol: .14, attack: .25 }); tone(165, 1.3, { type: 'sawtooth', vol: .1, attack: .25, delay: .15 }); }
}
function buildPhase() {
  phase = 'build';
  chord([659, 784, 988], .1, { type: 'triangle', vol: .15, dur: .5 });
  toast(`Night ${wave} survived! <br><small>Build turrets, then start the next night</small>`);
  renderShop();
}
function renderShop() {
  const powerCost = 80 * (power + 1);
  $('shop').innerHTML = `
    <button id="bPower" ${power >= 3 || embers < powerCost ? 'disabled' : ''}>${power >= 3 ? 'Fireball maxed' : `🔥 Fireball power +1 · ${powerCost}`}</button>
    <button id="bRepair" ${hp >= MAX_HP || embers < 40 ? 'disabled' : ''}>🏮 Repair +5 · 40</button>
    <button id="bGo" class="go">Start night ${wave + 1} ▶</button>`;
  $('shop').style.display = 'flex';
  $('bPower').onclick = () => { chord([440, 660, 880], .05, { type: 'triangle', vol: .14 }); embers -= powerCost; power++; renderShop(); };
  $('bRepair').onclick = () => { chord([392, 523], .08, { type: 'triangle', vol: .14 }); embers -= 40; hp = Math.min(MAX_HP, hp + 5); renderShop(); };
  $('bGo').onclick = startWave;
}
function endGame(won) {
  phase = 'over'; fire.set(0);
  if (won) chord([523, 659, 784, 1047, 1319], .14, { type: 'triangle', vol: .2, dur: .7 }); else tone(400, 1.8, { to: 45, type: 'sawtooth', vol: .2 });
  if (wave > best.wave || (wave === best.wave && kills > best.kills)) { best.wave = wave; best.kills = kills; localStorage.setItem('emberkeep', JSON.stringify(best)); }
  $('endTitle').textContent = won ? 'Dawn breaks! You won!' : 'The lantern went out';
  $('endInfo').textContent = `Reached night ${wave} · ${kills} shadows banished · Best: night ${best.wave}`;
  $('end').style.display = 'grid'; $('shop').style.display = 'none';
}
$('play').onclick = () => { $('start').style.display = 'none'; unlock(); fire.set(.05); startWave(); };
$('again').onclick = () => location.reload();

// ---------- input ----------
const ray = new THREE.Raycaster(), mouse = new THREE.Vector2(), aim = new THREE.Vector3();
const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -1.6);
let firing = false, fireCd = 0, hoverPed = null;
function pointer(e) {
  mouse.set(e.clientX / innerWidth * 2 - 1, -e.clientY / innerHeight * 2 + 1);
  ray.setFromCamera(mouse, camera);
  ray.ray.intersectPlane(plane, aim);
  hoverPed = ray.intersectObjects(pedestals)[0]?.object || null;
  const tip = $('tip');
  if (hoverPed && (phase === 'wave' || phase === 'build')) {
    const lv = hoverPed.userData.level;
    tip.textContent = lv >= 3 ? 'Turret Lv3 (max)' : `${lv ? `Upgrade turret to Lv${lv + 1}` : 'Build turret'} · ${TURRET.cost[lv]} embers`;
    tip.style.display = 'block'; tip.style.left = e.clientX + 14 + 'px'; tip.style.top = e.clientY + 14 + 'px';
  } else tip.style.display = 'none';
}
renderer.domElement.addEventListener('pointermove', pointer);
renderer.domElement.addEventListener('pointerdown', e => {
  pointer(e);
  if (phase !== 'wave' && phase !== 'build') return;
  if (hoverPed) {
    const u = hoverPed.userData, lv = u.level;
    if (lv < 3 && embers >= TURRET.cost[lv]) {
      embers -= TURRET.cost[lv]; u.level++;
      if (!u.orb) { u.orb = new THREE.Mesh(new THREE.SphereGeometry(.45, 16, 16), new THREE.MeshBasicMaterial()); u.orb.position.set(hoverPed.position.x, 1.4, hoverPed.position.z); scene.add(u.orb); }
      u.orb.material.color.set(TURRET.color[u.level - 1]); u.orb.scale.setScalar(1 + u.level * .2);
      burst(u.orb.position, 0xffa040, 12, 4);
      chord([523, 659, 784].map(f => f * (1 + (u.level - 1) * .25)), .07, { type: 'triangle', vol: .15 });
      if (phase === 'build') renderShop();
      pointer(e); // refresh the tooltip to show the next upgrade
    }
    return;
  }
  firing = true;
});
addEventListener('pointerup', () => firing = false);

function shootBall(from, dir, dmg, size, speed, color, homing) {
  const f = new THREE.Mesh(new THREE.SphereGeometry(size, 12, 12), new THREE.MeshBasicMaterial({ color }));
  f.position.copy(from); f.userData = { v: dir.normalize().multiplyScalar(speed), life: 2.2, dmg, homing, r: size + .2 };
  scene.add(f); balls.push(f);
}

// ---------- loop ----------
const clock = new THREE.Clock(), tmp = new THREE.Vector3();
renderer.setAnimationLoop(() => {
  const dt = Math.min(clock.getDelta(), .05), t = clock.elapsedTime;
  light.intensity = 65 + Math.sin(t * 13) * 6 + Math.sin(t * 7) * 5;
  flame.scale.setScalar((1 + Math.sin(t * 11) * .08) * (.5 + .5 * hp / MAX_HP));
  toastT -= dt; $('toast').style.opacity = clamp(toastT, 0, 1);
  if (phase === 'wave' || phase === 'build') update(dt, t);
  if (phase !== 'over' && Math.random() < dt * 5) noise(.04, { freq: 2500 + Math.random() * 2000, type: 'highpass', vol: .03 + Math.random() * .05 }); // fire crackle
  if (Math.random() < dt * .5) for (let i = 0; i < 3; i++) tone(4300, .04, { vol: .015, delay: i * .09 }); // crickets
  for (let i = bits.length - 1; i >= 0; i--) {
    const p = bits[i]; p.userData.life -= dt; p.position.addScaledVector(p.userData.v, dt); p.userData.v.y -= 9 * dt;
    p.scale.setScalar(Math.max(p.userData.life / .6, .01));
    if (p.userData.life <= 0) { scene.remove(p); bits.splice(i, 1); }
  }
  renderer.render(scene, camera);
});

function update(dt, t) {
  // spawning
  if (phase === 'wave') {
    spawnT -= dt;
    if (spawnT <= 0 && queue.length) { spawnEnemy(queue.shift()); spawnT = Math.max(.35, 1.5 - wave * .11); }
    if (!queue.length && !enemies.length) { if (wave === LAST_WAVE) return endGame(true); buildPhase(); }
  }
  // player fireballs
  fireCd -= dt;
  if (firing && fireCd <= 0) {
    fireCd = .26;
    noise(.25, { freq: 500, to: 1600, type: 'bandpass', vol: .18, q: 2 }); tone(300, .15, { to: 120, type: 'triangle', vol: .07 });
    shootBall(new THREE.Vector3(0, 2.6, 0), new THREE.Vector3(aim.x, -.5, aim.z), 1 + power, .35 + power * .06, 26, 0xffc060, false);
  }
  // turrets
  for (const p of pedestals) {
    const u = p.userData; if (!u.level) continue;
    u.orb.position.y = 1.4 + Math.sin(t * 3 + p.position.x) * .12;
    u.cd -= dt; if (u.cd > 0) continue;
    const range = TURRET.range[u.level - 1];
    let target = null, bestD = range;
    for (const e of enemies) { const d = e.mesh.position.distanceTo(p.position); if (d < bestD) { bestD = d; target = e; } }
    if (target) {
      u.cd = TURRET.rate[u.level - 1];
      tone(1300 - u.level * 250, .1, { to: 450, type: 'square', vol: .035 });
      shootBall(u.orb.position.clone(), tmp.subVectors(target.mesh.position, u.orb.position).clone(), TURRET.dmg[u.level - 1], .2, 20, TURRET.color[u.level - 1], target);
    }
  }
  // projectiles
  for (let i = balls.length - 1; i >= 0; i--) {
    const f = balls[i], u = f.userData; u.life -= dt;
    if (u.homing && enemies.includes(u.homing)) u.v.lerp(tmp.subVectors(u.homing.mesh.position, f.position).normalize().multiplyScalar(u.v.length()), Math.min(1, dt * 8));
    f.position.addScaledVector(u.v, dt);
    if (f.position.y < .3) { f.position.y = .3; u.v.y = 0; }
    let dead = u.life <= 0;
    for (const e of enemies) {
      if (dead) break;
      const dx = e.mesh.position.x - f.position.x, dz = e.mesh.position.z - f.position.z;
      if (Math.hypot(dx, dz) < e.T.size + u.r) { hurt(e, u.dmg); burst(f.position, 0xff8a2a, 5, 3); dead = true; }
    }
    if (dead) { scene.remove(f); balls.splice(i, 1); }
  }
  // enemies
  for (let i = enemies.length - 1; i >= 0; i--) {
    const e = enemies[i], p = e.mesh.position;
    const dir = tmp.set(-p.x, 0, -p.z).normalize();
    if (e.T.fly) { dir.x += Math.sin(t * 2 + e.phase) * .5; dir.normalize(); }
    p.addScaledVector(dir, e.T.speed * dt);
    p.y = e.T.fly ? 3 + Math.sin(t * 3 + e.phase) * .4 : e.T.size + Math.abs(Math.sin(t * (e.T.boss ? 2 : 6) + e.phase)) * .3;
    e.mesh.lookAt(0, p.y, 0);
    if (e.mesh.userData.wings) e.mesh.userData.wings.forEach((w, j) => w.rotation.z = Math.sin(t * 18) * .6 * (j ? 1 : -1));
    e.flash -= dt; e.mat.emissiveIntensity = e.flash > 0 ? 3 : .5;
    if (e.T.boss && (e.summon -= dt) <= 0) {
      e.summon = 5; tone(150, .5, { to: 320, type: 'square', vol: .08 });
      for (const s of [-1, 1]) spawnEnemy('runner', p.clone().add(new THREE.Vector3(dir.z * 3 * s, 0, -dir.x * 3 * s)));
    }
    if (Math.hypot(p.x, p.z) < 1.8 + e.T.size * .5) {
      hp -= e.T.dmg; burst(p, 0x8a40ff, 20);
      tone(70, .6, { to: 38, vol: .5 }); noise(.4, { freq: 500, vol: .3 });
      scene.remove(e.mesh); enemies.splice(enemies.indexOf(e), 1);
      if (e === boss) { boss = null; $('boss').style.display = 'none'; }
      if (hp <= 0) { hp = 0; return endGame(false); }
    }
  }
  if (boss) $('bossHp').style.width = (boss.hp / boss.maxHp * 100) + '%';
  $('hud').innerHTML = `Night ${wave} / ${LAST_WAVE}<br>✨ ${embers} embers<br>Banished ${kills}<br>Lantern ${hp}/${MAX_HP}<div class="bar"><i style="width:${hp / MAX_HP * 100}%"></i></div>`;
}
