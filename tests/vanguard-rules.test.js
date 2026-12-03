// Unit tests for Vanguard's pure game rules (no browser needed):  npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { WEAPONS, PRIMARIES, ATT, stats, allowedAtt, falloff, partDmg, statBars } from '../src/vanguard/config/weapons.js';
import { RULES, xpToNext } from '../src/vanguard/config/tuning.js';
import { PERKS, STREAKS, DEF_CLASSES } from '../src/vanguard/config/loadouts.js';

const shotsToKill = (g, part = 'body') => Math.ceil(100 / partDmg(g, part));

test('every primary has data, an unlock level and stat bars in range', () => {
  for (const w of [...PRIMARIES, 'pistol']) {
    const g = stats(w);
    assert.ok(g.name && g.rpm > 0 && g.mag > 0 && g.unlock >= 1, w);
    for (const [k, v] of Object.entries(statBars(g))) assert.ok(v >= 0 && v <= 100, `${w} ${k}=${v}`);
  }
});

test('damage falloff', () => {
  assert.equal(falloff(10, WEAPONS.ar), 1);
  assert.ok(Math.abs(falloff(45, WEAPONS.ar) - .85) < 1e-9);
  assert.equal(falloff(90, WEAPONS.ar), WEAPONS.ar.falloffMin);
});

test('attachments change stats in the documented direction', () => {
  assert.equal(stats('ar', { mag: 'ext' }).mag, 45);
  assert.equal(stats('ar', { mag: 'fast' }).mag, 27);
  assert.ok(stats('ar', { barrel: 'long' }).falloffEnd > stats('ar').falloffEnd);
  assert.ok(stats('ar', { barrel: 'supp' }).quiet);
  assert.ok(stats('ar', { under: 'vgrip' }).recoilV < stats('ar').recoilV);
});

test('scoped guns ignore optics, shotgun has no magazine options, pistol has no attachments', () => {
  for (const w of PRIMARIES.filter(w => WEAPONS[w].scope)) assert.deepEqual(allowedAtt(w, 'optic'), [], w);
  assert.equal(stats('dmr', { optic: 'reddot' }).adsTime, WEAPONS.dmr.adsTime);
  assert.deepEqual(allowedAtt('sg', 'mag'), []);
  for (const slot of Object.keys(ATT)) assert.deepEqual(allowedAtt('pistol', slot), []);
});

test('time-to-kill identities', () => {
  assert.equal(shotsToKill(WEAPONS.sr), 1, 'sniper: one shot to the body');
  assert.equal(WEAPONS.sr.falloffMin, 1, 'sniper: no falloff');
  assert.equal(shotsToKill(WEAPONS.dmr, 'head'), 1, 'DMR: one-shot headshot');
  assert.equal(shotsToKill(WEAPONS.br), 3, 'battle rifle: 3-shot kill');
  const ttk = (id, d) => { const g = stats(id), n = Math.ceil(100 / (g.body * g.pellets * falloff(d, g))); return (n - 1) * 60 / g.rpm; };
  assert.ok(ttk('ar', 10) < ttk('br', 10), 'AR-15 out-guns the BR-762 up close');
  assert.ok(ttk('br', 50) < ttk('ar', 50), 'BR-762 out-guns the AR-15 at long range');
  assert.ok(ttk('smg', 8) < ttk('br', 8), 'SMGs out-gun the BR-762 up close');
  assert.ok(WEAPONS.sg.pellets * WEAPONS.sg.body >= 100, 'shotgun: one shot up close');
});

test('killstreaks ascend in cost and default classes are valid', () => {
  const costs = Object.values(STREAKS).map(s => s.kills);
  assert.deepEqual(costs, [...costs].sort((a, b) => a - b));
  for (const c of DEF_CLASSES) {
    assert.ok(PRIMARIES.includes(c.primary), c.name);
    assert.equal(c.streaks.length, 3, c.name);
    for (const [slot, id] of Object.entries(c.perks)) assert.ok(PERKS[slot].some(p => p.id === id), `${c.name} ${slot}`);
  }
});

test('progression and match rules', () => {
  assert.equal(xpToNext(1), 1000);
  assert.equal(xpToNext(3), 2000);
  assert.ok(RULES.teamSize === 6 && RULES.timeLimit > 0);
});
