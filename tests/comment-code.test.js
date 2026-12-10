// No code hidden in a // comment: the game packs several statements on one line, and a comment added in the middle of one silently
// switches off everything after it (a spark texture drew blank, the podium camera never took the window's shape, Depot lost two crates).
// The module still parses, so only this catches it.  npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export function lineComments(src) { // [line, text] of each // comment outside strings and templates
  const out = []; let q = null, ln = 1;
  for (let i = 0; i < src.length; i++) {
    const c = src[i]; if (c === '\n') ln++;
    if (q) { if (c === '\\') i++; else if (c === q) q = null; continue; }
    if (c === "'" || c === '"' || c === '`') { q = c; continue; }
    if (c === '/' && src[i + 1] === '*') { const e = src.indexOf('*/', i + 2); ln += src.slice(i, e).split('\n').length - 1; i = e + 1; continue; }
    if (c === '/' && src[i + 1] === '/') { const e = src.indexOf('\n', i), end = e < 0 ? src.length : e; out.push([ln, src.slice(i + 2, end)]); i = end - 1; }
  }
  return out;
}
const CODE = [/[\w$\])]\.[\w$]+(\?\.)?\([^)]*\)\s*;/, /\b[A-Za-z_$][\w$]*\((?:[^()]|\([^()]*\))*\);\s*[A-Za-z_$][\w$.]*[(=]/, /[\w$\]]\s=\s[\w$.]+\([^;=\s]*\);\s*[\w$.]+\s=[^=]/, /\b(for|if|while) \((const |let )?[^)]*\)\s*[\w$.]+\(/]; // a method call ending in `);` (or `?.();`), two bare statements in a row, an assigned call then another assignment, or a loop / if running a call
export const looksLikeCode = t => CODE.some(r => r.test(t));

test('the check catches the slips it is for, and leaves prose alone', () => {
  for (const t of [' (room above for the names) cam.updateProjectionMatrix();', ' (after the mist) scene.add(s); s.userData.life = 0; return s; });',
    " (centred) x.fillStyle = g; x.translate(32, 32); for (let i = 0; i < 6; i++) {", ' rails (open) both(-1.4, 38.5, 1.6); both(3.4, 36, 1.2);',
    ' lvl: their level (an older game sends none) broadcast(lobbyMsg()); changed();', " (left at low health) document.exitPointerLock?.(); setScreen('deploy');", ' (duel: the gun picked) c.G = stats(c.wid); c.mag = c.G.mag;', " (Settings → Crosshair → Opacity) for (const id of ['ammo', 'streak', 'health']) put(id, 'opacity', '1');"])
    assert.ok(looksLikeCode(t), t);
  for (const t of [' a pistol slaps, a rifle thumps; later and duller with distance', ' rot: Euler (x, y, z) that turns the model barrel-forward (-z);', ' see render/fx.js (spark) for the texture'])
    assert.ok(!looksLikeCode(t), t);
  assert.deepEqual(lineComments("const s = '// not a comment'; f(); // real\n"), [[1, ' real']]);
});

test('no code hidden in a comment', () => {
  const files = d => readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? files(join(d, e.name)) : e.name.endsWith('.js') ? [join(d, e.name)] : []);
  const bad = files('src').flatMap(f => lineComments(readFileSync(f, 'utf8')).filter(([, t]) => looksLikeCode(t)).map(([ln, t]) => `${f}:${ln}: …${t.slice(-90)}`));
  assert.deepEqual(bad, [], 'code after a // on the same line is switched off: move the comment to the end of the line');
});
