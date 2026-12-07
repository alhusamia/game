// Packs a model folder's scene.gltf + scene.bin into one scene.glb (textures stay separate files).
// Why: GitHub Pages gzips .glb but sends .bin raw, so packed geometry downloads ~2.5x smaller. Lossless.
// Usage: node scripts/pack-glb.mjs public/assets/models/guns/ar [more folders…]   (deletes the .gltf and .bin it packed)
import { readFileSync, writeFileSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';

const pad = (buf, fill) => Buffer.concat([buf, Buffer.alloc((4 - buf.length % 4) % 4, fill)]);
const chunk = (data, type) => { const h = Buffer.alloc(8); h.writeUInt32LE(data.length, 0); h.writeUInt32LE(type, 4); return Buffer.concat([h, data]); };

for (const dir of process.argv.slice(2)) {
  const gltf = JSON.parse(readFileSync(join(dir, 'scene.gltf'), 'utf8'));
  if (gltf.buffers?.length !== 1) throw new Error(`${dir}: expected one buffer, found ${gltf.buffers?.length}`);
  const binPath = join(dir, gltf.buffers[0].uri), bin = readFileSync(binPath);
  if (bin.length !== gltf.buffers[0].byteLength) throw new Error(`${dir}: buffer is ${bin.length} bytes, gltf says ${gltf.buffers[0].byteLength}`);
  delete gltf.buffers[0].uri; // the GLB's own BIN chunk
  const json = chunk(pad(Buffer.from(JSON.stringify(gltf)), 0x20), 0x4E4F534A), data = chunk(pad(bin, 0), 0x004E4942);
  const head = Buffer.alloc(12); head.write('glTF', 0); head.writeUInt32LE(2, 4); head.writeUInt32LE(12 + json.length + data.length, 8);
  writeFileSync(join(dir, 'scene.glb'), Buffer.concat([head, json, data]));
  unlinkSync(join(dir, 'scene.gltf')); unlinkSync(binPath);
  console.log(`${dir}: scene.glb ${(12 + json.length + data.length) / 1e6} MB`);
}
