// Online play: opens or joins a room, shows its lobby on the start screen, and once the host starts
// keeps this player's game on the session's clock and the others drawn in the water.

import type { Game } from './game';
import type { Hud } from './hud';
import { Net, type NetError, type RoomPlayer, type RoomView } from './net';
import { spotLabel, type Roster, type Spot, type Surfer } from './roster';
import { loadPlayerName } from './scores';
import type { StartScreen } from './start';
import type { Preset } from './conditions';
import { t } from './i18n';

/** Poses sent per second. */
const RATE = 15;
/** Metres between two places in the lineup. */
const GAP = 3.2;

/** Where along the beach a place in the room starts: the host in the middle, the rest to either side. */
const slotX = (slot: number) => Math.ceil(slot / 2) * GAP * (slot % 2 ? 1 : -1);

const ERRORS: Record<NetError, string> = {
  full: 'This room is full.',
  gone: 'This room is not there any more.',
  bad: 'Could not join the room.',
  offline: 'No connection to the server: online play is not available right now.',
};

export class Online {
  readonly net = new Net();
  private game: Game;
  private start: StartScreen;
  private roster: Roster;
  private hud: Hud;
  private list: HTMLElement;
  /** In the session's water, not on the start screen. */
  private inWater = false;
  private sentAt = 0;
  private checkedAt = 0;
  private sentLook = '';
  private spotKey = '';
  private count = -1;
  private built = false;
  private caughtUp = true;

  constructor(game: Game, start: StartScreen, roster: Roster, hud: Hud, list: HTMLElement) {
    this.game = game;
    this.start = start;
    this.roster = roster;
    this.hud = hud;
    this.list = list;
    list.className = 'panel online-list hidden';
    const { net } = this;
    net.onRoom = (room) => (room ? this.onRoom(room) : this.onLeft());
    net.onSpot = (spot) => this.onSpot(spot);
    net.onLook = (id, surfer) => game.others.setLook(id, surfer);
    net.onPose = (id, d) => {
      if (this.inWater) game.others.push(id, d);
    };
    net.onGone = (id) => game.others.remove(id);
    net.onError = (code) => this.hud.flash(t(ERRORS[code]), 6000);
    start.onOnline = () => this.open();
  }

  private get surfer(): Surfer {
    return this.roster.surfers[this.roster.surferIndex];
  }

  private get name(): string {
    return loadPlayerName(this.surfer.name);
  }

  private get me(): RoomPlayer | undefined {
    const room = this.net.room;
    return room?.players.find((p) => p.id === room.you);
  }

  /** Opens a room at the spot, conditions and session code picked on the start screen. */
  open(): void {
    if (this.net.active) return;
    const spot = this.roster.spots[this.roster.spotIndex];
    this.sentLook = JSON.stringify([this.name, this.surfer]);
    this.net.create(this.name, this.surfer, spot, this.game.preset, this.game.seed);
  }

  /** Takes a place in the room of a shared link. */
  join(code: string): void {
    this.sentLook = JSON.stringify([this.name, this.surfer]);
    this.net.join(code, this.name, this.surfer);
  }

  private link(code: string): string {
    const u = new URL(location.pathname, location.origin);
    u.searchParams.set('room', code);
    const lang = new URLSearchParams(location.search).get('lang');
    if (lang) u.searchParams.set('lang', lang);
    return u.href;
  }

  private onSpot(spot: Spot): void {
    const key = JSON.stringify(spot);
    // The same spot again after a reconnect is no reason to start the session over.
    if (key === this.spotKey) return;
    this.spotKey = key;
    this.game.lockedSpot = spot;
    this.game.applySpot(spot);
  }

  private onLeft(): void {
    const { game, start } = this;
    this.inWater = false;
    this.spotKey = '';
    this.built = false;
    game.online = null;
    game.lineupX = 0;
    game.others.clear();
    game.lockedSpot = null;
    if (game.phase !== 'start') game.toStart();
    game.applySpot(this.roster.spots[this.roster.spotIndex]);
    start.onReady = null;
    start.setNextLabel(null);
    start.roomEl.classList.add('hidden');
    this.list.classList.add('hidden');
    const u = new URL(location.href);
    u.searchParams.delete('room');
    history.replaceState(null, '', u);
    start.goto(start.shownStep === 3 ? 2 : start.shownStep);
  }

  private onRoom(room: RoomView): void {
    const { game, start, net } = this;
    const me = this.me;
    if (!me) return;
    if (new URLSearchParams(location.search).get('room') !== room.code) history.replaceState(null, '', this.link(room.code));
    game.preset = room.preset as Preset;
    game.seed = room.seed;
    for (const p of room.players) {
      if (p.id === room.you) continue;
      game.others.setName(p.id, p.name);
      const look = net.looks.get(p.id);
      if (look) game.others.setLook(p.id, look);
      if (p.status !== 'ready' || !p.online) game.others.hide(p.id);
    }

    start.onReady = () => {
      this.sync(true);
      net.me({ status: 'ready' });
    };
    start.setNextLabel(t(room.state === 'playing' ? 'Join the session' : 'Ready'));
    this.renderStrip(room);

    const go = room.state === 'playing' && me.status === 'ready';
    if (go && (!this.inWater || game.online?.startAt !== room.startAt)) {
      this.inWater = true;
      this.count = -1;
      this.caughtUp = true;
      game.online = { now: () => net.now(), startAt: room.startAt };
      game.lineupX = slotX(me.slot);
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
      game.start();
    }
    if (game.phase === 'start') {
      const step = me.status === 'ready' ? 3 : 1;
      if (start.shownStep !== step) start.goto(step);
      this.renderLobby(room);
    }
    this.renderList(true);
  }

  /** The line about the room on the surfer step. */
  private renderStrip(room: RoomView): void {
    const el = this.start.roomEl;
    el.classList.remove('hidden');
    el.textContent = '';
    const b = document.createElement('b');
    b.textContent = `${t('Online room')} · ${spotLabel(this.net.spot ?? this.game.spot)}`;
    el.append(b, ` · ${room.players.map((p) => `${p.name} (${this.statusText(room, p)})`).join(', ')}`);
  }

  private statusText(room: RoomView, p: RoomPlayer): string {
    if (!p.online) return t('reconnecting…');
    if (p.status === 'selecting') return t('choosing surfer…');
    return t(room.state === 'playing' ? 'surfing' : 'ready');
  }

  private renderLobby(room: RoomView): void {
    const el = this.start.lobbyEl;
    const q = <T extends HTMLElement = HTMLElement>(sel: string) => el.querySelector<T>(sel)!;
    if (!this.built) {
      this.built = true;
      el.innerHTML = `
        <div class="ss-top row ss-head"><h2 id="lb-title"></h2></div>
        <div class="ss-middle">
          <div class="label">${t('Send this link to your friends: up to {n} surfers', { n: room.max })}</div>
          <div class="row seed-row lobby-link">
            <input id="lb-link" readonly>
            <button id="lb-copy" class="mini">${t('Copy link')}</button>
            <button id="lb-share" class="mini">${t('Share')}</button>
            <span id="lb-note" class="label small"></span>
          </div>
          <div id="lb-count" class="label"></div>
          <div id="lb-players" class="lobby-players"></div>
        </div>
        <div class="ss-bottom">
          <button id="lb-start" class="primary">${t('Start now')}</button>
          <button id="lb-auto" class="primary alt"></button>
          <span id="lb-wait" class="lobby-wait"></span>
          <button id="lb-change" class="mini">${t('Change surfer')}</button>
          <button id="lb-leave" class="mini">${t('Leave the room')}</button>
        </div>`;
      const link = q<HTMLInputElement>('#lb-link');
      link.addEventListener('focus', () => link.select());
      q('#lb-copy').onclick = () => {
        const done = () => (q('#lb-note').textContent = t('Link copied'));
        if (navigator.clipboard) navigator.clipboard.writeText(link.value).then(done, () => link.select());
        else {
          link.select();
          if (document.execCommand('copy')) done();
        }
      };
      q('#lb-share').classList.toggle('hidden', typeof navigator.share !== 'function');
      q('#lb-share').onclick = () => void navigator.share({ title: 'Paddle Surf', text: t('Come surf with me'), url: link.value }).catch(() => undefined);
      q('#lb-start').onclick = () => this.net.start('now');
      q('#lb-auto').onclick = () => this.net.start(this.net.room?.auto ? 'cancel' : 'ready');
      q('#lb-change').onclick = () => this.net.me({ status: 'selecting' });
      q('#lb-leave').onclick = () => this.net.leave();
    }
    const host = room.host === room.you;
    const hostName = room.players.find((p) => p.id === room.host)?.name ?? '';
    q('#lb-title').textContent = `${t('Online session')} · ${spotLabel(this.net.spot ?? this.game.spot)}`;
    const link = q<HTMLInputElement>('#lb-link');
    const href = this.link(room.code);
    if (link.value !== href) link.value = href;
    q('#lb-count').textContent = t('In the room: {n} of {max}', { n: room.players.length, max: room.max });
    const list = q('#lb-players');
    list.textContent = '';
    for (const p of room.players) {
      const row = document.createElement('div');
      row.className = `lobby-player ${p.online ? p.status : 'off'}`;
      const name = document.createElement('b');
      name.textContent = p.name;
      const tags = document.createElement('i');
      tags.textContent = [p.id === room.host ? t('host') : '', p.id === room.you ? t('you') : ''].filter(Boolean).join(' · ');
      const st = document.createElement('span');
      st.textContent = this.statusText(room, p);
      row.append(name, tags, st);
      list.appendChild(row);
    }
    const lobby = room.state === 'lobby';
    q('#lb-start').classList.toggle('hidden', !host || !lobby);
    q('#lb-auto').classList.toggle('hidden', !host || !lobby);
    q('#lb-auto').textContent = t(room.auto ? 'Waiting for everyone… (cancel)' : 'Start when all are ready');
    const others = room.players.length > 1;
    q('#lb-wait').textContent = !this.net.connected
      ? t('Connection lost, reconnecting…')
      : !lobby
        ? ''
        : host
          ? others
            ? ''
            : t('Waiting for your friends to open the link.')
          : room.auto
            ? t('Starts as soon as everyone is ready.')
            : t('Waiting for {name} to start.', { name: hostName });
  }

  /** Who is in the water and their points, while playing. */
  private renderList(force = false): void {
    const room = this.net.room;
    const on = this.inWater && !!room;
    this.list.classList.toggle('hidden', !on);
    if (!on || !room) return;
    const now = performance.now();
    if (!force && now - this.checkedAt < 500) return;
    const rows = room.players.map((p) => {
      const mine = p.id === room.you;
      const s = mine ? null : this.game.others.score(p.id);
      const points = mine ? this.game.snapshot()[13] : (s?.points ?? 0);
      const state = mine ? '' : !p.online ? t('reconnecting…') : p.status === 'selecting' ? t('choosing surfer…') : s?.riding ? t('riding') : '';
      return { name: p.name, mine, points, state, out: !mine && (!p.online || p.status === 'selecting') };
    });
    rows.sort((a, b) => b.points - a.points);
    this.list.textContent = '';
    for (const r of rows) {
      const row = document.createElement('div');
      row.className = `online-row${r.mine ? ' me' : ''}${r.out ? ' out' : ''}`;
      const name = document.createElement('span');
      name.textContent = r.state ? `${r.name} · ${r.state}` : r.name;
      const pts = document.createElement('b');
      pts.textContent = String(r.points);
      row.append(name, pts);
      this.list.appendChild(row);
    }
  }

  /** Tells the room when the name or the look changed. */
  private sync(force = false): void {
    if (!this.net.room) return;
    const look = JSON.stringify([this.name, this.surfer]);
    if (look === this.sentLook && !force) return;
    this.sentLook = look;
    this.net.me({ name: this.name, surfer: this.surfer });
  }

  /** Once a frame. */
  frame(now: number): void {
    const { game, net } = this;
    const room = net.room;
    if (!room) return;
    if (this.inWater && game.phase === 'start') {
      // Back on the start screen from the settings: out of the water, still in the room.
      this.inWater = false;
      game.online = null;
      net.me({ status: 'selecting' });
    }
    if (this.inWater && game.online) {
      const left = Math.ceil((game.online.startAt - net.now()) / 1000);
      if (left > 0 && left !== this.count) this.hud.flash(t('Everyone starts in {n}…', { n: left }), 1500);
      else if (left <= 0 && this.count > 0) this.hud.flash(t('Go! Paddle into position and wait for the set.'), 4000);
      this.count = left;
      if (game.catchingUp && this.caughtUp) this.hud.flash(t('Catching up with the session…'), 60000);
      else if (!game.catchingUp && !this.caughtUp) this.hud.flash(t('You are in. Paddle into position and wait for the set.'), 4000);
      this.caughtUp = !game.catchingUp;
      if (now - this.sentAt >= 1000 / RATE && !game.catchingUp && left <= 0) {
        this.sentAt = now;
        net.pose(game.snapshot());
      }
    }
    this.renderList();
    if (now - this.checkedAt >= 500) {
      this.checkedAt = now;
      this.sync();
    }
  }
}
