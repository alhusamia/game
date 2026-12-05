// Small math / DOM helpers shared by everything.
import * as THREE from 'three';

export const V3 = THREE.Vector3, DEG = Math.PI / 180;
export const $ = id => document.getElementById(id);
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const rnd = (a, b) => a + Math.random() * (b - a);
export const pick = a => a[Math.floor(Math.random() * a.length)];
export const esc = s => String(s).replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch])); // text into innerHTML (player names come from other players online)
export const angDiff = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));
