# Vanguard multiplayer

Play online with up to 6 friends, for free, while the game stays a static site on GitHub Pages. Friendly fire is off.

## How to play

1. On the deploy screen, pick any mode except the Firing Range, and a map.
2. Under **Play with friends**, type your name and click **Host a match**. You get a 5-letter room code; **Copy invite link** gives `…/vanguard.html?join=CODE`.
3. Friends open the link, or type the code and click **Join**. If their map or mode differs, their page reloads into the host's and rejoins by itself.
4. The host picks **Friends vs friends** or **Friends vs bots**, and **Fill with bots** or **No bots**, then clicks **Deploy**. That starts the match for everyone.

## How it works

- **One player's browser hosts.** Friends connect to it directly, browser to browser, over WebRTC. The free public PeerJS broker only introduces the browsers, and no game server exists. Cost: €0.
- **Each player simulates their own soldier**, exactly as in single-player, so moving and shooting feel instant. Each player sends their state 30×/s.
- **The host is the referee** for health, damage, kills, respawns, bots, score, clock and flags. It sends a snapshot 20×/s with every character, plus events: hurt, kill, spawn, shot and grenade.
- **Hits are claims that the host checks.** A friend's hit is a claim ("I hit player 4 in the head for 38"). The host rejects claims where the shooter or target is dead, the target is the shooter, the target is a teammate, or the range is over 160 m. It also clamps the damage. This suits friends, not strangers.
- **Others' grenades are visual only** on each screen; the damage comes from the thrower's side through the host.
- **Disconnects:** both sides send a heartbeat every 2 s. After 10 s of silence the connection counts as gone.

## Modes

| | Teams | Bots |
|---|---|---|
| Friends vs friends | Players alternate between the two teams | Fill each side to 6, or none |
| Friends vs bots | All players on one team | 6 bots on the other side |
| Free-for-all | Everyone against everyone | Fill to 12, or none |

Every mode except the Firing Range works online. The host runs the objectives: Domination flags, the Hardpoint zone, Kill Confirmed's dog tags, and Search & Destroy's rounds and bomb (friends hold E to plant or defuse as usual). The Firing Range is single-player only.

XP, levels and unlocks stay on each player's own machine.

## Not in this version

- **Killstreaks**: UAV, mortars, airstrike, carpet bomber and the care package work online (the host does the damage). Sentry, guided missile and attack chopper are offline-only for now.
- **A friend who leaves mid-match** turns into a bot.
- **If the host leaves,** the match ends for everyone, with a message.
- **No relay server.** Some strict networks (corporate, university, some mobile) block direct connections; the joiner then sees "Could not reach that room". The fix, if friends hit it, is a free TURN relay tier, which needs an account.
- **The host's connection matters.** Everyone plays through it.
- **The pause menu does not pause online.** The match keeps running.

## Code

- `src/vanguard/net/net.js` is the wire: PeerJS host and join, send, broadcast, and the heartbeat. It knows nothing about the game.
- `src/vanguard/net/sync.js` is the game side:
  - the lobby;
  - the roster, which assigns teams and bot fill;
  - the per-step sync, `netTick`, `netFollow` and `netRemote`;
  - the message handlers;
  - the hooks the game calls: `netHit`, `netShot`, `netNade`, `hostHurt`, `hostKill`, `hostSpawned`.
- `src/vanguard/ui/online.js` is the deploy screen's **Play with friends** panel.
- **Seams in the existing game:**
  - `damage()` sends a claim on clients;
  - the simulation steps only the local player on clients;
  - the clock, modes and targets run on the host only.
