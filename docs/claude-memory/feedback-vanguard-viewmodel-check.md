---
name: feedback-vanguard-viewmodel-check
description: Vanguard first-person gun/hand changes must be checked in full-size in-game frames against a CS/COD-style hip carry
metadata:
  node_type: memory
  type: feedback
  originSessionId: 187c5657-4115-4dbe-afec-ed1478e4280d
  modified: 2026-12-04T21:33:13.357Z
---

When changing Vanguard's first-person view (gun pose, hands, sights), judge it from full-size 1280x720 in-game frames, one per weapon, not small contact-sheet tiles; the user rejected a round of "fixes" that only looked fine in tiny tiles (hands off-screen, reversed grip, broken scope).

**Why:** On 2026-12-05 the user said "you didn't fix anything, you made it worse" after a change verified only on thumbnails.

**How to apply:** Target a CS/COD hip look (gun low-right, right hand visible on the pistol grip, left arm from bottom-left to the handguard). Check that the scope overlay (a DOM element, not in canvas captures) still toggles. Related: [[feedback-vanguard-assets-workflow]].
