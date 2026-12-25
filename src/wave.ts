// Wave model. Each wave is a crest line cut into 2 m columns; every column carries its height, runs at
// the speed the depth gives it, shoals, breaks and rolls on as whitewater. The cross-section that the
// sea mesh draws and the surface the board rides on are the same curve, with the velocity of the water
// on it. See docs/physics/wave-body.md. Nothing in here may depend on the graphics quality.

import { Bed, BEACH_Z, MIN_DEPTH, SHORE_Z, type Profile } from './bed';
import { rollHollow, tideShift, type Conditions, type SecondSwell } from './conditions';
import { fork } from './rng';
import { t } from './i18n';

export { BEACH_Z, SHORE_Z } from './bed';

export const G = 9.81;
/** Fixed simulation step (s). */
export const STEP = 1 / 60;

/** The crest line: first column, spacing (m) and number of columns. */
export const X0 = -120;
export const DX = 2;
export const COLS = 121;
/** A wave breaks when its height reaches this share of the depth. */
const GAMMA = 0.78;
const GAMMA_STABLE = 0.4;
const K_DECAY = 0.15;
/** Whitewater this small for its depth stops tumbling and goes green again. */
const REFORM_R = 0.42;
/** Smoothing along the crest (m²/s), standing in for diffraction. */
const SMOOTH_Z = 1;
const SMOOTH_H = 0.5;
/** Past here the last of the wave runs up the sand. */
const RUNUP_Z = 44;
/** Peel lines close up towards the shore: everything breaks in the end. */
const CLOSE_Z0 = 6;
const CLOSE_Z1 = 44;
/** tan(peel angle) of a stretch that breaks nearly at once. */
const SECTION_TAN = 0.15;

export const SMALL_WAVE_MAX = 0.5;

/** Which way a wave peels: 0 = A-frame (both pockets), 1 = towards +x only, -1 = towards -x only. */
export type Peel = 0 | 1 | -1;

export interface SpotConfig {
  name: string;
  minHeight: number;
  maxHeight: number;
  /** Sea floor (z, depth), swell period (s) and peel angle (degrees; 90 = slowest). */
  profile: Profile;
  period: number;
  peelAngle: number;
  sectionChance: number;
  peakRange: number;
  /** Share of set waves that peel only right / only left; the rest are A-frames. */
  rightOnly: number;
  leftOnly: number;
  /** Small waves per lull and big waves per set. */
  lullMin: number;
  lullMax: number;
  setMin: number;
  setMax: number;
  /** Too fast to paddle for: there is a jet ski that tows into the waves. */
  tow?: boolean;
}

export interface Wave {
  id: number;
  /** Height at which the peak breaks (m). */
  height: number;
  peakX: number;
  isSet: boolean;
  setIndex: number;
  setSize: number;
  peel: Peel;
  /** 0 = crumbly spilling wave, 1 = hollow plunging wave. */
  q: number;
  /** Water added by the tide (m), fixed when the wave is born. */
  tide: number;
  /** Seconds the drawn (or sampled) state runs behind the simulated one. */
  lag: number;
  passed: boolean;
  /** Per column: base line of the crest (z), height, seconds since breaking (negative: until), whitewater. */
  zb: Float64Array;
  H: Float64Array;
  age: Float64Array;
  foam: Float64Array;
  broken: Uint8Array;
  /** Columns that still wait for the peel line; whitewater that reformed breaks wherever it gets shallow. */
  peeling: Uint8Array;
  Hb: Float64Array;
  /** How much later (m of travel) each column breaks than the peak. */
  off: Float64Array;
  /** Shape of each column's cross-section, from the state above. */
  c: Float64Array;
  kf: Float64Array;
  kb: Float64Array;
  D: Float64Array;
  J: Float64Array;
  sigma: Float64Array;
  dip: Float64Array;
}

export interface SeaPoint {
  y: number;
  z: number;
}

export function smoothstep(a: number, b: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

/** sech²(x) without transcendental functions, so every browser gets the same waves. */
function sech2(x: number): number {
  const a = x * x;
  if (a > 100) return 0;
  const ch = 1 + a * (1 / 2 + a * (1 / 24 + a * (1 / 720 + a * (1 / 40320 + a / 3628800))));
  return 1 / (ch * ch);
}

// ---------------------------------------------------------------- simulation

/** Time (s) the lip takes to fall; hollow waves throw it further. */
function lipTime(Hb: number, q: number): number {
  return 1.414 * Math.sqrt(Hb / G) * (1 + 0.8 * q);
}

/** Column i breaks as if it were this much further out. */
function peelLag(w: Wave, i: number, z: number): number {
  return w.peeling[i] ? w.off[i] * (1 - smoothstep(CLOSE_Z0, CLOSE_Z1, z)) : 0;
}

/** Still water at z under this wave: the tide is in it, and there is always a film left. */
function under(w: Wave, bed: Bed, z: number): number {
  return Math.max(MIN_DEPTH, bed.depth(z) + w.tide);
}

const _H = new Float64Array(COLS);
const _z = new Float64Array(COLS);

export function stepWave(w: Wave, bed: Bed, dt: number): void {
  const { zb, H, age, foam, broken, Hb } = w;
  for (let i = 0; i < COLS; i++) {
    const a = i > 0 ? i - 1 : 0;
    const b = i < COLS - 1 ? i + 1 : i;
    const zx = (zb[b] - zb[a]) / (DX * Math.max(1, b - a));
    // The water under the wave sets its speed; a slanted crest runs along its own normal (refraction).
    const c = Math.sqrt(G * (under(w, bed, zb[i]) + H[i]));
    const dz = c * Math.sqrt(1 + zx * zx) * dt;
    const zq = zb[i] - peelLag(w, i, zb[i]);
    const zn = zb[i] + dz - peelLag(w, i, zb[i] + dz);
    const h0 = under(w, bed, zq);
    const h1 = under(w, bed, zn);
    const r = H[i] / h0;
    // Shoaling: the wave grows as the bottom comes up, slowly at first, then in proportion.
    const p = broken[i] ? 0.25 : 0.25 + 0.75 * smoothstep(0.35, 0.8, r);
    let dH = (p * H[i] * (h0 - h1)) / h0;
    if (broken[i]) dH -= ((K_DECAY * (H[i] * H[i] - GAMMA_STABLE * GAMMA_STABLE * h0 * h0)) / (2 * h0 * H[i])) * dz;
    const lapH = (H[a] - 2 * H[i] + H[b]) / (DX * DX);
    const lapZ = (zb[a] - 2 * zb[i] + zb[b]) / (DX * DX);
    let hn = Math.max(0.02, H[i] + dH + SMOOTH_H * dt * lapH);
    if (broken[i]) hn = Math.min(hn, GAMMA * h0);
    if (zb[i] > RUNUP_Z) hn = Math.max(0.02, hn * (1 - 0.5 * dt));
    _H[i] = hn;
    _z[i] = zb[i] + dz + SMOOTH_Z * dt * lapZ;

    if (broken[i]) {
      age[i] += dt;
      const tau = lipTime(Hb[i], w.q);
      foam[i] = Math.max(foam[i], smoothstep(0.7, 1.7, age[i] / tau));
      if (age[i] > 1.5 && H[i] < REFORM_R * h0) {
        broken[i] = 0;
        w.peeling[i] = 0;
      }
    } else {
      foam[i] = Math.max(0, foam[i] - dt / 4);
      const rn = hn / h1;
      const rate = (rn - r) / dt;
      if (r >= GAMMA) {
        broken[i] = 1;
        age[i] = 0;
        Hb[i] = H[i];
      } else {
        const wait = rate > 1e-4 ? (GAMMA - r) / rate : 9;
        // The estimate settles as the wave comes in; never let a jump in it show.
        age[i] = Math.max(-9, Math.min(age[i] + 3 * dt, Math.max(age[i] > 0 ? -9 : age[i] - dt, -wait)));
      }
    }
  }
  H.set(_H);
  zb.set(_z);
  shapeWave(w, bed);
}

/** The cross-section every column has right now. */
function shapeWave(w: Wave, bed: Bed): void {
  const { zb, H, age } = w;
  const q = w.q;
  for (let i = 0; i < COLS; i++) {
    const h = under(w, bed, zb[i] - peelLag(w, i, zb[i]));
    const r = H[i] / h;
    const sg = age[i] > 0 ? 1 : smoothstep(0.6 * GAMMA, GAMMA, r);
    const k = Math.min(1.7, Math.sqrt((3 * H[i]) / (4 * h * h * h)));
    let F = 1 + 0.15 * q * sg;
    let B = 1 - 0.3 * sg;
    let del = 0.25 * q * sg;
    let J = 0.57 * sg * sg * sg;
    if (w.broken[i]) {
      const a = age[i] / lipTime(w.Hb[i], q);
      const up = smoothstep(0, 1, a);
      const dn = smoothstep(1.2, 3.5, a);
      del = (del + (0.35 + 0.6 * q - del) * up) * (1 - dn);
      F += 0.15 * up * (1 - dn);
      B += (0.45 - B) * dn;
      J += (1 - J) * smoothstep(0, 0.3, a) * (1 - dn);
    }
    w.c[i] = Math.sqrt(G * (under(w, bed, zb[i]) + H[i]));
    w.sigma[i] = sg;
    w.kf[i] = k * F;
    w.kb[i] = k * B;
    w.D[i] = (0.7 * del) / (k * F);
    w.J[i] = J;
    w.dip[i] = (0.05 + 0.07 * q) * (1 - 0.7 * w.foam[i]);
  }
}

// ---------------------------------------------------------------- reading a wave

/** A wave cut across at one x. */
export interface WaveColumn {
  /** Where the crest's water lies; the crest itself hangs D ahead of it. */
  cz: number;
  /** Slope of the crest line along x, and its length per metre of x. */
  zx: number;
  m: number;
  /** Height of the crest above still water, and its change per metre of x. */
  amp: number;
  ax: number;
  c: number;
  kf: number;
  kb: number;
  D: number;
  J: number;
  dip: number;
  foam: number;
  /** Seconds since it broke here; negative: seconds until it does. */
  age: number;
  /** Rough length (m) of the front, for whoever has to know how far the wave reaches. */
  length: number;
  /** 0 = rolling swell, 1 = standing up, about to break. */
  steep: number;
  /** How far the lip has come over: 0 = at the crest, 1 = landing; and how far (m) ahead it lands. */
  thrown: number;
  reach: number;
}

export const newColumn = (): WaveColumn => ({
  cz: 0, zx: 0, m: 1, amp: 0, ax: 0, c: 1, kf: 1, kb: 1, D: 0, J: 0, dip: 0, foam: 0, age: -9, length: 1, steep: 0, thrown: 0, reach: 0,
});

export function waveColumn(w: Wave, x: number, out: WaveColumn): WaveColumn {
  const u = Math.max(0, Math.min(COLS - 1.0001, (x - X0) / DX));
  const i = Math.floor(u);
  const f = u - i;
  const j = i + 1;
  const g = 1 - f;
  out.zx = (w.zb[j] - w.zb[i]) / DX;
  // Slopes change from column to column in steps; ease between them.
  if (f < 0.5 && i > 0) out.zx += (0.5 - f) * ((w.zb[i] - w.zb[i - 1]) / DX - out.zx);
  else if (f >= 0.5 && j < COLS - 1) out.zx += (f - 0.5) * ((w.zb[j + 1] - w.zb[j]) / DX - out.zx);
  out.m = Math.sqrt(1 + out.zx * out.zx);
  out.c = w.c[i] * g + w.c[j] * f;
  out.cz = w.zb[i] * g + w.zb[j] * f - out.c * w.lag;
  out.amp = w.H[i] * g + w.H[j] * f;
  out.ax = (w.H[j] - w.H[i]) / DX;
  out.kf = w.kf[i] * g + w.kf[j] * f;
  out.kb = w.kb[i] * g + w.kb[j] * f;
  out.D = w.D[i] * g + w.D[j] * f;
  out.J = w.J[i] * g + w.J[j] * f;
  out.dip = w.dip[i] * g + w.dip[j] * f;
  out.foam = w.foam[i] * g + w.foam[j] * f;
  out.age = w.age[i] * g + w.age[j] * f;
  out.length = 2.2 / out.kf;
  const sg = w.sigma[i] * g + w.sigma[j] * f;
  out.steep = sg * (0.45 + 0.55 * w.q) * (1 - out.foam);
  out.thrown = 0;
  out.reach = 0;
  if (w.isSet && w.q > 0.08 && out.age > 0 && out.foam < 1) {
    const tau = lipTime(out.amp, w.q);
    out.thrown = Math.min(1.15, out.age / tau);
    out.reach = (0.1 + 0.5 * w.q) * out.c * tau * smoothstep(0.08, 0.35, w.q) * (1 - out.foam);
  }
  return out;
}

/** z of the crest at x. */
export function crestAt(w: Wave, x: number): number {
  waveColumn(w, x, _c);
  return _c.cz + _c.D;
}

export function heightAt(w: Wave, x: number): number {
  return waveColumn(w, x, _c).amp;
}

/** 0 = green face, 1 = whitewater. */
export function brokenAmount(w: Wave, x: number): number {
  return waveColumn(w, x, _c).foam;
}

/** Seconds since the wave broke at x; negative: until it does. */
export function breakAge(w: Wave, x: number): number {
  return waveColumn(w, x, _c).age;
}

/** Where the breaking edge is that follows a rider at x heading along the crest (dir), or null. */
export function breakEdge(w: Wave, x: number, dir: 1 | -1): number | null {
  let i = Math.max(1, Math.min(COLS - 2, Math.round((x - X0) / DX)));
  for (let n = 0; n < 40 && i > 0 && i < COLS - 1; n++, i -= dir) {
    if (w.age[i] <= 0) continue;
    const next = w.age[i + dir];
    const f = next < 0 ? w.age[i] / (w.age[i] - next) : 0;
    return X0 + DX * (i + dir * f);
  }
  return null;
}

/** How fast (m/s) that edge runs along the crest around x. */
export function peelSpeed(w: Wave, x: number): number {
  const i = Math.max(2, Math.min(COLS - 3, Math.round((x - X0) / DX)));
  const tan = Math.abs(w.off[i + 2] - w.off[i - 2]) / (4 * DX);
  return w.c[i] / Math.max(0.15, tan);
}

export function peelLabel(w: Wave): string {
  return w.peel === 1 ? `${t('right only')} →` : w.peel === -1 ? `← ${t('left only')}` : '← A-frame →';
}

/**
 * Cross-section, for water that lay d metres shoreward of the crest line: its height, and how far it
 * leans forward. A solitary wave whose front is sheared over as it stands up to break.
 */
export function waveSection(c: WaveColumn, d: number, out: SeaPoint): SeaPoint {
  const e = d / c.m;
  const S = sech2((e > 0 ? c.kf : c.kb) * e);
  out.y = c.amp * (S - c.dip * sech2(1.2 * (c.kf * e - 2.2)));
  out.z = c.D * S * S * S * c.m;
  return out;
}

/**
 * The lip: a sheet thrown from the crest, falling along a parabola. q runs from the crest (0) to its
 * tip (1); offsets are from the crest. The underside is the roof of the barrel.
 */
export function lipSection(c: WaveColumn, q: number, under: boolean, out: SeaPoint): SeaPoint {
  const a = c.thrown * q;
  out.z = c.reach * a;
  out.y = -c.amp * a * a;
  if (under) {
    const vz = c.reach;
    const vy = -2 * c.amp * a;
    const k = (c.amp * 0.13 * Math.min(1, 4 * c.thrown) * Math.sqrt(1 - q)) / Math.hypot(vz, vy, 1e-6);
    out.z += vy * k;
    out.y -= vz * k;
  }
  return out;
}

// ---------------------------------------------------------------- the surface a board feels

/** Surface of the sea at a point: height, slopes, and the velocity of the water there. */
export interface Water {
  y: number;
  gx: number;
  gz: number;
  ux: number;
  uz: number;
  foam: number;
  /** The wave underneath, if the point is on one: height on it (0 trough .. 1 crest) and on which side. */
  wave: Wave | null;
  r: number;
  front: boolean;
  /** That wave here: crest speed, height, crest slope along x, distance (m) ahead of the crest, seconds since breaking. */
  c: number;
  H: number;
  zx: number;
  ahead: number;
  age: number;
}

export const newWater = (): Water => ({
  y: 0, gx: 0, gz: 0, ux: 0, uz: 0, foam: 0, wave: null, r: 0, front: false, c: 0, H: 0, zx: 0, ahead: 0, age: -9,
});

const _c = newColumn();

function addWave(w: Wave, x: number, z: number, out: Water): void {
  const c = waveColumn(w, x, _c);
  const d = (z - c.cz) / c.m;
  if (d * c.kf > 5 || d * c.kb < -5) return;
  // Which water stands here now? Solve e + D S³ = d; single root, since the front never quite overhangs.
  let lo = d - c.D;
  let hi = d;
  if (c.D > 1e-3) {
    for (let n = 0; n < 14; n++) {
      const e = 0.5 * (lo + hi);
      const S = sech2((e > 0 ? c.kf : c.kb) * e);
      if (e + c.D * S * S * S > d) hi = e;
      else lo = e;
    }
  }
  const e = 0.5 * (lo + hi);
  const front = e > 0;
  const k = front ? c.kf : c.kb;
  const S = sech2(k * e);
  const T = sech2(1.2 * (c.kf * e - 2.2));
  // dS/de = -2 k S tanh(k e), and tanh = sqrt(1 - S) with the sign of e.
  const dS = -2 * k * S * Math.sqrt(Math.max(0, 1 - S)) * (front ? 1 : -1);
  const dT = -2.4 * c.kf * T * Math.sqrt(Math.max(0, 1 - T)) * (c.kf * e > 2.2 ? 1 : -1);
  const y = c.amp * (S - c.dip * T);
  const slope = (c.amp * (dS - c.dip * dT)) / Math.max(0.05, 1 + 3 * c.D * S * S * dS);
  // Seen from the crest the water slides under the wave at c, slower the higher it is (Bernoulli).
  const cc = c.c * c.c;
  const v = Math.sqrt(Math.max(0.02 * cc, cc - 2 * G * y));
  let u = c.c - v / Math.sqrt(1 + slope * slope);
  const S4 = S * S * S * S;
  u += (c.c - u) * c.J * S4;
  if (c.foam > 0) {
    if (front) u += (c.c - u) * c.foam * S;
    else {
      const mean = (c.c * y) / (cc / G - c.amp + y);
      u += (mean + (c.c - mean) * S4 - u) * c.foam;
    }
  }
  out.y += y;
  out.gz += slope / c.m;
  out.gx += (-c.zx * slope) / c.m + (c.ax * y) / c.amp;
  out.ux += (-c.zx * u) / c.m;
  out.uz += u / c.m;
  const r = y / c.amp;
  const cover = c.foam * smoothstep(0.02, 0.25, S);
  if (cover > out.foam) out.foam = cover;
  // The biggest wave within reach is the one being ridden.
  if (e * k < 2.6 && e * k > -1.8 && (!out.wave || c.amp > out.H)) {
    out.wave = w;
    out.r = Math.max(0, r);
    out.front = front;
    out.c = c.c;
    out.H = c.amp;
    out.zx = c.zx;
    out.ahead = z - c.cz - c.D;
    out.age = c.age;
  }
}

export function sampleWater(waves: Wave[], x: number, z: number, time: number, out: Water): Water {
  out.y = out.gx = out.gz = out.ux = out.uz = out.foam = out.r = out.c = out.H = out.zx = out.ahead = 0;
  out.age = -9;
  out.front = false;
  out.wave = null;
  chop(x, z, time, out);
  for (const w of waves) addWave(w, x, z, out);
  return out;
}

// ---------------------------------------------------------------- chop and background swell

/** Wind chop: amplitude, wave numbers and phase; the frequency follows from the length, ω² = g k. */
export const CHOP = [
  { a: 0.04, kx: 0.9, kz: 0.1, ph: 0 },
  { a: 0.035, kx: -0.5, kz: 0.75, ph: 1.7 },
  { a: 0.022, kx: 1.7, kz: 0.9, ph: 0.6 },
].map((o) => ({ ...o, k: Math.hypot(o.kx, o.kz), w: Math.sqrt(G * Math.hypot(o.kx, o.kz)) }));

let swell2: SecondSwell | null = null;
/** The background swell dies out across the break zone, between these two lines. */
let swellZ0 = 0;
let swellZ1 = 1;

export function setSecondSwell(s: SecondSwell | null, breakZ: number): void {
  swell2 = s;
  swellZ0 = breakZ - 10;
  swellZ1 = breakZ + 40;
}

function chop(x: number, z: number, time: number, out: Water): void {
  for (const o of CHOP) {
    const ph = o.kx * x + o.kz * z - o.w * time + o.ph;
    const s = Math.sin(ph);
    const c = Math.cos(ph);
    out.y += o.a * c;
    out.gx -= o.a * o.kx * s;
    out.gz -= o.a * o.kz * s;
    out.ux += ((o.a * o.w * o.kx) / o.k) * c;
    out.uz += ((o.a * o.w * o.kz) / o.k) * c;
  }
  const s = swell2;
  if (!s || z > swellZ1) return;
  const k = (2 * Math.PI) / s.length;
  const kx = k * Math.sin(s.angle);
  const kz = k * Math.cos(s.angle);
  const w = (2 * Math.PI) / s.period;
  const ph = kx * x + kz * z - w * time;
  const a = s.amp * (1 - smoothstep(swellZ0, swellZ1, z));
  out.y += a * Math.cos(ph);
  out.gx -= a * kx * Math.sin(ph);
  out.gz -= a * kz * Math.sin(ph);
  out.ux += ((a * w * kx) / k) * Math.cos(ph);
  out.uz += ((a * w * kz) / k) * Math.cos(ph);
}

/** The background swell as the sea mesh needs it: height, wave numbers and phase now, and the two lines it dies between. */
export function secondSwell(time: number): { a: number; kx: number; kz: number; phase: number; z0: number; z1: number } {
  const s = swell2;
  if (!s) return { a: 0, kx: 0, kz: 0, phase: 0, z0: swellZ0, z1: swellZ1 };
  const k = (2 * Math.PI) / s.length;
  return { a: s.amp, kx: k * Math.sin(s.angle), kz: k * Math.cos(s.angle), phase: -(((2 * Math.PI) / s.period) * time) % (2 * Math.PI), z0: swellZ0, z1: swellZ1 };
}

export function chopAt(x: number, z: number, time: number): number {
  let y = 0;
  for (const o of CHOP) y += o.a * Math.cos(o.kx * x + o.kz * z - o.w * time + o.ph);
  const s = swell2;
  if (s && z < swellZ1) {
    const k = (2 * Math.PI) / s.length;
    const ph = k * (Math.sin(s.angle) * x + Math.cos(s.angle) * z) - (2 * Math.PI * time) / s.period;
    y += s.amp * (1 - smoothstep(swellZ0, swellZ1, z)) * Math.cos(ph);
  }
  return y;
}

const _w = newWater();
export function seaHeightAt(waves: Wave[], x: number, z: number, time: number): number {
  return sampleWater(waves, x, z, time, _w).y;
}

// ---------------------------------------------------------------- sets

function pickPeel(spot: SpotConfig, rnd: () => number): Peel {
  const r = rnd();
  if (r < spot.rightOnly) return 1;
  if (r < spot.rightOnly + spot.leftOnly) return -1;
  return 0;
}

/** Set waves build up and then tail off: wave i of n. */
function setRamp(i: number, n: number): number {
  const u = (2 * (i + 0.5)) / n - 1;
  return 1 - 0.3 * u * u;
}

const clampTo = (v: number, a: number, b: number) => Math.min(b, Math.max(a, Number.isFinite(v) ? v : a));

/** A spot someone made up, with numbers that work together, and a sea floor on which waves of its size break well off the beach. */
function sane(s: SpotConfig): SpotConfig {
  const minHeight = clampTo(s.minHeight, 0.7, 9);
  const maxHeight = clampTo(s.maxHeight, minHeight, 9);
  const setMin = Math.round(clampTo(s.setMin, 1, 12));
  const bed = new Bed(s.profile);
  const deepest = (1.6 * maxHeight) / GAMMA;
  const middling = (0.5 * (minHeight + maxHeight)) / GAMMA;
  const k = Math.max(deepest / bed.depth(-225), Math.min(1, middling / bed.depth(-20)));
  return {
    ...s,
    minHeight,
    maxHeight,
    setMin,
    setMax: Math.round(clampTo(s.setMax, setMin, 12)),
    peelAngle: clampTo(s.peelAngle, 35, 75),
    profile: k < 1 || deepest > bed.depth(-225) ? s.profile.map(([z, h]) => [z, h * k]) : s.profile,
  };
}

export class WaveScheduler {
  waves: Wave[] = [];
  bed: Bed;
  /** Where a middling set wave breaks at mid tide. */
  breakZ = 0;
  /** Simulated time (s); drawn time runs up to one step behind. */
  t = 0;
  /** Where the last set wave had its peak: the next one is not far from it. */
  lastSetPeakX = 0;
  /** Where new waves appear. */
  spawnZ = 0;
  private nextId = 1;
  private mode: 'lull' | 'set' = 'lull';
  private remaining = 2;
  private nextSpawnT = 1.5;
  private setBaseH = 1;
  private setPeakX = 0;
  private setSize = 5;
  private setIndex = 0;

  spot: SpotConfig;
  conditions: Conditions;

  constructor(spot: SpotConfig, conditions: Conditions) {
    this.spot = spot;
    this.conditions = conditions;
    this.bed = new Bed(spot.profile);
    this.setSpot(spot);
  }

  setSpot(raw: SpotConfig): void {
    const spot = sane(raw);
    this.spot = spot;
    this.bed = new Bed(spot.profile);
    this.breakZ = this.bed.findDepth((0.5 * (spot.minHeight + spot.maxHeight)) / GAMMA);
    // Far enough out for the biggest wave to arrive as a swell.
    this.spawnZ = this.bed.findDepth((1.6 * spot.maxHeight) / GAMMA) - 40;
    setSecondSwell(this.conditions.swell2, this.breakZ);
  }

  reset(conditions: Conditions): void {
    this.conditions = conditions;
    setSecondSwell(conditions.swell2, this.breakZ);
    this.waves = [];
    this.mode = 'lull';
    this.remaining = 2;
    this.nextSpawnT = 1.5;
    this.nextId = 1;
    this.t = 0;
  }

  get modeLabel(): string {
    return this.mode;
  }

  /** One fixed step of STEP seconds. */
  step(): void {
    this.t += STEP;
    if (this.t >= this.nextSpawnT) this.spawn();
    for (const w of this.waves) stepWave(w, this.bed, STEP);
    this.waves = this.waves.filter((w) => {
      const i = (COLS - 1) / 2;
      return w.zb[i] < BEACH_Z && (w.zb[i] < RUNUP_Z || w.H[i] > 0.05);
    });
  }

  /** What is sampled from now on lies this many seconds before the last step. */
  setLag(lag: number): void {
    for (const w of this.waves) w.lag = lag;
  }

  private spawn(): void {
    const spot = this.spot;
    const rnd = fork(this.nextId);
    const rand = (a: number, b: number) => a + rnd() * (b - a);
    if (this.remaining <= 0) {
      if (this.mode === 'lull') {
        this.mode = 'set';
        this.setSize = Math.floor(rand(spot.setMin, spot.setMax + 1));
        this.remaining = this.setSize;
        this.setIndex = 0;
        this.setBaseH = rand(spot.minHeight, spot.maxHeight);
        this.setPeakX = rand(-spot.peakRange, spot.peakRange);
      } else {
        this.mode = 'lull';
        this.remaining = Math.floor(rand(spot.lullMin, spot.lullMax + 1));
      }
    }
    // Long-period swells would leave the player waiting for most of the session.
    const gap = Math.min(12, Math.max(7, spot.period));
    if (this.mode === 'set') {
      const h = this.setBaseH * setRamp(this.setIndex, this.setSize) * rand(0.9, 1.1);
      const peel = pickPeel(spot, rnd);
      // A one-way wave starts a little to the far side, but near enough to the others to paddle across.
      const w = this.makeWave(rnd, h, this.setPeakX * (peel ? 0.7 : 1) - 0.3 * peel * spot.peakRange + rand(-4, 4), true, peel);
      this.lastSetPeakX = w.peakX;
      w.setIndex = ++this.setIndex;
      w.setSize = this.setSize;
      this.nextSpawnT = this.t + gap * rand(0.92, 1.08);
    } else {
      this.makeWave(rnd, rand(0.2, 0.42), rand(-spot.peakRange, spot.peakRange), false, 0);
      this.nextSpawnT = this.t + gap * rand(0.5, 0.62);
    }
    this.remaining--;
  }

  /** Height a wave must have out at the start to break at `height`: its climb over the bottom, run backwards by trial. */
  private startHeight(height: number, tide: number): number {
    const { bed } = this;
    let H0 = 0.8 * height;
    for (let n = 0; n < 4; n++) {
      let H = H0;
      for (let z = this.spawnZ; z < SHORE_Z; z += 0.5) {
        const h0 = bed.depth(z) + tide;
        const r = H / h0;
        if (r >= GAMMA) break;
        H += ((0.25 + 0.75 * smoothstep(0.35, 0.8, r)) * H * (h0 - bed.depth(z + 0.5) - tide)) / h0;
      }
      H0 *= height / H;
    }
    return H0;
  }

  private makeWave(rnd: () => number, height: number, peakX: number, isSet: boolean, peel: Peel): Wave {
    const { spot, bed } = this;
    const rand = (a: number, b: number) => a + rnd() * (b - a);
    const breakZ = bed.findDepth(height / GAMMA);
    const slope = bed.slope(breakZ);
    const tide = tideShift(this.conditions, this.t) * Math.max(0.01, slope);
    // Surf similarity: a steep bottom and a long swell make waves plunge, wind holds them up or knocks them down.
    const xi = slope / Math.sqrt((2 * Math.PI * height) / (G * spot.period * spot.period));
    const wind = 0.57 * (rollHollow(this.conditions, rnd) - 0.65);
    const q = isSet ? Math.min(1, Math.max(0, (xi - 0.2) / 0.9 + wind)) : 0;
    const angle = Math.tan(this.conditions.angle + rand(-0.03, 0.03));
    const H0 = this.startHeight(height, tide);
    const arr = () => new Float64Array(COLS);
    const w: Wave = {
      id: this.nextId++, height, peakX, isSet, setIndex: 0, setSize: 0, peel, q, tide, lag: 0, passed: false,
      zb: arr(), H: arr(), age: arr().fill(-9), foam: arr(), broken: new Uint8Array(COLS), peeling: new Uint8Array(COLS).fill(1),
      Hb: arr().fill(height), off: arr(), c: arr(), kf: arr(), kb: arr(), D: arr(), J: arr(), sigma: arr(), dip: arr(),
    };
    // The peel: how much later each column breaks, piled up outwards from the peak, with the odd stretch that goes all at once.
    const tan = Math.tan((spot.peelAngle * Math.PI) / 180) * rand(0.9, 1.12);
    const s2 = this.conditions.swell2;
    for (const side of [-1, 1] as const) {
      const closed = peel !== 0 && peel !== side;
      const from = rnd() < spot.sectionChance ? rand(12, 34) : Infinity;
      const to = from + rand(7, 15);
      let off = 0;
      for (let i = side > 0 ? 0 : COLS - 1; i >= 0 && i < COLS; i += side) {
        const d = (X0 + i * DX - peakX) * side;
        if (d <= 0) continue;
        const flat = closed || (d > from && d < to);
        off += Math.min(DX, d) * (flat ? SECTION_TAN : tan);
        w.off[i] = off;
      }
    }
    const phase = rand(0, 2 * Math.PI);
    for (let i = 0; i < COLS; i++) {
      const dx = X0 + i * DX - peakX;
      const u = dx / 34;
      let h = H0 * (0.8 + 0.2 * sech2(u));
      // A second swell crossing this one leaves higher and lower stretches along the crest.
      if (s2 && isSet) h *= 1 + 0.25 * s2.amp * Math.cos((2 * Math.PI * Math.sin(s2.angle) * dx) / s2.length + phase);
      w.H[i] = h;
      w.zb[i] = this.spawnZ + angle * dx;
    }
    shapeWave(w, bed);
    this.waves.push(w);
    return w;
  }

  /** Where a wave of this height breaks now, tide included. */
  breaksAt(height: number): number {
    const z = this.bed.findDepth(height / GAMMA);
    return z + tideShift(this.conditions, this.t);
  }

  /** Nearest set wave still out to sea of the given point. */
  nextSetWave(x: number, z: number): Wave | undefined {
    let best: Wave | undefined;
    let bestZ = -Infinity;
    for (const w of this.waves) {
      if (!w.isSet) continue;
      const cz = crestAt(w, x);
      if (cz < z && cz > bestZ) {
        best = w;
        bestZ = cz;
      }
    }
    return best;
  }
}
