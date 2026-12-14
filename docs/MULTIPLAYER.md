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

- **Killstreaks** all work online. The host does the damage for strikes, sentries and the guided missile; a chopper gunner's shots are hit claims like any other shot.
- **A friend who leaves mid-match** turns into a bot. **Joining mid-match** works: a friend who opens the link while a match runs takes over a bot (their own soldier, score kept, if they dropped out). A room with no bots refuses until the match ends.
- **Everyone plays in the host's weather.** A friend's game reloads into it, like it does for the map; their own setting comes back when they leave.
- **A hidden host tab keeps the match running** (a worker timer drives the game while the browser gives the tab no frames).
- **Connection trouble** shows on a friend's screen after 1.5 s without updates from the host, and "no signal" on the host's scoreboard for a friend; the heartbeat drops a player after 10 s.
- **Typed chat**: Enter in an online match.
- **If the host leaves,** the match ends for everyone, with a message.
- **No relay server.** PeerJS 1.5.5 lists eu-0 / us-0.turn.peerjs.com as TURN relays, but those names no longer resolve (checked 2026-12-14), so there is no fallback. Some strict networks (corporate, university, some mobile) block direct connections; the joiner then sees "Could not reach that room", which suggests swapping who hosts or another network. The real fix is a TURN service, which needs an account.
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
