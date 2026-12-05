# Vanguard multiplayer plan

Goal: play Vanguard online with friends — friends vs friends, friends together vs bots, and free-for-all — for free, keeping the game a static site on GitHub Pages.

## How it works (one player hosts)

- One player clicks **Host game** and gets a short room code and a link (`…/vanguard.html?join=K7Q2PX`). Friends open the link, type a name, and join the lobby.
- The **host's browser runs the match**, exactly as the game runs today: the fixed 60 Hz simulation, the bots, damage, scores, flags, killstreaks. It is the single source of truth.
- Players connect to the host **directly, browser to browser** (WebRTC data channels). No game server exists anywhere.
- To find each other, browsers use a free **connection broker** (the public PeerJS server, no account) and free public STUN servers. After the handshake, the broker is no longer involved.
- Cost: **€0**. GitHub Pages hosts the game; PeerJS (MIT licence, ~100 KB) runs in the page; the broker and STUN are free public services.

## What each side does

| | Host | Each friend (client) |
|---|---|---|
| Simulation | Full: all players, bots, grenades, flags, killstreaks | None for others; predicts **only its own movement** so it feels instant |
| Input | Its own keyboard/mouse, plus friends' inputs received over the network | Sends its inputs ~60×/s (movement keys, look angles, fire, aim, reload, knife, grenade, weapon swap) |
| Sends | Snapshots ~20×/s: every character's position, look, health, weapon, alive/dead, animation state; and events: shots, hits, kills, grenades, flag captures, scores, match end | Hit claims: "I hit player 4 in the head at this time" |
| Hits | Checks each claim (fire rate, range, line of sight, target alive) and applies damage | Draws shots, tracers, impacts and sounds the moment it fires |
| Others on screen | — | Shown ~100 ms in the past, smoothly interpolated between snapshots |

Hit detection uses **client claims checked by the host**: shooting feels exactly like single-player (no "I hit him but it didn't count"), and the host's checks stop obvious cheating. This fits playing with friends; a public, competitive game would need full server-side hit detection instead.

Bandwidth is small: 12 characters × ~24 bytes × 20 snapshots/s ≈ 6 KB/s per friend; a host with 5 friends uploads ~30 KB/s.

## Modes

- **Friends vs friends:** Team Deathmatch, Domination, Kill Confirmed with players split across teams; bots fill the empty slots up to 6 v 6 (host can turn bot fill off).
- **Friends together vs bots:** everyone on one team, bots on the other, at the chosen difficulty.
- **Free-for-all:** everyone against everyone, bots optional.
- Firing Range stays single-player.

Progression (XP, levels, unlocks) stays on each player's own machine: at match end the host sends the final scoreboard, and each player's game awards its own XP, as it does today.

## Build phases

Each phase ends playable and tested; nothing reaches the live site until its phase works.

1. **Groundwork (no visible change).** Turn the player's keyboard/mouse reading into an "input frame" that a bot brain, the local player or a remote friend can produce. Add a version check so host and friends run the same build.
2. **Lobby.** Host / Join buttons on the deploy screen, room code and invite link, a lobby list with names, ping and team, the host's mode/map/difficulty choice, and a clear message when a connection fails.
3. **Moving together.** Friends appear on the host and on each other's screens as real soldiers, walking, running, crouching, with smooth interpolation and own-movement prediction. No shooting yet.
4. **Combat.** Firing, tracers and sounds on every screen, hit claims and host checks, damage, deaths, respawns, kill feed, scoreboard, grenades and the knife.
5. **Modes and objectives.** Teams, bot fill, co-op vs bots, FFA, Domination flags and Kill Confirmed tags shared from the host, killstreaks run by the host, match end and results on every screen.
6. **Polish.** Ping display, rejoin after a drop, a friend leaving mid-match (their slot becomes a bot), the host leaving (match ends for everyone, with a message), and tuning on real internet connections between different homes.

## Code shape

New `src/vanguard/net/` folder:

- `transport.js` — PeerJS wrapper: host, join, send (fast unreliable channel for snapshots and inputs, reliable channel for events), disconnects.
- `protocol.js` — message types and compact binary encoding; the version check.
- `host.js` — receives inputs and hit claims, feeds the simulation, sends snapshots and events.
- `client.js` — sends inputs and claims, applies snapshots, interpolates others, predicts and corrects its own movement.
- `lobby.js` + deploy-screen UI — host/join, room code, player list, teams, start.

Existing code changes mostly at the seams: `playerStep` takes an input frame instead of reading keys directly; `damage` gets a "network hit" entry point; bots and the simulation run only on the host; the render loop draws remote characters the same way it draws bots today.

## Limits and risks

- **Some networks block direct connections.** Strict corporate, university or some mobile networks can stop two browsers from connecting directly (roughly 1 in 10 setups). The free fix is a relay (TURN) server; free relay tiers exist but need an account (e.g. a free metered.ca tier). Plan: launch without a relay, show a clear "couldn't connect" message, and add a free relay only if your friends hit it.
- **The host's connection matters.** Everyone plays through the host's home internet; a weak host connection means lag for all. The lobby shows each player's ping so you can pick the best host.
- **No host migration.** If the host closes the tab, the match ends.
- **Cheating** is only lightly checked, which suits friends, not strangers.
- **Free public broker** may occasionally be slow or down; it can later be swapped for a small self-hosted one without touching the game.

## Decisions for you

1. Maximum human players per match: recommended **up to 6** (more is possible; the host's upload and CPU become the limit).
2. Friendly fire: recommended **off**.
3. Start with phase 1 now, or after the front-end redesign ships?
