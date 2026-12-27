// Keeps the frame rate up while playing: when frames run long it gives up pixels first, then half the
// spray, then the drops on the lens, and takes them back once there is room again.

const TARGET = 1000 / 60;
/** A reading is taken over this many frames, or this long (ms) when they are slow. */
const FRAMES = 90;
const WINDOW = 1500;
/** A gap this long (ms) is a hidden tab or a page still loading, not a slow frame. */
const PAUSE = 250;
const SETTLE = 1000;
const HOLD = 20000;
/** Frames come in whole screen refreshes, so one step down may show no gain yet; this many without any mean a cap. */
const PATIENCE = 4;
/** A frame this long (ms) missed a refresh; more than this share of them shows as the motion surging, whatever the mean. */
const MISSED = 1.4 * TARGET;
const MISSES = 0.04;

export interface Level {
  pixelRatio: number;
  spray: number;
  lens: boolean;
}

export class Adaptive {
  private readonly ladder: Level[] = [];
  private at = 0;
  private sum = 0;
  private count = 0;
  private missed = 0;
  private slow = 0;
  private quick = 0;
  private now = 0;
  private quietUntil = SETTLE;
  private changedAt = -HOLD;
  private wentUp = false;
  /** Best level still worth trying, and how often the climb had to be undone. */
  private top = 0;
  private reversals = 0;
  /** Level and frame time when the present way down began; null once it has paid off. */
  private from: { at: number; ms: number } | null = null;
  private fine = 0;
  private done = false;
  private readonly apply: (l: Level) => void;
  private readonly tooSlow: () => void;

  /** `tooSlow` is called once if even the lowest level is well short of the target. */
  constructor(max: number, min: number, apply: (l: Level) => void, tooSlow: () => void) {
    this.apply = apply;
    this.tooSlow = tooSlow;
    for (let r = max; ; r *= 0.85) {
      this.ladder.push({ pixelRatio: Math.max(min, r), spray: 1, lens: true });
      if (r <= min) break;
    }
    this.ladder.push({ pixelRatio: min, spray: 0.5, lens: true }, { pixelRatio: min, spray: 0.5, lens: false });
  }

  get level(): Level {
    return this.ladder[this.at];
  }

  /** ms since the last frame. */
  frame(ms: number): void {
    if (this.done) return;
    this.now += ms;
    if (ms > PAUSE) {
      this.sum = this.count = this.missed = 0;
      this.quietUntil = this.now + SETTLE;
      return;
    }
    if (this.now < this.quietUntil) return;
    this.sum += ms;
    this.count++;
    if (ms > MISSED) this.missed++;
    if (this.count < FRAMES && this.sum < WINDOW) return;
    const mean = this.sum / this.count;
    const misses = this.missed / this.count;
    this.sum = this.count = this.missed = 0;
    const slow = mean > 1.25 * TARGET || misses > MISSES;
    this.slow = slow ? this.slow + 1 : 0;
    this.fine = slow ? 0 : this.fine + 1;
    this.quick = mean < 1.05 * TARGET && misses < MISSES / 4 ? this.quick + 1 : 0;
    const last = this.ladder.length - 1;
    if (this.from && (mean < 0.92 * this.from.ms || this.fine >= 2)) this.from = null;
    if (this.slow >= 2) {
      if (this.from && (this.at - this.from.at >= PATIENCE || this.at === last)) {
        // Nothing gained all the way down: something else holds the frame rate, so give the pixels back.
        // Unless pixels did help before, or no cap is that low: then this is all the device can do.
        if (this.from.at > 0 || mean > 2.2 * TARGET) this.tooSlow();
        this.move(this.from.at - this.at);
        this.done = true;
      } else if (this.at < last) {
        if (this.wentUp && this.now - this.changedAt < HOLD) {
          this.top = this.at + 1;
          if (++this.reversals >= 3) this.done = true;
        } else this.from ??= { at: this.at, ms: mean };
        this.move(1);
        this.wentUp = false;
      } else {
        this.done = true;
        if (mean > 1.6 * TARGET) this.tooSlow();
      }
    } else if (this.quick >= 8 && this.at > this.top && this.now - this.changedAt > HOLD) {
      this.from = null;
      this.move(-1);
      this.wentUp = true;
    }
  }

  private move(by: number): void {
    this.at += by;
    this.slow = this.quick = this.fine = 0;
    this.changedAt = this.now;
    this.quietUntil = this.now + SETTLE;
    this.apply(this.level);
  }
}
