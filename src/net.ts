// The online room: one WebSocket to server/rooms.mjs. It carries the lobby (who is in, who is ready,
// who hosts), the spot and looks, and then every player's pose a few times a second.

import type { Spot, Surfer } from './roster';

export type Status = 'selecting' | 'ready';

export interface RoomPlayer {
  id: string;
  name: string;
  status: Status;
  online: boolean;
  /** Place in the lineup: where along the beach this player starts. */
  slot: number;
}

export interface RoomView {
  code: string;
  you: string;
  host: string;
  state: 'lobby' | 'playing';
  /** Server time (ms) of the first wave step. */
  startAt: number;
  /** The host asked for a start as soon as everyone is ready. */
  auto: boolean;
  preset: string;
  seed: string;
  max: number;
  players: RoomPlayer[];
}

export type NetError = 'full' | 'gone' | 'bad' | 'offline';

const PID_KEY = 'paddlesurf.pid';

/** This tab's player: a reload keeps the place in the room, another tab is another player. */
function playerId(): string {
  let id = sessionStorage.getItem(PID_KEY);
  if (!id) {
    id = Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, '0')).join('');
    sessionStorage.setItem(PID_KEY, id);
  }
  return id;
}

export class Net {
  room: RoomView | null = null;
  /** The spot of the room, as its host had it. */
  spot: Spot | null = null;
  readonly looks = new Map<string, Surfer>();
  readonly pid = playerId();
  connected = false;

  onRoom: (room: RoomView | null) => void = () => undefined;
  onSpot: (spot: Spot) => void = () => undefined;
  onLook: (id: string, surfer: Surfer) => void = () => undefined;
  onPose: (id: string, d: number[]) => void = () => undefined;
  onGone: (id: string) => void = () => undefined;
  onError: (code: NetError) => void = () => undefined;

  private ws: WebSocket | null = null;
  /** What to say first on a new socket: open a room, or take the place in one. */
  private hello: Record<string, unknown> | null = null;
  private me_: { name: string; surfer: Surfer } | null = null;
  private retry = 0;
  private retryTimer = 0;
  private pingTimer = 0;
  /** Server clock less ours (ms), from the ping that came back fastest. */
  private offset = 0;
  private bestRtt = Infinity;

  /** The server's clock (ms): the one every player's waves run on. */
  now(): number {
    return Date.now() + this.offset;
  }

  get active(): boolean {
    return this.hello !== null;
  }

  create(name: string, surfer: Surfer, spot: Spot, preset: string, seed: string): void {
    this.me_ = { name, surfer };
    this.hello = { t: 'create', pid: this.pid, name, surfer, spot, preset, seed };
    this.open();
  }

  join(code: string, name: string, surfer: Surfer): void {
    this.me_ = { name, surfer };
    this.hello = { t: 'join', room: code, pid: this.pid, name, surfer };
    this.open();
  }

  /** Tells the room what changed about this player. */
  me(change: { name?: string; surfer?: Surfer; status?: Status }): void {
    if (this.me_) {
      if (change.name !== undefined) this.me_.name = change.name;
      if (change.surfer !== undefined) this.me_.surfer = change.surfer;
    }
    this.send({ t: 'me', ...change });
  }

  /** Host only: start now, start once all are ready, or call that off. */
  start(mode: 'now' | 'ready' | 'cancel'): void {
    this.send({ t: 'start', mode });
  }

  pose(d: number[]): void {
    this.send({ t: 's', d });
  }

  leave(): void {
    this.send({ t: 'leave' });
    this.hello = null;
    this.close();
    this.room = null;
    this.spot = null;
    this.looks.clear();
    this.onRoom(null);
  }

  private send(msg: unknown): void {
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(msg));
  }

  private close(): void {
    clearTimeout(this.retryTimer);
    clearInterval(this.pingTimer);
    const ws = this.ws;
    this.ws = null;
    this.connected = false;
    if (ws) {
      ws.onclose = ws.onmessage = ws.onerror = null;
      ws.close();
    }
  }

  private open(): void {
    this.close();
    const ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/api/room`);
    this.ws = ws;
    ws.onopen = () => {
      this.retry = 0;
      this.connected = true;
      this.bestRtt = Infinity;
      ws.send(JSON.stringify(this.hello));
      this.ping();
      let n = 0;
      // A burst to find the clock, then a slow beat to keep it.
      this.pingTimer = window.setInterval(() => {
        if (++n < 6 || n % 8 === 0) this.ping();
      }, 500);
    };
    ws.onmessage = (e) => this.receive(String(e.data));
    ws.onclose = () => {
      this.connected = false;
      clearInterval(this.pingTimer);
      if (!this.hello) return;
      // A room that was never opened has nothing to come back to.
      if (!this.room) {
        this.hello = null;
        this.onError('offline');
        return;
      }
      this.hello = { t: 'join', room: this.room.code, pid: this.pid, name: this.me_?.name, surfer: this.me_?.surfer };
      this.onRoom(this.room);
      this.retryTimer = window.setTimeout(() => this.open(), Math.min(5000, 600 * 2 ** this.retry++));
    };
  }

  private ping(): void {
    this.send({ t: 'ping', c: performance.now() });
  }

  private receive(raw: string): void {
    let m: any;
    try {
      m = JSON.parse(raw);
    } catch {
      return;
    }
    switch (m.t) {
      case 's':
        this.onPose(m.id, m.d);
        break;
      case 'pong': {
        const rtt = performance.now() - m.c;
        // The quickest round trip had the least to hide in it; the clock drifts, so an old best fades.
        this.bestRtt *= 1.05;
        if (rtt <= this.bestRtt) {
          this.bestRtt = rtt;
          this.offset = m.now + rtt / 2 - Date.now();
        }
        break;
      }
      case 'room':
        if (this.bestRtt === Infinity) this.offset = m.now - Date.now();
        this.room = m as RoomView;
        this.onRoom(this.room);
        break;
      case 'spot':
        this.spot = m.spot as Spot;
        this.onSpot(this.spot);
        break;
      case 'look':
        this.looks.set(m.id, m.surfer);
        this.onLook(m.id, m.surfer);
        break;
      case 'gone':
        this.looks.delete(m.id);
        this.onGone(m.id);
        break;
      case 'error':
        this.hello = null;
        this.close();
        this.room = null;
        this.onError(m.code);
        this.onRoom(null);
        break;
    }
  }
}
