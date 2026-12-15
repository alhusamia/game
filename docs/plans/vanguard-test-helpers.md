# Vanguard: browser test helpers

Console snippets Claude used for every round's test (rounds 300-340). They used to live only in a browser tab's `sessionStorage`. On a new machine, paste the ones you need into the tab's console (or store them with `sessionStorage.__name = '...'` and run `eval(sessionStorage.__name)`).

`window.vanguard` (match, player, chars, view, kill…) exists on the dev server only, not on the built or live game.

## Per round

1. Test on the dev server (`npm run dev`).
2. Run `scripts/check-round.sh`: it runs `npm test` and `npm run build` (prints the main JS size against the 345 kB limit), then serves `dist/` on port 4190.
3. Open `http://localhost:4190/vanguard.html`, run **tick** then **smoke**. Expect `{"t1":"9:59","t2":"9:57","menu":true}`.
4. Write the commit message to a file and run `scripts/commit-round.sh N msg.txt` (files outside `src/vanguard`, `vanguard.html` and `tests` need a `git add` first). Then `gh run list -L 2`.

## Back up and restore your saved game

Run before a test (dev tab):

```js
const bk = {}; for (const k of Object.keys(localStorage)) if (k.startsWith('vanguard')) bk[k] = localStorage.getItem(k); sessionStorage.__bk = JSON.stringify(bk);
```

After the test (removes keys the test added, restores the rest):

```js
{ const b = JSON.parse(sessionStorage.__bk); Object.keys(localStorage).filter(k => k.startsWith('vanguard') && !(k in b)).forEach(k => localStorage.removeItem(k)); for (const [k, v] of Object.entries(b)) localStorage.setItem(k, v); }
```

## tick: keep a background tab running

A hidden tab gets about 1 frame a second. This drives `requestAnimationFrame` from a MessageChannel instead (needed in every friend tab, and in the host tab while another tab is in front):

```js
(() => { const ch = new MessageChannel(); let q = [], last = 0; ch.port1.onmessage = () => { const t = performance.now(); if (t - last >= 16 && q.length) { last = t; const c = q; q = []; c.forEach(f => f(t)); } ch.port2.postMessage(0); }; window.requestAnimationFrame = cb => { q.push(cb); return 1; }; ch.port2.postMessage(0); })();
```

## smoke: play the built game for a moment and quit

```js
(async () => { const w = ms => new Promise(r => setTimeout(r, ms)), T = () => document.getElementById('timer').innerText; await new Promise(r => { const c = () => /DEPLOY/.test(document.getElementById('deployBtn')?.textContent) ? r() : setTimeout(c, 100); c(); }); document.getElementById('deployBtn').click(); await w(800); document.getElementById('pickGo').click(); let t1 = ''; for (let i = 0; i < 90; i++) { await w(500); if (T() !== '10:00' && T()) { t1 = T(); break; } } await w(2200); const t2 = T(); const q = document.getElementById('quit'); q.click(); await w(200); q.click(); await w(1500); return JSON.stringify({ t1, t2, menu: [...document.querySelectorAll('button')].find(b => b.textContent.trim() === 'Play')?.offsetParent != null }); })()
```

## start: an offline match (dev)

```js
(async () => { await new Promise(r => { const c = () => /DEPLOY/.test(document.getElementById('deployBtn')?.textContent) ? r() : setTimeout(c, 100); c(); }); document.getElementById('deployBtn').click(); await new Promise(r => setTimeout(r, 800)); document.getElementById('pickGo').click(); await new Promise(r => { const c = () => vanguard.match.state === 'live' ? r() : setTimeout(c, 100); c(); }); return vanguard.match.state; })()
```

## Online test with two tabs

**host** (returns the room code; then click "Friends vs bots" if you want everyone on one team):

```js
(async () => { await new Promise(r => { const c = () => /DEPLOY/.test(document.getElementById('deployBtn')?.textContent) ? r() : setTimeout(c, 100); c(); }); const B = t => [...document.querySelectorAll('button')].find(b => b.textContent.trim() === t && b.offsetParent); B('Online').click(); await new Promise(r => setTimeout(r, 500)); document.getElementById('netHost').click(); let code = ''; for (let i = 0; i < 60 && !code; i++) { await new Promise(r => setTimeout(r, 500)); code = document.querySelector('.net-code')?.textContent || ''; } B('Fill with bots')?.click(); return code; })()
```

**friend**: open a second tab at `vanguard.html?join=CODE`, run **tick**, then wait for "2 of 6 players" in `#online`.

**go** (host: start the match for everyone and wait until it's live, dev only):

```js
(async () => { document.getElementById('netGo').click(); await new Promise(r => { const c = () => vanguard.match.state === 'live' ? r() : setTimeout(c, 200); c(); }); return 'live'; })()
```

Useful checks during an online match:
- Scoreboard: dispatch `keydown`/`keyup` with `code: 'Tab'` on `document`, read `#board`.
- Typed chat: `const b = document.getElementById('mChat'); b.hidden = false; b.value = 'hi'; b.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));`
- Quick chat "Need help": keydown/keyup `KeyV`, then `Digit1`, on `document`.
- A friend's chevron: `document.querySelectorAll('#nums .chev.pal')` (`dataset.n` is the label, `--hp` the health).

## Calling game code from the dev console

Import a module through the URL the page loaded, never a plain path (that loads a second copy that isn't connected to the game or the room):

```js
const R = re => import(performance.getEntriesByType('resource').map(e => e.name).filter(n => re.test(n)).pop());
const { damage } = await R(/game\/match\.js/);
```

Keep anything you wrap (for example `NET.onMessage`) in a `window.` variable: a `const` from one console run is gone in the next.
