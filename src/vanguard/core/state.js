// Shared mutable state written by several systems (match flow, camera/HUD feedback).
import { RULES } from '../config/tuning.js';

// ---------- shared mutable state: written by several systems, so it lives in one place ----------
export const match = { state: 'deploy', time: 0, timeLeft: RULES.timeLimit, score: [0, 0], overtime: false, firstKill: null, countdown: 0, endT: 0, paused: false, lastCount: 4, deathsLog: [] };
export const addPing = (x, z, by, enemy = false) => { view.pings = view.pings.filter(p => p.by !== by); view.pings.push({ x, z, t: match.time, by, enemy }); }; // one live ping per person
export const view = { life: { given: new Map(), taken: new Map() }, /* this life's damage report: char → [damage, hits] (death screen) */ pings: [], /* minimap pings: { x, z, t, by } */ muted: new Set(), /* online players (by name) whose chat and pings you hide, this session */ shake: 0, hitT: 0, flashT: 0, deathCam: null, swayX: 0, swayY: 0, playerBody: null,
  land: 0, dip: 0, dipV: 0, fallV: 0, wasGround: true, bobA: 0, slideK: 0, lean: 0, punch: 0, kc: false, kickP: 0, kickY: 0, hurtT: 0, slideDustT: 0,
  rec: { z: 0, x: 0, y: 0, r: 0, vz: 0, vx: 0, vy: 0, vr: 0 } }; // rec: the gun's recoil spring (back, rise, yaw, roll) // camera feel: third person, landing dip, bob, slide lean, damage punch
