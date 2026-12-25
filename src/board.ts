// The board and whoever stands on it: one motion model for sitting, paddling, catching and riding.
// Five stations along the hull float on the water; faster, the hull planes. The push of a wave is
// nothing but the slope of the water under those stations, so nobody decides that a wave is "caught".
// See docs/physics/floating-board.md, planing-board.md and surfing-dynamics.md.
//
// Axes: heading 0 faces the beach (+z); f points along the board, e to the rider's left (+x at heading
// 0). Lean and yaw rate are positive to the left, pitch is positive nose up.

import { G, newWater, smoothstep, type Water } from './wave';

/** Fixed step (s); two per wave step. */
export const BOARD_STEP = 1 / 120;

/** Paddling is this much stronger than in life. The only place where the player gets help. */
const PADDLE_BOOST = 1.5;
/** Extra slope force while stroking down the slope, against the last bit of bad luck when catching. */
const CATCH_ASSIST = 0.15;

const RHO = 1025;
const M = 91;
/** All-round SUP: length, width, thickness and still-water draft (m). */
const L = 3.2;
const B = 0.81;
const T = 0.08;
const DRAFT = 0.051;
/** Stations along the hull: position, share of the area, bottom rocker (m). */
const S = [-0.4 * L, -0.2 * L, 0, 0.2 * L, 0.4 * L];
const W = [0.62, 0.97, 1, 0.96, 0.6].map((w) => w / 4.15);
const ROCKER = [0.01, 0, 0, 0.005, 0.05];
const NOSE = 4;

/** Speed (m/s) at which the hull starts and has finished climbing out of its own wave. */
const V_HULL = 2.55;
const PLANE_1 = 2.1 * V_HULL;

const LEAN_MAX = 0.96;
/** Leg reach (m) before the feet have to move: fore-aft, sideways. */
const REACH_F = 0.22;
const REACH_E = 0.2;
const RIDER_H = 1;
/** Time (s) a rider takes to lean into a pull that lasts. */
const SETTLE = 0.18;

export type Cause = 'pearl' | 'rail' | 'lip' | 'balance';

export interface Controls {
  /** -1 left .. 1 right, as the rider sees it. */
  turn: number;
  /** -1 weight back .. 1 weight forward and easy strokes. */
  fore: number;
  power: boolean;
  /** Pull of a tow rope (m/s²) along x and z, and the way it leads (rad), while its handle is held. */
  tow?: { x: number; z: number; way: number } | null;
}

export type Blade = 'none' | 'stroke' | 'sweep' | 'back' | 'brake';

/** How close each way of falling is: 1 is a fall. */
export type Risks = Record<Cause, number>;

export type Sampler = (x: number, z: number, out: Water) => Water;

const clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);

/**
 * Drag per kilogram (m/s²) at speed V through the water, weight at p (-1 tail .. 1 nose), under load N
 * (m/s²; G on flat water): a displacement hull below V_HULL, a planing one (Savitsky) above.
 */
export function drag(V: number, p: number, N: number): number {
  const u = V / V_HULL;
  const s = smoothstep(1, 2.1, u);
  const slow = (6.5 * V * V) / M + N * 0.055 * (smoothstep(0.6, 1.08, u) + 0.35 * smoothstep(1.08, 1.6, u));
  if (s === 0) return slow;
  const x = (0.75 + (p > 0 ? 0.25 : 0.35) * p) * Math.sqrt(Math.min(1, 7 / V));
  const wet = Math.min(x * (1.33 + 6.3 / (V * V)), 2.7);
  const b = p < 0 ? 0.8 * (1 + 0.25 * p) : 0.8;
  const lam = wet / b;
  const rl = Math.sqrt(lam);
  const CL = (M * N) / (0.5 * RHO * V * V * b * b);
  const deg = Math.min(20, Math.pow(CL / (0.012 * rl + (0.0055 * lam * lam * rl * G * b) / (V * V)), 0.909));
  const tau = Math.hypot(deg * 0.01745, 0.052);
  const base = 0.06 * (1 - 0.5 * p + (p < 0 ? 0.4 * p * p : 0));
  // Without the last factor, weight back would be the faster trim on waves over 2 m.
  const trim = p < 0 ? 1 - 0.5 * p : 1 - 0.15 * p;
  const plane = 1.15 * trim * (N * (Math.tan(tau) + base) + ((0.5 * RHO * 0.0032 * wet * b) / M + 0.0032) * V * V);
  return (1 - s) * slow + s * plane;
}

export class Board {
  x = 0;
  z = 0;
  vx = 0;
  vz = 0;
  heading = Math.PI;
  /** Height of the bottom amidships, pitch and roll, with their rates. */
  y = 0;
  vy = 0;
  pitch = 0;
  roll = 0;
  private pitchV = 0;
  private rollV = 0;
  private yawV = 0;
  /** Rail lean and weight along the board, eased towards what the keys ask for. */
  lean = 0;
  fore = 0;
  /** Paddling: phase of the stroke (one pull per 2π), side of the blade, what it is doing. */
  phase = 0;
  side: 1 | -1 = 1;
  blade: Blade = 'none';
  /** 0 = fresh, 1 = spent. */
  fatigue = 0;
  power = 0;
  /** Speed through the water (m/s), side-slip (rad), weight on the board (1 = standing still), planing 0..1. */
  V = 0;
  slip = 0;
  load = 1;
  planing = 0;
  risk: Risks = { pearl: 0, rail: 0, lip: 0, balance: 0 };
  /** Set in the step in which the rider falls. */
  fell: Cause | null = null;
  /** The water amidships, averaged slope of what the hull lies on. */
  water: Water = newWater();
  gx = 0;
  gz = 0;
  /** Acceleration (m/s²) the slope gives the board along the water's fall line, and where it points. */
  push = 0;
  pushDir = 0;

  // Rider: how far the body has tipped (extrapolated) and where the feet press, fore-aft and sideways.
  private tipF = 0;
  private tipE = 0;
  private footF = 0;
  private footE = 0;
  private slowF = 0;
  private slowE = 0;
  private brace = 0;
  private lastV: [number, number] = [0, 0];
  private lastRail = 0;
  private sinceRail = 9;
  /** Speed (m/s) still to come out of the last swing. */
  private pump = 0;
  /** Being swept backwards ends in a fall: how much of it the legs have taken. */
  private astern = 0;
  private lastH = NaN;
  private lastSf = 0;
  private lastSe = 0;
  private readonly st = [newWater(), newWater(), newWater(), newWater(), newWater()];

  /** Afloat and still at a point, facing out to sea unless told otherwise. */
  place(x: number, z: number, heading: number, sample: Sampler): void {
    this.x = x;
    this.z = z;
    this.heading = heading;
    this.vx = this.vz = this.vy = this.pitchV = this.rollV = this.yawV = 0;
    this.lean = this.fore = this.phase = this.power = this.V = this.slip = this.planing = this.push = 0;
    this.blade = 'none';
    this.calm();
    const w = sample(x, z, this.water);
    this.y = w.y - DRAFT;
    const fx = Math.sin(heading);
    const fz = Math.cos(heading);
    this.pitch = Math.atan(fx * w.gx + fz * w.gz);
    this.roll = Math.atan(-(fz * w.gx - fx * w.gz));
    this.lastH = NaN;
    this.load = 1;
  }

  /** Steady on the feet again. */
  calm(): void {
    this.tipF = this.tipE = this.footF = this.footE = this.slowF = this.slowE = this.brace = this.astern = 0;
    this.lastV = [this.vx, this.vz];
    this.risk = { pearl: 0, rail: 0, lip: 0, balance: 0 };
    this.fell = null;
  }

  step(ctl: Controls, sample: Sampler): void {
    const dt = BOARD_STEP;
    const st = this.st;
    let fx = Math.sin(this.heading);
    let fz = Math.cos(this.heading);

    // ---- hands and feet
    const V0 = this.V;
    const fast = smoothstep(2.5, 3.5, V0);
    const steer = -ctl.turn;
    const leanTo = steer * LEAN_MAX * (0.25 + 0.75 * smoothstep(2.3, 5.5, V0));
    const easing = Math.abs(leanTo) < Math.abs(this.lean) || leanTo * this.lean < 0;
    this.lean += (leanTo - this.lean) * (1 - Math.exp(-(easing ? 6 : 2.4) * dt));
    // Paddling keeps the weight near the middle; the deep stances are for riding.
    const foreTo = ctl.fore * (ctl.power && ctl.fore < 0 ? 0.6 : 1) * (ctl.fore > 0 ? 0.35 + 0.65 * fast : 0.6 + 0.4 * fast);
    this.fore += (foreTo - this.fore) * (1 - Math.exp(-3 * dt));

    // ---- water under the five stations
    let H = 0;
    let gx = 0;
    let gz = 0;
    let ux = 0;
    let uz = 0;
    let foam = 0;
    let Sf = 0;
    let ss = 0;
    let twist = 0;
    for (let i = 0; i < 5; i++) {
      const o = sample(this.x + S[i] * fx, this.z + S[i] * fz, st[i]);
      H += W[i] * o.y;
      gx += W[i] * o.gx;
      gz += W[i] * o.gz;
      ux += W[i] * o.ux;
      uz += W[i] * o.uz;
      foam += W[i] * o.foam;
      Sf += W[i] * S[i] * o.y;
      ss += W[i] * S[i] * S[i];
      twist += W[i] * S[i] * (o.ux * fz - o.uz * fx);
    }
    Sf /= ss;
    const Se = gx * fz - gz * fx;
    if (Number.isNaN(this.lastH)) {
      this.lastH = H;
      this.lastSf = Sf;
      this.lastSe = Se;
    }
    const Hr = clamp((H - this.lastH) / dt, -7, 7);
    const Sfr = clamp((Sf - this.lastSf) / dt, -4, 4);
    const Ser = clamp((Se - this.lastSe) / dt, -4, 4);
    this.lastH = H;
    this.lastSf = Sf;
    this.lastSe = Se;

    // ---- heave and pitch: each station pushes up with the water it displaces, and with lift once planing
    const lam = this.planing;
    const trim = lam * 0.07 * (1 - this.fore);
    const cap = T / DRAFT + 1.6 * lam;
    let Fy = 0;
    let Fx = 0;
    let Fz = 0;
    let Mp = 0;
    for (let i = 0; i < 5; i++) {
      const d = st[i].y - (this.y + S[i] * Math.sin(this.pitch - trim) + ROCKER[i]);
      const f = W[i] * G * clamp(d / DRAFT, 0, cap);
      Fy += f;
      Fx -= f * st[i].gx;
      Fz -= f * st[i].gz;
      Mp += f * S[i];
    }
    const wet = clamp(Fy / G, 0, 1);
    const damp = clamp((9 + 6 * lam) * wet * (Hr - this.vy), -1.5 * G, 1.5 * G);
    const up = Math.max(0, Fy + damp);
    Fx -= (up - Fy) * gx;
    Fz -= (up - Fy) * gz;
    this.vy += dt * (up - G);
    this.y += dt * this.vy;
    // Pitching inertia per kilogram: board, rider and the water that moves along.
    const Ip = 1.5;
    this.pitchV += (dt * (Mp - G * 0.15 * this.fore) + dt * 11 * wet * (Sfr - this.pitchV)) / Ip;
    this.pitch = clamp(this.pitch + dt * this.pitchV, -1, 1);
    // Roll follows the water and the rail.
    this.rollV += dt * (90 * (Math.atan(-Se) + this.lean * 0.8 - this.roll) - 14 * (this.rollV + Ser * wet));
    this.roll += dt * this.rollV;
    const N = clamp(up, 0.2 * G, 3 * G);
    this.load = up / G;

    // ---- velocity through the water, in board axes lying in the surface
    const tow = ctl.tow;
    this.vx += (Fx + (tow?.x ?? 0)) * dt;
    this.vz += (Fz + (tow?.z ?? 0)) * dt;
    const J = 1 + gx * gx + gz * gz;
    const rj = 1 / Math.sqrt(J);
    const nx = -gx * rj;
    const nz = -gz * rj;
    let l = 0;
    let fy = 0;
    const axes = () => {
      const d = fx * gx + fz * gz;
      l = 1 / Math.sqrt(1 + d * d);
      fy = d * l;
    };
    axes();
    const wx = this.vx - ux;
    const wz = this.vz - uz;
    const wy = wx * gx + wz * gz;
    let wf = (wx * fx + wz * fz) * l + wy * fy;
    let ws = wx * (rj * fz * l - nz * fy) + wy * (nz * fx * l - nx * fz * l) + wz * (nx * fy - rj * fx * l);
    const V = Math.hypot(wf, ws);
    this.V = V;
    this.planing = smoothstep(V_HULL, PLANE_1, V);
    const slip = Math.atan2(ws, Math.abs(wf));
    this.slip = slip;
    const q = (0.5 * RHO * V * V) / M;

    // ---- turning: the lean sets the curve, rail and fin have to hold it
    const t = Math.tan(this.lean);
    const at = Math.abs(t);
    const omega = ((V * N * t) / (N * at * 1.8 * (1 + 0.5 * this.fore) + V * V + 1e-3)) * (wf < 0 ? -0.5 : 1);
    const s2 = Math.sin(slip) ** 2;
    const stalled = Math.abs(slip) > 0.31;
    // Across a face the uphill rail is always a little set, or the board would slide down sideways.
    const edge = smoothstep(2, 4.5, V);
    const hold = wet * (q * (0.03 * (stalled ? 0.65 : 1) + 0.15 * s2) + N * (Math.min(at, 1.3) * smoothstep(0.5, 2.5, V) + 0.05 + 0.3 * edge));
    const need = Math.abs(V * omega);
    const grip = need > hold ? hold / need : 1;
    // The blade turns the board where it lies; the water catching it side-on does too.
    let sweep = steer * ((ctl.power ? 1.15 : 0.85) * (1 - lam) + (ctl.power ? 0.6 * lam : 0));
    if (tow) {
      // Hands on the rope: no blade to turn with, but the feet keep the nose to the pull.
      const off = tow.way - this.heading;
      const tight = smoothstep(0, 1.2, Math.hypot(tow.x, tow.z));
      sweep = clamp(2.5 * Math.atan2(Math.sin(off), Math.cos(off)), -1.6, 1.6) * Math.max(tight, 0.6 * (1 - lam)) * (1 - 0.7 * Math.abs(ctl.turn));
    }
    const vSide = twist / ss;
    this.yawV += (sweep + clamp(vSide, -1, 1) * (0.4 - 0.25 * lam) - this.yawV) * (1 - Math.exp(-(sweep ? 5 : 3) * dt));
    const turn = omega * dt;
    const swing = this.yawV * dt;
    this.heading += turn + swing;
    if (this.heading > Math.PI) this.heading -= 2 * Math.PI;
    else if (this.heading < -Math.PI) this.heading += 2 * Math.PI;
    {
      const a = turn * (grip - 1) - swing;
      const c = Math.cos(a);
      const s = Math.sin(a);
      const f = wf;
      wf = f * c - ws * s;
      ws = f * s + ws * c;
    }
    // Side-slip dies away, within what is left of the hold; whitewater carries a board sideways.
    const rate = 0.8 + 3 * edge + (0.5 * RHO * V * (0.03 * 3 + 0.15 * s2)) / M;
    const capS = Math.max(hold - need * grip, 0.05 * N) * dt;
    ws -= clamp(ws * (1 - Math.exp(-rate * dt)), -capS, capS);

    // ---- drag, divided in so that it can never reverse the board
    const lat = (V * omega) / N;
    const slow = drag(V, this.fore, N * Math.sqrt(1 + lat * lat)) + N * 0.03 * lat * lat;
    let ahead = 0;
    // Nose under: it scoops water.
    const dip = st[NOSE].y - (this.y + S[NOSE] * Math.sin(this.pitch) + ROCKER[NOSE]);
    const under = clamp(dip - T - 0.02, 0, 0.25);
    if (under > 0 && wf > 0) ahead += (0.5 * RHO * 2 * 0.6 * B * under * wf * wf) / M;
    // Tail first there is no rocker to ride up on: the square end digs in and drags.
    const astern = smoothstep(1, 3, -wf);
    if (astern > 0) ahead += 2 * astern * slow;
    const brake = ctl.power && ctl.fore < 0 ? fast : 0;
    if (brake > 0) ahead += brake * Math.min(q * 0.061 * 1.2, 220 / M);
    wf /= 1 + ((slow + Math.min(ahead, 9)) * dt) / Math.max(V, 0.05);

    // ---- legs and arms
    const thrust = this.paddle(ctl, wf, fast, dt);
    wf += thrust * dt;
    this.sinceRail += dt;
    const rail = at > 0.3 ? Math.sign(t) : 0;
    if (rail && rail !== this.lastRail) {
      // Swinging from rail to rail up the face pumps speed out of the wave.
      const upRail = Math.sign(-Se);
      if (rail === -upRail && this.sinceRail > 0.35 && this.sinceRail < 1.3 && V > 3.5) this.pump = 330 / (M * V);
      this.lastRail = rail;
      this.sinceRail = 0;
    }
    const pumped = this.pump * Math.min(1, 5 * dt);
    this.pump -= pumped;
    wf += pumped;

    // ---- back to the beach's axes, on the new heading
    fx = Math.sin(this.heading);
    fz = Math.cos(this.heading);
    axes();
    this.vx = ux + wf * fx * l + ws * (rj * fz * l - nz * fy);
    this.vz = uz + wf * fz * l + ws * (nx * fy - rj * fx * l);

    // Whitewater shoves with everything it has.
    let shove = 0;
    if (foam > 0.01) {
      // The roller runs with the crest, faster than the water it runs over.
      const w = this.water;
      const roll = w.front ? w.c / Math.sqrt(1 + w.zx * w.zx) : 0;
      const dx = (w.front ? -w.zx * roll : ux) - this.vx;
      const dz = (w.front ? roll : uz) - this.vz;
      const dv = Math.hypot(dx, dz);
      // End-on there is little more than a nose or tail and two shins to hit.
      const side = Math.abs(dx * fz - dz * fx) / Math.max(dv, 0.1);
      const size = Math.min(w.H, 1) * (0.4 + 0.6 * side);
      const k = (size * Math.min(foam * 108 * dv, 900 / Math.max(dv, 0.1))) / M;
      const g = 1 - Math.exp(-k * dt);
      this.vx += dx * g;
      this.vz += dz * g;
      shove = k * dv;
    }

    // The push of the slope, for the HUD, and the little help in catching it.
    const gl = Math.hypot(gx, gz);
    this.push = G * gl;
    this.pushDir = Math.atan2(-gx, -gz);
    const w = this.water;
    if (thrust > 0 && w.wave && w.front && gl > 0.05) {
      const vc = (this.vz / Math.max(1, w.c));
      const straight = Math.cos(this.pushDir - this.heading);
      const help = CATCH_ASSIST * smoothstep(0.3, 0.6, vc) * (1 - smoothstep(0.95, 1.05, vc)) * smoothstep(0.82, 0.92, straight);
      this.vx += help * Fx * dt;
      this.vz += help * Fz * dt;
    }

    this.x += this.vx * dt;
    this.z += this.vz * dt;
    sample(this.x, this.z, this.water);
    this.gx = gx;
    this.gz = gz;
    this.balance(ctl, Sf, Se, V * omega * grip, thrust + pumped / dt, foam, shove, dip, wf, dt);
  }

  /** Thrust (m/s²) of the strokes, whose rhythm and strength follow what the rider asks for. */
  private paddle(ctl: Controls, wf: number, fast: number, dt: number): number {
    const tired = this.fatigue;
    let peak = 0;
    let period = 1.25;
    let blade = 3.4;
    this.blade = 'none';
    if (ctl.tow) {
      // The arms are busy.
    } else if (ctl.power && ctl.fore < 0) {
      this.blade = fast > 0.5 ? 'brake' : 'back';
      peak = -90 * (1 - fast);
      period = 1.1;
    } else if (ctl.power) {
      this.blade = ctl.turn ? 'sweep' : 'stroke';
      peak = 250 * (1 - 0.6 * tired) * (ctl.turn ? 0.65 : 1);
      period = 0.86 * (1 + 0.35 * tired);
      blade = 4.6 - tired;
    } else if (ctl.fore > 0) {
      this.blade = 'stroke';
      peak = 80;
    } else if (ctl.fore < 0 && fast < 1) {
      this.blade = 'back';
      peak = -60 * (1 - fast);
      period = 1.3;
    } else if (ctl.turn && fast < 1) {
      this.blade = 'sweep';
      peak = 25;
    }
    blade *= Math.sqrt(PADDLE_BOOST);
    if (peak > 0 && wf > blade - 0.3) this.blade = 'none';
    let F = 0;
    if (this.blade === 'none' || this.blade === 'brake') {
      this.phase = 0;
    } else {
      const was = this.phase;
      this.phase += (2 * Math.PI * dt) / period;
      // Three pulls a side; a sweep stays on the outside of the turn.
      const n = Math.floor(this.phase / (2 * Math.PI));
      if (n !== Math.floor(was / (2 * Math.PI)) && n % 3 === 0) this.side = this.side === 1 ? -1 : 1;
      F = peak * Math.max(0, Math.sin(this.phase));
      const gap = Math.max(0, blade - Math.abs(wf));
      F = Math.sign(F) * Math.min(Math.abs(F), 54 * gap * gap);
    }
    if (ctl.turn && this.blade !== 'none') this.side = ctl.turn > 0 ? 1 : -1;
    // Above 90 W the arms draw on a reserve; below, they recover.
    const P = Math.abs(F) * (Math.abs(wf) / Math.sqrt(PADDLE_BOOST) + Math.sqrt(Math.abs(F) / 54));
    this.power += (P - this.power) * (dt / 3);
    const over = this.power - 90;
    this.fatigue = clamp(this.fatigue + (over > 0 ? over / 6000 : (over * this.fatigue) / 2500 - 0.004) * dt, 0, 1);
    return (F * PADDLE_BOOST) / M;
  }

  /** The rider on the board, and how near each way of falling is. */
  private balance(ctl: Controls, Sf: number, Se: number, carve: number, thrust: number, foam: number, shove: number, dip: number, wf: number, dt: number): void {
    const w = this.water;
    const fx = Math.sin(this.heading);
    const fz = Math.cos(this.heading);
    const ax = (this.vx - this.lastV[0]) / dt;
    const az = (this.vz - this.lastV[1]) / dt;
    this.lastV[0] = this.vx;
    this.lastV[1] = this.vz;
    const tired = this.fatigue;
    const crouch = Math.max(this.planing, 0.6 * foam);
    // What shakes the rider: the deck's own acceleration, less what they do on purpose, and half the tilt of the water.
    // Against a rope they lean back.
    const tx = 0.85 * (ctl.tow?.x ?? 0);
    const tz = 0.85 * (ctl.tow?.z ?? 0);
    const dF = -(ax * fx + az * fz - 0.7 * thrust - (tx * fx + tz * fz)) - 0.5 * G * Sf;
    const dE = -(ax * fz - az * fx - carve - (tx * fz - tz * fx)) - 0.5 * G * Se;
    this.slowF += ((dF - this.slowF) * dt) / SETTLE;
    this.slowE += ((dE - this.slowE) * dt) / SETTLE;
    const w0 = Math.sqrt(G / (RIDER_H - 0.25 * crouch));
    const tau = 0.13 * (1 + 0.6 * tired);
    // A handle to hold on to is worth a wider stance.
    const firm = (1 - 0.25 * tired) * (ctl.tow ? 1.6 : 1);
    // Weight back braces against the foam hitting from behind.
    const limF = (REACH_F + 0.12 * crouch + 0.08 * Math.max(0, -this.fore)) * firm;
    const limE = (REACH_E + 0.06 * this.planing + 0.05 * crouch + (ctl.power ? 0.03 : 0)) * firm + (this.brace > 0 ? 0.11 : 0);
    this.tipF += dt * (w0 * (this.tipF - this.footF) + clamp(dF - this.slowF, -14, 14) / w0);
    this.footF += (dt / tau) * (clamp(2 * this.tipF, -limF, limF) - this.footF);
    this.tipE += dt * (w0 * (this.tipE - this.footE) + clamp(dE - this.slowE, -14, 14) / w0);
    this.footE += (dt / tau) * (clamp(2 * this.tipE, -limE, limE) - this.footE);
    const raw = Math.max(Math.abs(this.tipF) / limF, Math.abs(this.tipE) / limE);
    if (this.brace > -2) this.brace -= dt;
    if (raw > 1 && this.brace <= -2) this.brace = 0.4;
    const R = this.risk;
    R.balance += (Math.min(1, raw) - R.balance) * Math.min(1, dt / (raw > R.balance ? 0.05 : 0.6));

    const V = this.V;
    const follow = (k: Cause, load: number, up: number, down: number) => {
      const l = Math.min(load, 1.25);
      R[k] = clamp(R[k] + ((l - R[k]) * dt) / (l > R[k] ? up : down), 0, 1);
      if (R[k] >= 1) this.fell = k;
    };
    this.fell = null;
    follow('pearl', Math.max(0, dip / T - (ctl.tow ? 1.1 : 0.6)) * smoothstep(2, 4, wf), 0.3, 0.5);
    const slide = (Math.abs(this.slip) / 0.31) * 0.85 * smoothstep(2.5, 4.5, V) * (1 - foam);
    const tilt = Math.abs(this.lean) / (0.3 + 0.75 * smoothstep(2, 6.5, V)) * smoothstep(1.5, 3, V);
    follow('rail', Math.max(slide, tilt), 0.35, 0.5);
    // Under the lip as it throws. The barrel behind it is safe, right at the crest is not.
    const throwing = smoothstep(-0.35, 0, w.age) * (1 - smoothstep(0.9, 1.6, w.age));
    const q = w.wave?.q ?? 0;
    follow('lip', w.front ? 1.4 * smoothstep(0.72, 0.95, w.r) * throwing * (0.35 + 0.65 * q) : 0, 0.35, 0.4);
    const rough = foam > 0.3 || w.age > -0.5 ? 0.7 : 0.2;
    this.astern = clamp(this.astern + (wf < -2.5 ? (-wf - 2.5) * rough : -1) * dt, 0, 1);
    R.balance = Math.max(R.balance, this.astern);
    if (raw > 1.6 || this.astern >= 1 || (raw > 1 && this.brace <= 0 && this.brace > -2)) this.fell ??= 'balance';
    if (this.fell === 'balance') R.balance = 1;
    this.shove = shove;
  }

  /** Push of the whitewater (m/s²), for spray and sound. */
  shove = 0;
}
