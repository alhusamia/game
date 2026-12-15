---
name: reference-vanguard-fair-bot-playtest
description: "Vanguard bot-only playtests must bench the idle test player AND one enemy bot every frame, or team results are skewed"
metadata:
  node_type: memory
  type: reference
  originSessionId: 18f4e202-fc96-4e17-8a09-3674efb093e8
  modified: 2026-12-09T07:20:56.716Z
---

In Vanguard team modes the roster is you + 5 bots vs 6 bots. A frame-stepped bot playtest that just sets `player.protectT=1e9` leaves an idle player at team 1's spawn: team 2 won 4/4 Harbor Domination runs that way. Benching the player AND one team-2 bot every frame (`alive=false; respawnT=1e9; pos.set(0,-100,0); mesh.visible=false`) gave 2-1, i.e. no side bias.

Bench the team-2 bot holding 'ar' (`bots.find(b=>b.team!==player.team&&b.wid==='ar')`), not just any: since bots share one rolled gun set and team 2 gets an extra rifle for your slot, benching another bot left team 2 with a rifle where team 1 had a random gun. In S&D that alone made team 2 win 4 of 4 matches; with the rifle benched the guns match exactly.

Before/after comparisons are still valid with the idle player (same skew both sides), but "which team wins" and comeback/balance numbers need the fair setup.

Related: [[reference-vanguard-frame-stepping]]
