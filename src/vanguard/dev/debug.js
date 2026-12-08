// Dev-server only: exposes live game objects as `window.vanguard` for the console and automated tests.
import { S } from '../core/settings.js';
import { SND, audio } from '../audio/sound.js';
import { camera, composer, renderer, scene } from '../render/scene.js';
import { vmCam, vmScene } from '../render/viewmodel.js';
import { match, view } from '../core/state.js';
import { chars, player } from '../game/characters.js';
import { KS, activateStreak } from '../game/killstreaks.js';
import { kill } from '../game/match.js';
import { SLOT, W, equip } from '../game/loadout.js';
import { stats } from '../config/weapons.js';
import { FLAGS, TAGS } from '../game/modes.js';
import { barrelList } from '../world/builder.js';
import * as props from '../world/props.js';

if (import.meta.env.DEV && location.search.includes('framing')) import('./framing.js'); // framing check: await framingReport()
if (import.meta.env.DEV && location.search.includes('menubudget')) import('./menu-budget.js'); // menu backdrop cost: await menuBudget()
if (import.meta.env.DEV && location.search.includes('gunsheet')) import('./gun-sheet.js'); // every gun x attachment, two views: await gunSheet()
if (import.meta.env.DEV && location.search.includes('holdshots')) import('./hold-shots.js'); // every gun held at the hip and aimed, frames POSTed to a local receiver
if (import.meta.env.DEV) window.vanguard = { match, view, chars, player, KS, activateStreak, kill, SLOT, W, equip, stats, FLAGS, TAGS, S, scene, vmScene, renderer, SND, audio, camera, vmCam, composer, barrelList, props };
