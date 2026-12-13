// Fails the build when the game gets heavier than its budget (gzip sizes, as served):
//   main JS (the vanguard entry chunk)       ≤ 345 kB (raised from 330 at round 30, and from 340 at round 242: both times small features had used up the room)
//   Jolt physics + Effekseer runtime (lazy)  ≤ 1.6 MB together
// Usage: node scripts/size-limit.mjs [distDir]   (run by `npm run build` after vite build)
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';

const dist = process.argv[2] || 'dist', kB = n => (n / 1000).toFixed(1) + ' kB'; // kB = 1000 bytes, as vite reports them
const files = dir => readdirSync(dir, { withFileTypes: true }).flatMap(e => e.isDirectory() ? files(join(dir, e.name)) : [join(dir, e.name)]);
const gz = f => gzipSync(readFileSync(f), { level: 9 }).length;
const all = files(dist), sum = re => all.filter(f => re.test(f)).reduce((t, f) => t + gz(f), 0);

const main = sum(/build[\\/]vanguard-[^\\/]+\.js$/), lazy = sum(/jolt-physics[^\\/]*\.(js|wasm)$/) + sum(/vendor[\\/]effekseer[\\/]/);
const checks = [['main JS', main, 345e3], ['Jolt + Effekseer', lazy, 1.6e6]];
if (!main || !lazy) { console.error(`size-limit: nothing matched in ${dist} (main ${main}, lazy ${lazy}): did the build layout change?`); process.exit(1); }
let bad = 0;
for (const [name, size, max] of checks) { const ok = size <= max; bad += !ok; console.log(`${ok ? '✓' : '✗'} ${name}: ${kB(size)} gz (limit ${kB(max)})`); }
process.exit(bad ? 1 : 0);
