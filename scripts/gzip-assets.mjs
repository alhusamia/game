// Writes a gzipped copy (name.gz) next to every .glb / .hdr in the build: the Cloudflare host sends those types uncompressed,
// so the game fetches the .gz and unpacks it in the browser (render/scene.js, unz) — 27.7 MB of models + sky become ~12.5 MB. Originals stay as the fallback.
// Usage: node scripts/gzip-assets.mjs [distDir]   (run by `npm run build`)
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';

const dist = process.argv[2] || 'dist';
const files = dir => readdirSync(dir, { withFileTypes: true }).flatMap(e => e.isDirectory() ? files(join(dir, e.name)) : [join(dir, e.name)]);
let raw = 0, packed = 0, n = 0;
for (const f of files(join(dist, 'assets')).filter(f => /\.(glb|hdr)$/.test(f))) {
  const b = readFileSync(f), z = gzipSync(b, { level: 9 });
  writeFileSync(f + '.gz', z); raw += b.length; packed += z.length; n++;
}
if (!n) { console.error(`gzip-assets: no .glb / .hdr found under ${dist}/assets`); process.exit(1); }
console.log(`✓ gzipped ${n} models / sky: ${(raw / 1e6).toFixed(1)} MB → ${(packed / 1e6).toFixed(1)} MB`);
