// Peer-to-peer link for two players. Host owns the game; guest sends actions.
// Room codes are 4 easy-to-text characters. ?net=local swaps PeerJS for a same-browser
// BroadcastChannel (for testing two tabs on one device).

const ALPHA = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // no 0/O, 1/I/L
const PREFIX = 'tapc-jfg-';
export const makeCode = () => Array.from({ length: 4 }, () => ALPHA[Math.floor(Math.random() * ALPHA.length)]).join('');
export const cleanCode = (c) => (c || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);
const LOCAL = new URLSearchParams(location.search).get('net') === 'local';

// ---- tiny same-browser stand-in for PeerJS (test mode only) ----
class LocalConn {
  constructor(me, other) { this.me = me; this.other = other; this.peer = other; this.h = {}; this.open = true; this.bc = new BroadcastChannel('tapc-local'); this.bc.onmessage = (e) => { const m = e.data; if (m.to === this.me && m.from === this.other) { if (m.close) { this.open = false; this.emit('close'); } else this.emit('data', m.data); } }; }
  on(ev, fn) { this.h[ev] = fn; }
  emit(ev, x) { this.h[ev] && this.h[ev](x); }
  send(data) { this.bc.postMessage({ to: this.other, from: this.me, data }); }
  close() { this.bc.postMessage({ to: this.other, from: this.me, close: true }); this.open = false; }
}
class LocalPeer {
  constructor(id) {
    this.id = id || 'g' + Math.random().toString(36).slice(2, 8); this.h = {};
    this.bc = new BroadcastChannel('tapc-local');
    this.bc.onmessage = (e) => { const m = e.data; if (m.hello === this.id) { const c = new LocalConn(this.id, m.from); this.h.connection && this.h.connection(c); setTimeout(() => { this.bc.postMessage({ ack: m.from, from: this.id }); c.emit('open'); }, 30); } };
    setTimeout(() => this.h.open && this.h.open(this.id), 30);
  }
  on(ev, fn) { this.h[ev] = fn; }
  connect(id) {
    const c = new LocalConn(this.id, id);
    const l = (e) => { if (e.data.ack === this.id && e.data.from === id) { this.bc.removeEventListener('message', l); c.emit('open'); } };
    this.bc.addEventListener('message', l);
    this.bc.postMessage({ hello: id, from: this.id });
    return c;
  }
  reconnect() {} destroy() { this.bc.close(); }
  get disconnected() { return false; }
}

const mkPeer = (id) => LOCAL ? new LocalPeer(id) : new window.Peer(id, { debug: 0 });

export class Net {
  constructor() { this.peer = null; this.conn = null; this.code = null; this.role = null; this.onmsg = () => {}; this.onstatus = () => {}; this.closed = false; this.conns = new Map(); this.guestId = null; this.players = new Set(); }

  host() {
    this.role = 'host'; this.closed = false;
    return new Promise((res, rej) => {
      const tryCode = (n) => {
        const code = makeCode();
        const p = mkPeer(PREFIX + code);
        p.on('open', () => { this.peer = p; this.code = code; res(code); });
        p.on('error', (e) => {
          if (e && e.type === 'unavailable-id' && n < 6) { p.destroy(); tryCode(n + 1); }
          else if (!this.peer) rej(e); else this.onstatus('error', e);
        });
        p.on('connection', (c) => this.attachHost(c));
        p.on('disconnected', () => { if (!this.closed) setTimeout(() => { try { p.reconnect(); } catch (_) {} }, 1000); });
      };
      tryCode(0);
    });
  }

  join(code) {
    this.role = 'guest'; this.code = code; this.closed = false;
    return new Promise((res, rej) => {
      const p = mkPeer();
      this.peer = p;
      let done = false;
      const timer = setTimeout(() => { if (!done) { done = true; rej(new Error('No game found with that code')); } }, 12000);
      p.on('open', () => this.dial(() => { if (!done) { done = true; clearTimeout(timer); res(); } }));
      p.on('error', (e) => {
        if (!done && e && (e.type === 'peer-unavailable')) { done = true; clearTimeout(timer); rej(new Error('No game found with that code')); }
        else if (done) this.onstatus('error', e);
      });
      p.on('disconnected', () => { if (!this.closed) setTimeout(() => { try { p.reconnect(); } catch (_) {} }, 1000); });
    });
  }

  dial(onOpen) {
    const c = this.peer.connect(PREFIX + this.code, { reliable: true });
    c.on('open', () => { this.attach(c); onOpen && onOpen(); });
  }

  // Host side: every connection (the guest and any watchers) is kept by its peer id.
  // Messages arrive as onmsg(message, peerId); the game decides who is the guest with setGuest().
  attachHost(c) {
    const id = c.peer;
    const old = this.conns.get(id);
    if (old && old !== c) { try { old.close(); } catch (_) {} }
    this.conns.set(id, c);
    if (id === this.guestId) this.conn = c;
    c.on('data', (m) => { if (this.conns.get(id) === c) this.onmsg(m, id); });
    const drop = () => {
      if (this.conns.get(id) !== c) return;
      this.conns.delete(id);
      if (id === this.guestId) this.conn = null;
      if (this.players.has(id)) { if (!this.closed) this.onstatus('lost', id); }
      else if (!this.closed) this.onstatus('watcher-left', id);
    };
    c.on('close', drop); c.on('error', drop);
  }
  // Players at the table (2-player games have one guest; tavern games can have several)
  setGuest(id) { if (!this.guestId) { this.guestId = id; this.conn = this.conns.get(id) || null; } this.players.add(id); if (id === this.guestId) this.conn = this.conns.get(id) || null; }
  isConnected(id) { const c = this.conns.get(id); return !!c && c.open !== false; }
  sendTo(id, m) { const c = this.conns.get(id); if (c && c.open !== false) { try { c.send(m); } catch (_) {} } }
  watcherIds() { return [...this.conns.keys()].filter(id => !this.players.has(id)); }
  sendPlayers(m) { for (const id of this.players) this.sendTo(id, m); }
  sendWatchers(m) { for (const id of this.watcherIds()) this.sendTo(id, m); }

  attach(c) {
    if (this.conn && this.conn !== c) { try { this.conn.close(); } catch (_) {} }
    this.conn = c;
    c.on('data', (m) => { if (this.conn === c) this.onmsg(m); });
    c.on('close', () => { if (this.conn === c) this.lost(); });
    c.on('error', () => { if (this.conn === c) this.lost(); });
    if (c.open) this.onstatus('connected');
    else c.on('open', () => this.onstatus('connected'));
  }

  lost() {
    if (this.closed) return;
    this.conn = null;
    this.onstatus('lost');
    if (this.role === 'guest') this.retry();
  }

  retry() {
    if (this.closed || this.conn) return;
    clearTimeout(this.rt);
    this.rt = setTimeout(() => {
      if (this.closed || this.conn) return;
      try { if (this.peer.disconnected) this.peer.reconnect(); this.dial(); } catch (_) {}
      this.retry();
    }, 2500);
  }

  send(m) { if (this.conn && this.conn.open !== false) { try { this.conn.send(m); } catch (_) {} } }

  close() {
    this.closed = true; clearTimeout(this.rt);
    try { if (this.role === 'host') { this.sendPlayers({ type: 'bye' }); this.sendWatchers({ type: 'bye' }); } else this.send({ type: 'bye' }); } catch (_) {}
    setTimeout(() => {
      try { this.conn && this.conn.close(); } catch (_) {}
      for (const c of this.conns.values()) { try { c.close(); } catch (_) {} }
      try { this.peer && this.peer.destroy(); } catch (_) {}
      this.conn = null; this.peer = null; this.conns.clear();
    }, 150);
  }
}
