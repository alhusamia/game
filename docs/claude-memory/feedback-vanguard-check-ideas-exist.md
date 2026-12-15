---
name: feedback-vanguard-check-ideas-exist
description: "Before proposing Vanguard round ideas, check the game doesn't already do them"
metadata:
  node_type: memory
  type: feedback
  originSessionId: 18f4e202-fc96-4e17-8a09-3674efb093e8
  modified: 2026-12-10T12:56:44.529Z
---

Before listing the next round's 3 ideas, grep the code / look at the screen to make sure each one isn't already in the game.

**Why:** rounds 12–14 each proposed something that already existed (the pause-menu class picker, the Bots row already setting the duel bot's difficulty, the results screen's PLAY AGAIN), and items had to be skipped mid-round.

**How to apply:** for each proposed idea, spend one grep or one screenshot confirming it's missing before writing it in the report. Grep for the behavior in code (e.g. `W.mag <=`, the HUD element), not just the feature's name — round 19 searched "low ammo" and missed the existing low/crit ammo colors.
