// Dev-only (vanguard.html?holdshots=PORT): plays the Firing Range, holds every gun at the hip and aimed, and POSTs a
// 1280×720 frame of each to http://127.0.0.1:PORT/frame/<n> (n = gun index × 10 + 0 hip / 1 aimed); &att=slot:id,… fits attachments. For checking how
// guns are held in a browser whose window can't be screenshotted; any page can be driven this way, so it needs nothing clicked.
import { S, saveS } from '../core/settings.js';
import { MODE_ID } from '../config/modes.js';
import { PRIMARIES, stats } from '../config/weapons.js';
import { SLOT, W, equip } from '../game/loadout.js';
import { player } from '../game/characters.js';
import { match } from '../core/state.js';
import { camera, composer, renderer } from '../render/scene.js';
import { vmCam } from '../render/viewmodel.js';
import { startReload } from '../game/weapon.js';

const port = new URLSearchParams(location.search).get('holdshots'), wait = ms => new Promise(r => setTimeout(r, ms));
if (MODE_ID !== 'range') { S.mode = 'range'; saveS(); location.reload(); } // the range: no bots in the way
else run();

async function run() {
  window.__testNoLock = true; const btn = document.getElementById('deployBtn');
  while (btn.disabled) await wait(200);
  btn.onclick(); const go = document.getElementById('pickGo');
  while (go.disabled) await wait(200);
  go.onclick(); renderer.setAnimationLoop(null); let t = performance.now(); // frames by hand: the real loop would redraw between our draw and the read (and a hidden tab barely runs it)
  const fit = () => { renderer.setSize(1280, 720); composer.setSize(1280, 720); for (const c of [camera, vmCam]) { c.aspect = 16 / 9; c.updateProjectionMatrix(); } }; // (again before each shot: a hidden tab's resize events undo it)
  const step = n => { for (let i = 0; i < n; i++) { if (i % 10 === 0) fit(); window.__frame(t += 1000 / 60); } }; // (fitted as it goes: a hidden pane's resizes would pose the gun for another screen shape)
  while (match.state !== 'live') { step(6); await wait(0); }
  const shot = async n => { const b = await new Promise(r => { fit(); step(1); renderer.domElement.toBlob(r, 'image/jpeg', .9); }); await fetch(`http://127.0.0.1:${port}/frame/${n}`, { method: 'POST', body: b }); };
  const guns = [...PRIMARIES, 'pistol'];
  const q = new URLSearchParams(location.search), only = q.get('reload'), N = +(q.get('frames') || 10), from = +(q.get('from') || 0), att = Object.fromEntries((q.get('att') || '').split(',').filter(Boolean).map(x => x.split(':'))); // &att=under:vgrip,mag:ext; &from=.8: frames only from there on
  if (q.has('reload')) { const log = []; // &reload[=gun]: each gun's (or one gun's) tactical (row 0) and empty (row 1) reload, N (&frames, ≤ 50) frames through it: n = 1000 + gun × 100 + row × 50 + k
    for (const [i, id] of guns.entries()) for (const empty of [0, 1]) { if (only && !only.split(',').includes(id)) continue;
      const g = stats(id, att); SLOT[0] = { G: g, mag: empty ? 0 : 1, reserve: g.reserve }; equip(0);
      Object.assign(player, { yaw: -Math.PI / 2, pitch: -.04 }); player.vel.set(0, 0, 0); W.adsHeld = false; W.reloadT = W.switchT = W.inspectT = 0; fit(); step(60);
      W.mag = empty ? 0 : 1; startReload();
      for (let k = 0; k < N; k++) { while (W.reloadT > 0 && 1 - W.reloadT / W.reloadDur < from + (1 - from) * k / N) step(1); log.push([id, empty, k, +W.reloadT.toFixed(2), W.mag]); await shot(1000 + i * 100 + empty * 50 + k); }
      while (W.reloadT > 0) step(1);
      step(30);
    }
    await fetch(`http://127.0.0.1:${port}/frame/9997`, { method: 'POST', body: new Blob([JSON.stringify(log)]) });
    S.mode = 'hp'; saveS(); await fetch(`http://127.0.0.1:${port}/frame/9999`, { method: 'POST', body: new Blob([guns.join(',')]) }); return;
  }
  for (const [i, id] of guns.entries()) {
    const g = stats(id, att); SLOT[0] = { G: g, mag: g.mag, reserve: g.reserve }; equip(0);
    Object.assign(player, { yaw: -Math.PI / 2, pitch: -.04 }); player.vel.set(0, 0, 0); // downrange, a touch below the horizon
    W.adsHeld = false; W.reloadT = W.switchT = W.inspectT = 0; fit(); step(90); await shot(i * 10);
    W.adsHeld = true; step(60); await shot(i * 10 + 1); W.adsHeld = false; step(40);
  }
  const { framingReport } = await import('./framing.js'), rep = await framingReport(async n => step(n)); // the framing rules, every aspect
  await fetch(`http://127.0.0.1:${port}/frame/9998`, { method: 'POST', body: new Blob([JSON.stringify(rep)]) });
  S.mode = 'hp'; saveS(); await fetch(`http://127.0.0.1:${port}/frame/9999`, { method: 'POST', body: new Blob([guns.join(',')]) }); // done
}
