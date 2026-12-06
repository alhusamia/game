// Dev-only (vanguard.html?gunsheet, then `await gunSheet()`): every primary with every attachment it allows (and all at once), from the side and
// from a tilted three-quarter view, one sheet per gun, posted to a local receiver (scratchpad tools/recv.py on :5199) for a full-size review.
import * as THREE from 'three';
import { ATT_SLOTS, PRIMARIES, WEAPONS, allowedAtt } from '../config/weapons.js';
import { gunModel, smithScene } from '../render/gunsmith.js';
import { renderer } from '../render/scene.js';
import { SKINS } from '../render/gun-models.js';

const TW = 480, TH = 230, VIEWS = [[0, 0], [-.6, .22], [.6, -.18]]; // [yaw, roll]: side; three-quarter from the muzzle end, tilted up; three-quarter from the stock end, tilted down
const cam = new THREE.PerspectiveCamera(22, TW / TH, .05, 50); cam.position.set(1.62, 0, 0); cam.lookAt(0, 0, 0);
const frame = () => new Promise(r => requestAnimationFrame(r));
export async function gunSheet(ids = PRIMARIES, url = 'http://127.0.0.1:5199/frame/', rowsOf = null) {
  const px = renderer.getPixelRatio(), src = renderer.domElement, holder = smithScene.children.find(o => o.isGroup && !o.isLight);
  for (const [n, id] of ids.entries()) {
    const combos = rowsOf ? rowsOf(id) : [['stock', {}]]; if (!rowsOf) for (const sl of Object.keys(ATT_SLOTS)) for (const a of allowedAtt(id, sl).slice(1)) combos.push([a.name, { [sl]: a.id }]);
    const all = Object.fromEntries(Object.keys(ATT_SLOTS).map(sl => [sl, allowedAtt(id, sl)[1]?.id]).filter(e => e[1])); if (!rowsOf && Object.keys(all).length > 1) combos.push(['all', all]);
    const sheet = Object.assign(document.createElement('canvas'), { width: TW * VIEWS.length, height: TH * combos.length + 30 }), ctx = sheet.getContext('2d');
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, sheet.width, sheet.height); ctx.fillStyle = '#fff'; ctx.font = 'bold 18px system-ui'; ctx.fillText(`${id} · ${WEAPONS[id].name}`, 8, 21);
    await frame(); // (draw inside one task: the game's render paints over it after)
    const keep = [...holder.children]; keep.forEach(o => { o.visible = false; }); smithScene.background = new THREE.Color(0x16191b);
    renderer.setViewport(0, 0, TW, TH); renderer.setScissor(0, 0, TW, TH); renderer.setScissorTest(true);
    combos.forEach(([name, att, skin], r) => { const g = gunModel(id, att, skin); holder.add(g);
      VIEWS.forEach(([yaw, pitch], c) => { holder.rotation.set(0, yaw, pitch, 'YXZ'); renderer.render(smithScene, cam); ctx.drawImage(src, 0, src.height - TH * px, TW * px, TH * px, c * TW, 30 + r * TH, TW, TH); });
      holder.remove(g); ctx.fillStyle = '#e5482e'; ctx.font = '600 14px system-ui'; ctx.fillText(name, 8, 30 + r * TH + 18); });
    renderer.setScissorTest(false); holder.rotation.set(0, 0, 0); keep.forEach(o => { o.visible = true; });
    await fetch(url + n, { method: 'POST', body: await new Promise(r => sheet.toBlob(r, 'image/jpeg', .9)) });
  }
  return ids.length;
}
window.gunSheet = gunSheet;
// every skin on one gun (with a few attachments on, as a player would have it): await skinSheet('br')
window.skinSheet = (id = 'br', att = { optic: 'holo', under: 'vgrip' }) => gunSheet([id], 'http://127.0.0.1:5199/frame/', () => Object.entries(SKINS).map(([k, s]) => [s.name, att, k]));
