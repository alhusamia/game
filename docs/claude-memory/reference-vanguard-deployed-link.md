---
name: reference-vanguard-deployed-link
description: "Vanguard's deployed link to test is https://vanguard.alhusamia-yazan.workers.dev/vanguard (Cloudflare Workers); the user deploys it"
metadata:
  node_type: memory
  type: reference
  originSessionId: 18f4e202-fc96-4e17-8a09-3674efb093e8
  modified: 2026-12-10T14:34:53.654Z
---

Deployed Vanguard to test: https://vanguard.alhusamia-yazan.workers.dev/vanguard (a Cloudflare Workers site). Given 2026-12-10.

- The user deploys it themself. When they say "I deployed", it means the latest commits are live there. Then test on this link, including online multiplayer, plus any earlier changes not yet tested there.
- Locally I still test, run `npm run build`, commit and push each round ([[feedback-vanguard-no-push-without-ok]]).
- Separately, a push to main still publishes to GitHub Pages (alhusamia.github.io/game).

Host is Cloudflare Workers static assets (not GitHub Pages): it does NOT gzip .glb/.hdr, so `npm run build` writes .gz copies (scripts/gzip-assets.mjs) that render/scene.js loadGLB unpacks; public/_headers sets caching. A missing file returns index.html with 200 (SPA fallback). Fixed 2026-12-14 (a32773d) after the user reported the online game "so slow".
