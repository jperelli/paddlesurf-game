import * as THREE from 'three';

/** Side (m) of the square of water around the board that remembers its wake, and cells along it. */
export const WAKE_SIZE = 25.6;
const N = 128;
const CELL = WAKE_SIZE / N;
/** Seconds for the froth to thin out to a third. */
const LIFE = 1.7;
/** Seconds between two steps of the fading. */
const STEP = 1 / 30;

const wrap = (i: number) => ((i % N) + N) % N;

/**
 * Froth stirred up by the board, as a map of the water around it that the sea shader turns into foam.
 * Every spot of water has its fixed cell; the map repeats, and cells are wiped as the board brings new water into reach.
 */
export class Wake {
  readonly texture: THREE.DataTexture;
  private readonly bytes = new Uint8Array(N * N);
  private a = new Float32Array(N * N);
  private b = new Float32Array(N * N);
  private lastX = Number.NaN;
  private lastZ = Number.NaN;
  /** First column and row in reach. */
  private i0 = 0;
  private j0 = 0;
  private acc = 0;

  constructor() {
    this.texture = new THREE.DataTexture(this.bytes, N, N, THREE.RedFormat);
    this.texture.wrapS = this.texture.wrapT = THREE.RepeatWrapping;
    this.texture.magFilter = this.texture.minFilter = THREE.LinearFilter;
    this.texture.needsUpdate = true;
  }

  clear(): void {
    this.a.fill(0);
    this.bytes.fill(0);
    this.texture.needsUpdate = true;
    this.acc = 0;
    this.lastX = Number.NaN;
  }

  /** Froth at a point: `amount` in the middle, nothing at `radius` metres. */
  stir(x: number, z: number, radius: number, amount: number): void {
    const r = radius / CELL;
    const u = x / CELL - 0.5;
    const v = z / CELL - 0.5;
    for (let j = Math.ceil(v - r); j <= v + r; j++) {
      for (let i = Math.ceil(u - r); i <= u + r; i++) {
        const k = wrap(j) * N + wrap(i);
        const d = Math.hypot(i - u, j - v) / r;
        if (d < 1) this.a[k] = Math.min(1, Math.max(this.a[k], amount * (1 - d * d)));
      }
    }
  }

  /** Board tail at (x, z), `width` m across, doing `speed` m/s through the water. */
  update(dt: number, x: number, z: number, width: number, speed: number): void {
    this.reach(Math.round(x / CELL) - N / 2, Math.round(z / CELL) - N / 2);
    const moved = Math.hypot(x - this.lastX, z - this.lastZ);
    if (moved < 4 && speed > 0.8) {
      const amount = Math.min(1, 0.12 + speed / 6);
      const steps = Math.ceil(moved / CELL);
      for (let i = 1; i <= steps; i++) {
        const k = i / steps;
        const jitter = (Math.random() - 0.5) * 0.5 * width;
        this.stir(this.lastX + (x - this.lastX) * k + jitter, this.lastZ + (z - this.lastZ) * k, width * (0.5 + 0.4 * Math.random()), amount * (0.75 + 0.25 * Math.random()));
      }
    }
    this.lastX = x;
    this.lastZ = z;
    this.acc = Math.min(0.2, this.acc + dt);
    if (this.acc >= STEP) {
      this.fade(this.acc);
      this.acc = 0;
      for (let k = 0; k < this.bytes.length; k++) this.bytes[k] = 255 * this.a[k];
      this.texture.needsUpdate = true;
    }
  }

  /** Wipes the cells that stood for water now out of reach. */
  private reach(i0: number, j0: number): void {
    const di = i0 - this.i0;
    const dj = j0 - this.j0;
    if (Math.abs(di) >= N || Math.abs(dj) >= N) this.a.fill(0);
    else {
      for (let n = 0; n < Math.abs(di); n++) {
        const i = wrap(di > 0 ? this.i0 + n : this.i0 - 1 - n);
        for (let j = 0; j < N; j++) this.a[j * N + i] = 0;
      }
      for (let n = 0; n < Math.abs(dj); n++) {
        const j = wrap(dj > 0 ? this.j0 + n : this.j0 - 1 - n);
        this.a.fill(0, j * N, (j + 1) * N);
      }
    }
    this.i0 = i0;
    this.j0 = j0;
  }

  /** Froth thins out and spreads. */
  private fade(dt: number): void {
    const { a, b } = this;
    const keep = Math.exp(-dt / LIFE);
    const spread = Math.min(0.2, 2.4 * dt);
    for (let j = 0; j < N; j++) {
      const up = wrap(j - 1) * N;
      const down = wrap(j + 1) * N;
      for (let i = 0; i < N; i++) {
        const k = j * N + i;
        b[k] = keep * (a[k] + spread * (0.25 * (a[up + i] + a[down + i] + a[j * N + wrap(i - 1)] + a[j * N + wrap(i + 1)]) - a[k]));
      }
    }
    this.a = b;
    this.b = a;
  }
}
