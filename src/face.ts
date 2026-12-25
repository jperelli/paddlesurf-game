import * as THREE from 'three';

// Puts a photo of a face on the head. Points marked on the photo say where its eyes, brows, nose, mouth and
// chin are: the head is shaped a little towards them and the photo bent the rest of the way, so that every
// feature lies on its own bit of the head. All of it happens once, when the surfer is made.

type Point = readonly [number, number];
/** A feature on both sides of the face: the one on the left of the photo, then the one on the right. */
type Pair = readonly [number, number, number, number];

export interface FaceFit {
  /** Places in the photo, in 256ths of its side. */
  pupils: Pair;
  /** Corners of the eyes. */
  outer: Pair;
  inner: Pair;
  browIn: Pair;
  browMid: Pair;
  browOut: Pair;
  /** Tip of the nose, its wings, and where it meets the lip. */
  tip: Point;
  wings: Pair;
  base: Point;
  /** Corners of the mouth; the top, the middle and the bottom of the lips. */
  mouth: Pair;
  lips: readonly [Point, Point, Point];
  chin: Point;
  /** How far the face goes in some rows (y, left, right): outside is hair, ears or background. */
  edge: readonly (readonly [number, number, number])[];
  /** How wide the jaw is against that of the head. */
  jaw: number;
  /** How dense the beard is on the sides, where the photo does not reach (null: as the photo has it), and how far it stands out (m). */
  beard: number | null;
  bush: number;
  /** How much of the tint of the light to take out; at 1 (a stage) little is left of the photo but light and dark. */
  tint: number;
  /** The fringe is parted in the middle. */
  parted?: boolean;
}

/** The photos that come with the game, all cut out in the same way, and what to expect of any other. */
const PLAIN: FaceFit = {
  pupils: [76, 102, 180, 102],
  outer: [52, 104, 204, 104],
  inner: [100, 104, 156, 104],
  browIn: [106, 86, 150, 86],
  browMid: [76, 77, 180, 77],
  browOut: [40, 87, 216, 87],
  tip: [128, 150],
  wings: [98, 153, 158, 153],
  base: [128, 164],
  mouth: [82, 189, 174, 189],
  lips: [[128, 179], [128, 189], [128, 206]],
  chin: [128, 247],
  edge: [[36, 72, 184], [64, 44, 212], [100, 34, 222], [140, 36, 220], [180, 48, 208], [210, 66, 190], [235, 92, 164], [246, 110, 146]],
  jaw: 1,
  beard: null,
  bush: 0,
  tint: 0.6,
};

const FITS: Record<string, FaceFit> = {
  'faces/alfredo.png': {
    pupils: [77, 101, 178, 101],
    outer: [48, 104, 205, 104],
    inner: [101, 102, 147, 103],
    browIn: [104, 87, 137, 86],
    browMid: [66, 79, 187, 78],
    browOut: [28, 91, 224, 87],
    tip: [119, 156],
    wings: [90, 152, 158, 152],
    base: [120, 168],
    mouth: [82, 181, 180, 180],
    lips: [[126, 184], [128, 192], [130, 211]],
    chin: [130, 247],
    edge: [[38, 60, 205], [64, 32, 226], [100, 28, 230], [140, 34, 226], [180, 50, 216], [210, 72, 194], [230, 92, 174], [244, 110, 150]],
    jaw: 0.92,
    beard: 0,
    bush: 0,
    tint: 0.55,
  },
  'faces/julian.png': {
    pupils: [77, 101, 179, 101],
    outer: [48, 105, 206, 106],
    inner: [106, 104, 156, 106],
    browIn: [119, 80, 154, 85],
    browMid: [88, 74, 184, 73],
    browOut: [44, 86, 214, 90],
    tip: [128, 148],
    wings: [103, 153, 164, 153],
    base: [138, 163],
    mouth: [80, 190, 172, 189],
    lips: [[130, 184], [130, 189], [134, 203]],
    chin: [128, 248],
    edge: [[36, 80, 190], [64, 26, 210], [100, 10, 214], [140, 6, 212], [180, 8, 204], [210, 20, 196], [235, 46, 180], [250, 76, 150]],
    jaw: 1.02,
    beard: 0.95,
    bush: 0.004,
    tint: 0.6,
  },
  'faces/ferchu.png': {
    pupils: [77, 102, 176, 102],
    outer: [50, 107, 207, 107],
    inner: [98, 102, 150, 101],
    browIn: [109, 84, 137, 82],
    browMid: [80, 77, 170, 76],
    browOut: [44, 84, 213, 84],
    tip: [124, 130],
    wings: [96, 139, 153, 139],
    base: [125, 146],
    mouth: [76, 189, 184, 191],
    lips: [[127, 175], [127, 188], [128, 199]],
    chin: [128, 250],
    edge: [[44, 72, 176], [64, 50, 204], [100, 38, 220], [140, 36, 224], [180, 36, 224], [210, 44, 220], [235, 64, 204], [250, 88, 178]],
    jaw: 1.03,
    beard: 0.45,
    bush: 0.001,
    tint: 1,
  },
  'faces/tano.png': {
    pupils: [74, 101, 184, 103],
    outer: [50, 106, 206, 104],
    inner: [90, 101, 158, 103],
    browIn: [106, 90, 144, 90],
    browMid: [66, 77, 184, 82],
    browOut: [36, 80, 218, 77],
    tip: [126, 150],
    wings: [98, 153, 154, 153],
    base: [126, 164],
    mouth: [82, 190, 178, 190],
    lips: [[128, 181], [128, 190], [128, 204]],
    chin: [128, 248],
    edge: [[40, 84, 160], [64, 60, 194], [78, 42, 218], [100, 34, 228], [140, 36, 226], [180, 48, 216], [210, 68, 196], [235, 96, 164], [246, 112, 144]],
    jaw: 0.97,
    beard: 0.1,
    bush: 0,
    tint: 0.85,
    parted: true,
  },
};

/** Where a parted fringe leaves the forehead bare: below this height, by the distance from the middle (m). */
export const parting = (x: number) => 1.738 - 14 * x * x;

export const fitOf = (photo: string): FaceFit => FITS[photo] ?? PLAIN;

/** The same features on the head (body-data.ts), metres from the middle of the face and from the floor. */
const EYE_Y = 1.668;
const HEAD: Omit<FaceFit, 'edge' | 'jaw' | 'beard' | 'bush' | 'tint'> = {
  pupils: [-0.0315, EYE_Y, 0.0315, EYE_Y],
  outer: [-0.0455, 1.6665, 0.0455, 1.6665],
  inner: [-0.0195, 1.6665, 0.0195, 1.6665],
  browIn: [-0.013, 1.6815, 0.013, 1.6815],
  browMid: [-0.034, 1.688, 0.034, 1.688],
  browOut: [-0.055, 1.679, 0.055, 1.679],
  tip: [0, 1.632],
  wings: [-0.0175, 1.6275, 0.0175, 1.6275],
  base: [0, 1.6175],
  mouth: [-0.026, 1.5965, 0.026, 1.5965],
  lips: [[0, 1.6055], [0, 1.598], [0, 1.5865]],
  chin: [0, 1.551],
};
const PAIRS = ['pupils', 'outer', 'inner', 'browIn', 'browMid', 'browOut', 'wings', 'mouth'] as const;
/** The eyeballs stay in their sockets. */
const FIXED = 6;

/** Left and right of every pair, then the points on the middle line. */
function points(f: Pick<FaceFit, (typeof PAIRS)[number] | 'tip' | 'base' | 'lips' | 'chin'>): Point[] {
  return [...PAIRS.flatMap((k) => [[f[k][0], f[k][1]] as const, [f[k][2], f[k][3]] as const]), f.tip, f.base, ...f.lips, f.chin];
}

/** A smooth map of the plane that takes each point `from` to its `to` (a thin-plate spline). */
function bend(from: Point[], to: Point[]): (x: number, y: number) => [number, number] {
  const n = from.length;
  const U = (dx: number, dy: number) => {
    const r = dx * dx + dy * dy;
    return r > 0 ? r * Math.log(r) : 0;
  };
  const M = from.map((p, i) => [...from.map((q) => U(p[0] - q[0], p[1] - q[1])), 1, p[0], p[1], to[i][0], to[i][1]]);
  M.push([...from.map(() => 1), 0, 0, 0, 0, 0], [...from.map((q) => q[0]), 0, 0, 0, 0, 0], [...from.map((q) => q[1]), 0, 0, 0, 0, 0]);
  const m = n + 3;
  for (let c = 0; c < m; c++) {
    let best = c;
    for (let r = c + 1; r < m; r++) if (Math.abs(M[r][c]) > Math.abs(M[best][c])) best = r;
    [M[c], M[best]] = [M[best], M[c]];
    for (let r = 0; r < m; r++) {
      if (r === c) continue;
      const k = M[r][c] / M[c][c];
      if (k) for (let j = c; j < m + 2; j++) M[r][j] -= k * M[c][j];
    }
  }
  const w = M.map((row, i) => [row[m] / row[i], row[m + 1] / row[i]]);
  return (x, y) => {
    const out: [number, number] = [0, 0];
    for (const k of [0, 1] as const) out[k] = w[n][k] + w[n + 1][k] * x + w[n + 2][k] * y;
    for (let i = 0; i < n; i++) {
      const u = U(x - from[i][0], y - from[i][1]);
      out[0] += u * w[i][0];
      out[1] += u * w[i][1];
    }
    return out;
  };
}

/** Decimetres from between the eyes: numbers of about 1 keep the sums above exact. */
const near = (p: Point): Point => [10 * p[0], 10 * (p[1] - EYE_Y)];

/** Where the features go on the head: most of the way from its own to those in the photo, the same on both sides. */
function wanted(fit: FaceFit): Point[] {
  const head = points(HEAD);
  const photo = points(fit);
  const row = (photo[0][1] + photo[1][1]) / 2;
  const across = 0.063 / (photo[1][0] - photo[0][0]);
  // The cut-outs are wider than a face is.
  const down = 1.2 * across;
  return head.map((h, i) => {
    if (i < FIXED) return h;
    const pair = i < 2 * PAIRS.length;
    const a = photo[i];
    const b = pair ? photo[i ^ 1] : a;
    const x = pair ? (Math.sign(h[0]) * Math.abs(a[0] - b[0]) * across) / 2 : 0;
    const y = EYE_Y - ((a[1] + b[1]) / 2 - row) * down;
    return [h[0] + 0.7 * (x - h[0]), h[1] + 0.7 * (y - h[1])];
  });
}

const smooth = THREE.MathUtils.smoothstep;

/** Shapes the head towards the photo. `P`: the corners of the body, in the rest pose. */
export function shapeHead(P: Float32Array, fit: FaceFit): void {
  const to = bend(points(HEAD).map(near), wanted(fit).map(near));
  for (let i = 0; i < P.length; i += 3) {
    const [x, y, z] = [P[i], P[i + 1], P[i + 2]];
    if (y < 1.53 || z < 0.02) continue;
    const front = smooth(z, 0.07, 0.12) * (1 - smooth(y, 1.7, 1.735)) * smooth(y, 1.53, 1.55);
    if (front > 0) {
      const [u, v] = to(10 * x, 10 * (y - EYE_Y));
      P[i] += front * (u / 10 - x);
      P[i + 1] += front * (v / 10 + EYE_Y - y);
    }
    const low = (1 - smooth(y, 1.585, 1.63)) * smooth(y, 1.535, 1.565) * smooth(z, 0.03, 0.09);
    P[i] *= 1 + low * (fit.jaw - 1);
    // Not the lips.
    const lips = (1 - smooth(Math.abs(x), 0.022, 0.034)) * smooth(y, 1.578, 1.586);
    const out = (fit.bush * low * (1 - lips)) / (Math.hypot(x, z - 0.05) || 1);
    P[i] += out * x;
    P[i + 2] += out * (z - 0.05);
  }
}

/** The picture of the face as seen from the front: `W` by `H` pixels of `PX` metres, from the top left. */
const W = 256;
const H = 320;
const PX = 0.000625;
const TOP = 1.747;

export interface FaceImage {
  /** Colour and, in the fourth place, how much the photo counts. */
  rgba: Float32Array;
  /** What the beard on the sides of the jaw is painted in, and how dense it is. */
  beard: number[];
  dense: number;
}

/** Colour and weight of the picture of the face at a place on the head, into `out`. */
export function faceAt(img: FaceImage, x: number, y: number, out: number[]): void {
  const u = Math.min(W - 1.001, Math.max(0, x / PX + W / 2 - 0.5));
  const v = Math.min(H - 1.001, Math.max(0, (TOP - y) / PX - 0.5));
  const j = 4 * (Math.floor(v) * W + Math.floor(u));
  const [p, q] = [u % 1, v % 1];
  const d = img.rgba;
  for (let n = 0; n < 4; n++) out[n] = (d[j + n] * (1 - p) + d[j + 4 + n] * p) * (1 - q) + (d[j + 4 * W + n] * (1 - p) + d[j + 4 * W + 4 + n] * p) * q;
}

/** Blurs colours by their weights: three box blurs, `r` pixels to each side. */
function blurred(src: Float32Array, r: number): Float32Array {
  let a = new Float32Array(src.length);
  for (let i = 0; i < src.length; i += 4) {
    a[i + 3] = src[i + 3] + 1e-5;
    for (let c = 0; c < 3; c++) a[i + c] = src[i + c] * a[i + 3];
  }
  let b = new Float32Array(src.length);
  const run = (n: number, lines: number, step: number, next: number) => {
    for (let l = 0; l < lines; l++) {
      for (let c = 0; c < 4; c++) {
        const o = 4 * l * next + c;
        const s = 4 * step;
        const end = o + (n - 1) * s;
        let sum = (r + 1) * a[o];
        for (let k = 1; k <= r; k++) sum += a[o + k * s];
        for (let k = 0; k < n; k++) {
          b[o + k * s] = sum / (2 * r + 1);
          sum += a[Math.min(end, o + (k + r + 1) * s)] - a[Math.max(o, o + (k - r) * s)];
        }
      }
    }
    [a, b] = [b, a];
  };
  for (let k = 0; k < 3; k++) {
    run(W, H, 1, W);
    run(H, W, W, 1);
  }
  for (let i = 0; i < a.length; i += 4) for (let c = 0; c < 3; c++) a[i + c] /= a[i + 3];
  return a;
}

const light = (r: number, g: number, b: number) => 0.3 * r + 0.59 * g + 0.11 * b + 1;

/**
 * The photo as it lies on the head, in the light of the scene instead of its own: one side as bright and as
 * tinted as the other, on skin of this colour.
 */
export function faceImage(photo: HTMLImageElement, fit: FaceFit, colour: number[]): FaceImage {
  const skin = colour.map((v) => Math.max(1, v));
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  const side = Math.min(photo.width, photo.height);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(photo, (photo.width - side) / 2, (photo.height - side) / 2, side, side, 0, 0, 256, 256);
  const src = ctx.getImageData(0, 0, 256, 256).data;

  const to = bend(wanted(fit).map(near), points(fit).map(([x, y]) => [x / 100, y / 100]));
  // The bend is smooth: worked out every few pixels, straight in between.
  const S = 8;
  const cols = W / S + 1;
  const net = new Float32Array(2 * cols * (H / S + 1));
  for (let i = 0; i < net.length / 2; i++) {
    const p = to(10 * PX * (S * (i % cols) - W / 2), 10 * (TOP - PX * S * Math.floor(i / cols) - EYE_Y));
    net[2 * i] = 100 * p[0];
    net[2 * i + 1] = 100 * p[1];
  }
  const d = new Float32Array(4 * W * H);
  const e = fit.edge;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const g = 2 * (Math.floor(y / S) * cols + Math.floor(x / S));
      const gx = ((x % S) + 0.5) / S;
      const gy = ((y % S) + 0.5) / S;
      const mix = (k: number) => (net[k] * (1 - gx) + net[k + 2] * gx) * (1 - gy) + (net[k + 2 * cols] * (1 - gx) + net[k + 2 * cols + 2] * gx) * gy;
      const u = mix(g);
      const v = mix(g + 1);
      let r = 0;
      while (r < e.length - 2 && v > e[r + 1][0]) r++;
      const t = Math.min(1, Math.max(0, (v - e[r][0]) / (e[r + 1][0] - e[r][0])));
      const inside = Math.min(u - (e[r][1] + t * (e[r + 1][1] - e[r][1])), e[r][2] + t * (e[r + 1][2] - e[r][2]) - u, 0.8 * (v - e[0][0]), e[e.length - 1][0] + 4 - v);
      const i = 4 * (y * W + x);
      const sx = Math.min(254.99, Math.max(0, u - 0.5));
      const sy = Math.min(254.99, Math.max(0, v - 0.5));
      const j = 4 * (Math.floor(sy) * 256 + Math.floor(sx));
      const p = sx % 1;
      const q = sy % 1;
      for (let n = 0; n < 4; n++) d[i + n] = (src[j + n] * (1 - p) + src[j + 4 + n] * p) * (1 - q) + (src[j + 1024 + n] * (1 - p) + src[j + 1028 + n] * p) * q;
      d[i + 3] = smooth(inside, 0, 16) * smooth(d[i + 3], 150, 250);
    }
  }

  // The colour of the skin: the middle of the cheeks, both of them.
  const at = (x: number, y: number) => 4 * (Math.round((TOP - y) / PX) * W + Math.round(x / PX + W / 2));
  const wide = blurred(d, 9);
  const own = [0, 1, 2].map((n) => {
    const cheeks = [-0.04, 0.04].map((x) => wide[at(x, 1.64) + n]);
    return Math.max(8, (cheeks[0] + cheeks[1]) / 2);
  });
  const ownL = light(own[0], own[1], own[2]);
  // Beside the chin, well inside the photo: is that skin or beard?
  const jaw = [-0.02, 0.02].map((x) => at(x, 1.573));
  const jawL = jaw.reduce((sum, i) => sum + light(wide[i], wide[i + 1], wide[i + 2]) / 2, 0);
  const dense = fit.beard ?? 0.9 * (1 - smooth(jawL / ownL, 0.4, 0.65));
  const skinL = light(skin[0], skin[1], skin[2]);
  const gain = [1, 1, 1];
  const even = [0, 0, 0];
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = 4 * (y * W + x);
      const m = 4 * (y * W + W - 1 - x);
      // How far to go: only where both sides are in the photo.
      const both = Math.min(1, 3 * wide[m + 3]) * Math.min(1, 3 * wide[i + 3]);
      for (let n = 0; n < 3; n++) even[n] = Math.sqrt((wide[i + n] + 4) * (wide[m + n] + 4));
      const evenL = light(even[0], even[1], even[2]);
      // Towards the edge the brightness runs into that of the skin around it, or of the beard.
      const rim = dense > 0.2 && y > (TOP - 1.625) / PX ? 0 : 1 - smooth(wide[i + 3], 0.45, 0.95);
      for (let n = 0; n < 3; n++) {
        const pull = Math.pow(even[n] / (wide[i + n] + 4), 0.9 * both);
        const tint = Math.pow(own[n] / ownL / (even[n] / evenL), fit.tint);
        // Shine and lamps come down to the skin; what is dark is beard, brows and eyes.
        gain[n] = pull * tint * Math.pow(ownL / evenL, evenL > ownL ? 0.5 + 0.5 * rim : 0.8 * rim) * (skin[n] / own[n]);
      }
      for (let n = 0; n < 3; n++) d[i + n] *= gain[n];
      // Skin and hair are never bluer than this: that is a coloured lamp.
      const l = light(d[i], d[i + 1], d[i + 2]);
      const blue = Math.max(0, 2 * fit.tint - 1) * smooth((d[i + 2] + 4) / (d[i] + 4), 0.6, 0.85);
      // Nor greener, but for the white of the eyes and the teeth.
      const green = 0.8 * smooth(((d[i + 1] + 4) * skin[0]) / ((d[i] + 4) * skin[1]), 1.03, 1.25) * (1 - smooth((d[i + 2] + 4) / (d[i + 1] + 4), 0.8, 0.92));
      const lamp = Math.max(blue, green, 0.85 * smooth(fit.tint, 0.85, 1));
      const plain = Math.min(1, l / skinL);
      for (let n = 0; n < 3; n++) d[i + n] = Math.min(255, d[i + n] + lamp * (l * (1 + plain * (skin[n] / skinL - 1)) - d[i + n]));
    }
  }
  const soft = blurred(d, 5);
  const sides = fit.beard === null ? jaw : [-0.036, 0.036].map((x) => at(x, 1.578));
  const beard = [0, 1, 2].map((n) => (soft[sides[0] + n] + soft[sides[1] + n]) / 2);
  return { rgba: d, beard, dense };
}
