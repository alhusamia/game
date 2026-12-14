import { defineConfig } from 'vite';
import fs from 'node:fs';
import { createHash } from 'node:crypto';

// dev server only: bake-map.html (src/vanguard/dev/bake-map.js) posts a model map's baked collision / spawns / flags here → src/vanguard/world/mapdata/<name>.json
const saveBake = { name: 'save-map-bake', configureServer(server) {
  server.middlewares.use('/__bake/', (req, res) => {
    const name = req.url.replace(/^\//, ''), fail = (code, msg) => { res.statusCode = code; res.end(msg); };
    if (req.method !== 'POST' || !/^[a-z0-9-]+$/.test(name)) return fail(400, 'POST /__bake/<name>, name: a-z 0-9 -');
    let body = ''; req.on('data', d => { body += d; if (body.length > 8e6) req.destroy(); });
    req.on('end', () => {
      let data; try { data = JSON.parse(body); } catch { return fail(400, 'not JSON'); }
      if (!['boxes', 'spawns', 'flags'].every(k => Array.isArray(data[k]))) return fail(400, 'needs boxes, spawns, flags');
      fs.writeFileSync(new URL(`./src/vanguard/world/mapdata/${name}.json`, import.meta.url), JSON.stringify({ boxes: data.boxes, spawns: data.spawns, flags: data.flags }));
      res.end('saved');
    });
  });
} };

// the built game's asset version (render/scene.js, A): changes only when a file in public/assets is added, removed or resized
const files = d => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? files(`${d}/${e.name}`) : [`${d}/${e.name}:${fs.statSync(`${d}/${e.name}`).size}`]);
const assetV = () => createHash('sha1').update(files('public/assets').sort().join('\n')).digest('hex').slice(0, 8);

// the game page, plus index.html sending the site root to it
export default defineConfig(({ command }) => ({
  define: command === 'build' ? { 'import.meta.env.VITE_ASSET_V': JSON.stringify(assetV()) } : {},
  plugins: [saveBake],
  base: './', // built files work from any folder or host
  server: { port: 5173, strictPort: true }, // fixed port = saved progress (localStorage) stays put between runs
  preview: { port: 5173, strictPort: true },
  build: {
    target: 'es2022', minify: 'terser', terserOptions: { compress: { passes: 2 } }, assetsDir: 'build', chunkSizeWarningLimit: 1100, // one page: three.js (~580 kB), PeerJS (~100 kB) and the game share one bundle
    rollupOptions: { input: { index: 'index.html', vanguard: 'vanguard.html' } },
  },
}));
