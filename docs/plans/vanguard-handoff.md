# Vanguard: project plan and handoff

Read this first when continuing Vanguard on a new machine. It holds the working loop, the rules the owner has set, the testing tricks, and what's open. The code and git history cover everything else.

## Setting up on a new laptop

1. Clone the repo: `git clone https://github.com/alhusamia/game.git`, then `cd game && npm install`.
2. Sign in to GitHub on the new machine (`gh auth login`), so pushes and `gh run list` work.
3. Run `npm run dev` for the dev server (vanguard.html) and `npm test` for the tests (34 pass as of round 300). `npm run build` builds the game and checks the size budget.
4. `.claude/launch.json` has two servers, `games` (Vite dev, port 5173) and `build-preview` (vite preview, port 4173).
5. Claude's memory notes don't travel with the repo (they live in `~/.claude/projects/...`). Their content is copied into "Rules" and "Testing tricks" below (as of round 340). The note files themselves are copied in `docs/claude-memory/`: on the new laptop, ask Claude to save them as its memory again.
6. The browser test helpers Claude kept in a tab are in `docs/plans/vanguard-test-helpers.md`, and its per-round check script is `scripts/check-round.sh`.
7. To pick up where the last batch stopped, say "continue with round 341-360".

## The project

- Vanguard is an original browser tactical FPS: Three.js + Vite, Jolt physics, PeerJS for online play (host-authoritative; a friend joins with a 5-letter room code or a `?join=CODE` link).
- Entry is `vanguard.html`; code is in `src/vanguard/`:
  - `core/`: settings and shared state
  - `game/`: match, bots, player, weapons, killstreaks
  - `render/`
  - `world/`: maps
  - `net/`: online
  - `ui/`: HUD, menus, settings
  - `config/`
  - `audio/`
- Modes:
  - Team: tdm, dom, hp, dz, hq, vip, kc, grind, ctf, sd
  - Free-for-all: ffa, gg, sharp, juggm, oitc
  - Other: duel, inf, surv, range
- Maps: foundry, harbor, plaza, depot, slums, city, school, range.
- Deploys:
  - Every push to `main` publishes to GitHub Pages (alhusamia.github.io/game).
  - The owner deploys separately to https://vanguard.alhusamia-yazan.workers.dev/vanguard. When they say "deployed", test there too, online included.
- Older plans are in this folder; online play notes are in `docs/MULTIPLAYER.md` and `docs/vanguard-online-checklist.md`.

## The working loop (rounds)

Work goes in numbered "rounds", one small feature or fix each, run back to back without asking between rounds. The last round is 340. The owner asks for batches ("continue with round 321-340").

For each round:

1. **Pick an idea and check it doesn't exist.** Grep for the behaviour, not just the name; many ideas already exist. See "Already in the game" below.
2. **Implement it** with the smallest change.
3. **Run `npm test`.** Everything must pass.
4. **Test on the dev server.**
   - Save localStorage first and restore it after: `vanguard-profile`, `vanguard-settings`, `vanguard-classes`, `vanguard-news`.
   - Never invent profile data.
5. **Run `npm run build`.** The main JS must stay under **345 kB gzip**; it's 338.3 kB now. The limit is in `scripts/size-limit.mjs`; the owner approved raising it from 340 to 345 kB. Since round 321 the build minifies with terser (2 compress passes, `vite.config.js`; a build-only dev dependency), which saved 6.7 kB over esbuild.
6. **Smoke-test the built game** (`build-preview`, port 4173): Play → DEPLOY → Deploy → the timer runs → quit to the menu. `scripts/check-round.sh` does steps 3 and 5 and serves the build on port 4190; the console snippets for the smoke test, saving and restoring localStorage, and two-tab online tests are in `docs/plans/vanguard-test-helpers.md`.
7. **Commit and push.**
   - Message form: `Vanguard: round N - <what changed, in plain words>. Checked first: ... Tested: ... npm test 34/34; build X / 345 kB, built game runs and leaves to the menu`
   - Use `scripts/commit-round.sh N msg.txt`. Files outside `src/vanguard`, `vanguard.html` and `tests` must be `git add`-ed by hand first.
8. **Check CI** with `gh run list -L 3`.

At the end of each batch of 20:
- Add loading tips (the `TIPS` array in `ui/screens.js`, appended at the end).
- Replace the 6 `<li>` items in `<ul class="news">` in `vanguard.html`.
- Bump `const NEWS = '300'` in `ui/screens.js` to the new round number, so What's new shows as unread.
- Report what was done, what was skipped, and the risks, then wait for the owner to deploy.

## Rules the owner has set

- **No paid assets.** Sounds and models must be free (CC0, e.g. Freesound) and real recordings, not synthesised. The owner downloads them; Claude lists picks (link, author, length), converts and wires them in, and shows a before/after preview. Commit only after approval. No downloads without asking.
- **Check ideas exist first** (grep the behaviour, or take a screenshot).
- **Run rounds continuously**, without a "should I start round N?" question; give a short progress note instead.
- **Push only after local testing and a passing build**, then watch the deploy run. A failed size check once broke 10 deploys silently.
- **Review every combination** for visual changes: every gun × attachment, from several angles, rated, before reporting.
- **First-person view changes:** judge them at full-size 1280×720 frames, one per weapon. Target a CS/COD-style hip view, and check the scope overlay still works.
- **Comments must go at the end of a line.** The code has many statements per line, and a `//` comment inserted mid-line silently comments out the rest. After scripted edits, check `git diff -U0 | grep '^+'`.
- **Don't recreate an existing commercial game.** Vanguard is original; genre mechanics are fine.
- **Never sign in or enter credentials.** Keep the owner's personal details out of anything sent outside.

## Testing tricks (dev server, browser pane)

- **Frame stepping:** a hidden or background tab runs at about 1 fps, so take over the clock:
  ```js
  vanguard.renderer.setAnimationLoop(null);
  window.__T = performance.now(); performance.now = () => window.__T;
  const step = n => { for (let i = 0; i < n; i++) { window.__T += 1000 / 60; window.__frame(window.__T); } };
  ```
  `window.vanguard` (dev only) exposes match, player, chars, view, scene, camera, renderer and kill().
- **Importing a module from the console:** files edited since the dev server started are served as `…/sync.js?t=123`. A plain `import('/src/vanguard/net/sync.js')` loads a second copy that isn't connected to the room (in one test it froze a friend's game). Use the URL the page loaded: `await import(performance.getEntriesByType('resource').map(e => e.name).find(n => /net\/sync\.js/.test(n)))`.
- **Reaching other modules:** `const R = re => import(performance.getEntriesByType('resource').map(e => e.name).filter(n => re.test(n)).pop())` loads the copy the game uses. A plain `import('/src/...')` can return a stale copy after hot reload.
- **Input:** `input.tapped.add('KeyV')` taps a key for one sim step. Codes are the default bindings (WheelUp/WheelDown, Digit1…).
- **Keeping a built or background tab running:** replace `requestAnimationFrame` with a MessageChannel-driven queue. Keep each tool call under ~45 s, or fire the job and poll.
- **Starting a match:** click Play → DEPLOY → (about 8 s of loading) → Deploy. Changing map or weather in settings reloads the page once on Deploy.
- **Online test:**
  1. Host: Online → Host, then read the room code.
  2. Open a second tab at `vanguard.html?join=CODE`.
  3. Host: "Fill with bots" → "Deploy everyone" → Deploy.
  4. Guest: Deploy.
  5. Keep the host's loop running with the MessageChannel trick while the guest tab is in front.
- **Fair bot-only playtests:** bench your idle player AND the enemy bot holding the 'ar' every frame (`alive=false; respawnT=1e9; pos.set(0,-100,0); mesh.visible=false`). Otherwise team results are skewed.
- **S&D on Plaza:** don't undo the hidden attacker staging. Tune balance with the defender rotation radius (30 m now).
- **Your own renders:** set `renderer.setRenderTarget(null); renderer.autoClear = true; renderer.clear()` before each view, then restore autoClear.

## Already in the game (don't re-propose)

- **Kill feed:** gun icons, distance, and a "show only mine" option.
- **Scoreboard:** ping for guests.
- **Online lobby:** kick, ready, ping in ms, rejoin, team tags and moving players between teams.
- **Movement:** lean, vault, ladders, slide.
- **Grenades:** cooking with an arc preview, throw-back, Stun (a flashbang).
- **Medals and records:** 22 medals including Savior, match history (last 10 in Records), death cam, headshot killcam and final killcam.
- **Bots:** callouts, taunts, "Need help" / "On my way" / "Nice shot", ping following.
- **Scopes and shots:** hold breath, 2× scope zoom and the enemy scope glint, vapour trails on sniper shots.
- **Settings and HUD:** HUD size and opacity settings, the HUD auto-scales on tall screens, Show footsteps (with gunfire marks), Reset to defaults.
- **Killstreaks:** UAV, Counter-UAV, Care Package, Mortar, Airstrike, Sentry, Guided Missile, Chopper Gunner, Juggernaut, Carpet Bomber, Final Strike.
- **Online (rounds 321-340):** a friend's green chevron (name, distance, health bar, kept at the screen edge), larger green minimap dot and kill-feed dot; respawning near a friend; help pings for everyone; the last 5 chat lines on the scoreboard; READY FOR ANOTHER and "PLAY AGAIN · N ready"; the lobby ready chime; the pick countdown; invite link for everyone in the lobby; the kept room code; the host's killstreak check.
- **Live host:** Cloudflare Workers doesn't gzip .glb/.hdr, so `npm run build` writes .gz copies (`scripts/gzip-assets.mjs`) that `render/scene.js` unpacks; a missing file returns index.html with status 200.

## Open risks and follow-ups (as of round 340)

- The host checks a friend's killstreak only loosely (round 331): their best streak this match must reach its cost, or they opened a care package. It doesn't count how many times a streak was used.
- Online friend markers (rounds 323-335) key on `NET.on && !c.bot`: a friend who leaves becomes a bot and loses them, which is intended.
- **No TURN relay.** PeerJS's default relays (eu-0 / us-0.turn.peerjs.com) no longer resolve, so friends on strict networks (corporate, university, some mobile) can't connect at all. The join error suggests swapping who hosts or a phone hotspot. The real fix is a TURN service, which needs an account (ask the owner).
- Online weather is fixed when the room opens: an online host's weather change applies after leaving the room (Settings says so).
- Joining mid-match needs a bot to take over. In a No-bots room a late friend waits in the lobby (they get no snapshots) and comes in on the next Deploy or Play again. A kicked player can rejoin with the code.
- **Network version 9.** Rounds 304-316 made snapshots, friend updates, shot events and flag/zone state whole numbers. It stayed 9 in rounds 321-340: round 322's results-screen "ready" message is ignored by a host that doesn't know it, and round 336 places the help ping from positions friends already had. A friend on an older page is told to reload; any new field in a message needs the same cm/milliradian encoding and a version bump.
- Round 340 was tested on the live link (2026-12-15, two tabs on one machine): lobby, ready count, pick countdown, the friend's green chevron/minimap dot/kill-feed dot, scoreboard chat and help pings both ways worked. Once, a friend's first "Need help" reached the host's chat without the ping; a repeat worked. Not checked live: Ready for another (needs a 10-minute match) and respawning near a friend.
- Not tested across real networks in rounds 301-340: all online tests were two tabs on one machine (ping 1 ms). Test on the deployed link with the owner's phone or a second network after deploying.
- The host's "Leave site?" prompt only shows if the host clicked in the page since it loaded (a browser rule).
- No prone; no destructible glass (windows are merged decoration).
- A bot-only Capture the Flag balance test never got a result (the hidden test browser was too slow).
- **Size budget: 338.3 of 345 kB (6.7 kB left).** Rounds 322-339 cost under 1 kB together. Ask the owner before raising the limit again.
