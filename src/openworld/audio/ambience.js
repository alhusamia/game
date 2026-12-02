// Looping ambience: waves, city hum, engine, siren.
import { loop } from './sound.js';

export const waves = loop('noise', { cutoff: 500 }), city = loop('noise', { filter: 'bandpass', cutoff: 220, q: .5 });
export const engine = loop('osc', { type: 'sawtooth', freq: 50, cutoff: 500 }), siren = loop('osc', { type: 'triangle', freq: 750, cutoff: 3000 });
