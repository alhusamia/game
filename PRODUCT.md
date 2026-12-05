# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users
- Primary: public visitors who open the GitHub Pages link (https://alhusamia.github.io/game/) on a desktop browser and decide within seconds whether to play.
- Also: the owner and their friends, who come back to play matches and (planned) play together online.

## Product Purpose
Vanguard is a free, offline-first tactical first-person shooter that runs entirely in the browser: no install, no account. Success is a visitor going from the link to a live match in one click, and coming back.

## Positioning
A grounded, realistic tactical FPS built for the browser: real-scale gun models with working magazines and bolts, realistic rigged soldiers and first-person arms, recorded weapon sounds, bots that navigate real maps, and loadouts with unlocks, all served as a static site.

## Operating Context
- Desktop, keyboard and mouse, pointer lock; a match starts from the deploy screen.
- Modes: Team Deathmatch, Domination, Kill Confirmed, Free-for-all, Firing Range. Maps: Foundry, Harbor, Plaza, Depot, Slums, City. Bot difficulty: Recruit, Regular, Veteran.
- Three custom classes (loadouts) with primary/secondary weapons, attachments, perks and killstreaks; progression by level (unlocks), stored in localStorage.
- Static hosting on GitHub Pages; built with Vite + three.js.

## Capabilities and Constraints
- Must stay free: no paid services or assets. Third-party assets are CC0 or CC BY with credits shown on the deploy screen.
- Deploy must stay one click away: no extra screens before a match.
- Planned: online multiplayer with friends (one player's browser hosts; friends vs friends, co-op against bots, free-for-all). Not built yet.

## Brand Commitments
- The name VANGUARD and its wordmark stay.
- Premium means serious and grounded: no flashy, neon, or glowing sci-fi look.
- The menu shows the game's real 3D content (the operator soldier and the real gun models), not stand-ins.

## Evidence on Hand
- Real in-game 3D assets: operator soldier (public/assets/models/operator), 9 real gun models (public/assets/models/guns), maps (public/assets/models/maps), textures and HDR sky.
- Real stats on the deploy screen come from the player's own saved profile (level, matches, wins, K/D). There are no reviews, player counts, or press to show; do not invent them.

## Product Principles
1. One click from the link to a live match.
2. Realism over spectacle: show the real models, real sounds, real numbers.
3. Free and open: nothing behind a paywall or account; credit every asset.
4. Respect the player's time: settings and loadouts are reachable, never in the way.
