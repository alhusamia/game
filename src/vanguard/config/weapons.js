// Weapon data, attachments and the stat formulas. Pure data + functions: unit-tested in tests/.
import { clamp } from '../core/util.js';

// =====================================================================
// TUNING — every gameplay number lives here (combat-spec / match-spec)
// =====================================================================
// every weapon is data; all combat systems read the equipped weapon's numbers (spec: loadout-spec §2.1)
const BASE = { magInAt: .7, recoilReturn: .6, recoilReturnTime: .4, sprintToFire: .18, moveInacc: .8, jumpInacc: 3, pellets: 1, pelletSpread: 0, move: 1, semi: false, recoilH: 1, scope: false };
export const WEAPONS = {
  ar: { name: 'AR-15', full: 'AR-15 “Standard Issue”', type: 'Assault rifle', unlock: 1, rpm: 700, body: 28, head: 42, limb: 22, falloffStart: 30, falloffEnd: 60, falloffMin: .7, mag: 30, reserve: 120, reloadTac: 2.1, reloadEmpty: 2.8,
    hip: { base: 2.5, perShot: 1.2, max: 6, recover: 8 }, ads: { base: .3, perShot: .15, max: .9, recover: 6 }, adsTime: .26, adsFovRatio: 60 / 90, recoilV: .55, recoilVFirst: .35 },
  smg: { name: 'SMG-9 Wasp', full: 'SMG-9 “Wasp”', type: 'Submachine gun', unlock: 2, rpm: 900, body: 22, head: 30, limb: 18, falloffStart: 12, falloffEnd: 30, falloffMin: .6, mag: 32, reserve: 160, reloadTac: 1.6, reloadEmpty: 2.1,
    hip: { base: 1.8, perShot: .9, max: 5, recover: 10 }, ads: { base: .5, perShot: .2, max: 1.3, recover: 8 }, adsTime: .18, adsFovRatio: 70 / 90, recoilV: .38, recoilVFirst: .3, recoilH: 1.3, move: 1.08, moveInacc: .4 },
  dmr: { name: 'DMR-308 Pilgrim', full: 'DMR-308 “Pilgrim”', type: 'Marksman rifle', unlock: 4, semi: true, scope: true, rpm: 250, body: 48, head: 100, limb: 40, falloffStart: 60, falloffEnd: 100, falloffMin: .85, mag: 12, reserve: 48, reloadTac: 2.4, reloadEmpty: 3,
    hip: { base: 4, perShot: 2, max: 8, recover: 6 }, ads: { base: .05, perShot: .5, max: 1.5, recover: 4 }, adsTime: .32, adsFovRatio: .3, recoilV: 1.6, recoilVFirst: 1.6, recoilH: 2, move: .94 },
  lmg: { name: 'LMG-50 Anvil', full: 'LMG-50 “Anvil”', type: 'Light machine gun', unlock: 6, rpm: 500, body: 32, head: 46, limb: 26, falloffStart: 40, falloffEnd: 80, falloffMin: .75, mag: 75, reserve: 150, reloadTac: 4.2, reloadEmpty: 4.8,
    hip: { base: 3.5, perShot: 1.4, max: 8, recover: 6 }, ads: { base: .35, perShot: .12, max: 1, recover: 5 }, adsTime: .4, adsFovRatio: 55 / 90, recoilV: .5, recoilVFirst: .45, recoilH: 1.2, move: .88 },
  br: { name: 'BR-762 Warden', full: 'BR-762 “Warden”', type: 'Battle rifle', unlock: 3, rpm: 420, body: 36, head: 54, limb: 28, falloffStart: 45, falloffEnd: 90, falloffMin: .8, mag: 20, reserve: 80, reloadTac: 2.3, reloadEmpty: 2.9,
    hip: { base: 3, perShot: 1.4, max: 7, recover: 7 }, ads: { base: .3, perShot: .22, max: 1.1, recover: 5 }, adsTime: .3, adsFovRatio: .62, recoilV: .82, recoilVFirst: .5, recoilH: 1.4, move: .95 },
  smg2: { name: 'SMG-45 Hornet', full: 'SMG-45 “Hornet”', type: 'Submachine gun', unlock: 5, rpm: 1100, body: 20, head: 28, limb: 16, falloffStart: 10, falloffEnd: 24, falloffMin: .55, mag: 25, reserve: 150, reloadTac: 1.8, reloadEmpty: 2.2,
    hip: { base: 1.6, perShot: .8, max: 4.5, recover: 11 }, ads: { base: .45, perShot: .22, max: 1.4, recover: 9 }, adsTime: .17, adsFovRatio: .78, recoilV: .3, recoilVFirst: .25, recoilH: 1.1, move: 1.1, moveInacc: .35 },
  sr: { name: 'SR-338 Longbow', full: 'SR-338 “Longbow”', type: 'Sniper rifle', unlock: 9, semi: true, scope: true, rpm: 46, body: 100, head: 150, limb: 70, falloffStart: 80, falloffEnd: 140, falloffMin: 1, mag: 5, reserve: 25, reloadTac: 3, reloadEmpty: 3.7,
    hip: { base: 6, perShot: 3, max: 10, recover: 5 }, ads: { base: .02, perShot: .8, max: 2, recover: 3 }, adsTime: .42, adsFovRatio: .2, recoilV: 3, recoilVFirst: 3, recoilH: 1.5, move: .9, sprintToFire: .3 },
  sg: { name: 'Breacher', full: 'Breacher Pump Shotgun', type: 'Shotgun', unlock: 8, semi: true, rpm: 70, pellets: 10, pelletSpread: 4.5, body: 11, head: 14, limb: 8, falloffStart: 6, falloffEnd: 14, falloffMin: .2, mag: 8, reserve: 32, reloadTac: 3.2, reloadEmpty: 3.8,
    hip: { base: 1.5, perShot: 0, max: 0, recover: 8 }, ads: { base: .8, perShot: 0, max: 0, recover: 8 }, adsTime: .22, adsFovRatio: 80 / 90, recoilV: 3.5, recoilVFirst: 3.5, recoilH: 2 },
  pistol: { name: 'Pistol-45', full: 'Pistol-45 “Sparrow”', type: 'Pistol', unlock: 1, semi: true, rpm: 450, body: 25, head: 38, limb: 20, falloffStart: 15, falloffEnd: 35, falloffMin: .7, mag: 12, reserve: 48, reloadTac: 1.4, reloadEmpty: 1.7,
    hip: { base: 1.5, perShot: .8, max: 4, recover: 9 }, ads: { base: .4, perShot: .3, max: 1.2, recover: 7 }, adsTime: .15, adsFovRatio: 75 / 90, recoilV: .9, recoilVFirst: .9, recoilH: 1.5, move: 1.05 },
};
for (const w of Object.values(WEAPONS)) for (const [k, v] of Object.entries(BASE)) if (w[k] === undefined) w[k] = v;
export const PRIMARIES = ['ar', 'br', 'smg', 'smg2', 'dmr', 'sr', 'lmg', 'sg'];
// attachments: additive percentages on the base weapon, always composed optic → barrel → underbarrel → magazine (never change this order)
export const ATT = {
  optic: [{ id: 'iron', name: 'Iron sights' }, { id: 'reddot', name: 'Red dot', fx: { adsTime: .05 } }, { id: 'holo', name: 'Holographic', fx: { adsTime: .08, adsFovRatio: -.08 } }],
  barrel: [{ id: 'std', name: 'Standard' }, { id: 'long', name: 'Long', fx: { range: .25, adsTime: .1, move: -.04 } }, { id: 'short', name: 'Short', fx: { range: -.2, adsTime: -.1, move: .04 } }, { id: 'supp', name: 'Suppressor', fx: { range: -.1, adsTime: .05 }, quiet: true }, { id: 'comp', name: 'Compensator', fx: { recoilH: -.4, adsTime: .03 } }],
  under: [{ id: 'none', name: 'None' }, { id: 'vgrip', name: 'Vertical grip', fx: { recoilV: -.15, adsTime: .05 } }, { id: 'agrip', name: 'Angled grip', fx: { spread: -.15, adsTime: -.05 } }, { id: 'laser', name: 'Laser', fx: { spread: -.25 } }],
  ammo: [{ id: 'std', name: 'Standard' }, { id: 'hp', name: 'Hollow point', fx: { range: -.15, dmg: .1 } }, { id: 'fmj', name: 'FMJ', fx: { pen: .45, dmg: -.05 } }], // dmg: body / limb damage; pen: extra cover (m) it goes through
  mag: [{ id: 'std', name: 'Standard' }, { id: 'ext', name: 'Extended', fx: { mag: .5, reload: .15, move: -.02 } }, { id: 'fast', name: 'Fast', fx: { mag: -.1, reload: -.3 } }],
};
export const ATT_SLOTS = { optic: 'Optic', barrel: 'Barrel', under: 'Underbarrel', mag: 'Magazine', ammo: 'Ammo' };
export const allowedAtt = (wid, slot) => wid === 'pistol' || ((WEAPONS[wid].scope || wid === 'lmg') && slot === 'optic') || ((wid === 'sr' || wid === 'sg') && slot === 'under') || (wid === 'sg' && slot === 'mag') ? [] : ATT[slot]; // scoped guns (and the LMG, its model carries a magnified sight): fixed optic; shotgun: tube-fed, and its pump is the foregrip
export const validAtt = (wid, att = {}) => Object.fromEntries(Object.entries(att).filter(([sl, id]) => allowedAtt(wid, sl).some(a => a.id === id))); // (a saved class may hold one its gun no longer takes)
export function stats(wid, att = {}) {
  const b = WEAPONS[wid], g = structuredClone(b); g.id = wid; g.att = validAtt(wid, att); g.quiet = false;
  const fx = { range: 0, adsTime: 0, move: 0, recoilV: 0, recoilH: 0, spread: 0, mag: 0, reload: 0, adsFovRatio: 0, dmg: 0, pen: 0 };
  for (const slot of Object.keys(ATT_SLOTS)) {
    const a = allowedAtt(wid, slot).find(x => x.id === att[slot]); if (!a) continue;
    if (a.quiet) g.quiet = true; for (const [k, v] of Object.entries(a.fx || {})) fx[k] += v;
  }
  g.falloffStart *= 1 + fx.range; g.falloffEnd *= 1 + fx.range; g.adsTime *= 1 + fx.adsTime; g.move *= 1 + fx.move;
  g.recoilV *= 1 + fx.recoilV; g.recoilVFirst *= 1 + fx.recoilV; g.recoilH *= 1 + fx.recoilH; g.hip.base *= 1 + fx.spread; g.hip.perShot *= 1 + fx.spread;
  g.mag = Math.max(1, Math.round(b.mag * (1 + fx.mag))); g.reloadTac *= 1 + fx.reload; g.reloadEmpty *= 1 + fx.reload; g.adsFovRatio *= 1 + fx.adsFovRatio;
  g.body *= 1 + fx.dmg; g.limb *= 1 + fx.dmg; g.pen = (PEN[wid] || 0) + fx.pen; // (heads keep their damage)
  return g;
}
export const partDmg = (g, part) => part === 'head' ? g.head : part === 'limb' ? g.limb : g.body;
export const statBars = g => ({ Damage: clamp(g.body * g.pellets / 1.1, 0, 100), Range: clamp(g.falloffEnd / 1.1, 0, 100), 'Fire rate': clamp(g.rpm / 9.5, 0, 100),
  Mobility: clamp((g.move - .8) * 300 + (.45 - g.adsTime) * 120, 0, 100), Control: clamp(100 - g.recoilV * 50 - g.hip.base * 6, 0, 100) });
export const falloff = (d, g) => d <= g.falloffStart ? 1 : d >= g.falloffEnd ? g.falloffMin : 1 - (1 - g.falloffMin) * (d - g.falloffStart) / (g.falloffEnd - g.falloffStart);
export const GUN_LV = [10, 25, 50, 100, 200, 400, 800], gunLv = kills => GUN_LV.filter(t => kills >= t).length + 1; // weapon level from its kills (1 to 8)
export const PEN = { sr: 1.1, lmg: .9, dmr: .8, br: .5 }, PEN_DMG = .6; // wallbangs: cover this thick (m) or thinner is shot through, for this share of the damage
