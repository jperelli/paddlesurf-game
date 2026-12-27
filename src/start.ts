import type { Game } from './game';
import type { Hud } from './hud';
import { Paddle } from './paddle';
import { BOARDS, PADDLES, type BoardSpec, type PaddleSpec } from './looks';
import type { SurferPalette } from './palette';
import { describeSpot, spotLabel, type Roster } from './roster';
import { loadPlayerName, savePlayerName } from './scores';
import { Hull } from './hull';
import { t } from './i18n';

const TILE = 96;

/**
 * Fullscreen start screen in two steps. Step 1 shows the surfer idling on the board (the game
 * renders behind the overlay) with face, board and paddle tiles and a name field. Step 2 picks the
 * spot from photo tiles, plus conditions and the session code, and paddles out.
 */
export class StartScreen {
  private root: HTMLElement;
  private roster: Roster;
  private game: Game;
  private hud: Hud;
  private onChange: () => void;
  private step: 1 | 2 | 3 = 1;
  /** The online lobby (step 3) and the line about the room on the surfer step: filled in by online.ts. */
  readonly lobbyEl: HTMLElement;
  readonly roomEl: HTMLElement;
  /** Step 2: open an online room at this spot. */
  onOnline: () => void = () => undefined;
  /** Set while in an online room: the surfer step ends in "ready" instead of the spot. */
  onReady: (() => void) | null = null;
  private facesEl: HTMLElement;
  private boardsEl: HTMLElement;
  private paddlesEl: HTMLElement;
  private spotsEl: HTMLElement;
  private condsEl: HTMLElement;
  private nameEl: HTMLInputElement;
  private seedEl: HTMLInputElement;
  private seedNote: HTMLElement;
  private onSpot: (i: number) => void = () => undefined;
  private visible = true;

  constructor(root: HTMLElement, roster: Roster, game: Game, hud: Hud, onChange: () => void) {
    this.root = root;
    this.roster = roster;
    this.game = game;
    this.hud = hud;
    this.onChange = onChange;
    root.className = 'start-screen';
    root.innerHTML = `
      <div class="ss-step ss-surfer">
        <div class="ss-top">
          <h1>Paddle Surf</h1>
          <div class="ss-group"><div class="label">${t('Who is paddling?')}</div><div id="ss-faces" class="tiles faces"></div></div>
        </div>
        <div class="ss-side">
          <div class="ss-group"><div class="label">${t('Board')}</div><div id="ss-boards" class="tiles"></div></div>
          <div class="ss-group"><div class="label">${t('Paddle')}</div><div id="ss-paddles" class="tiles"></div></div>
        </div>
        <div class="ss-bottom">
          <div id="ss-room" class="ss-room hidden"></div>
          <label class="ss-name">${t('Name for the high scores')} <input id="ss-name" maxlength="24" autocomplete="off" spellcheck="false"></label>
          <button id="ss-next" class="primary">${t('Next: pick the spot')}</button>
          <button id="ss-scores" class="mini">${t('High scores')}</button>
        </div>
      </div>
      <div class="ss-step ss-spot hidden">
        <div class="ss-top row ss-head">
          <button id="ss-back" class="mini">${t('Back')}</button>
          <h2>${t('Where are we surfing?')}</h2>
        </div>
        <div class="ss-middle">
          <div id="ss-spots" class="tiles spots"></div>
          <div class="label">${t('Conditions')}</div>
          <div id="ss-conds" class="conds"></div>
          <div class="row seed-row"><span class="label">${t('Session code')}</span>
            <input id="ss-seed" maxlength="12" spellcheck="false" autocomplete="off">
            <button id="ss-seed-new" class="mini">${t('New')}</button>
            <button id="ss-seed-copy" class="mini">${t('Copy link')}</button>
            <span id="ss-seed-note" class="label small"></span></div>
        </div>
        <div class="ss-bottom">
          <button id="ss-play" class="primary">${t('Paddle out')}</button>
          <button id="ss-online" class="primary alt">${t('Play online with friends')}</button>
          <p class="small ss-help">${t('Wait for the set just outside where it breaks. Face the beach, paddle until you <b>match the speed</b> of the wave, then carve along it and stay on the <b>ramp</b>, ahead of the foam.')}
            <span class="keyboard-only">${t('<b>Left/right</b> turn and carve, <b>up</b> paddles and puts your weight forward (faster), <b>down</b> puts it back (slower), <b>Space</b> paddles hard, <b>Space + down</b> brakes with the paddle, <b>H</b> hints, <b>Esc</b> settings.')}</span></p>
        </div>
      </div>
      <div id="ss-lobby" class="ss-step ss-lobby hidden"></div>`;
    const q = <T extends HTMLElement = HTMLElement>(id: string) => root.querySelector<T>(id)!;
    this.facesEl = q('#ss-faces');
    this.boardsEl = q('#ss-boards');
    this.paddlesEl = q('#ss-paddles');
    this.spotsEl = q('#ss-spots');
    this.condsEl = q('#ss-conds');
    this.nameEl = q<HTMLInputElement>('#ss-name');
    this.seedEl = q<HTMLInputElement>('#ss-seed');
    this.seedNote = q('#ss-seed-note');
    this.lobbyEl = q('#ss-lobby');
    this.roomEl = q('#ss-room');
    this.nameEl.value = loadPlayerName(this.surfer.name);
    // Clicks and keys inside the overlay are UI, not game input.
    for (const ev of ['pointerdown', 'click', 'keydown', 'keyup', 'touchstart']) root.addEventListener(ev, (e) => e.stopPropagation());

    q('#ss-next').addEventListener('click', () => this.next());
    q('#ss-online').addEventListener('click', () => {
      this.commitName();
      this.onOnline();
    });
    q('#ss-back').addEventListener('click', () => this.goto(1));
    q('#ss-scores').addEventListener('click', () => hud.openBoard());
    q('#ss-play').addEventListener('click', () => this.play());
    this.nameEl.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        this.next();
      }
    });
    this.nameEl.addEventListener('change', () => this.commitName());
    this.render();
  }

  private get surfer() {
    return this.roster.surfers[this.roster.surferIndex];
  }

  private commitName(): void {
    const name = this.nameEl.value.trim().slice(0, 24) || this.surfer.name;
    this.nameEl.value = name;
    savePlayerName(name);
    this.hud.setPlayerName(name);
  }

  private next(): void {
    if (!this.onReady) return this.goto(2);
    this.commitName();
    this.onReady();
  }

  /** What the button that leaves the surfer step says. */
  setNextLabel(text: string | null): void {
    this.root.querySelector('#ss-next')!.textContent = text ?? t('Next: pick the spot');
  }

  get shownStep(): 1 | 2 | 3 {
    return this.step;
  }

  goto(step: 1 | 2 | 3): void {
    this.step = step;
    if (step !== 1) this.commitName();
    this.game.startView = step === 1 ? 'surfer' : 'spot';
    this.root.querySelector('.ss-surfer')!.classList.toggle('hidden', step !== 1);
    this.root.querySelector('.ss-spot')!.classList.toggle('hidden', step !== 2);
    this.lobbyEl.classList.toggle('hidden', step !== 3);
  }

  private play(): void {
    this.commitName();
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    this.game.start();
  }

  /** Shown while the game is on its start phase; hidden otherwise. Re-renders tiles when coming back. */
  setVisible(v: boolean): void {
    if (v === this.visible) return;
    this.visible = v;
    this.root.classList.toggle('hidden', !v);
    if (v) {
      this.goto(this.step);
      this.render();
    }
  }

  /** Redraws every tile from the roster (after settings changed a surfer, for instance). */
  render(): void {
    this.renderFaces();
    this.renderGear();
    this.renderSpots();
  }

  private renderFaces(): void {
    this.facesEl.innerHTML = '';
    this.roster.surfers.forEach((s, i) => {
      const b = document.createElement('button');
      b.className = `tile face${i === this.roster.surferIndex ? ' on' : ''}`;
      if (s.look.facePhoto) {
        const img = document.createElement('img');
        img.src = s.look.facePhoto;
        img.alt = s.name;
        img.draggable = false;
        b.appendChild(img);
      } else {
        const ph = document.createElement('div');
        ph.className = 'face-blank';
        ph.textContent = s.name.slice(0, 1);
        b.appendChild(ph);
      }
      const cap = document.createElement('span');
      cap.textContent = s.name;
      b.appendChild(cap);
      b.onclick = () => {
        this.roster.surferIndex = i;
        this.nameEl.value = s.name;
        this.commitName();
        this.game.applySurfer(s);
        this.onChange();
        this.render();
      };
      this.facesEl.appendChild(b);
    });
  }

  private renderGear(): void {
    const s = this.surfer;
    this.boardsEl.innerHTML = '';
    BOARDS.forEach((spec, i) => {
      const b = this.gearTile(t(spec.name), s.look.board === i, (c) => drawBoard(c, spec, s.palette));
      b.onclick = () => {
        s.look.board = i;
        this.game.applySurfer(s);
        this.onChange();
        this.renderGear();
      };
      this.boardsEl.appendChild(b);
    });
    this.paddlesEl.innerHTML = '';
    PADDLES.forEach((spec, i) => {
      const b = this.gearTile(t(spec.name), s.look.paddle === i, (c) => drawPaddle(c, spec, s.palette));
      b.onclick = () => {
        s.look.paddle = i;
        this.game.applySurfer(s);
        this.onChange();
        this.renderGear();
      };
      this.paddlesEl.appendChild(b);
    });
  }

  private gearTile(name: string, on: boolean, draw: (ctx: CanvasRenderingContext2D) => void): HTMLButtonElement {
    const b = document.createElement('button');
    b.className = `tile gear${on ? ' on' : ''}`;
    const c = document.createElement('canvas');
    c.width = TILE * 2;
    c.height = TILE * 2;
    draw(c.getContext('2d')!);
    const cap = document.createElement('span');
    cap.textContent = name;
    b.append(c, cap);
    return b;
  }

  private renderSpots(): void {
    this.spotsEl.innerHTML = '';
    this.roster.spots.forEach((s, i) => {
      const b = document.createElement('button');
      b.className = `tile spot${i === this.roster.spotIndex ? ' on' : ''}`;
      if (s.photo) {
        const img = document.createElement('img');
        img.src = s.photo;
        img.alt = s.name;
        img.draggable = false;
        b.appendChild(img);
      } else {
        const sw = document.createElement('div');
        sw.className = 'spot-blank';
        sw.style.background = `linear-gradient(${s.water.sky}, ${s.water.face} 55%, ${s.water.sand})`;
        b.appendChild(sw);
      }
      const cap = document.createElement('span');
      cap.innerHTML = '<b></b><i></i>';
      cap.querySelector('b')!.textContent = spotLabel(s);
      cap.querySelector('i')!.textContent = describeSpot(s);
      b.appendChild(cap);
      b.onclick = () => {
        this.onSpot(i);
        this.renderSpots();
      };
      this.spotsEl.appendChild(b);
    });
  }

  bindSpot(onPick: (i: number) => void): void {
    this.onSpot = onPick;
  }

  /** Conditions picker (glassy / offshore / ...). Rendered by the caller so the current preset stays in one place. */
  setConditions(presets: { id: string; name: string; desc: string }[], current: string, onPick: (id: string) => void): void {
    this.condsEl.innerHTML = '';
    for (const p of presets) {
      const b = document.createElement('button');
      b.className = `cond${p.id === current ? ' on' : ''}`;
      b.innerHTML = '<b></b><span></span>';
      b.querySelector('b')!.textContent = t(p.name);
      b.querySelector('span')!.textContent = t(p.desc);
      b.onclick = () => onPick(p.id);
      this.condsEl.appendChild(b);
    }
  }

  setSeed(code: string): void {
    if (this.seedEl.value !== code) this.seedEl.value = code;
  }

  bindSeed(onChange: (raw: string) => void, onNew: () => void, onCopy: () => void): void {
    this.seedEl.addEventListener('input', () => onChange(this.seedEl.value));
    this.seedEl.addEventListener('change', () => onChange(this.seedEl.value));
    this.root.querySelector('#ss-seed-new')!.addEventListener('click', onNew);
    this.root.querySelector('#ss-seed-copy')!.addEventListener('click', onCopy);
  }

  seedNoteText(s: string): void {
    this.seedNote.textContent = s;
  }
}

/** Board thumbnail: the deck, and behind it the bottom with its fins; all three boards to the same scale. */
function drawBoard(ctx: CanvasRenderingContext2D, spec: BoardSpec, p: SurferPalette): void {
  const W = ctx.canvas.width;
  const H = ctx.canvas.height;
  const scale = (0.92 * H) / Math.max(...BOARDS.map((b) => b.nose - b.tail));
  const hull = new Hull(spec);
  ctx.clearRect(0, 0, W, H);
  hull.draw(ctx, p, W * 0.61, H / 2, scale, true);
  hull.draw(ctx, p, W * 0.4, H / 2, scale);
}

function drawPaddle(ctx: CanvasRenderingContext2D, spec: PaddleSpec, p: SurferPalette): void {
  const { width, height } = ctx.canvas;
  const key = p.paddle + p.blade + width;
  let tile = tiles.get(spec);
  if (tile?.key !== key) {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    new Paddle(spec).draw(canvas.getContext('2d')!, p, width / 2, 0.04 * height, 0.92 * height);
    tile = { key, canvas };
    tiles.set(spec, tile);
  }
  ctx.clearRect(0, 0, width, height);
  ctx.drawImage(tile.canvas, 0, 0);
}

/** The last picture of each paddle: the tiles are drawn again with every tap. */
const tiles = new Map<PaddleSpec, { key: string; canvas: HTMLCanvasElement }>();
