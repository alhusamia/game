// Startup self-checks; failures show in the browser console.
import { DEF_CLASSES, PERKS, STREAKS } from '../config/loadouts.js';
import { FFA, foe } from '../config/modes.js';
import { xpToNext } from '../config/tuning.js';
import { PRIMARIES, WEAPONS, allowedAtt, falloff, stats } from '../config/weapons.js';
import { V3 } from '../core/util.js';
import { eye, makeChar } from '../game/characters.js';
import { FLAGS, HILLS, sdSites } from '../game/modes.js';
import { chooseSpawn } from '../game/spawns.js';
import { A } from '../render/scene.js';
import { makeWeapon } from '../render/weapon-models.js';
import { los, rayBox } from '../world/collision.js';
import { MAP_ID, SPAWNS } from '../world/maps.js';
import { cellOf, findPath } from '../world/nav.js';

// =====================================================================
// SELF-CHECK (runs once; failures show in the browser console)
// =====================================================================
(function selfTest() {
  const b = { min: new V3(-1, -1, -1), max: new V3(1, 1, 1) };
  console.assert(rayBox(new V3(-5, 0, 0), new V3(1, 0, 0), b, 100)?.t === 4, 'rayBox distance');
  console.assert(xpToNext(1) === 1000 && xpToNext(3) === 2000, 'level curve');
  console.assert(typeof A['sky/sky_2k.hdr'] === 'string' && A['sky/sky_2k.hdr'].endsWith('assets/sky/sky_2k.hdr'), 'asset keys map to served files');
  { const a = makeChar('a', 0, false), b2 = makeChar('b', 0, false), c2 = makeChar('c', 1, false); console.assert(!foe(a, a) && foe(a, c2) && foe(a, b2) === FFA, 'hostility rules per mode'); }
  for (const f of [...FLAGS, ...HILLS, ...sdSites()]) console.assert(findPath(SPAWNS[0], f.pos).length > 0, `flag ${f.n} reachable on ${MAP_ID}`);
  for (const sp of SPAWNS) console.assert(findPath(SPAWNS[0], sp).length > 0 || String(cellOf(sp)) === String(cellOf(SPAWNS[0])), `map ${MAP_ID}: spawn ${sp.x},${sp.z} unreachable`);
  console.assert(Math.abs(falloff(45, WEAPONS.ar) - .85) < 1e-9 && falloff(10, WEAPONS.ar) === 1 && falloff(90, WEAPONS.ar) === .7, 'damage falloff');
  console.assert(stats('ar').mag === 30 && stats('ar', { mag: 'ext' }).mag === 45 && stats('ar', { mag: 'fast' }).mag === 27, 'magazine attachments');
  console.assert(Math.abs(stats('ar', { barrel: 'long' }).falloffEnd - 75) < 1e-9 && stats('ar', { barrel: 'supp' }).quiet, 'barrel attachments');
  console.assert(stats('dmr', { optic: 'reddot' }).adsTime === WEAPONS.dmr.adsTime, 'DMR ignores optics (fixed scope)');
  console.assert(Object.values(STREAKS).every((k, i, a) => !i || k.kills > a[i - 1].kills) && DEF_CLASSES.every(c => c.streaks.length === 3), 'killstreak tiers ascend; default classes pick exactly 3');
  console.assert(DEF_CLASSES.every(c => Object.entries(c.perks).every(([sl, id]) => PERKS[sl].some(p => p.id === id))), 'default perks exist in their slots');
  console.assert(WEAPONS.dmr.head >= 100 && WEAPONS.sg.pellets * WEAPONS.sg.body >= 100, 'DMR one-shot headshot, shotgun one-shot up close');
  console.assert(WEAPONS.sr.body >= 100 && WEAPONS.sr.falloffMin === 1 && !allowedAtt('sr', 'optic').length && Math.ceil(100 / WEAPONS.br.body) === 3, 'sniper one-shots the body; BR is a 3-shot kill');
  for (const w of [...PRIMARIES, 'pistol']) { const m = makeWeapon(w), u = m.userData; console.assert(u.mag && u.ch && u.muzzle && u.pose && u.glove.length && u.sightY > 0, `model ${w} has animation hooks`); }
  // spawn rule: a spawn with a visible enemy within 10 m must never be chosen
  const ghost = makeChar('t', 1, false), me = makeChar('m', 0, false);
  ghost.alive = true; ghost.pos.copy(SPAWNS[0]).add(new V3(5, 0, 0));
  const pickSp = chooseSpawn(me, [ghost, me], 0).sp;
  console.assert(!(pickSp.distanceTo(ghost.pos) < 10 && los(eye(ghost), pickSp.clone().setY(1.6))), 'spawn avoids visible nearby enemy');
})();
