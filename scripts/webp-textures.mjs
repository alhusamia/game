// Converts the game's JPEG textures to WebP (~60% smaller at the same size and look) and points the models at them.
// Why: everything downloads from a free Cloudflare host; textures were ~27 MB of the ~42 MB a first visit pulls.
// Needs cwebp (brew install webp). Usage: node scripts/webp-textures.mjs [public/assets]   (deletes each .jpg it converted; safe to re-run)
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync, writeFileSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';

const root = process.argv[2] || 'public/assets';
const files = dir => readdirSync(dir, { withFileTypes: true }).flatMap(e => e.isDirectory() ? files(join(dir, e.name)) : [join(dir, e.name)]);
const all = [...files(join(root, 'tex')), ...files(join(root, 'models'))];
let raw = 0, out = 0;
for (const f of all.filter(f => f.endsWith('.jpg'))) {
  const w = f.replace(/\.jpg$/, '.webp'), q = /normal/i.test(f) ? 88 : 80; // normal maps: higher quality (blocky normals shade badly)
  execFileSync('cwebp', ['-quiet', '-q', String(q), '-m', '6', f, '-o', w]);
  raw += readFileSync(f).length; out += readFileSync(w).length; unlinkSync(f);
}
// a .glb's JSON chunk lists its texture files: .jpg → .webp (the binary chunk is untouched)
for (const f of all.filter(f => f.endsWith('.glb'))) {
  const b = readFileSync(f), len = b.readUInt32LE(12), j = JSON.parse(b.subarray(20, 20 + len).toString());
  let hit = false; for (const im of j.images || []) if (im.uri?.endsWith('.jpg')) { im.uri = im.uri.replace(/\.jpg$/, '.webp'); if (im.mimeType) im.mimeType = 'image/webp'; hit = true; }
  if (!hit) continue;
  let js = Buffer.from(JSON.stringify(j)); js = Buffer.concat([js, Buffer.alloc((4 - js.length % 4) % 4, 0x20)]); // chunks stay 4-byte aligned (space padding)
  const head = Buffer.alloc(20); head.writeUInt32LE(0x46546c67, 0); head.writeUInt32LE(2, 4); head.writeUInt32LE(20 + js.length + (b.length - 20 - len), 8); head.writeUInt32LE(js.length, 12); head.writeUInt32LE(0x4e4f534a, 16);
  writeFileSync(f, Buffer.concat([head, js, b.subarray(20 + len)]));
  console.log('✓', f);
}
console.log(`✓ textures: ${(raw / 1e6).toFixed(1)} MB jpg → ${(out / 1e6).toFixed(1)} MB webp`);
