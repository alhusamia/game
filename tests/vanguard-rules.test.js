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

// ---------- end of match (config/match-rules.js) ----------
import { tied, isOver, timeUp, won } from '../src/vanguard/config/match-rules.js';
const tdm = (score, overtime = false) => ({ ffa: false, mode: 'tdm', limit: 75, score, kills: [], overtime });

test('time up: a tie goes to overtime, a lead ends it, overtime keeps going', () => {
  assert.equal(timeUp(true, false), 'overtime');
  assert.equal(timeUp(false, false), 'end');
  assert.equal(timeUp(false, true), null); // 61-60 in overtime: the clock must not end it, the win-by-2 rule does
});

test('overtime: Team Deathmatch is won by 2, other modes by 1', () => {
  assert.equal(isOver(tdm([61, 60], true)), false);
  assert.equal(isOver(tdm([62, 60], true)), true);
  assert.equal(isOver({ ...tdm([61, 60], true), mode: 'dom', limit: 150 }), true);
  assert.equal(isOver(tdm([74, 70])), false);
  assert.equal(isOver(tdm([75, 70])), true);
});

test('free-for-all: first to the limit, overtime until someone leads', () => {
  const ffa = (kills, overtime = false) => ({ ffa: true, mode: 'ffa', limit: 25, score: [0, 0], kills, overtime });
  assert.equal(isOver(ffa([25, 3, 1])), true);
  assert.equal(isOver(ffa([10, 10, 2], true)), false);
  assert.equal(isOver(ffa([11, 10, 2], true)), true);
  assert.equal(tied(true, [0, 0], [10, 10, 2]), true);
});

test('the winner is judged from your own team (online, friends play on team 1 too)', () => {
  assert.equal(won(false, [40, 75], 1), true);
  assert.equal(won(false, [40, 75], 0), false);
  assert.equal(won(false, [75, 40], 0), true);
  assert.equal(won(true, null, 0, 1), true); // free-for-all: first place wins
  assert.equal(won(true, null, 0, 2), false);
});

test('Hardpoint: only a team alone in the zone holds it', async () => {
  const { holder, HILL_ORDER } = await import('../src/vanguard/config/match-rules.js');
  assert.equal(holder([2, 0]), 0); assert.equal(holder([0, 1]), 1);
  assert.equal(holder([1, 1]), -1); assert.equal(holder([0, 0]), -1);
  assert.deepEqual([...HILL_ORDER].sort(), [0, 1, 2]);
});
test('Search & Destroy: who takes the round', async () => {
  const { roundOutcome: R } = await import('../src/vanguard/config/match-rules.js');
  assert.equal(R(0, [3, 2], null, false), -1);          // still on
  assert.equal(R(0, [0, 2], null, false), 1);           // attackers wiped before a plant: defenders
  assert.equal(R(0, [0, 2], 'planted', false), -1);     // ...after a plant: defenders still have to defuse
  assert.equal(R(0, [2, 0], null, false), 0);           // defenders wiped: attackers
  assert.equal(R(1, [2, 3], null, true), 0);            // clock out, no plant: defenders (team 0)
  assert.equal(R(1, [2, 3], 'planted', true), -1);      // the clock stops once planted
  assert.equal(R(1, [2, 3], 'exploded', false), 1);
  assert.equal(R(1, [0, 3], 'defused', false), 0);
});

test('class share codes round-trip and refuse junk', async () => {
  const { classCode, readClassCode } = await import('../src/vanguard/config/loadouts.js');
  const { validAtt } = await import('../src/vanguard/config/weapons.js');
  const c = DEF_CLASSES[1], r = readClassCode(classCode(c), PRIMARIES, validAtt);
  assert.deepEqual([r.primary, r.att, r.perks, r.streaks], [c.primary, c.att, c.perks, c.streaks]);
  for (const bad of ['', 'hello', 'VG1-' + btoa('[1,2]'), classCode({ ...c, primary: 'nuke' }), classCode({ ...c, streaks: ['uav', 'uav', 'air'] }), classCode({ ...c, perks: { blue: 'x' } })])
    assert.equal(readClassCode(bad, PRIMARIES, validAtt), null, bad);
});

test('daily challenge: one per local day, cycles through every goal', async () => {
  const { DAILY, dailyFor, dayNum } = await import('../src/vanguard/config/tuning.js');
  const d = dayNum(new Date(2026, 11, 10, 23, 59)), next = dayNum(new Date(2026, 11, 11, 0, 1));
  assert.equal(next - d, 1); assert.equal(dayNum(new Date(2026, 11, 10, 0, 1)), d);
  assert.equal(new Set(Array.from({ length: DAILY.length }, (_, i) => dailyFor(d + i))).size, DAILY.length);
  for (const c of DAILY) assert.ok(c.goal >= 1 && Number.isFinite(c.n({ kills: 3, heads: 1, win: true, best: 5, knife: 1, frag: 0, gk: { pistol: 2, smg: 1, sr: 1 } })), c.text);
});

test('every medal the game awards is reset each match, shown on results, and saved to the profile', async () => {
  const { readFileSync } = await import('node:fs');
  const m = readFileSync('src/vanguard/game/match.js', 'utf8'), s = readFileSync('src/vanguard/ui/screens.js', 'utf8');
  const awarded = [...m.matchAll(/medal\('(\w+)'/g)].map(x => x[1]), reset = m.split('\n').find(l => l.includes('Object.assign(match, { taken: 0'));
  const lists = [...s.matchAll(/\[(\['\w+', '[^']+'\](?:, \['\w+', '[^']+'\])*)\]\.(?:map|filter)/g)].map(x => x[1]), saved = s.match(/prof\.medals = \[([^\]]*)\]\.reduce/)?.[1] ?? '';
  assert.ok(awarded.length > 10 && lists.length === 2, 'found the medals and both results lists');
  for (const k of awarded) { assert.ok(reset.includes(` ${k}: 0`), `${k} is reset`); for (const l of lists) assert.ok(l.includes(`['${k}', '`), `${k} is listed`); assert.ok(saved.includes(`'${k}'`), `${k} is saved`); }
});

test('every setting that applies "from the next match" is in the weather check that reloads the world before Deploy', async () => {
  const { readFileSync } = await import('node:fs');
  const set = readFileSync('src/vanguard/ui/settings.js', 'utf8'), wx = readFileSync('src/vanguard/ui/screens.js', 'utf8').split('\n').find(l => l.startsWith('const wx = '));
  const keys = [...set.matchAll(/\['(\w+)', '[^']*', '[^']*from the next match[^']*'/g)].map(x => x[1]);
  assert.ok(keys.length >= 5 && wx, 'found the settings and wx()');
  const wxk = readFileSync('src/vanguard/core/settings.js', 'utf8').match(/export const WXK = \[([^\]]*)\]/)?.[1] || ''; // online: the host's weather is sent to friends (round 281)
  for (const k of keys) { assert.ok(wx.includes(`S.${k} &&`), `${k} is in wx()`); assert.ok(wxk.includes(`'${k}'`), `${k} is in WXK, so friends get the host's ${k}`); }
});

test('Night is lit after Rain and Snow, so their bright haze cannot turn the night into day', async () => {
  const { readFileSync } = await import('node:fs');
  const lines = readFileSync('src/vanguard/world/maps.js', 'utf8').split('\n'), at = k => lines.findIndex(l => l.startsWith(`if (S.${k} && !MAP.indoor)`));
  assert.ok(at('night') > 0 && at('rain') > 0 && at('snow') > 0, 'found the weather lines');
  assert.ok(at('night') > at('rain') && at('night') > at('snow'), 'Night comes after Rain and Snow');
});

test('bots reuse their gun per weapon each match (a new one every match piled up on the GPU)', async () => {
  const { readFileSync } = await import('node:fs');
  const m = readFileSync('src/vanguard/game/match.js', 'utf8');
  assert.ok(!/u\.gun = botRifle\(/.test(m), 'match start does not build a fresh bot gun');
  assert.ok(m.includes('g[c.wid] ||= botRifle(c.wid)'), 'it takes the cached one for that weapon');
});

test('short screens: the weapon pick scrolls and Deploy stays stuck to its bottom', async () => {
  const { readFileSync } = await import('node:fs');
  const css = readFileSync('src/vanguard/menu.css', 'utf8');
  assert.ok(/#loading \.pick\{[^}]*max-height:calc\(100vh[^}]*overflow-y:auto/.test(css), 'the pick column fits the window and scrolls');
  assert.ok(/#loading \.pick-go\{position:sticky;bottom:0/.test(css), 'Deploy is sticky');
});

test('a screen change in a background tab flags the title, and coming back clears it', async () => {
  const { readFileSync } = await import('node:fs');
  const s = readFileSync('src/vanguard/ui/screens.js', 'utf8');
  assert.ok(s.includes("if (document.hidden) document.title = '● Vanguard'"), 'flag set in setScreen');
  assert.ok(s.includes("if (!document.hidden) document.title = 'Vanguard'"), 'flag cleared on return');
});

test('the menu hero reuses its gun per weapon + skin (a new one each class switch piled up on the GPU)', async () => {
  const { readFileSync } = await import('node:fs');
  assert.ok(readFileSync('src/vanguard/render/hero.js', 'utf8').includes('u.gun = heroGuns[wid + skin] ||= wearSkin(botRifle(wid), wid, skin)'));
});

test('the gunsmith reuses each gun + attachments + skin it built, keyed regardless of click order', async () => {
  const { readFileSync } = await import('node:fs');
  const s = readFileSync('src/vanguard/render/gunsmith.js', 'utf8');
  assert.ok(s.includes('JSON.stringify(Object.entries(att).sort())'), 'order-independent key');
  assert.ok(s.includes('cur = built[k] ||= gunModel(id, att, skin)'), 'built once per combo');
});

test('podium soldiers keep the guns they have held (your class gun with attachments was rebuilt every results screen)', async () => {
  const { readFileSync } = await import('node:fs');
  assert.ok(readFileSync('src/vanguard/render/podium.js', 'utf8').includes('u.gun = (u.guns ||= {})[k] ||='));
});
