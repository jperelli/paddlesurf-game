import * as THREE from 'three';
import type { BoardSpec } from './looks';
import type { SurferPalette } from './palette';

// The boards, lofted from stations the way a shaper draws them: outline, rocker, foil (how the thickness runs) and rails.
// The curves are traced from photos of real boards, see docs/boards.md. Metres; local +z is the nose, y = 0 the lowest
// point of the bottom.

type Curve = readonly (readonly [at: number, value: number])[];

export interface HullShape {
  thick: number;
  /** Half the width as a share of the widest, along the board: 0 nose .. 1 tail. */
  outline: Curve;
  noseRocker: number;
  tailRocker: number;
  /** 0 thinned out towards nose and tail for surfing .. 1 thick all along. */
  full: number;
  /** 0 flat bottom .. 1 a bow that cuts the water like a ship's. */
  bow: number;
  /** A tail cut off square: how far its corners lie in front of its middle (m). */
  cut?: number;
  /** Depth (m) of the sunken deck to stand in. */
  cockpit: number;
  /** The deck pad: front and back end. */
  pad: readonly [front: number, back: number];
}

/** By the order of BOARDS: Salt Gypsy All-Rounder 10'6, Starboard Touring 12'6, Starboard Pro 9'0. */
const SHAPES: HullShape[] = [
  {
    thick: 0.121,
    outline: [[0, 0], [0.005, 0.135], [0.01, 0.195], [0.02, 0.285], [0.035, 0.38], [0.05, 0.453], [0.075, 0.558], [0.1, 0.641], [0.15, 0.761], [0.2, 0.846], [0.25, 0.908], [0.3, 0.947], [0.35, 0.978], [0.4, 0.993], [0.45, 1], [0.5, 1], [0.55, 0.99], [0.6, 0.966], [0.65, 0.94], [0.7, 0.897], [0.75, 0.846], [0.8, 0.78], [0.85, 0.703], [0.9, 0.594], [0.925, 0.532], [0.95, 0.454], [0.97, 0.385], [1, 0.28]],
    noseRocker: 0.13,
    tailRocker: 0.045,
    full: 0.27,
    bow: 0,
    cut: 0.03,
    cockpit: 0,
    pad: [0.55, -1.3],
  },
  {
    thick: 0.14,
    outline: [[0, 0], [0.01, 0.061], [0.02, 0.112], [0.035, 0.173], [0.05, 0.227], [0.075, 0.306], [0.1, 0.378], [0.15, 0.503], [0.2, 0.614], [0.25, 0.714], [0.3, 0.804], [0.35, 0.878], [0.4, 0.939], [0.45, 0.977], [0.5, 0.997], [0.55, 0.995], [0.6, 0.974], [0.65, 0.941], [0.7, 0.898], [0.75, 0.846], [0.8, 0.788], [0.85, 0.727], [0.9, 0.664], [0.95, 0.604], [1, 0.55]],
    noseRocker: 0.055,
    tailRocker: 0.03,
    full: 0.65,
    bow: 1,
    cut: 0.025,
    cockpit: 0.022,
    pad: [0.62, -1.25],
  },
  {
    thick: 0.108,
    outline: [[0, 0], [0.005, 0.055], [0.01, 0.1], [0.02, 0.169], [0.035, 0.25], [0.05, 0.322], [0.075, 0.43], [0.1, 0.521], [0.15, 0.664], [0.2, 0.772], [0.25, 0.853], [0.3, 0.912], [0.35, 0.956], [0.4, 0.985], [0.45, 0.999], [0.5, 1], [0.55, 0.992], [0.6, 0.973], [0.65, 0.941], [0.7, 0.894], [0.75, 0.832], [0.8, 0.756], [0.85, 0.66], [0.9, 0.53], [0.925, 0.45], [0.95, 0.353], [0.97, 0.262], [0.985, 0.18], [0.995, 0.1], [1, 0]],
    noseRocker: 0.15,
    tailRocker: 0.055,
    full: 0,
    bow: 0,
    cockpit: 0,
    pad: [0.5, -1.15],
  },
];

/** Thickness of a surf SUP along its length, as a share of the thickest. */
const FOIL: Curve = [[0, 0.2], [0.02, 0.3], [0.07, 0.46], [0.11, 0.57], [0.16, 0.69], [0.2, 0.77], [0.25, 0.84], [0.3, 0.9], [0.36, 0.96], [0.43, 1], [0.5, 1], [0.6, 0.95], [0.7, 0.85], [0.8, 0.7], [0.9, 0.5], [0.97, 0.33], [1, 0.26]];

/** Smooth curve through the points that never swings past them, read at t in 0..1. */
function curve(points: Curve, turn = round): (t: number) => number {
  const xs = points.map((p) => turn(p[0]));
  const ys = points.map((p) => p[1]);
  const n = xs.length;
  const d = ys.slice(1).map((y, i) => (y - ys[i]) / (xs[i + 1] - xs[i]));
  const m = ys.map((_, i) => (i === 0 ? d[0] : i === n - 1 ? d[n - 2] : d[i - 1] * d[i] <= 0 ? 0 : (2 * d[i - 1] * d[i]) / (d[i - 1] + d[i])));
  return (t) => {
    const x = turn(t);
    let i = 0;
    while (i < n - 2 && x > xs[i + 1]) i++;
    const h = xs[i + 1] - xs[i];
    const u = (x - xs[i]) / h;
    const v = 1 - u;
    return v * v * (1 + 2 * u) * ys[i] + u * u * (3 - 2 * u) * ys[i + 1] + h * u * v * (v * m[i] - u * m[i + 1]);
  };
}

// Measured along the edge of a circle, so that round ends come out round: both ends, or only the first.
const round = (t: number) => Math.acos(1 - 2 * THREE.MathUtils.clamp(t, 0, 1));
const roundNose = (t: number) => Math.acos(1 - THREE.MathUtils.clamp(t, 0, 1));
const { lerp, smoothstep } = THREE.MathUtils;
const foil = curve(FOIL);

/** One cut across the hull: half its width, bottom and height, how high the rail sticks out, how boxy it is above and below. */
interface Station {
  w: number;
  bottom: number;
  thick: number;
  apex: number;
  deck: number;
  belly: number;
}

export class Hull {
  readonly shape: HullShape;
  readonly length: number;
  readonly spec: BoardSpec;
  private readonly outline: (t: number) => number;

  constructor(spec: BoardSpec) {
    this.spec = spec;
    this.shape = SHAPES[spec.hull];
    this.length = spec.nose - spec.tail;
    this.outline = curve(this.shape.outline, this.shape.cut === undefined ? round : roundNose);
  }

  private at(z: number): number {
    return (this.spec.nose - z) / this.length;
  }

  /** Half the width at z. */
  halfWidth(z: number): number {
    const t = this.at(z);
    return t < -1e-6 || t > 1 + 1e-6 ? 0 : this.spec.halfW * this.outline(t);
  }

  private station(t: number): Station {
    const s = this.shape;
    const nose = Math.max(0, 1 - t / 0.42);
    const tail = Math.max(0, (t - 0.55) / 0.45);
    // Round ends are round from the side as well.
    const ahead = (t * this.length) / 0.05;
    const behind = s.cut === undefined ? ((1 - t) * this.length) / 0.05 : 1;
    const end = 0.35 + 0.65 * Math.sqrt(Math.min(1, ahead, behind));
    const thick = s.thick * lerp(foil(t), 1, s.full * (s.bow ? 0.85 : 1)) * end;
    const bow = s.bow * (1 - smoothstep(t, 0.05, 0.36));
    const middle = s.noseRocker * nose ** 2.6 + s.tailRocker * tail ** 2;
    const lift = (s.thick * lerp(foil(t), 1, s.full * (s.bow ? 0.85 : 1)) - thick) / 2;
    return {
      w: Math.max(0.004, this.spec.halfW * this.outline(t)),
      bottom: middle + lift,
      thick,
      apex: lerp(lerp(0.46, 0.34, smoothstep(t, 0.55, 1)), 0.6, bow),
      deck: lerp(2.7, 1.5, bow),
      belly: lerp(lerp(3.2, 6, smoothstep(t, 0.6, 0.95)), 1.45, bow),
    };
  }

  /** Height of the deck at a point of it. */
  deckY(x: number, z: number): number {
    const st = this.station(this.at(z));
    return st.bottom + st.thick * (st.apex + (1 - st.apex) * (1 - Math.min(1, Math.abs(x) / st.w) ** st.deck) ** (1 / st.deck)) - this.sunk(x, z, st.w);
  }

  bottomY(x: number, z: number): number {
    const st = this.station(this.at(z));
    return st.bottom + st.thick * st.apex * (1 - (1 - Math.min(1, Math.abs(x) / st.w) ** st.belly) ** (1 / st.belly));
  }

  private sunk(x: number, z: number, w: number): number {
    const { cockpit, pad } = this.shape;
    if (!cockpit) return 0;
    const side = smoothstep(w - Math.abs(x), 0.045, 0.085);
    return cockpit * side * smoothstep(pad[0] + 0.32 - z, 0, 0.12) * smoothstep(z - pad[1] + 0.14, 0, 0.1);
  }

  /** How far the corners of a square tail lie ahead, at the edge of the board. */
  private skew(t: number): number {
    return (this.shape.cut ?? 0) * Math.max(0, (t - 0.9) / 0.1) ** 2;
  }

  geometry(): THREE.BufferGeometry {
    const ALONG = 84;
    const ACROSS = 30;
    const pos: number[] = [];
    const uv: number[] = [];
    const index: number[] = [];
    const { spec, length } = this;
    // Rings from nose to tail; then the ends are closed by the same ring drawn in to a point.
    const rings: [t: number, size: number, out: number][] = [[0, 0, 0.002]];
    for (let i = 0; i <= ALONG; i++) rings.push([(1 - Math.cos((Math.PI * i) / ALONG)) / 2, 1, 0]);
    if (this.shape.cut !== undefined) rings.push([1, 0.985, -0.005], [1, 0.95, -0.009], [1, 0.85, -0.011]);
    rings.push([1, 0, this.shape.cut === undefined ? -0.002 : -0.012]);
    for (const top of [true, false]) {
      const first = pos.length / 3;
      for (const [t, size, out] of rings) {
        const st = this.station(t);
        const p = 2 / (top ? st.deck : st.belly);
        const mid = st.bottom + st.apex * st.thick;
        const high = top ? (1 - st.apex) * st.thick : -st.apex * st.thick;
        for (let j = 0; j <= ACROSS; j++) {
          const a = (Math.PI * j) / ACROSS;
          const c = Math.cos(a);
          const r = Math.sign(c) * Math.abs(c) ** p;
          const x = st.w * r;
          const z = spec.nose - t * length;
          const y = high * Math.sin(a) ** p - (top ? this.sunk(x, z, st.w) : 0);
          pos.push(x * size, mid + y * size, z + this.skew(t) * Math.abs(r) + out);
          // The cut end takes the colour of the edge.
          uv.push(...this.uv(x, t === 1 && size < 1 ? z - MARGIN / 2 : z, top));
        }
      }
      const W = ACROSS + 1;
      for (let i = 0; i < rings.length - 1; i++) {
        for (let j = 0; j < ACROSS; j++) {
          const a = first + i * W + j;
          const b = a + W;
          if (top) index.push(a, b, a + 1, b, b + 1, a + 1);
          else index.push(a, a + 1, b, b, a + 1, b + 1);
        }
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(index);
    geo.computeVertexNormals();
    // Deck and bottom meet along the rail: one normal for both, or the light shows a crease.
    const n = geo.attributes.normal;
    const half = n.count / 2;
    for (let i = 0; i < half; i++) {
      if (i % (ACROSS + 1) !== 0 && i % (ACROSS + 1) !== ACROSS) continue;
      _n.set(n.getX(i) + n.getX(i + half), n.getY(i) + n.getY(i + half), n.getZ(i) + n.getZ(i + half));
      // The very tip has no surface of its own.
      if (_n.lengthSq() < 1e-6) _n.set(0, 0, i < ACROSS + 1 ? 1 : -1);
      _n.normalize();
      n.setXYZ(i, _n.x, _n.y, _n.z);
      n.setXYZ(i + half, _n.x, _n.y, _n.z);
    }
    return geo;
  }

  /** The deck is painted on the left half of the picture, the bottom on the right one. */
  private uv(x: number, z: number, top: boolean): [number, number] {
    return [(top ? 0.25 : 0.75) + (0.5 * x) / this.spanX, (z - this.spec.tail + MARGIN) / this.spanZ];
  }

  private get spanX(): number {
    return 2 * (this.spec.halfW + MARGIN);
  }

  private get spanZ(): number {
    return this.length + 2 * MARGIN;
  }

  /** Path around the board, `inset` metres in from its edge, between two points along it; x across, y towards the tail. */
  path(ctx: CanvasRenderingContext2D, inset = 0, from = this.spec.nose, to = this.spec.tail): void {
    const N = 60;
    const right: [number, number][] = [];
    for (let i = 0; i <= N; i++) {
      const t = lerp(this.at(from), this.at(to), (1 - Math.cos((Math.PI * i) / N)) / 2);
      const w = this.spec.halfW * this.outline(t) - inset;
      if (w >= 0) right.push([w, t * this.length - this.spec.nose - this.skew(t)]);
    }
    ctx.beginPath();
    for (const [x, y] of right) ctx.lineTo(x, y);
    if (this.shape.cut && to === this.spec.tail) ctx.lineTo(0, -this.spec.tail - inset);
    for (const [x, y] of right.reverse()) ctx.lineTo(-x, y);
    ctx.closePath();
  }

  /** Deck and bottom for the texture, and where the varnish shines (red) and how rough it is (green). */
  paint(color: HTMLCanvasElement, gloss: HTMLCanvasElement, p: SurferPalette): void {
    const at = (canvas: HTMLCanvasElement, side: number) => {
      const ctx = canvas.getContext('2d')!;
      const kx = canvas.width / 2 / this.spanX;
      const ky = canvas.height / this.spanZ;
      ctx.setTransform(kx, 0, 0, ky, canvas.width * side, (this.spec.nose + MARGIN) * ky);
      ctx.save();
      ctx.beginPath();
      ctx.rect(-this.spanX / 2, -9, this.spanX, 18);
      ctx.clip();
      return ctx;
    };
    let ctx = at(color, 0.25);
    this.paintDeck(ctx, p);
    ctx.restore();
    ctx = at(color, 0.75);
    this.paintBottom(ctx, p);
    ctx.restore();
    for (const side of [0.25, 0.75]) {
      ctx = at(gloss, side);
      ctx.fillStyle = 'rgb(255,70,0)';
      ctx.fillRect(-1, -9, 2, 18);
      if (side < 0.5) {
        this.padPath(ctx);
        ctx.fillStyle = 'rgb(0,235,0)';
        ctx.fill();
      }
      ctx.restore();
    }
  }

  /** Colours that run around the rail: nose, middle, tail. */
  private bands(ctx: CanvasRenderingContext2D, p: SurferPalette): void {
    const { nose, tail, deck } = this.spec;
    const L = this.length;
    ctx.fillStyle = p.board;
    ctx.fillRect(-1, -9, 2, 18);
    if (deck === 0) {
      // The photo's board: orange nose behind three white stripes, yellow tail.
      ctx.fillStyle = p.boardNose;
      slant(ctx, -9, -nose + 0.27 * L, -0.2);
      ctx.fillStyle = 'rgba(255,255,255,0.92)';
      for (let i = 0; i < 3; i++) slant(ctx, -nose + (0.2 + 0.035 * i) * L, -nose + (0.216 + 0.035 * i) * L, -0.2);
      ctx.fillStyle = p.boardTail;
      ctx.fillRect(-1, -tail - 0.16 * L, 2, 9);
    } else if (deck === 1) {
      ctx.fillStyle = p.boardTail;
      ctx.fillRect(-1, -tail - 0.09 * L, 2, 9);
    } else {
      ctx.fillStyle = p.boardNose;
      slant(ctx, -9, -nose + 0.25 * L, 0.16);
      ctx.fillStyle = 'rgba(255,255,255,0.92)';
      slant(ctx, -nose + 0.25 * L, -nose + 0.258 * L, 0.16);
      ctx.fillStyle = p.boardTail;
      slant(ctx, -tail - 0.25 * L, 9, 0.16);
      ctx.fillStyle = 'rgba(255,255,255,0.92)';
      slant(ctx, -tail - 0.258 * L, -tail - 0.25 * L, 0.16);
    }
  }

  private paintDeck(ctx: CanvasRenderingContext2D, p: SurferPalette): void {
    const { nose, tail, halfW, deck } = this.spec;
    this.bands(ctx, p);
    if (deck === 1) {
      ctx.fillStyle = p.boardNose;
      ctx.beginPath();
      ctx.moveTo(0, -nose);
      ctx.lineTo(0.42 * halfW, -this.shape.pad[0] - 0.32);
      ctx.lineTo(-0.42 * halfW, -this.shape.pad[0] - 0.32);
      ctx.fill();
    }
    // Stringer, pinline.
    line(ctx, 'rgba(40,24,16,0.55)', 0.006, [0, -nose + 0.05, 0, -tail]);
    this.path(ctx, 0.035);
    ctx.strokeStyle = deck === 0 ? 'rgba(255,255,255,0.85)' : 'rgba(20,20,22,0.7)';
    ctx.lineWidth = 0.005;
    ctx.stroke();
    this.paintPad(ctx, deck === 0 ? '#c9c9c0' : '#30343a', deck === 0 ? 'rgba(96,96,90,0.55)' : 'rgba(0,0,0,0.55)', deck === 0 ? '#f2f1ea' : p.boardNose);
    // Handle to carry it by, plug for the leash.
    ctx.fillStyle = '#101214';
    ctx.beginPath();
    ctx.roundRect(-0.02, -0.075, 0.04, 0.15, 0.012);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(0, -tail - 0.09, 0.016, 0.016, 0, 0, 2 * Math.PI);
    ctx.fill();
  }

  private padPath(ctx: CanvasRenderingContext2D): void {
    const [front, back] = this.shape.pad;
    const inset = this.shape.cockpit ? 0.09 : 0.055;
    const point = 0.07;
    this.path(ctx, inset, front, back);
    // The front runs to a point in the middle.
    const w = this.halfWidth(front) - inset;
    ctx.moveTo(-w, -front);
    ctx.lineTo(0, -front - point);
    ctx.lineTo(w, -front);
    ctx.closePath();
  }

  private paintPad(ctx: CanvasRenderingContext2D, foam: string, groove: string, seam: string): void {
    const [front, back] = this.shape.pad;
    const { halfW } = this.spec;
    ctx.save();
    this.padPath(ctx);
    ctx.fillStyle = foam;
    ctx.fill();
    ctx.clip();
    // Grooves that point forward, two seams along it, one across for the back foot.
    for (let y = -front - 0.05; y < -back; y += 0.045) {
      for (const s of [-1, 1]) line(ctx, groove, 0.007, [s * 0.35 * halfW, y, s * halfW, y + 0.05]);
    }
    for (const s of [-1, 1]) line(ctx, seam, 0.008, [s * 0.3 * halfW, -front - 0.2, s * 0.3 * halfW, -back - 0.42]);
    line(ctx, seam, 0.012, [-halfW, -back - 0.36, 0, -back - 0.42, halfW, -back - 0.36]);
    ctx.restore();
  }

  private paintBottom(ctx: CanvasRenderingContext2D, p: SurferPalette): void {
    const { nose, tail } = this.spec;
    this.bands(ctx, p);
    this.path(ctx, 0.05, nose - 0.3 * this.length, tail + 0.28 * this.length);
    ctx.fillStyle = '#eceae2';
    ctx.fill();
    line(ctx, 'rgba(40,24,16,0.5)', 0.006, [0, -nose + 0.05, 0, -tail]);
    line(ctx, '#15181b', 0.012, [0, -tail - 0.42, 0, -tail - 0.12]);
  }

  /** The deck seen from above, or the bottom from below; nose up, `scale` pixels to the metre, its middle at (cx, cy). */
  draw(ctx: CanvasRenderingContext2D, p: SurferPalette, cx: number, cy: number, scale: number, bottom = false): void {
    ctx.save();
    ctx.translate(cx, cy + ((this.spec.nose + this.spec.tail) / 2) * scale);
    // From above, the board's +x lies to the left.
    ctx.scale(bottom ? scale : -scale, scale);
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.4)';
    ctx.shadowBlur = 8;
    ctx.shadowOffsetX = 3;
    ctx.shadowOffsetY = 4;
    this.path(ctx);
    ctx.fillStyle = p.board;
    ctx.fill();
    ctx.restore();
    this.path(ctx);
    ctx.save();
    ctx.clip();
    if (bottom) {
      this.paintBottom(ctx, p);
      ctx.fillStyle = '#1d2328';
      for (const f of this.fins()) {
        ctx.save();
        ctx.translate(f.x, -f.z);
        ctx.rotate(f.toe);
        ctx.fillRect(-0.009, 0, 0.018, f.depth);
        ctx.restore();
      }
    } else this.paintDeck(ctx, p);
    ctx.restore();
    this.path(ctx);
    ctx.lineWidth = 1.5 / scale;
    ctx.strokeStyle = 'rgba(255,255,255,0.6)';
    ctx.stroke();
    ctx.restore();
  }

  /** Where the front of each fin's foot is, how deep it goes, how it is turned in and tilted out. */
  private fins(): { x: number; z: number; depth: number; foot: number; toe: number; cant: number }[] {
    const { spec } = this;
    const single = spec.fins === 1;
    const middle = { x: 0, z: spec.tail + (single ? 0.33 : 0.25), depth: single ? 0.228 : 0.15, foot: 1, toe: 0, cant: 0 };
    if (single) return [middle];
    const z = spec.tail + 0.42;
    const x = this.halfWidth(z - 0.06) - 0.045;
    return [middle, ...[-1, 1].map((s) => ({ x: s * x, z, depth: 0.115, foot: 1.25, toe: s * -0.055, cant: s * 0.1 }))];
  }

  finGeometries(): THREE.BufferGeometry[] {
    return this.fins().map((f) => {
      const geo = finGeometry(f.depth, f.foot);
      geo.rotateZ(f.cant);
      geo.rotateY(f.toe);
      // A little way into the bottom, which curves away under its foot.
      geo.translate(f.x, this.bottomY(f.x, f.z - 0.4 * f.depth) + 0.006, f.z);
      return geo;
    });
  }
}

const MARGIN = 0.02;
const _n = new THREE.Vector3();

/** Everything between two heights, its edges running down by `drop` from the middle to the side. */
function slant(ctx: CanvasRenderingContext2D, y0: number, y1: number, drop: number): void {
  ctx.beginPath();
  ctx.moveTo(-1, y0 - drop);
  ctx.lineTo(1, y0 + drop);
  ctx.lineTo(1, y1 + drop);
  ctx.lineTo(-1, y1 - drop);
  ctx.fill();
}

function line(ctx: CanvasRenderingContext2D, color: string, width: number, xy: number[]): void {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.beginPath();
  for (let i = 0; i < xy.length; i += 2) ctx.lineTo(xy[i], xy[i + 1]);
  ctx.stroke();
}

// Outline of a real 9 inch fin by its depth (0 foot .. 1 tip): where it begins and ends, in depths behind the front of its foot.
const FIN_FRONT: Curve = [[0, 0], [0.15, 0.055], [0.305, 0.125], [0.45, 0.2], [0.592, 0.293], [0.72, 0.4], [0.825, 0.508], [0.91, 0.63], [0.964, 0.748], [1, 0.95]];
const FIN_BACK: Curve = [[0, 0.763], [0.149, 0.712], [0.34, 0.7], [0.45, 0.72], [0.556, 0.76], [0.66, 0.822], [0.748, 0.892], [0.84, 0.985], [0.92, 1.055], [0.965, 1.065], [1, 0.97]];

/** A fin with a foil: blunt in front, thin behind, thinner towards the tip. Hangs down from its foot, front at z = 0. */
function finGeometry(depth: number, foot: number): THREE.BufferGeometry {
  const front = curve(FIN_FRONT);
  const back = curve(FIN_BACK);
  const DOWN = 18;
  const ROUND = 20;
  const pos: number[] = [];
  const index: number[] = [];
  for (let i = 0; i <= DOWN; i++) {
    const d = (1 - Math.cos((Math.PI * i) / DOWN)) / 2;
    const a = front(d) * depth * foot;
    const chord = (back(d) - front(d)) * depth * foot;
    for (let j = 0; j < ROUND; j++) {
      const s = (2 * Math.PI * j) / ROUND;
      const c = (1 - Math.cos(s)) / 2;
      const half = 0.05 * chord * 2.6 * Math.sqrt(c) * (1 - c) + 0.0006;
      pos.push(Math.sign(Math.sin(s)) * half, -d * depth, -(a + c * chord));
    }
  }
  for (let i = 0; i < DOWN; i++) {
    for (let j = 0; j < ROUND; j++) {
      const a = i * ROUND + j;
      const b = i * ROUND + ((j + 1) % ROUND);
      index.push(a, a + ROUND, b, b, a + ROUND, b + ROUND);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(index);
  geo.computeVertexNormals();
  return geo;
}
