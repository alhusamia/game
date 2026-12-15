---
name: reference-vanguard-dev-module-import
description: "On the Vite dev server, import a Vanguard module from the console only via its ?t= URL, or you get a second copy that breaks the tab"
metadata:
  node_type: memory
  type: reference
  originSessionId: 18f4e202-fc96-4e17-8a09-3674efb093e8
  modified: 2026-12-14T22:53:11.740Z
---

On the dev server (5174), files edited since the server started are served as `…/sync.js?t=123`. A console `import('/src/vanguard/net/sync.js')` without that query loads a second copy of the module (and its edited dependencies). Calls on it act on a separate NET/LOBBY, and in one test this froze a friend's snapshots (clock stuck at 598), which looked like a game bug.

Use the real URL instead:
`await import(performance.getEntriesByType('resource').map(e => e.name).find(n => /net\/sync\.js/.test(n)))`

Also: a hook that wraps `NET.onMessage` must keep the original function in a `window.` variable. A `const` declared in one javascript_tool call is gone in the next, so the wrapper throws on every message.

Related: [[reference-vanguard-frame-stepping]]
