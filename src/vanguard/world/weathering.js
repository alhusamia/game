// Weathering: world-space grime shader for map surfaces + a floor grime map baked from the map layout.
import * as THREE from 'three';
import { rnd } from '../core/util.js';

const NOISE = `float wh3(vec3 p){ p = fract(p * .3183099 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float wvn(vec3 x){ vec3 i = floor(x), f = fract(x); f = f * f * (3. - 2. * f);
  return mix(mix(mix(wh3(i), wh3(i + vec3(1,0,0)), f.x), mix(wh3(i + vec3(0,1,0)), wh3(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(wh3(i + vec3(0,0,1)), wh3(i + vec3(1,0,1)), f.x), mix(wh3(i + vec3(0,1,1)), wh3(i + vec3(1,1,1)), f.x), f.y), f.z); }`;

// grime on walls / props (geometry is merged in world space): dirt creeping up from the ground, rain streaks under edges,
// patchy large-scale tone, dust settled on top faces. k scales the whole effect (0 = off).
export function weather(m, k = 1) {
  m.onBeforeCompile = sh => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWp; varying vec3 vWn;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWp = (modelMatrix * vec4(position, 1.)).xyz; vWn = normalize(mat3(modelMatrix) * normal);');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vWp; varying vec3 vWn;\n${NOISE}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float wn1 = wvn(vWp * .3), wn2 = wvn(vWp * vec3(2.2, .09, 2.2)), wn3 = wvn(vWp * 5.), side = 1. - abs(vWn.y);
        float wg = (1. - smoothstep(0., .4 + 1.1 * wn1, vWp.y)) * .55 * side;                 // ground dirt line
        float ws = side * smoothstep(.45, .85, wn2) * smoothstep(.2, 1.2, vWp.y) * .38;            // rain streaks
        float wt = step(.7, vWn.y) * smoothstep(.3, .9, wn3) * .3;                              // dust on top faces
        diffuseColor.rgb *= mix(1., (.82 + .32 * wn1) * (1. - wg - ws), ${(+k).toFixed(2)});
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.47, .43, .37), wt * ${(+k).toFixed(2)});`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = min(1., roughnessFactor + ws * .25 + wt * .2);');
  };
  m.customProgramCacheKey = () => 'weather' + k;
  return m;
}

// floor grime map (covers the whole floor once): R = darkening, G = wetness (puddles: dark + glossy)
export function floorGrime(boxes, W = 82, D = 62) {
  const c = document.createElement('canvas'); c.width = 1024; c.height = Math.round(1024 * D / W); const g = c.getContext('2d'), s = c.width / W;
  const X = x => (x + W / 2) * s, Z = z => (z + D / 2) * s;
  g.fillStyle = 'rgb(255,0,0)'; g.fillRect(0, 0, c.width, c.height);
  g.filter = 'blur(12px)'; g.fillStyle = 'rgba(10,0,0,.7)'; // dirt and shadow-grime collected along every wall / obstacle base
  for (const b of boxes) if (b.min.y < .1) { const p = .9; g.fillRect(X(b.min.x - p), Z(b.min.z - p), (b.max.x - b.min.x + 2 * p) * s, (b.max.z - b.min.z + 2 * p) * s); }
  g.filter = 'blur(3px)';
  for (let k = 0; k < 60; k++) { const x = rnd(0, c.width), y = rnd(0, c.height), r = rnd(6, 30); g.fillStyle = `rgba(20,0,0,${rnd(.25, .5)})`; g.beginPath(); g.ellipse(x, y, r, r * rnd(.5, 1), rnd(0, 3), 0, 7); g.fill(); } // oil stains
  g.filter = 'none'; g.lineCap = 'round';
  for (let k = 0; k < 26; k++) { let x = rnd(0, c.width), y = rnd(0, c.height), a = rnd(0, 6.3); g.strokeStyle = `rgba(30,0,0,${rnd(.35, .6)})`; g.lineWidth = rnd(.6, 1.4); g.beginPath(); g.moveTo(x, y); // cracks
    for (let i = 0; i < 14; i++) { a += rnd(-.6, .6); x += Math.cos(a) * rnd(3, 9); y += Math.sin(a) * rnd(3, 9); g.lineTo(x, y); } g.stroke(); }
  for (let k = 0; k < 6; k++) { const cx = rnd(.2, .8) * c.width, cy = rnd(.2, .8) * c.height, r = rnd(60, 160), a0 = rnd(0, 6.3); g.strokeStyle = 'rgba(70,0,0,.18)'; g.lineWidth = 5; // tyre marks
    for (const o of [0, 9]) { g.beginPath(); g.arc(cx, cy, r + o, a0, a0 + rnd(.6, 1.4)); g.stroke(); } }
  g.filter = 'blur(4px)'; g.globalCompositeOperation = 'lighter';
  for (let k = 0; k < 16; k++) { const x = rnd(0, c.width), y = rnd(0, c.height); g.fillStyle = 'rgba(0,255,0,.9)'; g.beginPath(); // puddles
    for (let a = 0; a < 6.3; a += .5) { const r = rnd(18, 40); g.lineTo(x + Math.cos(a) * r * 1.6, y + Math.sin(a) * r); } g.fill(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.NoColorSpace; return t;
}
// floor material patch: multiply by the grime map (unrepeated uv), puddles darker and glossy
export function groundGrime(m, tex) {
  m.onBeforeCompile = sh => {
    sh.uniforms.grime = { value: tex };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vGuv;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvGuv = uv;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vGuv; uniform sampler2D grime;')
      .replace('#include <color_fragment>', '#include <color_fragment>\nvec4 gm = texture2D(grime, vGuv); diffuseColor.rgb *= mix(.45, 1., gm.r) * (1. - gm.g * .35);')
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, .08, gm.g);')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize(mix(normal, vNormal, gm.g));'); // still water: flat
  };
  m.customProgramCacheKey = () => 'groundGrime';
  return m;
}
