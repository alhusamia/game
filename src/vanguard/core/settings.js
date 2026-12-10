// Player settings + profile (levels / XP), saved in localStorage.

// ---------- settings + profile (saved in this browser) ----------
export const DEF = { sens: 1, ads: .6, fov: 90, invert: false, shake: true, killcam: true, volume: .8, sfxVol: 1, uiVol: 1, diff: 1, gfx: true, fps: false, crouchToggle: false, sprintToggle: false, xFoe: false, mmBig: false, cls: 0, map: 'foundry', mode: 'tdm', motion: 100, flash: 100, allGuns: false, keys: {}, xColor: 'white', xLen: 8, xThick: 2, xGap: 5, xDot: false, xFixed: false, xOutline: false, adsToggle: false, scopeSens: .6, dmgNums: true, hitSnd: 'classic', feedMine: false, duelTo: 10, duelGun: 'random', hud: 100, autoReload: false, bgMute: true, compass: true, lowFx: true, xHit: 'white', xT: false, mmOp: 90, speedFov: true, dmgSum: false, boardToggle: false, stepVol: 100, xOp: 100, xHitSize: 100, sensY: 1, bright: 100, blood: true, dmgSize: 100, feedTime: 5, musicVol: 1, selfStep: 100, lowTick: true, medalPops: true, clock: false, hudOp: 100, mateNames: true }; // motion: camera bob / lean / landing dip, %; allGuns: 'Free weapons', every gun open whatever the level
export const S = Object.assign({}, DEF, JSON.parse(localStorage.getItem('vanguard-settings') || '{}'));
export const flashK = () => (S.flash ?? 100) / 100; // 'Flashes' setting: scales muzzle flashes, explosion light and the killcam flash (photosensitive players)
export const saveS = () => localStorage.setItem('vanguard-settings', JSON.stringify(S)); // hostility: every other player in FFA, the other team otherwise
export const prof = Object.assign({ level: 1, xp: 0, matches: 0, wins: 0, kills: 0, deaths: 0 }, JSON.parse(localStorage.getItem('vanguard-profile') || '{}'));
export const saveP = () => localStorage.setItem('vanguard-profile', JSON.stringify(prof));
