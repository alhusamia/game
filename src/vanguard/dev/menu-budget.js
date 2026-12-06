// Dev-only (vanguard.html?menubudget, then `await menuBudget()` on the menu): the backdrop's cost against the Phase 2 budget —
// draw calls ≤ 40 (renderer.info) and GPU time ≤ 4 ms (EXT_disjoint_timer_query_webgl2, median of 30 frames). Prints JSON.
import { renderer } from '../render/scene.js';
import { renderHero } from '../render/hero.js';

const frame = () => new Promise(r => requestAnimationFrame(r));
export async function menuBudget(n = 30) {
  const gl = renderer.getContext(), ext = gl.getExtension('EXT_disjoint_timer_query_webgl2'), ms = [];
  renderHero(); await frame(); // (warm-up: the first frame after load counts about twice the draws)
  renderer.info.autoReset = false; renderer.info.reset(); renderHero(); const calls = renderer.info.render.calls, tris = renderer.info.render.triangles; renderer.info.autoReset = true;
  for (let i = 0; ext && i < n; i++) {
    const q = gl.createQuery(); gl.beginQuery(ext.TIME_ELAPSED_EXT, q); renderHero(); gl.endQuery(ext.TIME_ELAPSED_EXT);
    while (!gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE)) await frame();
    if (!gl.getParameter(ext.GPU_DISJOINT_EXT)) ms.push(gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6); gl.deleteQuery(q);
  }
  ms.sort((a, b) => a - b); const gpu = ms.length ? +ms[ms.length >> 1].toFixed(2) : null;
  const r = { size: `${innerWidth}x${innerHeight}`, halfRes: innerWidth > 1920, calls, tris, gpuMs: gpu, pass: calls <= 40 && (gpu === null || gpu <= 4) };
  console.log('menuBudget', JSON.stringify(r)); return r;
}
window.menuBudget = menuBudget;
