// Dev-server only: exposes live game objects as `window.vanguard` for the console and automated tests.
import { S } from '../core/settings.js';
import { SND, audio } from '../audio/sound.js';
import { renderer, scene } from '../render/scene.js';
import { vmScene } from '../render/viewmodel.js';
import { match, view } from '../core/state.js';
import { chars, player } from '../game/characters.js';
import { KS, activateStreak } from '../game/killstreaks.js';
import { kill } from '../game/match.js';
import { SLOT, W, equip } from '../game/loadout.js';
import { stats } from '../config/weapons.js';
import { FLAGS, TAGS } from '../game/modes.js';

if (import.meta.env.DEV) window.vanguard = { match, view, chars, player, KS, activateStreak, kill, SLOT, W, equip, stats, FLAGS, TAGS, S, scene, vmScene, renderer, SND, audio };
