// Perks, killstreaks and the default classes.

// ---------- classes (saved loadouts) ----------
// ---------- perks + killstreaks (loadout-spec §2.3–2.4) ----------
export const PERKS = {
  blue: [{ id: 'light', name: 'Lightweight', desc: '+8% movement speed' }, { id: 'scav', name: 'Scavenger', desc: 'Enemies you kill drop ammo' }, { id: 'double', name: 'Double Time', desc: 'Longer slides, fire sooner after sprinting' }, { id: 'steady', name: 'Steady Aim', desc: '25% tighter hip fire' }, { id: 'cold', name: 'Cold-Blooded', desc: 'Bots take 40% longer to react to you; sentry guns ignore you' }, { id: 'dsil', name: 'Dead Silence', desc: 'Bots can\'t hear your footsteps (without it they hear you sprint within 14 m, walk within 7)' }],
  red: [{ id: 'fast', name: 'Fast Hands', desc: '30% faster reloads and weapon swaps' }, { id: 'tough', name: 'Toughness', desc: 'Much less flinch when you are shot' }, { id: 'hard', name: 'Hardline', desc: 'Killstreaks cost 1 fewer kill' }, { id: 'quick', name: 'Quick Fix', desc: 'Health starts coming back after 1.5 s instead of 3' }, { id: 'okill', name: 'Overkill', desc: 'Carry the SMG-9 instead of the pistol (the AR-15 if your main gun is an SMG)' }, { id: 'mart', name: 'Martyrdom', desc: 'Drop a live frag when you die (offline)' }],
  green: [{ id: 'ghost', name: 'Ghost', desc: 'Hidden from enemy UAVs' }, { id: 'bsquad', name: 'Bomb Squad', desc: 'Enemy claymores and live grenades show on your minimap' }, { id: 'mask', name: 'Tactical Mask', desc: '40% less damage from explosives' }, { id: 'alert', name: 'High Alert', desc: 'Your screen edge pulses, with a soft beep, toward an enemy you aren\'t facing who has you in sight (not as a guest online)' }, { id: 'tracker', name: 'Tracker', desc: 'Nearby enemy footsteps show on your minimap' }, { id: 'spotter', name: 'Spotter', desc: 'Enemies you hit show on your minimap for 3 s' }, { id: 'stun', name: 'Stun Grenade', desc: 'Your smoke becomes a stun: enemies near it aim and move slowly for up to 3 s' }, { id: 'gas', name: 'Tear Gas', desc: 'Your smoke becomes tear gas: for 9 s enemies inside lose health and move slowly (it doesn\'t block sight)' }, { id: 'trophy', name: 'Trophy System', desc: 'Shoots down the first enemy grenade that comes within 5 m of you each life (offline)' }, { id: 'resup', name: 'Resupply', desc: 'Your tactical (5) refills the spare ammo for both guns and gives back a lethal, once a life' }, { id: 'stim', name: 'Stim', desc: 'Your tactical (key 5) becomes a stim: back to full health at once, one per life (not as a guest online)' }, { id: 'decoy', name: 'Decoy Grenade', desc: 'Your tactical (key 5) becomes a decoy: for 10 s it fakes rifle fire where it lands, and enemy bots go to check it out' }, { id: 'tacins', name: 'Tactical Insertion', desc: 'Your tactical (key 5) drops a flare at your feet: your next respawn is there, without spawn protection (offline or hosting)' }],
};
export const LETHALS = [{ id: 'frag', name: 'Frag', desc: 'Bounces and rolls; hold the key to cook it (3 s fuse)' }, { id: 'semtex', name: 'Semtex', desc: 'Sticks to the first thing it touches, people too; 2.5 s fuse, no cooking' }, { id: 'tknife', name: 'Throwing Knife', desc: 'One per life: flies fast and almost straight, kills with any hit' }, { id: 'molotov', name: 'Molotov', desc: 'Shatters where it lands: a fire 5 m across burns anyone in it for 7 s' }, { id: 'claymore', name: 'Claymore', desc: 'One per life: set it down facing where you look; it goes off when an enemy walks in front of it' }]; // key 4
export const PERK_SLOTS = { blue: 'Blue · movement', red: 'Red · combat', green: 'Green · utility' };
export const STREAKS = {
  uav: { name: 'UAV', kills: 3, desc: 'Enemies on your minimap for 30 s' },
  cuav: { name: 'Counter-UAV', kills: 4, desc: 'Jams enemy minimaps and UAVs for 20 s' },
  care: { name: 'Care Package', kills: 5, desc: 'Drops a crate with a random streak' },
  mortar: { name: 'Mortar Barrage', kills: 6, desc: '8 shells scattered around a spot you choose' },
  air: { name: 'Precision Airstrike', kills: 7, desc: '3 bombs along a line you choose' },
  sentry: { name: 'Sentry Gun', kills: 8, desc: 'Auto-turret guards a spot for 30 s' },
  missile: { name: 'Guided Missile', kills: 9, desc: 'Steer a missile down from the sky · click to boost' },
  chopper: { name: 'Chopper Gunner', kills: 10, desc: '12 s on a helicopter minigun' },
  jugg: { name: 'Juggernaut', kills: 11, desc: 'Armor for the rest of this life: take 35% damage, carry an LMG, move a bit slower' },
  bomber: { name: 'Carpet Bomber', kills: 12, desc: '10 bombs in a line across the map' },
  final: { name: 'Final Strike', kills: 20, desc: 'Ends the match: every enemy dies and your side wins (offline)' },
};
export const KSR = { uavTime: 30, cuavTime: 20, careDelay: 3, airDelay: 2, airRadius: 5.5, airDamage: 160, chopperTime: 12, chopperRpm: 600, chopperAmmo: 120, chopperDmg: 45, maskFactor: .6, trackerRange: 15, switchTime: .7,
  mortarCount: 8, mortarSpread: 7, mortarRadius: 4.2, mortarDamage: 130, sentryTime: 30, sentryRange: 32, sentryRpm: 480, sentryDmg: 16,
  missileTime: 14, missileSpeed: 26, missileBoost: 70, missileRadius: 6.5, missileDamage: 220, bomberCount: 10, bomberGap: 4.5, bomberRadius: 5, bomberDamage: 160 };
export const DEF_CLASSES = [
  { name: 'Assault', primary: 'ar', att: { optic: 'iron', barrel: 'std', under: 'none', mag: 'std' }, perks: { blue: 'light', red: 'fast', green: 'ghost' }, streaks: ['uav', 'care', 'air'] },
  { name: 'Close quarters', primary: 'smg', att: { optic: 'reddot', barrel: 'short', under: 'agrip', mag: 'ext' }, perks: { blue: 'scav', red: 'tough', green: 'tracker' }, streaks: ['uav', 'air', 'chopper'] },
  { name: 'Marksman', primary: 'dmr', att: { barrel: 'long', under: 'vgrip', mag: 'std' }, perks: { blue: 'double', red: 'hard', green: 'mask' }, streaks: ['uav', 'care', 'chopper'] },
];

// ---------- share codes: a class as text to paste to a friend ("VG1-" + base64 of [gun, attachments, perks, streaks, skin]) ----------
export const classCode = c => 'VG1-' + btoa(JSON.stringify([c.primary, c.att, c.perks, c.streaks, c.skin || '']));
export function readClassCode(text, primaries, validAtt) { // -> { primary, att, perks, streaks, skin } or null; the text comes from anyone, so check every field
  try {
    const [p, att, perks, streaks, skin] = JSON.parse(atob(String(text).trim().replace(/^VG1-/, '')));
    if (!primaries.includes(p) || typeof att !== 'object' || !att || typeof perks !== 'object' || !perks) return null;
    if (!Object.keys(PERKS).every(sl => PERKS[sl].some(x => x.id === perks[sl]))) return null;
    if (!Array.isArray(streaks) || streaks.length !== 3 || new Set(streaks).size !== 3 || !streaks.every(k => Object.hasOwn(STREAKS, k))) return null;
    return { primary: p, att: validAtt(p, att), perks: Object.fromEntries(Object.keys(PERKS).map(sl => [sl, perks[sl]])), streaks: [...streaks], skin: typeof skin === 'string' ? skin : '' };
  } catch { return null; }
}
