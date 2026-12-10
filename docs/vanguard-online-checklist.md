# Vanguard: first online test checklist

These are the online features that were only tested alone, against bots. Two players are enough. You can also run both on one computer: host in one browser window, and open the invite link in a second window. Use a different browser, or a private window, so the two players don't share saved settings.

Setup: deploy screen → pick the mode → **Host a match** → **Copy invite link** → open it in the other window → **Deploy everyone**. See [MULTIPLAYER.md](MULTIPLAYER.md) for the details.

Tick each box when what's written after the arrow happens. If it doesn't, note which player saw what.

## Team Deathmatch, same team (Friends vs bots)

- [ ] **Ping a spot:** press **Z** while looking at the ground → the teammate sees a yellow ring on their minimap and "◆ N m" on screen, gone after 5 s.
- [ ] **Ping an enemy:** press **Z** with a visible enemy bot under the crosshair → the teammate sees it in **red**, "◆ Enemy · N m".
- [ ] **A friend's ping, bots respond (host's bots):** the friend (not the host) pings a spot 20 to 50 m from a teammate bot → that bot walks there.
- [ ] **Quick chat:** press **V**, then **2** → both players see "Name  Enemy here" in the kill feed. Pressing 2 didn't switch to the pistol.
- [ ] **Chat spam:** send two lines within 2 s → only the first shows for the other player.
- [ ] **Chat and ping while dead:** get killed, then use V + a number, and Z → the other player still sees both.
- [ ] **Mute:** press **Esc** → the pause menu lists the other player under "Mute chat and pings" → click their name ("· muted") → their chat and pings no longer show for you. They still see their own. Click again to unmute.

## Team Deathmatch, opposite teams (Friends vs friends)

- [ ] **Team only:** ping and chat → the player on the other team sees **neither**.
- [ ] **Damage report:** shoot the other player, then die → your death screen lists them under "Damage given" with the damage. (Known gap: as the joining player, your given damage may be missing, because the host counts hits.)

## Search & Destroy

- [ ] **Class in the countdown:** in the 3 s before a round, press **1 / 2 / 3** (or pick in the pause menu) → your gun changes at once, and the **other** player sees the new gun in your hands.
- [ ] **Spectate:** die mid-round → you watch a living teammate. **Left click / right click** switches between them, and the camera moves smoothly.
- [ ] **Round card:** at round end both players see the MVP line ("2 kills · 232 damage") and their own "Damage given / taken" for that round.

## Anything else

- [ ] **Mouse side buttons and wheel**, if you've rebound them, work in a match.
- [ ] **Leaving:** the friend leaves mid-match → they become a bot, and the match goes on for the host.

Send back the boxes that failed, with which player saw what (host or joiner), and the mode.
