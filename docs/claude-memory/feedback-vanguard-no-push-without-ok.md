---
name: feedback-vanguard-no-push-without-ok
description: Vanguard - push (= live deploy) only after local testing AND a passing production build; check the deploy run
metadata:
  node_type: memory
  type: feedback
  originSessionId: 18f4e202-fc96-4e17-8a09-3674efb093e8
  modified: 2026-12-10T14:20:26.949Z
---

A push to main deploys Vanguard to the live site (GitHub Pages workflow). Push only after the round has been tested locally, `npm run build` passes, and the built game has been tried on the "build-preview" launch config (port 4173). After each push, check that the deploy succeeded with `gh run list` / `gh run watch`.

**Why:** on 2026-12-10, deploys had failed silently 10 times in a row: the size-limit check in `npm run build` failed and nobody noticed. The user then said everything must be tested locally before anything deploys. Later that day they approved "test locally → commit → push → next round" without asking each time, starting at round 32.

**How to apply:** per round, in order:
1. Test locally.
2. Run `npm test` and `npm run build`.
3. Commit and push.
4. Watch the deploy run.
5. Start the next round.

If the build or the deploy fails, fix it before going on. This refines the push step in [[feedback-vanguard-continuous-rounds]].

The deploy workflow also runs `npm test`, so a commit must include every file the round touched, tests/ included. Rounds 183–191 (2026-12-12) failed CI because a test-fixture change was never staged: the commit helper only added src/vanguard and vanguard.html. Run `git status` before committing, and read the run's result for the commit you just pushed. `gh run watch` with no ID can show an older run.
