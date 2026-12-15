---
name: project-vanguard-sd-plaza-plants
description: "Vanguard S&D on Plaza - what did and didn't get bots planting (fuse, plant rules, hidden staging), tested 2026-12-09"
metadata:
  node_type: memory
  type: project
  originSessionId: 18f4e202-fc96-4e17-8a09-3674efb093e8
  modified: 2026-12-09T11:53:37.638Z
---

**Fuse length:** in fair 5v5 S&D tests (2026-12-09) the bomb never detonated in 69 rounds, at either 40 s or 30 s. Planted rounds ended by elimination or an instant defuse with 24-35 s of fuse left, so fuse length is irrelevant.

**Tried and reverted (no effect on Plaza plants):**
- shortening the fuse
- ending staging once anyone dies
- letting bots plant while their target is over 25 m away
- bomb guarding (reverted earlier)

**What worked (commit bf0644a):** attackers now gather at the nearest open ground out of their target site's line of sight. Plaza's sites sit at street mouths, so the old spot 25 m up the street was in view.
- Plaza plants went from 2/32 to 8/27 rounds.
- Attack win rate rose from 47% to 74% (3 matches, possibly noise).

**Why:** avoid re-running these dead ends.

Follow-up (commit 735aaf8): the attack edge was real, 35 of 45 rounds across 5 matches. Widening the defender rotation trigger from 20 m to 30 m of a site brought Plaza attack to 16/31 with plants at ~20%.

Harbor at 30 m: attack won 9/31 (was ~12/32 at 20 m). It has the same size and site gap as Plaza, so the difference is layout. The user chose to leave it (2026-12-09), with no per-map rotation value.

**How to apply:** don't undo the hidden staging. Tune the balance with the rotation radius instead: any sighting anywhere gave attack 9/33, 20 m gave 35/45, 30 m gives about even.

Related: [[reference-vanguard-fair-bot-playtest]]
