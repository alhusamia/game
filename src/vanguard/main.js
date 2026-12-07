// Entry point: loads every system, then waits for assets and enables Deploy.
import { view } from './core/state.js';
import { $ } from './core/util.js';
import { chars } from './game/characters.js';
import { assetsReady } from './render/scene.js';
import { gunsReady } from './render/gun-models.js';
import { armsReady } from './render/arms.js';
import { makeSoldier } from './render/soldiers.js';
import { toDeploy } from './ui/screens.js';
import { autoJoin } from './net/sync.js';
import './ui/online.js';
import './config/weapons.js';
import './config/tuning.js';
import './core/settings.js';
import './config/modes.js';
import './audio/sound.js';
import './audio/guns.js';
import './render/loop.js';
import './render/materials.js';
import './render/weapon-models.js';
import './render/viewmodel.js';
import './render/hero.js';
import './world/builder.js';
import { mapModelReady } from './world/maps.js';
import './world/dressing.js';
import './world/collision.js';
import './world/nav.js';
import './game/spawns.js';
import './game/modes.js';
import './game/loadout.js';
import './config/loadouts.js';
import './game/killstreaks.js';
import './game/match.js';
import './render/fx.js';
import './game/weapon.js';
import './game/sim.js';
import './input/input.js';
import './game/player.js';
import './game/bots.js';
import './ui/settings.js';
import './ui/loadout-editor.js';
import './ui/hud.js';
if (import.meta.env.DEV) import('./dev/self-test.js'); // startup self-checks: development only (they build every gun and path-find every spawn)
import './dev/debug.js';

toDeploy();
$('deployBtn').disabled = true; $('deployBtn').textContent = 'LOADING…';
Promise.all([assetsReady, gunsReady, armsReady, mapModelReady]).then(() => { // (real gun models: render/gun-models.js)
  const k = Math.random() < .5 ? 1 : 0; // mixed squads: the two looks alternate down the roster (random which comes first), so each team gets both
  chars.forEach((c, i) => { if (!c.isPlayer) { c.mesh = makeSoldier(c.team, (i + k) % 2 ? 'swat' : 'op'); c.mesh.visible = false; } });
  view.playerBody = makeSoldier(0); view.playerBody.visible = false; view.playerBody.userData.gun.visible = false;
  $('deployBtn').disabled = false; $('deployBtn').textContent = 'DEPLOY';
  autoJoin(); // an invite link (?join=CODE) or a rejoin after loading the host's map
}).catch(e => { $('deployBtn').textContent = 'ASSETS MISSING'; console.error('Vanguard assets failed to load — are the files in public/assets?', e); });
