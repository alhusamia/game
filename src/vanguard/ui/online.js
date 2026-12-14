// The deploy screen's "Play with friends" panel: host a room or join one by code, then the lobby (players, teams, bots).
// The host's Deploy starts the match for everyone (ui/screens.js); friends wait for it.
import { SND } from '../audio/sound.js';
import { FFA, MODE, MODES } from '../config/modes.js';
import { $, esc } from '../core/util.js';
import { S } from '../core/settings.js';
import { DIFF } from '../config/tuning.js';
import { MAX_PLAYERS, cleanCode } from '../net/net.js';
import { LOBBY, NET, ONLINE_MODES, hostRoom, joinRoom, kickPlayer, leaveRoom, lobbySay, netSay, setReady, myName, setName, setOption, watchLobby } from '../net/sync.js';
import { MODE_ID } from '../config/modes.js';
import { MAP } from '../world/maps.js';
import { match } from '../core/state.js';

const fillPings = () => { for (const s of document.querySelectorAll('#online [data-ms]')) { const ms = NET.host ? NET.pings.get(s.dataset.ms) : NET.ping; s.textContent = ms == null ? '' : `${ms} ms`; } }; // host: each friend's ms; a friend: their own ms to the host
setInterval(() => { if (NET.on) fillPings(); }, 2000);
const invite = () => `${location.origin}${location.pathname}?join=${NET.code}`;
$('pInvite').onclick = async () => { SND.click(); try { await navigator.clipboard.writeText(invite()); $('pInvite').textContent = 'Invite link copied'; } catch { $('pInvite').textContent = invite(); } setTimeout(() => $('pInvite').textContent = 'Copy invite link', 3000); }; // pause menu, online: invite a friend mid-match (anyone in the room can)
let lastCode = ''; // the room code you last tried or were in: kept in the Join box after an error or when the room ends
export function renderOnline() {
  const el = $('online'); if (!el) return; const said = $('netSay'), draft = said?.value || '', typing = said && document.activeElement === said; // (the lobby re-renders on every update: keep a half-typed chat line)
  const note = LOBBY.msg ? `<p class="net-msg${LOBBY.err ? ' err' : ''}" role="status">${esc(LOBBY.msg)}</p>` : '';
  if (!NET.on) {
    const ok = ONLINE_MODES.includes(MODE_ID);
    el.innerHTML = `<h2 class="roll-h">Play with friends</h2>
      <div class="net-row"><label class="net-k" for="netName">Your name</label><input id="netName" class="net-in" maxlength="16" value="${esc(myName())}" autocomplete="nickname"></div>
      <div class="net-row"><button class="pen" id="netHost" ${ok ? '' : 'disabled'}>Host a match</button><span class="net-or">or</span>
        <input id="netCode" class="net-in code" maxlength="5" placeholder="CODE" aria-label="Room code" autocapitalize="characters" spellcheck="false" value="${esc(lastCode)}"><button class="pen" id="netJoin">Join</button></div>
      ${ok ? '' : `<p class="net-msg">${esc(MODE.name)} is offline only: to host, pick ${ONLINE_MODES.map(id => MODES[id].name).join(', ')}.</p>`}${note}`;
    $('netName').onchange = () => setName($('netName').value);
    $('netHost').onclick = () => { SND.click(); setName($('netName').value); hostRoom(); };
    const go = () => { const c = lastCode = cleanCode($('netCode').value); if (c.length < 5) { LOBBY.msg = 'Room codes have 5 letters.'; LOBBY.err = true; return renderOnline(); } SND.click(); setName($('netName').value); LOBBY.msg = 'Connecting…'; LOBBY.err = false; renderOnline(); joinRoom(c); };
    $('netJoin').onclick = go; $('netCode').onkeydown = e => { if (e.key === 'Enter') go(); };
  } else { if (NET.client && NET.code) lastCode = NET.code;
    const me = LOBBY.players.find(p => p.pid === NET.myPid), friends = LOBBY.players.filter(p => p.pid !== 'host'), nReady = friends.filter(p => p.ready).length;
    const coop = LOBBY.teams === 'coop' && !FFA, list = LOBBY.players.map((p, i) => `<li><span class="net-n">${i + 1}</span>${esc(p.name)}${coop || FFA ? '' : ` <button class="net-team t${p.t ?? i % 2}" data-team="${i}"${NET.host && !LOBBY.started ? ` title="Move to the other team"` : ' disabled'}>${p.t ?? i % 2 ? 'Orange' : 'Blue'}</button>`}${Number.isInteger(p.lvl) ? ` <span class="net-lv">Lv ${p.lvl}</span>` : ''}${(NET.host && p.pid !== 'host') || (NET.client && p.pid === NET.myPid) ? ` <span class="net-lv" data-ms="${esc(p.pid)}"></span>` : ''}${p.pid === 'host' ? ' <em>host</em>' : ''}${p.pid === NET.myPid && NET.client ? ' <em>you</em>' : ''}${p.ready ? ' <em class="net-ok">ready</em>' : ''}${NET.host && !LOBBY.started && p.pid !== 'host' ? ` <button class="net-kick" data-kick="${esc(p.pid)}" aria-label="Remove ${esc(p.name)}">remove</button>` : ''}</li>`).join('');
    el.innerHTML = `<h2 class="roll-h">Play with friends</h2>
      <div class="net-room"><span class="net-k">Room</span><b class="net-code">${esc(NET.code)}</b>${NET.host ? `<button class="pen" id="netCopy">Copy invite link</button>` : ''}<button class="pen" id="netLeave">Leave</button></div>
      <p class="net-cap">${esc(MODE.name)} · ${esc(MAP.name)}${LOBBY.bots ? ` · ${DIFF[S.diff]?.name || 'Medium'} bots` : ''}</p><ol class="net-list">${list}</ol>
      <div class="net-chat" aria-live="polite">${LOBBY.chat.map(c => `<p><b>${esc(String(c.n))}</b> ${esc(String(c.s))}</p>`).join('')}</div><input id="netSay" class="net-in" maxlength="80" placeholder="Say something · Enter" aria-label="Lobby chat" autocomplete="off"><p class="net-cap">${LOBBY.players.length} of ${MAX_PLAYERS} players${friends.length ? ` · ${nReady} of ${friends.length} ready` : ''}${NET.host ? ` · friends join with the code or the link${LOBBY.bots ? ', even mid-match' : ''}` : ''}</p>
      ${NET.host && !FFA ? `<div class="words" role="group" aria-label="Teams"><button aria-pressed="${!coop}" data-k="teams" data-v="versus">Friends vs friends</button><button aria-pressed="${coop}" data-k="teams" data-v="coop">Friends vs bots</button></div>` : ''}
      ${NET.host && !coop ? `<div class="words" role="group" aria-label="Bots"><button aria-pressed="${LOBBY.bots}" data-k="bots" data-v="1">Fill with bots</button><button aria-pressed="${!LOBBY.bots}" data-k="bots" data-v="">No bots</button></div>` : ''}
      ${NET.client ? `<div class="net-row"><button class="pen${me?.ready ? '' : ' go'}" id="netReady" aria-pressed="${!!me?.ready}">${me?.ready ? 'Not ready' : 'Ready'}</button></div><p class="net-msg">${coop ? 'Friends vs bots' : FFA ? 'Free-for-all' : 'Friends vs friends'} · waiting for the host to deploy</p>` : `<div class="net-row"><button class="pen go" id="netGo">Deploy everyone</button><span class="net-msg">${esc(MODE.name)} · starts the match for the whole room</span></div>`}${note}`;
    $('netLeave').onclick = () => { SND.click(); leaveRoom(); };
    if ($('netGo')) $('netGo').onclick = () => $('deployBtn').onclick(); // (the same Deploy as the Play panel's)
    if ($('netCopy')) $('netCopy').onclick = async () => { try { await navigator.clipboard.writeText(invite()); LOBBY.msg = 'Invite link copied.'; LOBBY.err = false; } catch { LOBBY.msg = invite(); LOBBY.err = false; } renderOnline(); };
    $('netSay').value = draft; if (typing) $('netSay').focus(); $('netSay').onkeydown = e => { e.stopPropagation(); if (e.key === 'Enter' && $('netSay').value.trim()) { lobbySay($('netSay').value); $('netSay').value = ''; } };
    if ($('netReady')) $('netReady').onclick = () => { SND.click(); setReady(!me?.ready); };
    fillPings();
    for (const b of el.querySelectorAll('[data-kick]')) b.onclick = () => { SND.click(); kickPlayer(b.dataset.kick); };
    for (const b of el.querySelectorAll('[data-team]')) b.onclick = () => { const i = +b.dataset.team, p = LOBBY.players[i]; p.t = 1 - (p.t ?? i % 2); SND.click(); setOption('players', LOBBY.players); }; // host: move a player to the other team (Friends vs friends; join order splits them otherwise)
    for (const b of el.querySelectorAll('[data-k]')) b.onclick = () => { SND.click(); setOption(b.dataset.k, b.dataset.k === 'bots' ? !!b.dataset.v : b.dataset.v); };
  }
  const btn = $('deployBtn'); // friends wait for the host; the host's Deploy starts everyone
  if (!btn.disabled || btn.dataset.wait) { const wait = NET.client; btn.disabled = wait; btn.dataset.wait = wait ? '1' : ''; btn.textContent = wait ? 'WAITING' : 'DEPLOY'; }
}
watchLobby(renderOnline);
// typed chat in an online match: Enter opens the line, Enter sends it, Esc or an empty line closes it (the lobby has its own chat)
addEventListener('keydown', e => { if ((e.code !== 'Enter' && e.code !== 'NumpadEnter') || !NET.on || !LOBBY.started || !['live', 'countdown'].includes(match.state) || match.paused) return; e.preventDefault(); const b = $('mChat'); b.hidden = false; b.value = ''; b.focus(); });
$('mChat').onkeydown = e => { e.stopPropagation(); const b = e.target; if (e.key === 'Enter') netSay(b.value); if (e.key === 'Enter' || e.key === 'Escape') { b.hidden = true; b.blur(); } };
$('mChat').onblur = e => { e.target.hidden = true; };
