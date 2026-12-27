// The game without its pictures: waves, board and the rules laid over them. It advances in fixed steps
// and knows nothing of frame rate or graphics quality, so the same keys give the same ride everywhere.

import { Board, type Cause, type Controls } from './board';
import type { Conditions } from './conditions';
import { JetSki, type Outlook } from './jetski';
import {
  STEP,
  WaveScheduler,
  breakAge,
  breakEdge,
  crestAt,
  heightAt,
  sampleWater,
  smoothstep,
  type SpotConfig,
  type Wave,
} from './wave';

export type EndReason = Cause | 'overback' | 'faded' | 'shore';
export const WIPEOUTS: EndReason[] = ['pearl', 'rail', 'lip', 'balance'];

/** Where the session is held: past these the paddler goes no further. */
const X_MAX = 100;
const Z_IN = 40;
/** A ride that gets this far in has used up its wave. */
const RIDE_IN_Z = 34;
/** A wave smaller than this has no ride left in it. */
const FADE_H = 0.35;
/** Seconds after being put into the lineup. */
const GRACE = 4;
/** Shorter than this (s) it was a push rather than a ride. */
const BRIEF = 4;

export interface Ride {
  wave: Wave;
  /** Which way along the crest: +x or -x. */
  dir: 1 | -1;
  time: number;
  points: number;
  /** Seconds on whitewater rather than on the face. */
  foamTime: number;
}

/** How a wave that went by had been met: enough to say why it left you behind. */
interface Try {
  wave: Wave;
  /** Best share of the wave's speed, most slope felt, and how far (rad) off its push the board pointed. */
  ratio: number;
  short: number;
  slope: number;
  off: number;
  paddled: boolean;
  foam: boolean;
}

export type SimEvent =
  | { kind: 'ride'; dir: 1 | -1 }
  | { kind: 'missed'; why: 'small' | 'flat' | 'aim' | 'idle' | 'slow' | 'foam' | 'let go'; short: number; set: boolean }
  | { kind: 'tow'; what: 'coming' | 'grab' | 'late' | 'early' | 'off' | 'go' | 'torn' }
  | { kind: 'end'; reason: EndReason; wave: Wave | null };

export class Sim {
  readonly waves: WaveScheduler;
  readonly board = new Board();
  /** The jet ski, at spots that have one. */
  ski: JetSki | null = null;
  conditions: Conditions;
  /** Rides are only looked for, and falls only count, while playing. */
  live = false;
  ride: Ride | null = null;
  events: SimEvent[] = [];
  /** Until then a fall does not count: whoever is put back into the lineup gets a moment to look around. */
  private safeUntil = 0;
  private keep = 0;
  private tries = new Map<number, Try>();
  private lastHeading = 0;

  constructor(spot: SpotConfig, conditions: Conditions) {
    this.conditions = conditions;
    this.waves = new WaveScheduler(spot, conditions);
    this.toLineup(0);
  }

  get t(): number {
    return this.waves.t;
  }

  /** Where to wait: just outside the spot where the coming set wave breaks, or where the biggest would. */
  get lineupZ(): number {
    const w = this.waves;
    const next = w.nextSetWave(0, w.breakZ);
    return this.waitFor(next ? next.height : 1.1 * w.spot.maxHeight);
  }

  /** Where to sit for a wave of this height. */
  waitFor(height: number): number {
    return this.waves.breaksAt(height) - 10;
  }

  private sample = (x: number, z: number, out: Parameters<typeof sampleWater>[4]) => {
    const w = sampleWater(this.waves.waves, x, z, this.waves.t - this.lag, out);
    w.ux += this.conditions.current;
    return w;
  };
  private lag = 0;

  start(conditions: Conditions): void {
    this.conditions = conditions;
    this.waves.reset(conditions);
    this.board.fatigue = 0;
    this.live = true;
    this.toLineup(0);
  }

  toLineup(x: number): void {
    this.safeUntil = this.t + GRACE;
    this.ride = null;
    this.keep = 0;
    this.tries.clear();
    this.board.place(x, this.lineupZ, Math.PI, this.sample);
    this.ropeT = -9;
    this.ski = this.waves.spot.tow ? (this.ski ?? new JetSki()) : null;
    this.ski?.place(this.board, this.sample);
  }

  /** What the pilot of the jet ski sees. */
  private readonly outlook: Outlook = ((sim: Sim) => ({
    get waves() {
      return sim.waves.waves;
    },
    breaksAt: (h: number) => sim.waves.breaksAt(h),
    get biggest() {
      return sim.waves.spot.maxHeight;
    },
    get riding() {
      return !!sim.ride;
    },
    get lastPeakX() {
      return sim.waves.lastSetPeakX;
    },
    nextSetWave: (x: number, z: number) => sim.waves.nextSetWave(x, z),
  }))(this);

  /** When a hand last closed or opened on the rope: a double tap, or a key still being pumped, is not another. */
  private ropeT = -9;

  /** The one tap: takes the handle of the tow rope, or lets it go. */
  tapRope(): void {
    const { ski } = this;
    if (!ski || !this.live || this.ride || this.t - this.ropeT < 0.4) return;
    if (ski.held) {
      this.ropeT = this.t;
      const what = ski.ready ? 'go' : ski.state === 'bail' ? 'late' : ski.state === 'whip' ? 'early' : 'off';
      ski.letGo();
      // What the rope did for them is no try of their own.
      this.tries.clear();
      this.events.push({ kind: 'tow', what });
    } else if (ski.inReach(this.board)) {
      this.ropeT = this.t;
      ski.grab();
      this.events.push({ kind: 'tow', what: 'grab' });
    } else {
      ski.asked = true;
      this.events.push({ kind: 'tow', what: 'coming' });
    }
  }

  /** One step of the waves alone: for catching up with a session that is already under way. */
  skip(): void {
    this.waves.step();
  }

  /** One step with nobody playing: the waves go by and the board stays where it is. */
  idle(): void {
    this.waves.step();
    this.lag = 0;
    this.waves.setLag(0);
    // The place to wait depends on the coming wave: drift there.
    const { x, z } = this.board;
    this.board.place(x, z + Math.max(-0.02, Math.min(0.02, this.lineupZ - z)), Math.PI, this.sample);
    this.ski?.step(this.board, this.outlook, this.sample);
  }

  /** One wave step, two of the board. */
  step(ctl: Controls): void {
    this.waves.step();
    const b = this.board;
    const { ski } = this;
    for (const lag of [STEP / 2, 0]) {
      this.lag = lag;
      this.waves.setLag(lag);
      b.step(ski?.held ? { ...ctl, power: false, tow: ski.pull(b) } : ctl, this.sample);
      if (b.fell && this.t < this.safeUntil) b.calm();
      if (b.fell && this.live) {
        this.finish(b.fell);
        return;
      }
    }
    // The water turns to treacle over the last metres before the limits.
    b.x = hem(b.x, b.vx, -X_MAX, X_MAX);
    b.z = hem(b.z, b.vz, this.waves.spawnZ + 32, Z_IN);
    if (ski) {
      const had = ski.held;
      ski.step(b, this.outlook, this.sample);
      if (ski.held && !had) {
        this.ropeT = this.t;
        this.events.push({ kind: 'tow', what: 'grab' });
      }
      if (ski.torn) this.events.push({ kind: 'tow', what: 'torn' });
    }
    if (!this.live) return;
    if (ski?.held) this.tries.clear();
    else if (this.ride) this.score(this.ride);
    else this.watch(ctl);
    this.lastHeading = b.heading;
  }

  private finish(reason: EndReason): void {
    this.live = false;
    if (this.ski?.held) this.ski.letGo();
    if (this.ski) this.ski.asked = false;
    this.events.push({ kind: 'end', reason, wave: this.ride?.wave ?? this.board.water.wave });
  }

  /** Is the wave carrying the board? A label for camera, score and sound: no force reads it. */
  private watch(ctl: Controls): void {
    const b = this.board;
    const o = b.water;
    const w = o.wave;
    if (w && o.front) {
      let tr = this.tries.get(w.id);
      if (!tr) this.tries.set(w.id, (tr = { wave: w, ratio: 0, short: 9, slope: 0, off: Math.PI, paddled: false, foam: false }));
      const slope = b.push / 9.81;
      if (slope > 0.05) {
        tr.ratio = Math.max(tr.ratio, b.vz / o.c);
        tr.short = Math.min(tr.short, o.c - b.vz);
        tr.off = Math.min(tr.off, Math.abs(wrap(b.pushDir - b.heading)));
        if (ctl.power || ctl.fore > 0) tr.paddled = true;
      }
      tr.slope = Math.max(tr.slope, slope);
      if (o.foam > 0.5) tr.foam = true;
    }
    const carried = w && o.front && o.H > FADE_H + 0.05 && o.r > 0.05 && o.r < 0.98 && b.vz >= 0.97 * o.c && Math.cos(b.heading) * b.vz + Math.sin(b.heading) * b.vx > 0.5 * b.vz;
    this.keep = carried ? this.keep + STEP : 0;
    if (w && this.keep > 0.25 && b.z < RIDE_IN_Z - 8) {
      const dir = Math.abs(b.vx) > 0.6 ? sign(b.vx) : w.peel || sign(b.x - w.peakX);
      this.ride = { wave: w, dir, time: 0, points: 0, foamTime: 0 };
      this.keep = 0;
      if (this.ski) this.ski.asked = false;
      this.tries.delete(w.id);
      this.events.push({ kind: 'ride', dir });
      return;
    }
    for (const [id, tr] of this.tries) {
      const v = tr.wave;
      if (crestAt(v, b.x) < b.z + 1.5) continue;
      this.tries.delete(id);
      const H = heightAt(v, b.x);
      const why = !v.isSet || H < 0.45 ? 'small' : tr.foam ? 'foam' : !tr.paddled ? 'idle' : tr.slope < 0.17 ? 'flat' : tr.off > 0.6 ? 'aim' : 'slow';
      this.events.push({ kind: 'missed', why, short: tr.short, set: v.isSet });
    }
  }

  private score(r: Ride): void {
    const b = this.board;
    const w = r.wave;
    r.time += STEP;
    if (Math.abs(b.vx) > 0.8) r.dir = sign(b.vx);
    const H = heightAt(w, b.x);
    const o = b.water;
    const foam = o.wave === w ? o.foam : 0;
    if (foam > 0.5) r.foamTime += STEP;
    // Close to the breaking edge pays best, turns pay on top, whitewater hardly at all.
    const edge = breakEdge(w, b.x, r.dir);
    const near = edge === null ? 0 : 1 - smoothstep(2, 12, Math.abs(b.x - edge));
    const turned = Math.abs(wrap(b.heading - this.lastHeading));
    r.points += (STEP * H * (2 + 1.35 * near) + turned * H * 1.5) * (1 - 0.75 * foam);
    const behind = crestAt(w, b.x) - b.z;
    if (behind > 1.2 || H < FADE_H) {
      // Picked up for a moment and let go again: nothing has ended, the next wave is on its way.
      if (r.time < BRIEF) {
        this.ride = null;
        this.events.push({ kind: 'missed', why: H < 0.45 ? 'small' : 'let go', short: 0, set: w.isSet });
      } else this.finish(H < 0.5 ? 'faded' : 'overback');
    }
    else if (b.z > RIDE_IN_Z) this.finish('shore');
  }

  /** Rider's speed along the crest less that of the breaking edge behind them (m/s): below 0 it is catching up. */
  lead(): { gap: number; edge: number } | null {
    const r = this.ride;
    if (!r) return null;
    const e = breakEdge(r.wave, this.board.x, r.dir);
    if (e === null) return null;
    return { gap: (this.board.x - e) * r.dir, edge: e };
  }

  /** Seconds until the stretch the rider is heading for breaks, if it does so before they get there. */
  closing(): number {
    const r = this.ride;
    if (!r) return 9;
    const b = this.board;
    let worst = 9;
    for (const s of [0.6, 1.2, 1.8, 2.4]) {
      const x = b.x + r.dir * Math.max(2, Math.abs(b.vx)) * s;
      const left = -breakAge(r.wave, x);
      if (left < s && breakAge(r.wave, b.x) < 0) worst = Math.min(worst, s);
    }
    return worst;
  }
}

/** Takes back what a step moved towards a limit nearby. */
function hem(p: number, v: number, lo: number, hi: number): number {
  const room = v > 0 ? hi - p : p - lo;
  return p - v * STEP * (1 - smoothstep(0, 4, room));
}

export function wrap(a: number): number {
  return a - 2 * Math.PI * Math.round(a / (2 * Math.PI));
}

function sign(v: number): 1 | -1 {
  return v < 0 ? -1 : 1;
}
