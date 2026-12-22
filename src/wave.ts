// Wave model: sets, peak/pockets, breaking fronts and the height field the sea mesh samples.

import { rollHollow, tideShift, type Conditions, type SecondSwell } from './conditions';
import { random } from './rng';
import { t } from './i18n';

/** Which way a wave peels: 0 = A-frame (both pockets), 1 = rights only (+x), -1 = lefts only (-x). */
export type Peel = 0 | 1 | -1;

export interface BreakFront {
  x: number;
  startT: number;
  /** 0 breaks both ways from x; ±1 peels one way, everything behind it is whitewater. */
  dir: Peel;
}

/** A deep stretch where the wave backs off, goes green again and re-breaks past it. */
export interface Reform {
  z0: number;
  z1: number;
}

export interface Wave {
  id: number;
  height: number;
  peakX: number;
  z0: number;
  t0: number;
  speed: number;
  length: number;
  shoulderWidth: number;
  isSet: boolean;
  setIndex: number;
  setSize: number;
  fronts: BreakFront[];
  nextSectionT: number;
  passedSurfer: boolean;
  peel: Peel;
  /** Crest rotation about the peak (radians): the crest at x sits at crestZ + tan(angle) * (x - peakX). */
  angle: number;
  /** Where this wave starts breaking and where it fades: BREAK_Z / FADE_Z shifted by the tide. */
  breakZ: number;
  fadeZ: number;
  /** 0.3 = crumbly spilling wave, 1 = hollow plunging wave. */
  hollow: number;
  reform: Reform | null;
}

export interface SpotConfig {
  name: string;
  minHeight: number;
  maxHeight: number;
  peelSpeed: number;
  sectionChance: number;
  peakRange: number;
  waveSpeed: number;
  /** Share of set waves that peel only right / only left; the rest are A-frames. */
  rightOnly: number;
  leftOnly: number;
  /** Small waves per lull and big waves per set. */
  lullMin: number;
  lullMax: number;
  setMin: number;
  setMax: number;
}

export const SPAWN_Z = -80;
export const BREAK_Z = -16;
export const FADE_Z = 28;
export const SHORE_Z = 52;
export const BEACH_Z = 58;
export const SMALL_WAVE_MAX = 0.5;
/** Width (m) of the hollow stretch next to the whitewater: the pocket. */
const CURL_WIDTH = 9;
/** How much a face that is standing up rises above the swell height: the lip stands tall at the pocket. */
const LIP_LIFT = 0.35;

export interface SeaPoint {
  y: number;
  z: number;
}

function smoothstep(a: number, b: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

let swell2: SecondSwell | null = null;

export function setSecondSwell(s: SecondSwell | null): void {
  swell2 = s;
}

/** Height of the crossing background swell at (x, z); dies out across the break zone. */
export function secondSwellAt(x: number, z: number, t: number): number {
  const s = swell2;
  if (!s) return 0;
  const k = (2 * Math.PI) / s.length;
  const ph = k * (Math.sin(s.angle) * x + Math.cos(s.angle) * z) - (2 * Math.PI * t) / s.period;
  const fade = 1 - smoothstep(BREAK_Z - 6, FADE_Z, z);
  return s.amp * fade * (Math.cos(ph) + 0.25 * Math.cos(2 * ph) - 0.25);
}

/**
 * Where the second swell lines up with a set wave as it reaches the break, the wave is bigger;
 * where they cancel, smaller. Frozen at the moment the crest hits breakZ so each wave gets its
 * own fixed pattern of peaks along the crest.
 */
export function peakBoost(w: Wave, x: number): number {
  const s = swell2;
  if (!s || !w.isSet) return 1;
  const k = (2 * Math.PI) / s.length;
  const tb = w.t0 + (w.breakZ - w.z0) / w.speed;
  const ph = k * (Math.sin(s.angle) * x + Math.cos(s.angle) * w.breakZ) - (2 * Math.PI * tb) / s.period;
  return 1 + (s.amp / 0.3) * 0.3 * Math.cos(ph);
}

export function crestZ(w: Wave, t: number): number {
  return w.z0 + w.speed * (t - w.t0);
}

/** Crest position at x for a wave arriving at an angle. */
export function crestZAt(w: Wave, x: number, t: number): number {
  return crestZ(w, t) + Math.tan(w.angle) * (x - w.peakX);
}

/** How far (m) an angled crest can be ahead of or behind its peak anywhere on the sea mesh. */
export function crestSkew(w: Wave, halfWidth: number): number {
  return Math.abs(Math.tan(w.angle)) * (halfWidth + Math.abs(w.peakX));
}

/** Ragged edge of the whitewater: the foam line wanders along the crest and in time. */
export function foamEdgeWobble(x: number, t: number, seed: number): number {
  return (
    1.1 * Math.sin(0.9 * x + 1.7 * t + seed) +
    0.6 * Math.sin(2.3 * x - 1.1 * t + 2 * seed) +
    0.35 * Math.sin(4.1 * x + 2.9 * t)
  );
}

export function fadeAt(w: Wave, z: number): number {
  if (z < w.fadeZ) return 1;
  return Math.max(0, 1 - (z - w.fadeZ) / (SHORE_Z - w.fadeZ));
}

/** 0 outside the deep section, 1 in the middle of it. */
export function reformAmount(w: Wave, cz: number): number {
  const r = w.reform;
  if (!r) return 0;
  return smoothstep(r.z0, r.z0 + 4, cz) * (1 - smoothstep(r.z1 - 4, r.z1, cz));
}

export function envelope(w: Wave, x: number): number {
  const u = (x - w.peakX) / w.shoulderWidth;
  return (0.35 + 0.65 * Math.exp(-u * u)) * Math.exp(-(u * u) / 9);
}

export function localHeight(w: Wave, x: number, t: number): number {
  const cz = crestZAt(w, x, t);
  return w.height * peakBoost(w, x) * envelope(w, x) * fadeAt(w, cz) * (1 - 0.4 * reformAmount(w, cz));
}

export function faceLength(h: number): number {
  return 1.6 + 2.2 * h;
}

export function brokenHalfWidth(w: Wave, t: number, spot: SpotConfig): number {
  if (w.fronts.length === 0) return 0;
  return spot.peelSpeed * (t - w.fronts[0].startT);
}

/**
 * Signed distance (m) from the edge of the whitewater out along the open face, on the side(s) the wave
 * peels to. Negative = already broken (or behind a one-way wave's peak).
 */
export function pocketOffset(w: Wave, x: number, t: number, spot: SpotConfig): number {
  const dx = x - w.peakX;
  return (w.peel === 0 ? Math.abs(dx) : dx * w.peel) - brokenHalfWidth(w, t, spot);
}

export function peelLabel(w: Wave): string {
  return w.peel === 1 ? `${t('right only')} →` : w.peel === -1 ? `← ${t('left only')}` : '← A-frame →';
}

/** Seconds since the whitewater reached x (negative: not broken there yet, -Infinity: no fronts). */
export function brokenAge(w: Wave, x: number, t: number, spot: SpotConfig): number {
  let best = -Infinity;
  for (const f of w.fronts) {
    const d = f.dir === 0 ? Math.abs(x - f.x) : (x - f.x) * f.dir;
    const age = t - f.startT - Math.max(0, d) / spot.peelSpeed;
    if (age > best) best = age;
  }
  return best;
}

/** 0 = green face, 1 = whitewater. Soft, ragged edge a couple of metres wide. */
export function brokenAmount(w: Wave, x: number, t: number, spot: SpotConfig): number {
  let best = 0;
  const cz = crestZAt(w, x, t);
  if (cz > w.fadeZ + 4) best = Math.min(1, (cz - w.fadeZ - 4) / 6);
  const alive = 1 - 0.92 * reformAmount(w, cz);
  const edge = 2.2 + 2.5 * (1 - w.hollow);
  for (const f of w.fronts) {
    const r = spot.peelSpeed * (t - f.startT) + foamEdgeWobble(x, t, f.startT);
    const d = (f.dir === 0 ? Math.abs(x - f.x) : (x - f.x) * f.dir) - r;
    const a = (d <= 0 ? 1 : Math.max(0, 1 - d / edge)) * alive;
    if (a > best) best = a;
  }
  return best;
}

/**
 * How hollow the wave is at x: 0 = rolling swell, 1 = standing-up, pitching face.
 * Set waves stand up as they reach the break zone; hollowest next to the whitewater (the pocket),
 * softer out on the shoulder.
 */
export function steepness(w: Wave, x: number, t: number, spot: SpotConfig): number {
  if (!w.isSet) return 0;
  const cz = crestZAt(w, x, t);
  const ramp = smoothstep(w.breakZ - 14, w.breakZ + 1, cz) * fadeAt(w, cz) * (1 - reformAmount(w, cz));
  if (ramp <= 0) return 0;
  const dx = pocketOffset(w, x, t, spot);
  const lateral = dx <= CURL_WIDTH ? 1 : 0.35 + 0.65 * Math.exp(-(((dx - CURL_WIDTH) / 10) ** 2));
  return ramp * lateral * w.hollow;
}

/** Everything about a wave that only depends on where along the crest you look. */
export interface WaveColumn {
  cz: number;
  /** Height of the crest above still water here. */
  amp: number;
  length: number;
  /** Horizontal length of the hollow face. */
  face: number;
  /** 0 green .. 1 whitewater, as `brokenAmount`. */
  foam: number;
  /** The same for the shape: 0 = clean face, 1 = tumbling wall of whitewater. */
  wall: number;
  /** Seconds since the whitewater got here. */
  age: number;
  steep: number;
  /** How far the lip has come over: 0 = still standing at the crest, 1 = landing in the trough. */
  thrown: number;
  /** How far forward (m) the lip lands from the crest; 0 = nothing pitches here. */
  reach: number;
}

export const newColumn = (): WaveColumn => ({ cz: 0, amp: 0, length: 1, face: 1, foam: 0, wall: 0, age: 0, steep: 0, thrown: 0, reach: 0 });

/** Distance (m) along the crest until the whitewater gets to x; negative once it has passed. */
function breakLead(w: Wave, x: number, t: number, spot: SpotConfig): number {
  // Before the wave breaks the peak is already on its way over.
  if (w.fronts.length === 0) return Math.abs(x - w.peakX) + (spot.peelSpeed * (w.breakZ - crestZ(w, t))) / w.speed;
  let best = Infinity;
  for (const f of w.fronts) {
    const age = t - f.startT;
    let d = (f.dir === 0 ? Math.abs(x - f.x) : (x - f.x) * f.dir) - spot.peelSpeed * age;
    if (f !== w.fronts[0]) d += 5 * Math.max(0, 1 - age);
    if (d < best) best = d;
  }
  return best;
}

export function waveColumn(w: Wave, x: number, t: number, spot: SpotConfig, c: WaveColumn): WaveColumn {
  c.cz = crestZAt(w, x, t);
  c.length = w.length;
  const h = localHeight(w, x, t) * smoothstep(SPAWN_Z, SPAWN_Z + 20, c.cz);
  const st = steepness(w, x, t, spot);
  c.foam = brokenAmount(w, x, t, spot);
  // The face takes a stretch as long as the wave is tall to turn into whitewater.
  const lead = w.isSet ? breakLead(w, x, t, spot) : Infinity;
  const soft = 0.7 + 0.5 * h;
  const shore = smoothstep(w.fadeZ + 7, w.fadeZ + 10, c.cz);
  c.wall = Math.max(shore, w.fronts.length > 0 ? smoothstep(soft, -soft, lead + 0.4 * foamEdgeWobble(x, t, w.id)) * (1 - 0.92 * reformAmount(w, c.cz)) : 0);
  // The ragged edge of the foam never bares water that is already tumbling.
  c.foam = Math.max(c.foam, c.wall);
  c.age = c.foam > 0 ? Math.max(0, brokenAge(w, x, t, spot)) : 0;
  c.steep = st * (1 - c.wall);
  c.amp = h * (1 + LIP_LIFT * c.steep + 0.12 * c.wall) * (1 - 0.38 * c.wall * (1 - Math.exp(-c.age / 5)));
  c.face = w.length * (0.95 - 0.25 * st);
  c.thrown = 0;
  c.reach = 0;
  if (w.isSet && st > 0.05 && c.wall < 1) {
    const ragged = 0.35 * Math.sin(1.9 * x + 1.3 * t + w.id) + 0.2 * Math.sin(4.7 * x - 2.1 * t);
    const over = 1.15 - (lead + ragged) / (1.5 + 2.2 * h);
    if (over > 0) {
      c.thrown = Math.min(1.15, over);
      c.reach = c.amp * (0.3 + 0.55 * w.hollow) * smoothstep(0.05, 0.4, st) * (1 - c.wall);
    }
  }
  return c;
}

/**
 * Cross-section of the wave, d metres of water ahead (shoreward) of the crest: height, and how far
 * the water leans forward. A swell is a rounded hump; as it stands up the face goes concave with
 * the crest hanging over it; broken, it is a blunt wall of whitewater.
 */
export function waveSection(c: WaveColumn, d: number, out: SeaPoint): SeaPoint {
  const { length: L, steep, wall, amp } = c;
  let g: number;
  if (d > 0) {
    const s = d / (0.62 * L);
    g = Math.exp(-s * s);
    const hollow = Math.min(1, 1.5 * steep);
    if (hollow > 0) {
      const u = d / c.face;
      const dip = (u - 1.15) / 0.4;
      const concave = (u < 1 ? Math.pow(1 - u, 2.1) : 0) - 0.06 * Math.exp(-dip * dip);
      g += hollow * (concave - g);
    }
    if (wall > 0) {
      const r = d / (0.42 * L + 0.3 * amp);
      g += wall * (Math.exp(-r * r * r * r) - g);
    }
  } else {
    const u = d / ((1.6 - 0.4 * steep) * L);
    g = Math.exp(-u * u);
  }
  out.y = amp * g;
  out.z = g > 0 ? amp * (0.55 * steep + 0.45 * wall) * g * g * Math.sqrt(g) : 0;
  return out;
}

/**
 * The lip: a sheet thrown from the crest, falling along a parabola. q runs from the crest (0) to its
 * tip (1); offsets are from the crest. The underside is the roof of the barrel.
 */
export function lipSection(c: WaveColumn, q: number, under: boolean, out: SeaPoint): SeaPoint {
  const a = c.thrown * q;
  out.z = c.reach * a;
  out.y = c.amp * (0.1 * a - a * a);
  if (under) {
    const vz = c.reach;
    const vy = c.amp * (0.1 - 2 * a);
    const k = (c.amp * 0.13 * Math.min(1, 4 * c.thrown) * Math.sqrt(1 - q)) / Math.hypot(vz, vy, 1e-6);
    out.z += vy * k;
    out.y -= vz * k;
  }
  return out;
}

const _col = newColumn();
const _sec: SeaPoint = { y: 0, z: 0 };

/**
 * Displacement of the water at material position (x, z) from this wave: vertical rise plus a
 * forward (shoreward) lean so a hollow face stands up near-vertical and the whitewater runs ahead.
 */
export function waveDisplaceAt(w: Wave, x: number, z: number, t: number, spot: SpotConfig, out: SeaPoint): void {
  const d = z - crestZAt(w, x, t);
  if (d > 3.5 * w.length || d < -5 * w.length) return;
  waveSection(waveColumn(w, x, t, spot, _col), d, _sec);
  out.y += _sec.y;
  out.z += _sec.z;
}

export function waveHeightAt(w: Wave, x: number, z: number, t: number, spot: SpotConfig): number {
  const p: SeaPoint = { y: 0, z: 0 };
  waveDisplaceAt(w, x, z, t, spot, p);
  return p.y;
}

export function chopAt(x: number, z: number, t: number): number {
  return (
    0.05 * Math.sin(0.9 * x + 1.3 * t) +
    0.04 * Math.sin(0.7 * z - 1.1 * t + 0.5 * x) +
    0.03 * Math.sin(1.9 * x - 0.6 * z + 2.1 * t) +
    secondSwellAt(x, z, t)
  );
}

/** World-space surface point for material coordinates (x, z): height plus forward lean. */
export function seaPointAt(waves: Wave[], x: number, z: number, t: number, spot: SpotConfig, out: SeaPoint): SeaPoint {
  out.y = chopAt(x, z, t);
  out.z = z;
  for (const w of waves) waveDisplaceAt(w, x, z, t, spot, out);
  return out;
}

const _pt: SeaPoint = { y: 0, z: 0 };
export function seaHeightAt(waves: Wave[], x: number, z: number, t: number, spot: SpotConfig): number {
  return seaPointAt(waves, x, z, t, spot, _pt).y;
}

function rand(a: number, b: number): number {
  return a + random() * (b - a);
}
function randInt(a: number, b: number): number {
  return Math.floor(rand(a, b + 1));
}

/** Set waves build up and then tail off: wave i of n. */
function setRamp(i: number, n: number): number {
  return 0.7 + 0.3 * Math.sin((Math.PI * (i + 0.5)) / n);
}

function pickPeel(spot: SpotConfig): Peel {
  const r = random();
  if (r < spot.rightOnly) return 1;
  if (r < spot.rightOnly + spot.leftOnly) return -1;
  return 0;
}

export class WaveScheduler {
  waves: Wave[] = [];
  private nextId = 1;
  private mode: 'lull' | 'set' = 'lull';
  private remaining = 2;
  private nextSpawnT = 1.5;
  private setBaseH = 1;
  private setPeakX = 0;
  private setSize = 5;
  private setIndex = 0;
  private lastT = 0;
  lastSetPeakX = 0;

  spot: SpotConfig;
  conditions: Conditions;

  constructor(spot: SpotConfig, conditions: Conditions) {
    this.spot = spot;
    this.conditions = conditions;
    this.setPeakX = rand(-spot.peakRange, spot.peakRange);
    setSecondSwell(conditions.swell2);
  }

  reset(conditions: Conditions): void {
    this.conditions = conditions;
    setSecondSwell(conditions.swell2);
    this.waves = [];
    this.mode = 'lull';
    this.remaining = 2;
    this.nextSpawnT = 1.5;
    this.lastT = 0;
  }

  get modeLabel(): string {
    return this.mode;
  }

  update(t: number): void {
    const spot = this.spot;
    const dt = Math.max(0, t - this.lastT);
    this.lastT = t;
    if (t >= this.nextSpawnT) {
      this.spawn(t);
    }
    for (const w of this.waves) {
      const cz = crestZ(w, t);
      if (w.isSet && w.fronts.length === 0 && cz >= w.breakZ) {
        w.fronts.push({ x: w.peakX, startT: t, dir: w.peel });
        w.nextSectionT = t + rand(3, 7);
      }
      // Over the deep section the whitewater stops advancing; it picks up again past it.
      const rf = reformAmount(w, cz);
      if (rf > 0) for (const f of w.fronts) f.startT += dt * rf;
      if (w.isSet && w.fronts.length > 0 && t > w.nextSectionT && cz < w.fadeZ) {
        w.nextSectionT = t + rand(3.5, 8);
        if (random() < spot.sectionChance) {
          const half = brokenHalfWidth(w, t, spot);
          const side = w.peel !== 0 ? w.peel : random() < 0.5 ? -1 : 1;
          w.fronts.push({ x: w.peakX + side * (half + rand(9, 22)), startT: t, dir: 0 });
        }
      }
    }
    this.waves = this.waves.filter((w) => crestZ(w, t) - crestSkew(w, 90) < BEACH_Z + 6);
  }

  private spawn(t: number): void {
    const spot = this.spot;
    if (this.remaining <= 0) {
      if (this.mode === 'lull') {
        this.mode = 'set';
        this.setSize = randInt(spot.setMin, spot.setMax);
        this.remaining = this.setSize;
        this.setIndex = 0;
        this.setBaseH = rand(spot.minHeight, spot.maxHeight);
        this.setPeakX = rand(-spot.peakRange, spot.peakRange);
        this.lastSetPeakX = this.setPeakX;
      } else {
        this.mode = 'lull';
        this.remaining = randInt(spot.lullMin, spot.lullMax);
      }
    }
    let wave: Wave;
    if (this.mode === 'set') {
      const ramp = setRamp(this.setIndex, this.setSize);
      const h = this.setBaseH * ramp * rand(0.9, 1.1);
      wave = this.makeWave(t, h, this.setPeakX + rand(-4, 4), true, pickPeel(spot));
      wave.setIndex = this.setIndex + 1;
      wave.setSize = this.setSize;
      this.setIndex++;
      this.nextSpawnT = t + rand(7, 8.5);
    } else {
      const h = rand(0.2, 0.42);
      wave = this.makeWave(t, h, rand(-spot.peakRange, spot.peakRange), false, 0);
      this.nextSpawnT = t + rand(4, 5.5);
    }
    this.remaining--;
    this.waves.push(wave);
  }

  private makeWave(t: number, height: number, peakX: number, isSet: boolean, peel: Peel): Wave {
    const shift = tideShift(this.conditions, t);
    const breakZ = BREAK_Z + shift;
    const fadeZ = FADE_Z + shift;
    let reform: Reform | null = null;
    if (isSet && height >= 0.9 && random() < 0.25) {
      const z0 = breakZ + rand(8, 14);
      reform = { z0, z1: Math.min(fadeZ - 6, z0 + rand(8, 12)) };
    }
    return {
      id: this.nextId++,
      height,
      peakX,
      z0: SPAWN_Z,
      t0: t,
      speed: this.spot.waveSpeed,
      length: 2.2 + 1.6 * height,
      shoulderWidth: 14 + 6 * height,
      isSet,
      setIndex: 0,
      setSize: 0,
      fronts: [],
      nextSectionT: Infinity,
      passedSurfer: false,
      peel,
      angle: this.conditions.angle + rand(-0.03, 0.03),
      breakZ,
      fadeZ,
      hollow: isSet ? rollHollow(this.conditions) : 1,
      reform,
    };
  }

  /** Nearest set wave still out to sea of the given z. */
  nextSetWave(t: number, z: number): Wave | undefined {
    let best: Wave | undefined;
    let bestZ = -Infinity;
    for (const w of this.waves) {
      if (!w.isSet) continue;
      const cz = crestZ(w, t);
      if (cz < z && cz > bestZ) {
        best = w;
        bestZ = cz;
      }
    }
    return best;
  }
}
