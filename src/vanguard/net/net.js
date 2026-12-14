// Online play, the wire: one player's browser hosts (the referee), friends connect to it directly over WebRTC (PeerJS).
// The free public PeerJS server only introduces the browsers; gameplay never goes through it. See docs/MULTIPLAYER.md.
// This module knows nothing about the game: net/sync.js plugs the game into it.
const loadPeer = () => import('peerjs').then(m => m.Peer); // loaded on first use: single-player never downloads it

export const PROTOCOL = 9, MAX_PLAYERS = 6;
const PREFIX = 'vanguard-game-v1-', LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no 0/O/1/I: codes are read aloud and typed
export const NET = {
  on: false, host: false, client: false, code: '', myPid: '', peer: null, conns: new Map(), hostConn: null, ping: null, heardAt: 0, pings: new Map(), /* ping: a friend's ms to the host; pings: the host's ms to each friend */
  onMessage: null, onPeerLeft: null, onHostLost: null, onStatus: null, // set by net/sync.js
};
const status = (s, err = false) => NET.onStatus?.(s, err);
// heartbeat: a closed tab can take WebRTC half a minute to notice, so both sides say "still here" every 2 s and give up after 10 s of silence
const heard = new Map(); let beat = 0;
const got = (d, from) => { heard.set(from, performance.now()); if (d?.t !== 'hb') { if (NET.client) NET.heardAt = performance.now(); return NET.onMessage?.(d, from); } // heardAt: the host's last game update (the HUD's Connection trouble notice)
  if (typeof d.s === 'number') (NET.host ? NET.conns.get(from) : NET.hostConn)?.send({ t: 'hb', e: d.s }); // ping: each side stamps its beat, the other echoes the stamp
  if (typeof d.e === 'number') { const ms = Math.round(performance.now() - d.e); if (NET.host) NET.pings.set(from, ms); else NET.ping = ms; } };
function heartbeat() {
  clearInterval(beat); beat = setInterval(() => {
    if (!NET.on) return clearInterval(beat);
    const now = performance.now();
    if (NET.client) { send({ t: 'hb', s: now }); if (now - (heard.get('host') ?? now) > 10000) { const lost = NET.onHostLost; reset(); lost?.(); } }
    else for (const [pid, c] of NET.conns) { if (c.open) c.send({ t: 'hb', s: now }); if (now - (heard.get(pid) ?? now) > 10000) { NET.conns.delete(pid); try { c.close(); } catch { /* gone */ } NET.onPeerLeft?.(pid); } }
  }, 2000);
}
const newCode = () => Array.from({ length: 5 }, () => LETTERS[Math.floor(Math.random() * LETTERS.length)]).join('');
export const cleanCode = s => (s || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5);

export async function host() { // open a room: resolves with its code once the broker has registered it
  const Peer = await loadPeer();
  return new Promise((resolve, reject) => {
    reset(); const code = newCode(), peer = new Peer(PREFIX + code); NET.peer = peer; status('Opening a room…');
    peer.on('open', () => { Object.assign(NET, { on: true, host: true, code, myPid: 'host' }); status(''); heartbeat(); resolve(code); });
    peer.on('connection', conn => {
      conn.on('open', () => { NET.conns.set(conn.peer, conn); heard.set(conn.peer, performance.now()); });
      conn.on('data', d => got(d, conn.peer));
      conn.on('close', () => { if (NET.conns.delete(conn.peer)) NET.onPeerLeft?.(conn.peer); });
      conn.on('error', () => { if (NET.conns.delete(conn.peer)) NET.onPeerLeft?.(conn.peer); });
    });
    peer.on('error', e => { if (!NET.on) { reset(); reject(e); } else status(brokerError(e), true); });
  });
}
export async function join(code) { // connect to a room's host: resolves once the direct connection is open
  const Peer = await loadPeer();
  return new Promise((resolve, reject) => {
    reset(); const peer = new Peer(); NET.peer = peer; status('Connecting…');
    let done = false; const fail = e => { if (done) return; done = true; reset(); reject(e); };
    const timer = setTimeout(() => fail(new Error('timeout')), 15000);
    peer.on('open', id => {
      const conn = peer.connect(PREFIX + code, { reliable: true });
      conn.on('open', () => { done = true; clearTimeout(timer); Object.assign(NET, { on: true, client: true, code, myPid: id, hostConn: conn }); heard.set('host', performance.now()); status(''); heartbeat(); resolve(); });
      conn.on('data', d => got(d, 'host'));
      conn.on('close', () => { if (NET.client) { const lost = NET.onHostLost; reset(); lost?.(); } });
      conn.on('error', e => fail(e));
    });
    peer.on('error', e => { clearTimeout(timer); fail(e); });
  });
}
export function send(msg, pid) { // host: to one friend; client: to the host
  if (NET.client) { if (NET.hostConn?.open) NET.hostConn.send(msg); return; }
  const c = NET.conns.get(pid); if (c?.open) c.send(msg);
}
export function broadcast(msg, except) { if (NET.host) for (const [pid, c] of NET.conns) if (pid !== except && c.open) c.send(msg); }
export function reset() { // leave: close every connection and the broker registration
  clearInterval(beat); heard.clear(); const peer = NET.peer;
  Object.assign(NET, { on: false, host: false, client: false, code: '', myPid: '', peer: null, hostConn: null, ping: null }); NET.conns.clear(); NET.pings.clear(); // flags off first: destroying fires the close handlers, which must see we left on purpose
  try { peer?.destroy(); } catch { /* already gone */ }
}
export function brokerError(e) { // the PeerJS error types worth explaining to a player
  const t = e?.type || e?.message;
  return t === 'peer-unavailable' ? 'No room with that code. Check it with your friend.'
    : t === 'timeout' ? 'Could not reach that room. Your network may block direct connections: try having the other person host, or another network (a phone hotspot often works).'
    : t === 'network' || t === 'server-error' || t === 'socket-error' ? 'The connection service is unreachable. Check your internet and try again.'
    : t === 'browser-incompatible' ? 'This browser cannot make direct connections. Try Chrome, Edge or Firefox.'
    : 'Connection failed. Try again.';
}
