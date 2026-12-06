// Effekseer (MIT) particle effects: explosions, smoke and impacts made in the Effekseer editor (public/assets/fx, sources in
// tools/fx) and drawn by its WebGL runtime inside the game's own GL context. The runtime (~170 KB JS + 1.4 MB wasm, public/vendor/effekseer)
// loads when the first match starts, not on the menu; until it's in (or if it fails) render/fx.js plays its sprite versions.
// Drawn as a composer pass after GTAO (so corner shading doesn't darken smoke floating in a corner) and before bloom (so fire glows),
// against the scene's depth (both composer targets share one depth texture, so GTAO's swap keeps it): walls hide what is behind them. Without post-processing it draws after the plain render.
import { DepthTexture, Matrix4, Quaternion, Vector3 } from 'three';
import { Pass } from 'three/addons/postprocessing/Pass.js';
import { A, camera, composer, renderer } from './scene.js';

const BASE = A['fx/'], RT = `${import.meta.env.BASE_URL}vendor/effekseer/`;
export const EFFECTS = {}; // name → file under assets/fx (registered by the effects that use them)
let ctx = null, loading = null; const fx = {};
export const efkReady = () => !!ctx;

export function loadEfk() {
  loading ||= new Promise((ok, no) => { const s = document.createElement('script'); s.src = RT + 'effekseer.min.js'; s.onload = ok; s.onerror = no; document.head.appendChild(s); })
    .then(() => new Promise((ok, no) => window.effekseer.initRuntime(RT + 'effekseer.wasm', ok, no)))
    .then(() => { const c = window.effekseer.createContext(); c.init(renderer.getContext()); c.setRestorationOfStatesFlag(false); // three's state is reset around each draw instead
      return Promise.all(Object.entries(EFFECTS).map(([n, f]) => new Promise(ok => { // a bad file may call neither callback: give each 8 s, the rest go live anyway
        const t = setTimeout(() => { console.warn('effect did not load', n); ok(); }, 8000);
        const e = c.loadEffect(BASE + f, 1, () => { clearTimeout(t); fx[n] = e; ok(); }, (m, u) => { clearTimeout(t); console.warn('effect failed', n, m, u); ok(); }); })))
        .then(() => { ctx = c; }); })
    .catch(e => console.error('Effekseer failed to load: sprite effects stay', e));
  return loading;
}
const _m = new Matrix4(), _q = new Quaternion(), _s = new Vector3(), UP = new Vector3(0, 1, 0);
export function efkPlay(name, at, scale = 1, normal = null) { // false: not loaded (the caller plays its sprite fallback). normal: the effect's +y turned onto it
  const e = ctx && fx[name]; if (!e) return false;
  const h = ctx.play(e, at.x, at.y, at.z);
  if (normal) h.setMatrix(_m.compose(at, _q.setFromUnitVectors(UP, normal), _s.setScalar(scale)).elements); else if (scale !== 1) h.setScale(scale, scale, scale);
  return true;
}
export function efkUpdate(dt) { if (ctx && dt > 0) ctx.update(dt * 60); } // world dt: the killcam slows effects too, menus pause them
export function efkClear() { ctx?.stopAll(); }
export function efkDraw(target) { // target: the composer's read buffer (scene colour + depth), or null after a plain render
  if (!ctx) return;
  renderer.resetState(); renderer.setRenderTarget(target); // (resetState first: it unbinds the framebuffer)
  ctx.setProjectionMatrix(camera.projectionMatrix.elements); ctx.setCameraMatrix(camera.matrixWorldInverse.elements); ctx.draw();
  renderer.resetState();
}
export class EfkPass extends Pass {
  constructor() { super(); this.needsSwap = false; }
  render(r, writeBuffer, readBuffer) { efkDraw(readBuffer); }
}
composer.insertPass(new EfkPass(), 2); // after RenderPass and GTAO (scene.js), before bloom
// One depth texture on both composer targets: the fullscreen passes between (GTAO) don't write depth, so the scene's depth
// survives the swap (copying it with blitFramebuffer cost ~3 ms a frame on Metal). three doesn't resize a target's depth
// texture with it, so it's remade whenever the composer's size changes. Never call composer.reset(): it clones the targets.
function shareDepth() {
  const a = composer.renderTarget1, b = composer.renderTarget2, d = a.depthTexture;
  if (d && d === b.depthTexture && d.image.width === a.width && d.image.height === a.height) return;
  d?.dispose(); a.depthTexture = b.depthTexture = new DepthTexture(a.width, a.height); a.dispose(); b.dispose();
}
const setSize = composer.setSize.bind(composer); composer.setSize = (w, h) => { setSize(w, h); shareDepth(); }; shareDepth();
