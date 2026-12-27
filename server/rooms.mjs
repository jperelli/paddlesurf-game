// Online rooms: a lobby that fills up from a shared link, then a session in which every player
// simulates their own board on the same waves and the server only passes their poses around.
import { randomInt } from 'node:crypto';
import { WebSocketServer } from 'ws';

export const MAX_PLAYERS = 10;
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
/** A player who dropped (reload, tunnel, phone asleep) keeps the place this long (ms). */
const GRACE = 30_000;
/** Between the host's start and the first wave step (ms): everyone gets the news before it. */
const COUNTDOWN = 3500;
const MAX_SURFER = 96 * 1024;
const MAX_SPOT = 16 * 1024;

/** @type {Map<string, Room>} */
const rooms = new Map();

function newCode() {
  for (;;) {
    let s = '';
    for (let i = 0; i < 6; i++) s += CODE_CHARS[randomInt(CODE_CHARS.length)];
    if (!rooms.has(s)) return s;
  }
}

const text = (v, max) => String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, max);

/** A plain object small enough to pass on, or null. */
function blob(v, max) {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
  try {
    return JSON.stringify(v).length <= max ? v : null;
  } catch {
    return null;
  }
}

function send(ws, msg) {
  if (ws && ws.readyState === 1) ws.send(JSON.stringify(msg));
}

class Room {
  constructor(code, spot, preset, seed) {
    this.code = code;
    this.spot = spot;
    this.preset = preset;
    this.seed = seed;
    /** @type {Map<string, {id: string, name: string, surfer: object, status: 'selecting' | 'ready', ws: any, timer: any, slot: number}>} */
    this.players = new Map();
    this.host = '';
    this.state = 'lobby';
    this.startAt = 0;
    this.auto = false;
  }

  view() {
    return {
      t: 'room',
      code: this.code,
      host: this.host,
      state: this.state,
      startAt: this.startAt,
      auto: this.auto,
      preset: this.preset,
      seed: this.seed,
      max: MAX_PLAYERS,
      players: [...this.players.values()].map((p) => ({ id: p.id, name: p.name, status: p.status, online: !!p.ws, slot: p.slot })),
    };
  }

  /** The lobby as everyone sees it; looks and the spot travel apart, once, as they are big. */
  broadcast() {
    this.settle();
    const view = this.view();
    for (const p of this.players.values()) send(p.ws, { ...view, you: p.id, now: Date.now() });
  }

  toOthers(from, msg) {
    const data = JSON.stringify(msg);
    for (const p of this.players.values()) if (p.id !== from && p.ws?.readyState === 1) p.ws.send(data);
  }

  /** Starts once everyone is ready if the host asked for that; goes back to a lobby when the water is empty. */
  settle() {
    const here = [...this.players.values()].filter((p) => p.ws);
    if (this.state === 'lobby' && this.auto && here.length > 1 && here.every((p) => p.status === 'ready')) this.start();
    else if (this.state === 'playing' && !here.some((p) => p.status === 'ready')) {
      this.state = 'lobby';
      this.auto = false;
    }
  }

  start() {
    this.state = 'playing';
    this.auto = false;
    this.startAt = Date.now() + COUNTDOWN;
  }

  freeSlot() {
    const taken = new Set([...this.players.values()].map((p) => p.slot));
    let s = 0;
    while (taken.has(s)) s++;
    return s;
  }

  remove(id) {
    const p = this.players.get(id);
    if (!p) return;
    clearTimeout(p.timer);
    this.players.delete(id);
    this.toOthers(id, { t: 'gone', id });
    if (this.players.size === 0) {
      rooms.delete(this.code);
      return;
    }
    if (this.host === id) this.host = ([...this.players.values()].find((q) => q.ws) ?? this.players.values().next().value).id;
    this.broadcast();
  }
}

/** Puts a socket on a place in the room: a new one, or the one its player id had before. */
function seat(room, ws, pid, name, surfer) {
  let p = room.players.get(pid);
  if (p) {
    clearTimeout(p.timer);
    if (p.ws && p.ws !== ws) p.ws.close(4000, 'replaced');
    p.ws = ws;
    p.name = name;
    p.surfer = surfer;
  } else {
    p = { id: pid, name, surfer, status: 'selecting', ws, timer: null, slot: room.freeSlot() };
    room.players.set(pid, p);
  }
  send(ws, { t: 'spot', spot: room.spot });
  // The newcomer gets everyone's look, everyone gets the newcomer's.
  for (const q of room.players.values()) if (q.id !== pid) send(ws, { t: 'look', id: q.id, surfer: q.surfer });
  room.toOthers(pid, { t: 'look', id: pid, surfer });
  return p;
}

function onMessage(ws, ctx, raw) {
  let m;
  try {
    m = JSON.parse(raw);
  } catch {
    return;
  }
  if (!m || typeof m !== 'object') return;
  if (m.t === 'ping') return send(ws, { t: 'pong', c: m.c, now: Date.now() });

  if (m.t === 'create' || m.t === 'join') {
    if (ctx.room) return;
    const pid = text(m.pid, 40);
    const name = text(m.name, 24) || 'Surfer';
    const surfer = blob(m.surfer, MAX_SURFER);
    if (!pid || !surfer) return send(ws, { t: 'error', code: 'bad' });
    let room;
    if (m.t === 'create') {
      const spot = blob(m.spot, MAX_SPOT);
      if (!spot) return send(ws, { t: 'error', code: 'bad' });
      room = new Room(newCode(), spot, text(m.preset, 20) || 'random', text(m.seed, 12) || 'WAVES');
      room.host = pid;
      rooms.set(room.code, room);
    } else {
      room = rooms.get(text(m.room, 12).toUpperCase());
      if (!room) return send(ws, { t: 'error', code: 'gone' });
      if (!room.players.has(pid) && room.players.size >= MAX_PLAYERS) return send(ws, { t: 'error', code: 'full' });
    }
    const p = seat(room, ws, pid, name, surfer);
    // Whoever opens the room has already picked a surfer on the way there.
    if (m.t === 'create') p.status = 'ready';
    ctx.room = room;
    ctx.pid = pid;
    room.broadcast();
    return;
  }

  const room = ctx.room;
  const me = room?.players.get(ctx.pid);
  if (!room || !me || me.ws !== ws) return;

  if (m.t === 's') {
    if (Array.isArray(m.d) && m.d.length <= 24 && m.d.every((v) => typeof v === 'number' && Number.isFinite(v))) room.toOthers(me.id, { t: 's', id: me.id, d: m.d });
  } else if (m.t === 'me') {
    if (m.name !== undefined) me.name = text(m.name, 24) || me.name;
    if (m.status === 'selecting' || m.status === 'ready') me.status = m.status;
    const surfer = m.surfer === undefined ? null : blob(m.surfer, MAX_SURFER);
    if (surfer) {
      me.surfer = surfer;
      room.toOthers(me.id, { t: 'look', id: me.id, surfer });
    }
    room.broadcast();
  } else if (m.t === 'start') {
    if (room.host !== me.id || room.state !== 'lobby') return;
    if (m.mode === 'now') room.start();
    else room.auto = m.mode === 'ready';
    room.broadcast();
  } else if (m.t === 'leave') {
    ctx.room = null;
    room.remove(me.id);
  }
}

function onClose(ws, ctx) {
  const room = ctx.room;
  const me = room?.players.get(ctx.pid);
  if (!room || !me || me.ws !== ws) return;
  me.ws = null;
  me.timer = setTimeout(() => room.remove(me.id), GRACE);
  room.broadcast();
}

/** Serves the rooms on `/api/room` of an HTTP server. */
export function attachRooms(server) {
  const wss = new WebSocketServer({ noServer: true, maxPayload: 160 * 1024 });
  server.on('upgrade', (req, socket, head) => {
    const { pathname } = new URL(req.url ?? '/', 'http://localhost');
    if (pathname !== '/api/room') return socket.destroy();
    wss.handleUpgrade(req, socket, head, (ws) => {
      const ctx = { room: null, pid: '' };
      ws.isAlive = true;
      ws.on('pong', () => (ws.isAlive = true));
      ws.on('message', (raw) => {
        try {
          onMessage(ws, ctx, raw.toString());
        } catch (err) {
          console.error(err);
        }
      });
      ws.on('close', () => onClose(ws, ctx));
      ws.on('error', () => ws.terminate());
    });
  });
  // A phone that went to sleep never says goodbye.
  setInterval(() => {
    for (const ws of wss.clients) {
      if (!ws.isAlive) ws.terminate();
      else {
        ws.isAlive = false;
        ws.ping();
      }
    }
  }, 15_000).unref();
  return wss;
}
