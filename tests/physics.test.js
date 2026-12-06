// Jolt world self-check: a barrel stands still on the ground, a shot tips/pushes it, rubble falls and rests on a box, a capsule shoves a barrel.
import test from 'node:test';
import assert from 'node:assert/strict';
import initJolt from 'jolt-physics';
import { makeWorld } from '../src/vanguard/world/physics.js';

const J = await initJolt();
const box = (x, y, z) => ({ x, y, z, set(a, b, c) { this.x = a; this.y = b; this.z = c; } });
const run = (w, n) => { for (let i = 0; i < n; i++) w.step(1 / 60); };

test('a standing barrel stays put, a hit moves it', () => {
  const w = makeWorld(J); w.box([-20, -1, -20], [20, 0, 20]);
  const b = w.cylinder([0, .45, 0], .3, .45, { mass: 30 }), p = [], q = [];
  run(w, 120); w.read(b, p, q);
  assert.ok(Math.abs(p[0]) < .01 && Math.abs(p[1] - .45) < .03, `rested at ${p}`);
  w.push(b, [60, 0, 0], [-.3, .8, 0]); run(w, 60); w.read(b, p, q);
  assert.ok(p[0] > .2, `pushed along x: ${p}`);
  const lo = box(), hi = box(); w.bounds(b, lo, hi); assert.ok(hi.y > lo.y && hi.y < 2);
});

test('rubble lands on a crate and stops', () => {
  const w = makeWorld(J); w.box([-20, -1, -20], [20, 0, 20]); w.box([-1, 0, -1], [1, 1, 1]);
  const c = w.chunk([0, 3, 0], [.05, .04, .06], { mass: 1 }), p = [], q = []; w.setVel(c, [0, 2, 0], [3, 1, 0]);
  run(w, 300); w.read(c, p, q);
  assert.ok(p[1] > 1 && p[1] < 1.2, `rests on the crate top: ${p}`); assert.equal(w.awake(c), false);
});

test('a soldier capsule shoves a barrel instead of passing through', () => {
  const w = makeWorld(J); w.box([-20, -1, -20], [20, 0, 20]);
  const b = w.cylinder([1, .45, 0], .3, .45, { mass: 30 }), s = w.capsule([-1, .9, 0], .35, .55), p = [], q = [];
  for (let i = 0; i < 90; i++) { w.moveTo(s, [-1 + i * .03, .9, 0], 1 / 60); w.step(1 / 60); }
  w.read(b, p, q); assert.ok(p[0] > 1.6, `barrel moved ahead of the capsule: ${p}`);
});

test('a fast grenade bounces off a thin wall (no tunnelling) and ignores soldier capsules', () => {
  const w = makeWorld(J); w.box([-20, -1, -20], [20, 0, 20]); w.box([3, 0, -5], [3.2, 3, 5]); // a 20 cm wall at x = 3
  w.capsule([1.5, .9, 0], .32, .55); // a soldier in the way: the grenade flies through it
  const g = w.pebble([0, 1, 0], .032, .014, { mass: .4, bounce: .28, fast: true }), p = [], q = [];
  w.setVel(g, [25, 0, 0]); let far = 0; for (let i = 0; i < 240; i++) { w.step(1 / 60); w.read(g, p, q); far = Math.max(far, p[0]); }
  assert.ok(far > 2.5, `flew past the soldier to the wall: ${far}`); assert.ok(p[0] < 3, `stayed on this side of the wall: ${p}`); assert.ok(p[1] < .1, `came to rest on the ground: ${p}`);
});
