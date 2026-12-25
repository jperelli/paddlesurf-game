// The jet ski that tows into waves too fast to paddle for, with a pilot who knows the spot. The rope pulls
// the board like any other force, so the wave is caught, or not, by the same rules as under a paddle.
// See docs/physics/tow-in.md. Knows nothing of how it is drawn.

import { G, breakAge, crestAt, newColumn, newWater, smoothstep, waveColumn, type Wave } from './wave';
import { BOARD_STEP, type Board, type Sampler } from './board';

/** From the hook on the stern to the handle (m). */
export const ROPE = 10;
/** The hook, behind the middle of the hull, and its height over the water (m). */
export const HOOK_BACK = 1.6;
/** How near (m) the ski has to be for the handle to be in reach. */
const REACH = 16;
/** Stretch: pull (m/s²) per metre, and per m/s; and the most that arms hold on to. */
const ROPE_K = 9;
const ROPE_C = 4;
const PULL_MAX = 7;
/** The most a rider brakes (m/s²) to keep the rope tight. */
const HOLD_BACK = 2.5;
/** The driver takes up the slack no faster than this (m/s²), and turns no faster than that (rad/s). */
const GO = 4.6;
const GO_LIGHT = 7;
const SLOW = 4;
const TURN = 1.25;
const V_MAX = 21;
/** Waits this far (m) outside where the biggest waves break. */
const OUTSIDE = 32;
/** Runs this far (m) ahead of the crest until it stands up. */
const AHEAD = 13;
/** Further to the side (m) than this the wave is left to go by. */
const FAR_SIDE = 32;
/** Has the rider on the steep of the wave this long (s) before it breaks. */
const NEAR = 4;

export type SkiState = 'near' | 'coming' | 'out' | 'wait' | 'whip' | 'bail' | 'leave';

const clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);
const wrap = (a: number) => a - 2 * Math.PI * Math.round(a / (2 * Math.PI));

/** What the pilot looks at. */
export interface Outlook {
  waves: Wave[];
  /** Where a wave of this height breaks. */
  breaksAt: (height: number) => number;
  /** Height of the biggest waves, and where the last one had its peak. */
  biggest: number;
  lastPeakX: number;
  nextSetWave: (x: number, z: number) => Wave | undefined;
  /** A wave is carrying the rider. */
  riding: boolean;
}

export class JetSki {
  x = 0;
  z = 0;
  y = 0;
  heading = Math.PI;
  pitch = 0;
  roll = 0;
  /** Speed (m/s) over the ground along its heading, and throttle 0..1 for the jet. */
  v = 0;
  gas = 0;
  state: SkiState = 'near';
  /** The rider has the handle. */
  held = false;
  /** Tapped while the ski was still on its way: takes the handle as soon as it comes by. */
  asked = false;
  /** Tension of the rope, 0 slack .. 1 as much as arms hold. */
  tension = 0;
  /** The wave the tow is for, and the side of its peak: +1 towards +x. */
  wave: Wave | null = null;
  side: 1 | -1 = 1;
  /** The moment to let go: the wave carries the rider by itself. */
  ready = false;
  /** Set in the step in which the handle was pulled out of the rider's hands. */
  torn = false;
  private water = newWater();
  private readonly col = newColumn();
  private skip = new Set<number>();

  /** Beside a rider at rest. */
  place(b: Board, sample: Sampler): void {
    this.x = b.x + 5.5;
    this.z = b.z - 2;
    this.heading = Math.PI;
    this.v = this.gas = this.tension = this.pitch = this.roll = 0;
    this.state = 'near';
    this.held = this.asked = this.ready = false;
    this.wave = null;
    this.skip.clear();
    this.y = sample(this.x, this.z, this.water).y;
  }

  get hookX(): number {
    return this.x - Math.sin(this.heading) * HOOK_BACK;
  }

  get hookZ(): number {
    return this.z - Math.cos(this.heading) * HOOK_BACK;
  }

  /** The handle is within reach, or the rope can be thrown. */
  inReach(b: Board): boolean {
    return !this.held && (this.state === 'near' || this.state === 'coming') && Math.hypot(this.x - b.x, this.z - b.z) < REACH;
  }

  grab(): void {
    this.held = true;
    this.asked = this.ready = false;
    this.state = 'out';
    this.wave = null;
    this.skip.clear();
  }

  letGo(): void {
    this.held = this.ready = false;
    this.tension = 0;
    // With a wave behind it goes off over the shoulder, else it stays about.
    this.state = this.state === 'whip' || this.state === 'bail' ? 'leave' : 'coming';
  }

  /** The rope between two board steps: what it does to the board (m/s²), along x and z. */
  pull(b: Board): { x: number; z: number; way: number } | null {
    this.tension = 0;
    if (!this.held) return null;
    const dx = this.hookX - b.x;
    const dz = this.hookZ - b.z;
    const d = Math.hypot(dx, dz) || 1;
    const ux = dx / d;
    const uz = dz / d;
    const over = d - ROPE;
    const way = Math.atan2(dx, dz);
    const rate = (Math.sin(this.heading) * this.v - b.vx) * ux + (Math.cos(this.heading) * this.v - b.vz) * uz;
    if (over <= 0) {
      // Catching up with the ski, the rider drags the tail to keep the rope from going slack.
      const f = -Math.min(HOLD_BACK, 1.4 * Math.max(0, -0.2 - rate)) * smoothstep(2, 5, b.V);
      return { x: (f * b.vx) / (b.V || 1), z: (f * b.vz) / (b.V || 1), way };
    }
    const f = clamp(ROPE_K * over + ROPE_C * rate, 0, PULL_MAX) * smoothstep(0, 0.15, over);
    this.tension = f / PULL_MAX;
    return { x: f * ux, z: f * uz, way };
  }

  step(b: Board, look: Outlook, sample: Sampler): void {
    const dt = 2 * BOARD_STEP;
    this.torn = this.ready = false;
    // A wave that has run up the beach is gone for good.
    if (this.wave && !look.waves.includes(this.wave)) {
      this.wave = null;
      if (this.state === 'whip') this.state = 'bail';
    }
    let tx = this.x;
    let tz = this.z;
    let speed = 0;
    const wave = look.nextSetWave(b.x, b.z);
    const gapTo = Math.hypot(this.x - b.x, this.z - b.z);
    const waitZ = look.breaksAt(look.biggest) - OUTSIDE;
    switch (this.state) {
      case 'near':
      case 'coming': {
        // Alongside, on the side it happens to be, a little further out; behind the wave while one carries them.
        const s = this.x >= b.x ? 1 : -1;
        const w = this.wave;
        if (w && !look.riding && crestAt(w, b.x) > b.z + 3) this.wave = null;
        const back = look.riding || this.wave;
        tx = b.x + 5.5 * s;
        tz = b.z - (back ? 40 : 2.5);
        const far = Math.hypot(tx - this.x, tz - this.z);
        speed = far < 1.2 ? 0 : Math.min(this.state === 'near' && far < 9 ? 3 : 15, 0.7 * far);
        if (gapTo < 9) this.state = 'near';
        else if (gapTo > REACH) this.state = 'coming';
        break;
      }
      case 'out': {
        // Out to sea, past the place to wait; then round, to face the beach with the rider behind.
        tx = clamp(this.goalX(wave, look), -70, 70);
        tz = waitZ - 14;
        speed = wave && b.z - crestAt(wave, b.x) < 14 ? 6 : 9;
        if (this.z < waitZ - 9) this.state = 'wait';
        break;
      }
      case 'wait': {
        tx = this.x;
        tz = this.z + 12;
        // Round first; then only as fast as keeps the rope from going slack over the rider.
        const facing = Math.cos(this.heading);
        speed = facing < 0.8 ? 4.5 : gapTo < ROPE + HOOK_BACK - 0.4 ? 1.5 : 0;
        const w = this.choose(b, look, facing > 0.4 && Math.abs(b.heading) < 1.1);
        // Every wave that goes under carries them in a little.
        if (this.state === 'wait' && b.z > waitZ + 9 && !(w && b.z - crestAt(w, b.x) < 45)) this.state = 'out';
        break;
      }
      case 'whip':
        speed = this.whip(b);
        tx = this.x + this.aimX;
        tz = this.z + this.aimZ;
        break;
      case 'bail':
      case 'leave': {
        // Whoever still hangs on when the ski turns off gets the handle torn out of their hands.
        if (this.held && this.tension > 0.5 && Math.cos(Math.atan2(this.hookX - b.x, this.hookZ - b.z) - Math.atan2(b.vx, b.vz)) < 0.35) {
          this.letGo();
          this.torn = true;
        }
        // Along the shoulder until out of the way of the breaking part, then back out over it.
        const w = this.wave;
        const s = this.side;
        const safe = !w || crestAt(w, this.x) > this.z + 4;
        if (safe) {
          this.state = this.held ? 'out' : 'coming';
          if (this.held) this.wave = null;
          break;
        }
        const free = w ? -breakAge(w, this.x) : 9;
        const over = Math.abs(this.x - (w?.peakX ?? this.x)) > 38 || free > 4;
        speed = this.held ? 15 : V_MAX;
        tx = this.x + s * 10;
        tz = this.z + (over ? -8 : 7);
        if (Math.abs(this.x) > 105) tx = this.x;
        break;
      }
    }
    this.drive(tx, tz, this.held ? Math.min(speed, Math.max(this.state === 'bail' ? 7 : 0, this.taken(b))) : speed, dt, sample);
    if (this.asked && this.inReach(b)) this.grab();
  }

  private aimX = 0;
  private aimZ = 1;

  /** Where along the beach the rider should come down: on the shoulder of the wave, or about where the last one was. */
  private goalX(w: Wave | undefined, look: Outlook): number {
    if (!w || this.skip.has(w.id)) return look.lastPeakX + 9 * this.side;
    return w.peakX + 9 * (w.peel || this.side);
  }

  /** Is this the wave, and is it time to go? */
  private choose(b: Board, look: Outlook, set: boolean): Wave | undefined {
    const w = look.nextSetWave(b.x, b.z);
    if (!w || this.skip.has(w.id)) return w;
    const c = waveColumn(w, b.x, this.col);
    const gap = b.z - c.cz - c.D;
    // From a standstill the wave gains on them until they are as fast as it is.
    const lost = (c.c * c.c) / 9 + AHEAD + 6;
    if (gap > lost) return w;
    const side = w.peel || (b.x >= w.peakX ? 1 : -1);
    if (gap < 0.6 * lost || Math.abs(w.peakX + 9 * side - b.x) > FAR_SIDE) {
      this.skip.add(w.id);
      return w;
    }
    if (!set) return w;
    this.wave = w;
    this.side = side;
    this.state = 'whip';
    return w;
  }

  /** The most speed (m/s) that does not tear the handle out of the rider's hands: no more than a bit over theirs. */
  private taken(b: Board): number {
    const dx = this.hookX - b.x;
    const dz = this.hookZ - b.z;
    const d = Math.hypot(dx, dz) || 1;
    const along = (b.vx * dx + b.vz * dz) / d;
    // While there is slack it creeps until the rope is tight.
    return Math.max(1.5 + clamp(1.6 * (ROPE - 0.3 - d), 0, 4), along + 2.4 - 1.5 * clamp(d - ROPE - 0.3, 0, 1.5));
  }

  /** Along with the wave, so that it comes up under the rider as it stands up; returns the speed. */
  private whip(b: Board): number {
    const w = this.wave!;
    const c = waveColumn(w, b.x, this.col);
    const crest = c.cz + c.D;
    const gap = b.z - crest;
    const until = -c.age;
    // At first well ahead of it, then on the upper half of the front.
    const want = AHEAD + (Math.min(AHEAD, 0.55 / c.kf) - AHEAD) * (1 - smoothstep(NEAR, NEAR + 4.5, until));
    const s = this.side;
    this.ready = b.water.wave === w && b.water.front && b.push > 0.16 * G && b.vz > 0.86 * c.c && until < NEAR + 2;
    // Past the peak and moving on along the shoulder, away from where it breaks.
    const line = w.peakX + s * (11 + 8 * (1 - smoothstep(1, 5, until)));
    const vx = clamp(0.45 * (line - b.x), -7, 7) + s * 5 * (1 - smoothstep(0.5, 3, until));
    const vz = c.c + clamp(0.9 * (want - gap), -1.4, 5);
    this.aimX = vx;
    this.aimZ = vz;
    // Too late for this one: off to the side, or both end up under the lip.
    const mine = -breakAge(w, this.x);
    if (gap < -2 || until < -0.6 || mine < 0.3 || c.amp < 1) {
      this.state = 'bail';
      this.ready = false;
    }
    return Math.hypot(vx, vz);
  }

  /** Steers and throttles towards a point, within what the ski can do, and lies on the water. */
  private drive(tx: number, tz: number, speed: number, dt: number, sample: Sampler): void {
    const dx = tx - this.x;
    const dz = tz - this.z;
    let dv = speed - this.v;
    if (Math.hypot(dx, dz) > 0.3 && speed > 0) {
      const off = wrap(Math.atan2(dx, dz) - this.heading);
      // No jet, no steering.
      const rate = Math.min(TURN, 0.35 + 0.35 * this.v, 9 / Math.max(1, this.v));
      const turn = clamp(3 * off, -rate, rate);
      this.heading = wrap(this.heading + turn * dt);
      this.roll += (-0.32 * turn * smoothstep(1, 7, this.v) - this.roll) * Math.min(1, 5 * dt);
    } else this.roll -= this.roll * Math.min(1, 3 * dt);
    const go = (this.held ? GO : GO_LIGHT) * dt;
    dv = clamp(dv, -SLOW * dt, go);
    this.v = Math.max(0, this.v + dv);
    this.gas += (clamp(dv / go + 0.04 * this.v, 0, 1) - this.gas) * Math.min(1, 6 * dt);
    const fx = Math.sin(this.heading);
    const fz = Math.cos(this.heading);
    this.x += fx * this.v * dt;
    this.z += fz * this.v * dt;
    // Height and lie from the water at bow and stern; at speed the bow comes up and it skips over the small stuff.
    const bow = sample(this.x + 1.2 * fx, this.z + 1.2 * fz, this.water).y;
    const stern = sample(this.x - 1.2 * fx, this.z - 1.2 * fz, this.water).y;
    const plane = smoothstep(4, 10, this.v);
    this.y += (0.5 * (bow + stern) + 0.1 * plane - this.y) * Math.min(1, 14 * dt);
    const lie = Math.atan2(bow - stern, 2.4) + 0.05 * plane + 0.12 * clamp(dv / go, 0, 1) * (1 - plane);
    this.pitch += (lie - this.pitch) * Math.min(1, 10 * dt);
  }
}
