# Vanguard multiplayer

Play online with up to 6 friends, for free, while the game stays a static site on GitHub Pages. Friendly fire is off.

## How to play

1. On the deploy screen, pick an online mode (Team Deathmatch, Domination, Hardpoint, Kill Confirmed, Search & Destroy or Free-for-all) and a map. Other modes are offline only, and the Online panel says so.
2. Under **Play with friends**, type your name and click **Host a match**. You get a 5-letter room code; **Copy invite link** gives `…/vanguard.html?join=CODE`.
3. Friends open the link, or type the code and click **Join**. If their map or mode differs, their page reloads into the host's and rejoins by itself.
4. The host picks **Friends vs friends** or **Friends vs bots**, and **Fill with bots** or **No bots**, then clicks **Deploy**. That starts the match for everyone.

## How it works

- **One player's browser hosts.** Friends connect to it directly, browser to browser, over WebRTC. The free public PeerJS broker only introduces the browsers, and no game server exists. Cost: €0.
- **Each player simulates their own soldier**, exactly as in single-player, so moving and shooting feel instant. Each player sends their state 30×/s (65 bytes: positions in whole cm, angles in milliradians; shot end points in whole cm too).
- **The host is the referee** for health, damage, kills, respawns, bots, score, clock and flags. It sends a snapshot 20×/s with every character (whole numbers: cm, milliradians, flag progress in %, the Hardpoint clock in centiseconds; about 7.4 KB/s upload for one friend in a 12-character bot match, measured round 318), plus events: hurt, kill, spawn, shot and grenade. Friends waiting in the lobby get no snapshots. The network version is 9; a friend on an older page is told to reload.
- **Hits are claims that the host checks.** A friend's hit is a claim ("I hit player 4 in the head for 38"). The host rejects claims where the shooter or target is dead, the target is the shooter, the target is a teammate, or the range is over 160 m. It also clamps the damage. This suits friends, not strangers.
- **Others' grenades are visual only** on each screen; the damage comes from the thrower's side through the host.
- **Disconnects:** both sides send a heartbeat every 2 s. After 10 s of silence the connection counts as gone.

## Modes

| | Teams | Bots |
|---|---|---|
| Friends vs friends | Players alternate between the two teams | Fill each side to 6, or none |
| Friends vs bots | All players on one team | 6 bots on the other side |
| Free-for-all | Everyone against everyone | Fill to 12, or none |

Six modes work online: Team Deathmatch, Domination, Hardpoint, Kill Confirmed, Search & Destroy and Free-for-all (`ONLINE_MODES` in net/sync.js). The rest, including the Firing Range, are offline only. The host runs the objectives: Domination flags, the Hardpoint zone, Kill Confirmed's dog tags, and Search & Destroy's rounds and bomb (friends hold E to plant or defuse as usual). The Firing Range is single-player only.

XP, levels and unlocks stay on each player's own machine.

## Not in this version

- **Killstreaks** all work online. The host does the damage for strikes, sentries and the guided missile; a chopper gunner's shots are hit claims like any other shot. The host only runs a friend's streak if the friend's best kill streak this match reached its cost (one less, for Hardline) or the friend opened one of their care packages (one UAV, Mortar or Airstrike each). It does not count how many times a streak was used.
- **A friend who leaves mid-match** turns into a bot. **Joining mid-match** works: a friend who opens the link while a match runs takes over a bot (their own soldier, score kept, if they dropped out). In a room with no bots they wait in the lobby ("A match is on: you join the next one"), the host's kill feed says they are waiting, and they come in on the next Deploy or Play again. Anyone in the match can copy the invite link from the pause menu.
- **Everyone plays in the host's weather.** A friend's game reloads into it, like it does for the map; their own setting comes back when they leave.
- **A hidden tab keeps the match running**, for the host and for friends (a worker timer drives the game while the browser gives the tab no frames). A hidden tab's title shows who joined ("● 2 in room · Vanguard") and new chat, in the lobby or in a match ("● Ana: ready?").
- **Connection trouble** shows on a friend's screen after 1.5 s without updates from the host, and "no signal" on the host's scoreboard for a friend. After 3 s of silence the host's kill feed also says "Ana has connection trouble" (once per stall). The heartbeat drops a player after 10 s.
- **Typed chat**: Enter in an online match. The scoreboard (hold Tab) lists the last 5 lines from you and your friends this match. "Need help" drops a green help ping where the caller stands, on every teammate's screen.
- **Finding your friend**: online, a friend's teammate chevron is green, named at any distance (with the distance from 25 m), carries a small health bar, and waits at the screen edge when they are off-screen or behind you. The minimap shows a friend as a larger green dot, and the kill feed puts a green dot before a friend's name. Respawns favour a spot near your friend when no enemy is within 15 m.
- **Lobby and results**: everyone in the room can copy the invite link. The Join box keeps the last code after an error or when the room ends. When the last friend presses Ready, the host hears a chime (and a hidden host tab's title says so). On the results screen a friend's READY FOR ANOTHER tells the host ("PLAY AGAIN · 1 ready"). The pick screen counts down the 3 s before the match.
- **If the host leaves,** the match ends for everyone, with a message. The scoreboard tags the host HOST.
- **Records** mark online matches (History and the menu's Last match line), and Copy result names the friends: "… · online with Bo, Ana · …".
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
