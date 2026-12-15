---
name: feedback-vanguard-midline-comments
description: "Vanguard code packs several statements per line; a `//` comment inserted by a string replace mid-line silently comments out the rest of the line"
metadata:
  node_type: memory
  type: feedback
  originSessionId: 18f4e202-fc96-4e17-8a09-3674efb093e8
  modified: 2026-12-08T11:13:00.379Z
---

Vanguard's JS puts many statements on one long line. Three times (2026-12, hold-shots step(), fx.js sparkPool, viewmodel.js flashTex) a python/sed replace inserted a `// comment` right after a statement in the middle of a line, which commented out everything after it (once silently: the module still parsed, the texture just drew blank).

**Why:** `node --check` and `npm test` do not catch it when the remainder is still valid JS; it only shows as wrong behaviour in the browser.

**How to apply:** when adding a comment with a scripted replace, append it at the END of the physical line (find the next `\n`), never inside the replaced snippet. After the edit, `git diff -U0 | grep '^+'` and check each added line ends with the comment.
