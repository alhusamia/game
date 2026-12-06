// Builds Vanguard's Effekseer effects (render/efk.js) from code: each effect is written as an Effekseer editor project
// (tools/fx/*.efkproj, open them in the editor to tweak), then exported to public/assets/fx/*.efk by the editor's command line.
// Textures: CC-0 Effekseer sample textures in tools/fx/tex (copied to public/assets/fx/tex), see public/assets/fx/CREDITS.md.
//   node tools/fx/make-fx.mjs /path/to/Effekseer.app      (the editor must sit in a writable folder: it saves its settings beside itself)
// Units: metres and frames (60 per second); speeds are per frame, accelerations per frame².
import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, writeFileSync } from 'node:fs';
import { crc32, deflateSync } from 'node:zlib';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url)), OUT = join(HERE, '../../public/assets/fx'), app = process.argv[2];
const F = 60, ps = v => v / F, ps2 = v => v / F / F; // m/s → m/frame, m/s² → m/frame²

const r = (a, b = a) => `<Center>${(a + b) / 2}</Center><Max>${Math.max(a, b)}</Max><Min>${Math.min(a, b)}</Min>`; // a random range
const v3 = (x, y, z) => `<X>${r(...x)}</X><Y>${r(...y)}</Y><Z>${r(...z)}</Z>`;
// colours are written as seen (sRGB) and stored linear: the game draws effects into its linear HDR target, which is encoded once at the end
const lin = c => Math.round(Math.pow(c / 255, 2.2) * 255);
const rgba = ([R, G, B, A]) => `<R>${r(lin(R))}</R><G>${r(lin(G))}</G><B>${r(lin(B))}</B><A>${r(A)}</A>`;

function node(o) { // one particle emitter (a sprite node); every field is optional except tex
  const sheet = o.sheet ? `<UV>2</UV><UVAnimation><Size><X>${o.sheet.size / o.sheet.n}</X><Y>${o.sheet.size / o.sheet.n}</Y></Size>
      <FrameLength>${o.sheet.frame ? r(o.sheet.frame) : '<Infinite>True</Infinite>'}</FrameLength><FrameCountX>${o.sheet.n}</FrameCountX><FrameCountY>${o.sheet.n}</FrameCountY>
      ${o.sheet.random ? `<StartSheet>${r(0, o.sheet.n * o.sheet.n - 1)}</StartSheet>` : ''}<LoopType>${o.sheet.frame ? 0 : 1}</LoopType></UVAnimation>` : '';
  const loc = `<LocationValues><Type>1</Type><PVA><Location>${v3(...(o.pos || [[0], [0], [0]]))}</Location><Velocity>${v3(...(o.vel || [[0], [0], [0]]))}</Velocity><Acceleration>${v3(...(o.acc || [[0], [0], [0]]))}</Acceleration></PVA></LocationValues>`;
  const rot = o.flat ? '<RotationValues><Fixed><Rotation><X>90</X></Rotation></Fixed></RotationValues>'
    : `<RotationValues><Type>1</Type><PVA><Rotation><Z>${r(0, 360)}</Z></Rotation><Velocity><Z>${r(...(o.spin || [0]))}</Z></Velocity></PVA></RotationValues>`;
  return `<Node><CommonValues><MaxGeneration><Value>${o.count}</Value></MaxGeneration><Life>${r(...o.life)}</Life>
    <GenerationTime>${r(o.rate ?? 0)}</GenerationTime><GenerationTimeOffset>${r(o.delay ?? 0)}</GenerationTimeOffset>
    <RemoveWhenLifeIsExtinct>True</RemoveWhenLifeIsExtinct></CommonValues>${loc}${rot}
    ${o.grav ? `<LocationAbsValues><Type>1</Type><Gravity><Gravity><X>0</X><Y>${o.grav}</Y><Z>0</Z></Gravity></Gravity></LocationAbsValues>` : ''}
    <ScalingValues><Type>4</Type><SingleEasing><Start>${r(...o.size[0])}</Start><End>${r(...o.size[1])}</End><StartSpeed>${o.grow ?? 20}</StartSpeed><EndSpeed>${-(o.grow ?? 20)}</EndSpeed></SingleEasing></ScalingValues>
    <RendererCommonValues><ColorTexture>tex/${o.tex}.png</ColorTexture><AlphaBlend>${o.add ? 2 : 1}</AlphaBlend>${sheet}
      ${o.fadeIn ? `<FadeInType>1</FadeInType><FadeIn><Frame>${o.fadeIn}</Frame></FadeIn>` : ''}${o.fadeOut ? `<FadeOutType>1</FadeOutType><FadeOut><Frame>${o.fadeOut}</Frame></FadeOut>` : ''}</RendererCommonValues>
    <DrawingValues><Type>2</Type><Sprite><Billboard>${o.flat ? 2 : 0}</Billboard><ColorAll>2</ColorAll>
      <ColorAll_Easing><Start>${rgba(o.color[0])}</Start><End>${rgba(o.color[1])}</End></ColorAll_Easing></Sprite></DrawingValues>
    <IsRendered>True</IsRendered><Name>${o.name}</Name><Children /></Node>`;
}
const project = (nodes, end) => `<?xml version="1.0" encoding="utf-8"?>
<EffekseerProject><Root><IsRendered>False</IsRendered><Name>Root</Name><Children>${nodes.map(node).join('\n')}</Children></Root>
<ToolVersion>1.32</ToolVersion><Version>3</Version><StartFrame>0</StartFrame><EndFrame>${end}</EndFrame><IsLoop>False</IsLoop></EffekseerProject>\n`;

// ---- textures drawn here (our own, no licence): a soft radial glow for flashes and sparks ----
function png(name, n, f) { // n×n RGBA from f(u, v) → [r, g, b, a] (u, v in -1..1)
  const raw = Buffer.alloc((n * 4 + 1) * n);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const c = f(x / (n - 1) * 2 - 1, y / (n - 1) * 2 - 1); c.forEach((k, i) => { raw[y * (n * 4 + 1) + 1 + x * 4 + i] = Math.round(Math.max(0, Math.min(1, k)) * 255); }); }
  const chunk = (t, d) => { const b = Buffer.alloc(12 + d.length); b.writeUInt32BE(d.length, 0); b.write(t, 4); d.copy(b, 8); b.writeUInt32BE(crc32(b.subarray(4, 8 + d.length)), 8 + d.length); return b; };
  const ih = Buffer.alloc(13); ih.writeUInt32BE(n, 0); ih.writeUInt32BE(n, 4); ih[8] = 8; ih[9] = 6;
  writeFileSync(join(HERE, 'tex', name + '.png'), Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ih), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]));
}
png('SoftGlow', 128, (u, v) => { const d = Math.min(1, Math.hypot(u, v)); return [1, 1, 1, Math.pow(1 - d, 2.2)]; });

// ---- frag / blast (render/fx.js explosion(): k scales it). Daylight-proof: the fireball is alpha-blended billows that cool into
// smoke (additive fire washes out against a bright sky), with a small additive hot core on top ----
const explosion = [
  { name: 'flash', tex: 'SoftGlow', add: true, count: 1, life: [7], pos: [[0], [.7], [0]], size: [[3], [7]], color: [[255, 250, 235, 255], [255, 160, 60, 0]] },
  { name: 'fireball', tex: 'Smoke', sheet: { n: 2, size: 512, random: true }, count: 14, rate: .25, life: [32, 52], pos: [[-.5, .5], [.3, 1], [-.5, .5]],
    vel: [[ps(-3), ps(3)], [ps(1), ps(4.5)], [ps(-3), ps(3)]], spin: [-2, 2], size: [[1.4, 2], [3.2, 4.4]], color: [[255, 214, 140, 255], [60, 50, 44, 0]] },
  { name: 'core', tex: 'Fire3', add: true, sheet: { n: 4, size: 512, frame: [1, 2] }, count: 6, rate: .5, life: [18, 28], pos: [[-.3, .3], [.4, .9], [-.3, .3]],
    vel: [[ps(-1.5), ps(1.5)], [ps(1), ps(3)], [ps(-1.5), ps(1.5)]], size: [[1.4, 2], [2.6, 3.4]], color: [[255, 235, 190, 255], [255, 110, 40, 0]] },
  { name: 'flames', tex: 'Fire', add: true, sheet: { n: 2, size: 512, random: true }, count: 10, rate: .5, life: [14, 26], pos: [[-.5, .5], [.2, .6], [-.5, .5]],
    vel: [[ps(-1.5), ps(1.5)], [ps(2.5), ps(6)], [ps(-1.5), ps(1.5)]], size: [[1.2, 1.7], [2, 2.8]], color: [[255, 190, 110, 255], [200, 70, 20, 0]] },
  { name: 'smoke', tex: 'Smoke', sheet: { n: 2, size: 512, random: true }, count: 18, rate: 1.4, delay: 6, life: [240, 400], fadeIn: 14, pos: [[-1, 1], [.4, 2.4], [-1, 1]],
    vel: [[ps(-.6), ps(.6)], [ps(.6), ps(1.6)], [ps(-.6), ps(.6)]], spin: [-.4, .4], size: [[1.4, 2], [4.5, 6]], grow: 30, color: [[45, 42, 40, 225], [78, 74, 70, 0]] },
  { name: 'dust', tex: 'Smoke', sheet: { n: 2, size: 512, random: true }, count: 18, life: [80, 130], pos: [[0], [.3], [0]], vel: [[-.045, .045], [.004, .01], [-.045, .045]], // (location easing exports but draws nothing in the web runtime: plain velocity)
   
    spin: [-1, 1], size: [[.8, 1.1], [2.6, 3.6]], color: [[128, 118, 104, 120], [140, 132, 120, 0]] },
  { name: 'sparks', tex: 'SoftGlow', add: true, count: 30, life: [18, 45], pos: [[0], [.5], [0]], vel: [[ps(-9), ps(9)], [ps(3), ps(11)], [ps(-9), ps(9)]], acc: [[0], [ps2(-9.8)], [0]],
    size: [[.12, .2], [.05, .09]], color: [[255, 230, 170, 255], [255, 120, 40, 0]] },
];
// ---- bullet impacts (render/fx.js burst()): played turned so local +y is the surface normal; gravity is world-space ----
const G = ps2(-9.8), out = (a, b) => [[ps(-a), ps(a)], [ps(b[0]), ps(b[1])], [ps(-a), ps(a)]]; // a spray out of the surface
const puffOut = (name, col, n, reach, size) => ({ name, tex: 'Smoke', sheet: { n: 2, size: 512, random: true }, count: n, life: [40, 80], spin: [-1, 1],
  pos: [[0], [.02], [0]], vel: [[-reach * .4 / 60, reach * .4 / 60], [reach * .5 / 60, reach / 60], [-reach * .4 / 60, reach * .4 / 60]], size: [[size * .3, size * .45], [size, size * 1.4]], color: [col, [...col.slice(0, 3), 0]] });
const bits = (name, col, n, speed, size, life = [20, 38]) => ({ name, tex: 'SoftGlow', count: n, life, vel: out(speed * .6, [speed * .5, speed]), grav: G, size: [[size, size * 1.5], [size * .6, size]], color: [col, [...col.slice(0, 3), 0]] });
const flashAt = (name, size, col) => ({ name, tex: 'SoftGlow', add: true, count: 1, life: [3], pos: [[0], [.03], [0]], size: [[size], [size * 1.6]], color: [col, [...col.slice(0, 3), 0]] });
const impacts = {
  impactConcrete: [flashAt('flash', .22, [255, 225, 180, 200]), puffOut('dust', [168, 160, 148, 175], 5, .8, .55), puffOut('haze', [176, 170, 160, 90], 2, .4, .9),
    bits('chips', [70, 66, 60, 255], 8, 3.5, .035)],
  impactMetal: [flashAt('flash', .4, [255, 230, 150, 255]), { ...bits('sparks', [255, 220, 140, 255], 18, 6, .07, [12, 30]), add: true },
    { ...bits('embers', [255, 150, 60, 255], 6, 2.2, .045, [30, 60]), add: true }, puffOut('smoke', [92, 90, 86, 190], 3, .6, .55)],
  impactWood: [puffOut('dust', [126, 100, 74, 165], 4, .7, .5), bits('splinters', [92, 70, 48, 255], 9, 3, .04)],
};
// ---- smoke grenade (game/grenades.js): ~14 s; a quick billow, then a dense body kept topped up, thinning out at the end.
// It must hide people inside a ~3.4 m ball (what blocks bot sight), so the body fills that ball rather than drifting away ----
const smoke = [ // (colour holds, fadeOut thins each puff over its last frames)
  { name: 'billow', tex: 'Smoke', sheet: { n: 2, size: 512, random: true }, count: 20, rate: .5, life: [380, 480], fadeIn: 6, fadeOut: 140, spin: [-.2, .2], pos: [[-1.2, 1.2], [.4, 1.2], [-1.2, 1.2]],
    vel: [[-.01, .01], [.002, .005], [-.01, .01]], size: [[1.2, 1.8], [5.5, 6.5]], grow: 60, color: [[176, 176, 170, 245], [176, 176, 170, 245]] },
  { name: 'body', tex: 'Smoke', sheet: { n: 2, size: 512, random: true }, count: 150, rate: 4, delay: 40, life: [220, 300], fadeIn: 40, fadeOut: 90, spin: [-.15, .15], pos: [[-2.2, 2.2], [.6, 2.6], [-2.2, 2.2]],
    vel: [[-.002, .002], [.0005, .002], [-.002, .002]], size: [[4.4, 5.2], [5.4, 6.4]], color: [[168, 168, 162, 235], [168, 168, 162, 235]] },
];
const EFFECTS = { explosion: project(explosion, 360), smoke: project(smoke, 900), ...Object.fromEntries(Object.entries(impacts).map(([k, v]) => [k, project(v, 90)])) };

mkdirSync(join(OUT, 'tex'), { recursive: true }); cpSync(join(HERE, 'tex'), join(OUT, 'tex'), { recursive: true });
for (const [name, xml] of Object.entries(EFFECTS)) {
  const src = join(HERE, name + '.efkproj'); writeFileSync(src, xml);
  if (!app) { console.log('wrote', src, '(no editor given: not exported)'); continue; }
  execFileSync(join(app, 'Contents/Resources/Effekseer'), ['-cui', '-in', src, '-e', join(OUT, name + '.efk')], { cwd: join(app, 'Contents/Resources'), stdio: 'inherit', timeout: 60000 });
  console.log('exported', name);
}
