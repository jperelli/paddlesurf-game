import type { Gauges } from './game';
import { WIPEOUTS, type EndReason } from './sim';
import type { Cause } from './board';
import { Leaderboard, loadPlayerName, savePlayerName, submitScore, type RunResult } from './scores';
import { t } from './i18n';

const END_TITLES: Record<EndReason, string> = {
  pearl: 'Nose dive',
  rail: 'Caught a rail',
  lip: 'Hit by the lip',
  balance: 'Lost your balance',
  overback: 'Over the back',
  faded: 'Ride complete',
  shore: 'Rode it to the shore',
};

/** What is about to throw the rider off, and its sign: nose down, board on its rail, lip overhead, a body tipping. */
const RISKS: Record<Cause, { name: string; path: string }> = {
  pearl: { name: 'Nose', path: 'M4 6 L18 15 M18 15 l-1 -6 M18 15 l-6 1' },
  rail: { name: 'Rail', path: 'M6 17 L17 5 M3 19 H20' },
  lip: { name: 'Lip', path: 'M3 19 C3 5 14 2 19 9 C15 7 12 9 12 12' },
  balance: { name: 'Balance', path: 'M9 19 L14 8 M15.5 5 a1.6 1.6 0 1 0 0.1 0 M5 19 H18' },
};

export interface HudState {
  phase: string;
  fatigue: number;
  score: number;
  caught: number;
  setLabel: string;
  surfer: string;
  spot: string;
  ridePoints: number;
  gauges: Gauges;
}

export class Hud {
  readonly root: HTMLElement;
  private phaseEl: HTMLElement;
  private setEl: HTMLElement;
  private msgEl: HTMLElement;
  private fatigueBar: HTMLElement;
  private gaugesEl: HTMLElement;
  private speedEl: HTMLElement;
  private speedOk: HTMLElement;
  private speedZero: HTMLElement;
  private speedNeedle: HTMLElement;
  private speedText: [HTMLElement, HTMLElement, HTMLElement];
  private riskEl: HTMLElement;
  private riskText: HTMLElement;
  private riskPath: SVGPathElement;
  private rampEl: HTMLElement;
  private rampDot: HTMLElement;
  private tipEl: HTMLElement;
  private shownCause: Cause | null = null;
  private risk = 0;
  private lastT = 0;
  private scoreEl: HTMLElement;
  private caughtEl: HTMLElement;
  private rideEl: HTMLElement;
  private whoEl: HTMLElement;
  private endCard: HTMLElement;
  private msgTimer = 0;
  private endBoard: Leaderboard;
  private boardCard: HTMLElement;
  private board: Leaderboard;
  private playerName = '';
  /** Set once a name was typed this page load; later runs save under it without asking again. */
  private nameGiven = false;
  /** True when the end card needs no input, so the game can paddle back out on its own. */
  quickRestart = false;
  /** True while the end card is asking for a name; "any key" must not paddle out yet. */
  awaitingName = false;

  constructor(root: HTMLElement) {
    this.root = root;
    root.innerHTML = `
      <canvas id="hud-lens"></canvas>
      <div class="panel top-left">
        <div class="row"><span id="hud-phase" class="phase"></span><span id="hud-who" class="who"></span></div>
        <div id="hud-set" class="set"></div>
        <div class="label">${t('Tiredness')}</div>
        <div class="bar"><div id="hud-fatigue" class="fill"></div></div>
        <div class="row"><span>${t('Score')} <b id="hud-score">0</b></span><span>${t('Waves')} <b id="hud-caught">0</b></span><span id="hud-ride"></span></div>
      </div>
      <div id="hud-msg" class="msg"></div>
      <div id="hud-gauges" class="gauges hidden">
        <div class="gauge-row">
          <div id="hud-risk" class="risk"><svg viewBox="0 0 23 23"><path d=""/></svg><span></span></div>
          <div id="hud-speed" class="speed">
            <div class="scale"><i class="ok"></i><i class="zero"></i><i class="needle"></i></div>
            <div class="ends"><span></span><b></b><span></span></div>
          </div>
        </div>
      </div>
      <div id="hud-tip" class="tip"></div>
      <div id="hud-ramp" class="ramp hidden"><i></i><span>${t('Crest')}</span><span>${t('Trough')}</span></div>
      <div id="hud-end" class="card hidden"></div>
      <div id="hud-board" class="card board-card hidden">
        <div class="row board-head"><h2>${t('High scores')}</h2><button id="hud-board-close" class="mini">${t('Close')}</button></div>
        <p class="small">${t('Best runs: waves and points in one session without falling.')}</p>
        <div id="hud-board-list"></div>
      </div>
      <div class="panel bottom controls keyboard-only">${t('←→ turn · ↑ paddle / weight forward · ↓ weight back · Space paddle hard · Space+↓ brake<span class="rope-key"> · T or click: tow rope</span> · H hints · Esc settings')}</div>
    `;
    const q = (id: string) => root.querySelector<HTMLElement>(id)!;
    this.phaseEl = q('#hud-phase');
    this.setEl = q('#hud-set');
    this.msgEl = q('#hud-msg');
    this.fatigueBar = q('#hud-fatigue');
    this.gaugesEl = q('#hud-gauges');
    this.speedEl = q('#hud-speed');
    this.speedOk = q('#hud-speed .ok');
    this.speedZero = q('#hud-speed .zero');
    this.speedNeedle = q('#hud-speed .needle');
    this.speedText = [...root.querySelectorAll<HTMLElement>('#hud-speed .ends > *')] as [HTMLElement, HTMLElement, HTMLElement];
    this.riskEl = q('#hud-risk');
    this.riskText = q('#hud-risk span');
    this.riskPath = root.querySelector<SVGPathElement>('#hud-risk path')!;
    this.rampEl = q('#hud-ramp');
    this.rampDot = q('#hud-ramp i');
    this.tipEl = q('#hud-tip');
    this.scoreEl = q('#hud-score');
    this.caughtEl = q('#hud-caught');
    this.rideEl = q('#hud-ride');
    this.whoEl = q('#hud-who');
    this.endCard = q('#hud-end');
    this.boardCard = q('#hud-board');
    this.board = new Leaderboard(q('#hud-board-list'));
    this.endBoard = new Leaderboard(document.createElement('div'));
    for (const ev of ['pointerdown', 'click', 'touchstart']) this.boardCard.addEventListener(ev, (e) => e.stopPropagation());
    q('#hud-board-close').addEventListener('click', () => this.boardCard.classList.add('hidden'));
  }

  /** The start screen asks for the name up front, so the wave-over card never has to. */
  setPlayerName(name: string): void {
    this.playerName = name;
    this.nameGiven = true;
  }

  openBoard(): void {
    this.boardCard.classList.remove('hidden');
    this.board.show('day', null);
  }

  update(s: HudState, now: number): void {
    const phaseNames: Record<string, string> = {
      start: 'Ready',
      waiting: '1 · Waiting for the wave',
      riding: '2 · Riding',
      ended: '3 · Wave over',
    };
    this.phaseEl.textContent = t(phaseNames[s.phase] ?? s.phase);
    this.whoEl.textContent = `${s.surfer} @ ${t(s.spot)}`;
    if (!this.playerName) this.playerName = loadPlayerName(s.surfer);
    if (s.phase !== 'start') this.boardCard.classList.add('hidden');
    this.setEl.textContent = s.setLabel;
    this.fatigueBar.style.width = `${Math.round(s.fatigue * 100)}%`;
    this.fatigueBar.classList.toggle('hot', s.fatigue > 0.7);
    this.showGauges(s.gauges, now);
    this.scoreEl.textContent = String(s.score);
    this.caughtEl.textContent = String(s.caught);
    this.rideEl.textContent = s.phase === 'riding' ? `+${Math.round(s.ridePoints * 10)}` : '';
    if (this.msgTimer && now > this.msgTimer) {
      this.msgEl.classList.remove('show');
      this.msgTimer = 0;
    }
  }

  /** How fast against the wave, how high on it, how near a fall. Shape and words say the same as the colours. */
  private showGauges(g: Gauges, now: number): void {
    const dt = Math.min(0.1, (now - this.lastT) / 1000);
    this.lastT = now;
    document.body.classList.toggle('can-return', g.canReturn);
    document.body.classList.toggle('has-rope', g.rope !== null);
    document.body.classList.toggle('on-rope', g.rope === 'held' || g.rope === 'ready');
    document.body.classList.toggle('rope-ready', g.rope === 'ready');
    this.gaugesEl.classList.toggle('hidden', !g.risk);
    this.rampEl.classList.toggle('hidden', !g.ramp);
    this.tipEl.textContent = g.tip;
    const s = g.speed;
    this.speedEl.classList.toggle('off', !s);
    if (s) {
      const at = (v: number) => 100 * Math.min(1, Math.max(0, (v - s.lo) / (s.hi - s.lo)));
      this.speedOk.style.left = `${at(s.okLo)}%`;
      this.speedOk.style.width = `${at(s.okHi) - at(s.okLo)}%`;
      this.speedZero.style.left = `${at(0)}%`;
      this.speedNeedle.style.left = `${at(s.v)}%`;
      const [lo, mid, hi] = this.speedText;
      const state = s.v < s.okLo ? 'slow' : s.v > s.okHi ? 'fast' : 'good';
      this.speedEl.dataset.state = state;
      lo.textContent = t(s.edge ? 'foam behind' : 'too slow');
      hi.textContent = t(s.edge ? 'too far ahead' : 'too fast');
      // A section closing out runs faster than any board: past the end of the scale the number says no more.
      const kmh = Math.min(20, Math.max(-20, Math.round(3.6 * s.v)));
      mid.textContent = `${kmh > 0 ? '+' : ''}${kmh} km/h`;
    }
    const r = g.risk;
    if (r) {
      // Up at once, down slowly, or it flickers with every ripple.
      const was = this.risk;
      this.risk = Math.max(r.max, this.risk - 1.2 * dt);
      const level = this.risk > 0.7 ? 'bad' : this.risk > 0.35 ? 'warn' : 'safe';
      if (r.max >= this.risk || !this.shownCause) this.shownCause = r.cause;
      this.riskEl.dataset.level = level;
      this.riskEl.style.setProperty('--risk', `${Math.round(100 * this.risk)}%`);
      this.riskText.textContent = level === 'safe' ? t('Safe') : t(RISKS[this.shownCause].name);
      this.riskPath.setAttribute('d', level === 'safe' ? 'M4 12 l5 5 L19 6' : RISKS[this.shownCause].path);
      if (was <= 0.7 && this.risk > 0.7 && document.body.classList.contains('touch-device')) navigator.vibrate?.(30);
    } else this.risk = 0;
    if (g.ramp) {
      this.rampEl.style.setProperty('--low', `${Math.round(100 * Math.min(0.67, g.ramp.low))}%`);
      this.rampDot.style.bottom = `${Math.round(100 * Math.min(1, g.ramp.r))}%`;
    }
  }

  flash(text: string, ms = 3000): void {
    this.msgEl.textContent = text;
    this.msgEl.classList.add('show');
    this.msgEl.classList.toggle('long', text.length > 70);
    this.msgTimer = performance.now() + ms;
  }

  /** Wave-over card. A wipeout ends the run: `run` carries its totals and the card asks for a name for the leaderboard. */
  showEnd(reason: EndReason, points: number, rideTime: number, run: RunResult | null): void {
    const wipe = WIPEOUTS.includes(reason);
    this.endCard.innerHTML = `
      <h2 class="${wipe ? 'bad' : 'good'}">${t(END_TITLES[reason])}</h2>
      <p>${rideTime > 0 ? t('Ride {s} s · ', { s: rideTime.toFixed(1) }) : ''}<b>+${points}</b> ${t('points')}</p>`;
    const go = document.createElement('p');
    go.className = 'go';
    go.textContent = t('Press any key or tap to paddle back out');
    if (!run) {
      this.endCard.appendChild(go);
      this.endCard.classList.remove('hidden');
      return;
    }
    if (this.nameGiven) {
      const p = document.createElement('p');
      p.className = 'run';
      p.textContent = t('Run over: {waves} {wave} · {points} points', { waves: run.waves, wave: t(run.waves === 1 ? 'wave' : 'waves'), points: run.points });
      this.endCard.appendChild(p);
      if (run.waves > 0) submitScore(this.playerName, run).catch(() => undefined);
      go.textContent = t('Paddling back out');
      this.endCard.appendChild(go);
      this.endCard.classList.remove('hidden');
      this.quickRestart = true;
      return;
    }
    this.awaitingName = true;
    const form = document.createElement('form');
    form.className = 'run-form';
    form.innerHTML = `
      <p class="run">${t('Run over: <b>{waves}</b> {wave} · <b>{points}</b> points without falling', { waves: run.waves, wave: t(run.waves === 1 ? 'wave' : 'waves'), points: run.points })}</p>
      <div class="row"><label>${t('Your name')} <input id="hud-name" maxlength="24" autocomplete="off" spellcheck="false"></label>
        <button type="submit">${t('Save score')}</button><button type="button" id="hud-skip" class="mini">${t('Skip')}</button></div>
      <p class="small" id="hud-run-note"></p>`;
    for (const ev of ['pointerdown', 'click', 'keydown', 'keyup', 'touchstart']) form.addEventListener(ev, (e) => e.stopPropagation());
    const nameEl = form.querySelector<HTMLInputElement>('#hud-name')!;
    const note = form.querySelector<HTMLElement>('#hud-run-note')!;
    nameEl.value = this.playerName;
    const finish = (highlight: number | null, ranks?: Record<string, number>) => {
      this.awaitingName = false;
      form.remove();
      if (ranks) {
        const p = document.createElement('p');
        p.className = 'run';
        p.textContent = t('Saved for {name}: #{day} today · #{week} this week · #{month} this month · #{all} all time', { name: this.playerName, ...ranks });
        this.endCard.appendChild(p);
      }
      this.endCard.appendChild(this.endBoard.root);
      this.endBoard.show('day', highlight);
      this.endCard.appendChild(go);
    };
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const name = nameEl.value.trim().slice(0, 24);
      if (!name) {
        nameEl.focus();
        return;
      }
      this.playerName = name;
      this.nameGiven = true;
      savePlayerName(name);
      note.textContent = t('Saving…');
      for (const b of form.querySelectorAll('button')) b.disabled = true;
      submitScore(name, run)
        .then((res) => finish(res.id, res.rank))
        .catch(() => {
          note.textContent = t('Could not reach the server, score not saved.');
          for (const b of form.querySelectorAll('button')) b.disabled = false;
        });
    });
    form.querySelector('#hud-skip')!.addEventListener('click', () => finish(null));
    this.endCard.appendChild(form);
    this.endCard.classList.remove('hidden');
    setTimeout(() => nameEl.focus(), 50);
  }

  hideEnd(): void {
    this.awaitingName = false;
    this.quickRestart = false;
    this.endCard.classList.add('hidden');
  }

  get element(): HTMLElement {
    return this.root;
  }
}
