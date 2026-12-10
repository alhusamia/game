// Firing range: paper silhouettes that fall when "killed" and pop back up, swinging steel plates, a silhouette running on a rail,
// distance boards, shot stats, and the range controls (B next weapon, N suppressor, endless ammo).
import * as THREE from 'three';
import { SND } from '../audio/sound.js';
import { MODE } from '../config/modes.js';
import { WEAPONS, falloff, partDmg, stats } from '../config/weapons.js';
import { rnd } from '../core/util.js';
import { keyOf } from '../config/keys.js';
import { G, SLOT, W, cur, equip } from './loadout.js';
import { scene } from '../render/scene.js';
import { boxes } from '../world/builder.js';
import { dmgNumber, hitmarker, spark } from '../render/fx.js';

export const targets = [], range = { shots: 0, hits: 0, last: '' };
const canvasTex = (w, h, draw) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; };
const paperTex = canvasTex(256, 512, (g, w, h) => { // cardboard silhouette: head + shoulders + torso, scoring zones
  g.fillStyle = '#c9a874'; g.beginPath(); g.ellipse(128, 70, 44, 54, 0, 0, 7); g.fill(); g.beginPath(); g.moveTo(40, 150); g.quadraticCurveTo(128, 110, 216, 150); g.lineTo(236, 500); g.lineTo(20, 500); g.closePath(); g.fill();
  g.strokeStyle = 'rgba(40,30,20,.75)'; g.lineWidth = 3; g.strokeRect(84, 190, 88, 150); g.strokeRect(58, 165, 140, 230); g.strokeRect(100, 40, 56, 60); g.font = 'bold 22px sans-serif'; g.fillStyle = 'rgba(40,30,20,.75)'; g.textAlign = 'center'; g.fillText('A', 128, 270); g.fillText('C', 76, 380); g.fillText('A', 128, 78);
  for (let k = 0; k < 900; k++) { g.fillStyle = `rgba(80,60,30,${rnd(.03, .08)})`; g.fillRect(rnd(0, w), rnd(0, h), 2, 2); } });
const holeTex = canvasTex(32, 32, g => { const r = g.createRadialGradient(16, 16, 0, 16, 16, 16); r.addColorStop(0, 'rgba(10,8,6,1)'); r.addColorStop(.35, 'rgba(20,14,10,.95)'); r.addColorStop(.5, 'rgba(60,40,20,.5)'); r.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = r; g.fillRect(0, 0, 32, 32); });
const holeGeo = new THREE.PlaneGeometry(.035, .035); // every bullet hole shares it
const MAT = { paper: new THREE.MeshStandardMaterial({ map: paperTex, alphaTest: .5, side: THREE.DoubleSide, roughness: .95 }), wood: new THREE.MeshStandardMaterial({ color: 0x8a6a48, roughness: .9 }),
  steel: new THREE.MeshStandardMaterial({ color: 0xe8e4da, metalness: .3, roughness: .5 }), frame: new THREE.MeshStandardMaterial({ color: 0x3a3c3f, metalness: .6, roughness: .5 }), hole: new THREE.MeshBasicMaterial({ map: holeTex, transparent: true, depthWrite: false }) };
const mesh = (geo, mat, x, y, z, parent) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; parent.add(m); return m; };
// kind: 'paper' (falls after 100 damage, back up 2.5 s later), 'steel' (swings, never falls), 'mover' (paper on a rail, sliding ±span at speed)
export function addTarget(kind, x, z, { span = 0, speed = 0 } = {}) {
  const root = new THREE.Group(), face = new THREE.Group(); root.position.set(x, 0, z); root.rotation.y = -Math.PI / 2; scene.add(root); root.add(face); // faces -x: toward the firing line
  if (kind === 'steel') { // round plate hanging from a frame
    for (const sx of [-.45, .45]) mesh(new THREE.BoxGeometry(.06, 1.6, .06), MAT.frame, sx, .8, 0, root); mesh(new THREE.BoxGeometry(.96, .06, .06), MAT.frame, 0, 1.6, 0, root);
    face.position.y = 1.55; mesh(new THREE.CylinderGeometry(.24, .24, .02, 28).rotateX(Math.PI / 2), MAT.steel, 0, -.42, 0, face); for (const sx of [-.08, .08]) mesh(new THREE.BoxGeometry(.012, .2, .012), MAT.frame, sx, -.1, 0, face);
  } else { // paper silhouette on two wooden stakes; hinged at the bottom so it can fall back
    for (const sx of [-.33, .33]) mesh(new THREE.BoxGeometry(.05, .5, .05), MAT.wood, sx, .25, .03, root);
    face.position.y = .45; mesh(new THREE.PlaneGeometry(.6, 1.2), MAT.paper, 0, .6, 0, face); mesh(new THREE.BoxGeometry(.66, .05, .04), MAT.wood, 0, .02, .02, face);
    if (kind === 'mover') { const rail = new THREE.Mesh(new THREE.BoxGeometry(.1, .08, span * 2 + 1.2), MAT.frame); rail.position.set(x, .04, z); rail.receiveShadow = true; scene.add(rail); } // the rail it runs on
  }
  const box = { min: new THREE.Vector3(), max: new THREE.Vector3(), surf: kind === 'steel' ? 'metal' : 'wood' }, t = { kind, root, face, box, hp: 100, down: 0, swing: 0, sv: 0, x, z, span, speed, ph: rnd(0, 6), holes: [] };
  box.target = t; boxes.push(box); placeBox(t); targets.push(t); return t;
}
function placeBox(t) { // the hit box follows the face (moved far away while a target is down)
  const cz = t.root.position.z, cx = t.root.position.x, steel = t.kind === 'steel', [y0, y1, hw] = steel ? [.89, 1.37, .24] : [.45, 1.65, .3];
  const off = t.down || t.held; t.box.min.set(cx - .03, off ? -99 : y0, cz - hw); t.box.max.set(cx + .03, off ? -98 : y1, cz + hw);
}
export function targetHit(t, p, dist, dir) { // a round hit target t at world point p from dist metres
  const head = t.kind !== 'steel' && p.y > 1.55, dmg = Math.round(partDmg(G, head ? 'head' : 'body') * falloff(dist, G));
  range.hits++; range.last = `${dist.toFixed(1)} m · ${dmg} dmg${head ? ' · head' : ''}`; dmgNumber(p, dmg, head, false);
  if (t.kind === 'steel') { t.sv += 7 * Math.sign(dir.x || 1); SND.impact('metal', p); spark(p, .3); hitmarker('body'); return; }
  const local = t.face.worldToLocal(p.clone()), h = new THREE.Mesh(holeGeo, MAT.hole); h.position.set(local.x, local.y, .002); t.face.add(h); t.holes.push(h);
  if (drill.on && t === drill.cur) { drill.hits++; drill.rt += drill.clock - drill.upT; t.held = true; drill.cur = null; drill.wait = rnd(.3, .8); t.root.position.z = t.z; placeBox(t); SND.impact('wood', p); hitmarker('kill'); return; } // drill: one hit drops it
  if (t.hp >= 100) { t.t0 = performance.now(); t.n = 0; } t.n++; t.hp -= dmg; SND.impact('wood', p); // t0, n: this target's first hit and hits so far
  if (t.hp <= 0) { t.down = 2.5; placeBox(t); hitmarker('kill'); range.last += ` · down in ${t.n} hit${t.n > 1 ? `s, ${((performance.now() - t.t0) / 1000).toFixed(2)} s` : ''}`; } else hitmarker(head ? 'head' : 'body');
}
export function targetsStep(h) {
  drillStep(h);
  for (const t of targets) {
    if (t.held) { t.face.rotation.x = -1.45; placeBox(t); continue; } // drill: lying down until its turn
    if (t.kind === 'mover') { t.ph += h * t.speed / t.span; t.root.position.z = t.z + Math.sin(t.ph) * t.span; }
    if (t.kind === 'steel') { t.sv += (-60 * t.swing - 3 * t.sv) * h; t.swing += t.sv * h; t.face.rotation.x = t.swing * .5; }
    else if (t.down > 0) { t.down -= h; t.face.rotation.x = -Math.min(1, (2.5 - t.down) / .25) * 1.45 * (t.down > .3 ? 1 : t.down / .3); // falls back, then pops up
      if (t.down <= 0) { t.down = 0; t.hp = 100; for (const o of t.holes) t.face.remove(o); t.holes.length = 0; } }
    placeBox(t);
  }
}
// aim drill (T): 30 s, every paper target lies down and one at a time pops up somewhere along the range; one hit drops it; the score is hits, average time to hit and accuracy
// drill types: Quick (every paper target), Long range (the 25 m and 40 m ones), Moving (each target slides side to side while up); a best score each
export const DRILLS = [{ id: 'quick', name: 'Quick', key: 'vanguard-drill-best' }, { id: 'long', name: 'Long range', key: 'vanguard-drill-best-long' }, { id: 'move', name: 'Moving', key: 'vanguard-drill-best-move' }];
export const drillBest = (d = DRILLS[drill.type]) => { try { return JSON.parse(localStorage.getItem(d.key)) || { hits: 0, ms: 0 }; } catch { return { hits: 0, ms: 0 }; } }; // best: most targets, then quickest
const drill = { type: 0, on: false, t: 0, clock: 0, cur: null, upT: 0, wait: 0, hits: 0, rt: 0, shots0: 0, res: '' };
function drillStart() {
  Object.assign(drill, { on: true, t: 30, cur: null, wait: 1, hits: 0, rt: 0, shots0: range.shots, res: '' });
  for (const t of targets) if (t.kind === 'paper') { t.root.position.z = t.z; t.held = true; t.down = 0; t.hp = 100; for (const o of t.holes) t.face.remove(o); t.holes.length = 0; }
}
function drillStep(h) {
  if (!drill.on) return; if (!MODE.practice) { drill.on = false; for (const t of targets) { t.held = false; if (t.kind === 'paper') t.root.position.z = t.z; } return; } // left the range mid-drill
  drill.clock += h; drill.t -= h;
  if (drill.t <= 0) { drill.on = false; for (const t of targets) { t.held = false; if (t.kind === 'paper') t.root.position.z = t.z; } const n = range.shots - drill.shots0;
    const ms = drill.hits ? Math.round(drill.rt / drill.hits * 1000) : 0, best = drillBest(), beat = drill.hits > best.hits || (drill.hits && drill.hits === best.hits && ms < best.ms);
    if (beat) localStorage.setItem(DRILLS[drill.type].key, JSON.stringify({ hits: drill.hits, ms }));
    drill.res = `${drill.hits} targets · ${ms ? ms + ' ms each' : '-'} · ${n ? Math.round(drill.hits / n * 100) : 0}% accuracy` + (beat ? ' · <b>New best!</b>' : best.hits ? ` · best ${best.hits} (${best.ms} ms)` : ''); SND.click?.(); return; }
  const c = drill.cur; if (c && DRILLS[drill.type].id === 'move') c.root.position.z = c.z + Math.sin((drill.clock - drill.upT) * 1.6 + c.ph) * 1.6; // ±1.6 m, about 2.5 m/s at the middle
  if (!drill.cur && (drill.wait -= h) <= 0) { const pool = targets.filter(t => t.kind === 'paper' && t !== drill.last && (DRILLS[drill.type].id !== 'long' || t.x > -10)); const t = pool[Math.floor(rnd(0, pool.length))];
    t.held = false; t.down = 0; t.hp = 100; drill.cur = drill.last = t; drill.upT = drill.clock; }
}
// range controls (rebindable, config/keys.js): B next weapon, N suppressor on / off, T aim drill, endless ammo; a small stats panel
const IDS = Object.keys(WEAPONS); let wi = 0, supp = false, panel = null;
function give() { const g = stats(IDS[wi], supp ? { barrel: 'supp' } : undefined); SLOT[0] = { G: g, mag: g.mag, reserve: 999 }; if (cur === 0) { equip(0); SND.handle?.(g.id, 'in'); } }
export function rangeStep(tap) {
  if (!MODE.practice) return;
  if (tap('KeyB')) { wi = (wi + 1) % IDS.length; give(); }
  if (tap('KeyN')) { supp = !supp; give(); }
  if (tap('KeyT')) drillStart(); // (again: restart)
  if (tap('KeyY') && !drill.on) { drill.type = (drill.type + 1) % DRILLS.length; drill.res = ''; }
  W.reserve = 999; for (const s of SLOT) s.reserve = 999;
  if (!panel) { panel = document.createElement('div'); panel.style.cssText = 'position:fixed;left:16px;top:50%;transform:translateY(-50%);font:13px/1.6 Inter,system-ui,sans-serif;color:#e8eaed;background:rgba(10,12,15,.55);padding:10px 14px;border-radius:8px;pointer-events:none;z-index:5'; document.body.append(panel); }
  const html = `<b>FIRING RANGE</b><br>${G.full}${G.quiet ? ' · suppressed' : ''}<br><span style="opacity:.7">${keyOf('rangeGun')} next weapon · ${keyOf('rangeSupp')} suppressor · ${keyOf('swap')} pistol · ${keyOf('rangeDrill')} aim drill: ${DRILLS[drill.type].name} (${keyOf('rangeDrillType')} change)</span><br>${drill.on ? `<b style="color:#f5b83d">DRILL · ${DRILLS[drill.type].name.toUpperCase()} · ${Math.ceil(drill.t)} s · ${drill.hits} hits</b>` : drill.res ? `<span style="color:#f5b83d">Last drill: ${drill.res}</span>` : ''}<br>shots ${range.shots} · hits ${range.hits} · ${range.shots ? Math.round(range.hits / range.shots * 100) : 0}%<br>${range.last ? 'last: ' + range.last : ''}`;
  if (panel.dataset.h !== html) { panel.dataset.h = html; panel.innerHTML = html; }
}
export function rangeSign(x, z, text) { // distance board on a post, facing the firing line
  const t = canvasTex(256, 128, (g, w, h) => { g.fillStyle = '#f2efe6'; g.fillRect(0, 0, w, h); g.strokeStyle = '#1d1d1d'; g.lineWidth = 8; g.strokeRect(4, 4, w - 8, h - 8); g.fillStyle = '#1d1d1d'; g.font = 'bold 70px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, w / 2, h / 2 + 4); });
  const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = -Math.PI / 2; scene.add(g);
  mesh(new THREE.BoxGeometry(.08, 2.2, .08), MAT.wood, 0, 1.1, 0, g); mesh(new THREE.PlaneGeometry(1, .5), new THREE.MeshStandardMaterial({ map: t, roughness: .8 }), 0, 2.2, .05, g);
}
