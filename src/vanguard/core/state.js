// Shared mutable state written by several systems (match flow, camera/HUD feedback).
import { RULES } from '../config/tuning.js';

// ---------- shared mutable state: written by several systems, so it lives in one place ----------
export const match = { state: 'deploy', time: 0, timeLeft: RULES.timeLimit, score: [0, 0], overtime: false, firstKill: null, countdown: 0, endT: 0, paused: false, lastCount: 4, deathsLog: [] };
export const view = { shake: 0, hitT: 0, dirT: 0, flashT: 0, deathCam: null, swayX: 0, swayY: 0, playerBody: null };
