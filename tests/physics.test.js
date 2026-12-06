// Jolt world self-check: a barrel stands still on the ground, a shot tips/pushes it, rubble falls and rests on a box, a capsule shoves a barrel.
import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';
import initJolt from 'jolt-physics';
import { makeWorld } from '../src/vanguard/world/physics.js';

const J = await initJolt(), worlds = [];
const mk = () => { const w = makeWorld(J); worlds.push(w); return w; };
afterEach(() => { for (const w of worlds.splice(0)) w.destroy(); });
const box = (x, y, z) => ({ x, y, z, set(a, b, c) { this.x = a; this.y = b; this.z = c; } });
const run = (w, n) => { for (let i = 0; i < n; i++) w.step(1 / 60); };

test('a standing barrel stays put, a hit moves it', () => {
  const w = mk(); w.box([-20, -1, -20], [20, 0, 20]);
  const b = w.cylinder([0, .45, 0], .3, .45, { mass: 30 }), p = [], q = [];
  run(w, 120); w.read(b, p, q);
  assert.ok(Math.abs(p[0]) < .01 && Math.abs(p[1] - .45) < .03, `rested at ${p}`);
  w.push(b, [60, 0, 0], [-.3, .8, 0]); run(w, 60); w.read(b, p, q);
  assert.ok(p[0] > .2, `pushed along x: ${p}`);
  const lo = box(), hi = box(); w.bounds(b, lo, hi); assert.ok(hi.y > lo.y && hi.y < 2);
});

test('rubble lands on a crate and stops', () => {
  const w = mk(); w.box([-20, -1, -20], [20, 0, 20]); w.box([-1, 0, -1], [1, 1, 1]);
  const c = w.chunk([0, 3, 0], [.05, .04, .06], { mass: 1 }), p = [], q = []; w.setVel(c, [0, 2, 0], [3, 1, 0]);
  run(w, 300); w.read(c, p, q);
  assert.ok(p[1] > 1 && p[1] < 1.2, `rests on the crate top: ${p}`); assert.equal(w.awake(c), false);
});

test('a soldier capsule shoves a barrel instead of passing through', () => {
  const w = mk(); w.box([-20, -1, -20], [20, 0, 20]);
  const b = w.cylinder([1, .45, 0], .3, .45, { mass: 30 }), s = w.capsule([-1, .9, 0], .35, .55), p = [], q = [];
  for (let i = 0; i < 90; i++) { w.moveTo(s, [-1 + i * .03, .9, 0], 1 / 60); w.step(1 / 60); }
  w.read(b, p, q); assert.ok(p[0] > 1.6, `barrel moved ahead of the capsule: ${p}`);
});

test('a fast grenade bounces off a thin wall (no tunnelling) and ignores soldier capsules', () => {
  const w = mk(); w.box([-20, -1, -20], [20, 0, 20]); w.box([3, 0, -5], [3.2, 3, 5]); // a 20 cm wall at x = 3
  w.capsule([1.5, .9, 0], .32, .55); // a soldier in the way: the grenade flies through it
  const g = w.pebble([0, 1, 0], .032, .014, { mass: .4, bounce: .28, fast: true }), p = [], q = [];
  w.setVel(g, [25, 0, 0]); let far = 0; for (let i = 0; i < 240; i++) { w.step(1 / 60); w.read(g, p, q); far = Math.max(far, p[0]); }
  assert.ok(far > 2.5, `flew past the soldier to the wall: ${far}`); assert.ok(p[0] < 3, `stayed on this side of the wall: ${p}`); assert.ok(p[1] < .1, `came to rest on the ground: ${p}`);
});

import { buildRagdoll, dropRagdoll } from '../src/vanguard/world/ragdoll.js';
const figure = () => { const P = { hips: [0, 1, 0], spine: [0, 1.2, 0], neck: [0, 1.5, 0], head: [0, 1.58, 0], top: [0, 1.78, 0] };
  for (const [s, x] of [['L', -1], ['R', 1]]) Object.assign(P, { ['arm' + s]: [.18 * x, 1.45, 0], ['fore' + s]: [.45 * x, 1.45, 0], ['hand' + s]: [.7 * x, 1.45, 0],
    ['up' + s]: [.1 * x, .95, 0], ['leg' + s]: [.1 * x, .5, 0], ['foot' + s]: [.1 * x, .08, 0] }); return P; };

test('knee hinge: the shin folds back, not forward', () => {
  const swing = dz => { const w = mk(), thigh = w.box([-.05, .5, -.05], [.05, 1, .05]), shin = w.limb([0, .27, 0], [1, 0, 0, 0], .05, .18, { mass: 4 });
    w.hinge(thigh, shin, [0, .5, 0], [1, 0, 0], [0, -1, 0], -2.3, .05); w.push(shin, [0, 0, dz], [0, .05, 0]);
    const p = [], q = []; let peak = 0; for (let i = 0; i < 30; i++) { w.step(1 / 60); w.read(shin, p, q); if (Math.abs(p[2]) > Math.abs(peak)) peak = p[2]; } return peak; };
  assert.ok(swing(8) > .1, 'pushed back: the knee bends'); assert.ok(swing(-8) > -.07, 'pushed forward: the knee holds (a few cm of give)');
});

test('a ragdoll falls, stays in one piece and comes to rest on the ground', () => {
  const w = mk(); w.box([-20, -1, -20], [20, 0, 20]); const P = figure(), rag = buildRagdoll(w, P, [1, 0, 0]), p = [], q = [];
  w.push(rag.parts.chest, [0, 0, 40], [0, 1.4, 0]); run(w, 240);
  for (const [n, b] of Object.entries(rag.parts)) { w.read(b, p, q); assert.ok(p.every(Number.isFinite) && p[1] > -.02 && p[1] < .45, `${n} lying on the ground: ${p}`); }
  w.read(rag.parts.head, p, q); const head = [...p]; w.read(rag.parts.pelvis, p, q); assert.ok(Math.hypot(head[0] - p[0], head[1] - p[1], head[2] - p[2]) < .9, 'head still near the pelvis');
  assert.ok(head[2] > .5, `fell backward along the push: ${head}`); dropRagdoll(w, rag);
});
