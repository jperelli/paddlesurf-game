import * as THREE from 'three';
import { smoothNormals } from './body';
import type { PaddleSpec } from './looks';
import type { SurferPalette } from './palette';

// The paddles, in the measures of real ones (docs/body.md): a handle that flares out of the shaft, the shaft, and a
// teardrop blade widest near its tip. One mesh with one painted texture, so a paddle is a single, plain draw.
// In its own frame y runs from the middle of the handle down the shaft, x along the handle and across the blade, and
// z back towards the paddler.

/** Middle of the handle to where the blade starts to widen, and the whole paddle: a hand and a half above the head. */
const SHAFT = 1.5;
export const PADDLE_LENGTH = 2.0;

/** A cut across the paddle: how far down, half its width and depth. */
type Ring = [y: number, hx: number, hz: number];

// The hands were fitted to this one: see HANDLE in tools/bake-body.py.
const T_GRIP: Ring[] = [
  [-0.015, 0.0005, 0.0005],
  [-0.0145, 0.028, 0.0045],
  [-0.0115, 0.042, 0.0095],
  [-0.006, 0.0495, 0.0132],
  [0, 0.052, 0.0145],
  [0.005, 0.0505, 0.0145],
  [0.01, 0.045, 0.014],
  [0.016, 0.036, 0.0135],
  [0.023, 0.027, 0.0135],
  [0.032, 0.0195, 0.014],
  [0.044, 0.0155, 0.0148],
];
/** The pear-shaped knob of a wooden paddle. */
const PALM_GRIP: Ring[] = [
  [-0.015, 0.0005, 0.0005],
  [-0.0145, 0.02, 0.006],
  [-0.012, 0.031, 0.011],
  [-0.006, 0.0405, 0.0148],
  [0.002, 0.0435, 0.0158],
  [0.012, 0.0405, 0.0152],
  [0.024, 0.032, 0.014],
  [0.038, 0.0225, 0.0135],
  [0.056, 0.0156, 0.0153],
];

/** Half the width of the blade along its length, as a share of the widest. */
const OUTLINE = [
  [0, 0], [0.12, 0.03], [0.2, 0.17], [0.28, 0.32], [0.37, 0.48], [0.5, 0.69], [0.65, 0.88], [0.76, 0.98], [0.82, 1], [0.88, 0.985], [0.935, 0.9], [0.962, 0.8], [0.982, 0.66], [0.994, 0.5], [1, 0.34],
];
/** The blade leans forward by this much, so that it stands upright in the middle of the stroke. */
const LEAN = Math.tan(THREE.MathUtils.degToRad(10));

// Where things lie in the texture, in its own 512 x 1024: the blade and the handle as seen from the front, the shaft
// unrolled. Pixels per metre are the same both ways for the first two.
const W = 512;
const H = 1024;
const BLADE = { x: 128, y: 8, k: 1000 };
const HANDLE = { x: 440, y: 24, k: 1000 };
const STRIP = { x: 276, w: 80 };
const BLADE_LENGTH = PADDLE_LENGTH - SHAFT;

/** Where the clamp of an adjustable shaft sits: below the lower hand. */
const CLAMP = 0.86;

/** Dull greys leave a material as it is; real colours, white and black stain, dye or anodise it. */
function tint(base: string, colour: string, most: number): string {
  const c = new THREE.Color(colour);
  const [low, high] = [Math.min(c.r, c.g, c.b), Math.max(c.r, c.g, c.b)];
  const { smoothstep } = THREE.MathUtils;
  const strong = Math.max(smoothstep(1 - low / Math.max(high, 1e-3), 0.45, 0.8), smoothstep(high, 0.4, 0.8), 1 - smoothstep(high, 0.005, 0.025));
  return `#${new THREE.Color(base).lerp(c, most * strong).getHexString()}`;
}

export class Paddle {
  readonly spec: PaddleSpec;

  constructor(spec: PaddleSpec) {
    this.spec = spec;
  }

  private get grip(): Ring[] {
    return this.spec.grip === 'palm' ? PALM_GRIP : T_GRIP;
  }

  private halfWidth(t: number): number {
    const { bladeW, shaftR } = this.spec;
    let i = 0;
    while (i < OUTLINE.length - 2 && t > OUTLINE[i + 1][0]) i++;
    const [[a, p], [b, q]] = [OUTLINE[i], OUTLINE[i + 1]];
    return shaftR + (bladeW / 2 - shaftR) * (p + ((q - p) * (t - a)) / (b - a));
  }

  geometry(): THREE.BufferGeometry {
    const { shaftR: R, make } = this.spec;
    const pos: number[] = [];
    const uv: number[] = [];
    const idx: number[] = [];
    /** Skins a row of rings; `at` places a point (angle, ring, share of the way around) in space and in the texture (pixels). */
    const loft = (rings: Ring[], sides: number, at: (a: number, r: Ring, i: number, f: number) => [number, number, number, number, number], tip = false) => {
      const from = pos.length / 3;
      rings.forEach((r, i) => {
        for (let k = 0; k <= sides; k++) {
          const [x, y, z, u, v] = at((2 * Math.PI * (k % sides)) / sides, r, i, k / sides);
          pos.push(x, y, z);
          uv.push(u / W, 1 - v / H);
        }
      });
      const n = sides + 1;
      for (let i = 0; i < rings.length - 1; i++) {
        for (let k = 0; k < sides; k++) {
          const a = from + i * n + k;
          idx.push(a, a + n, a + 1, a + 1, a + n, a + n + 1);
        }
      }
      if (tip) {
        const last = from + (rings.length - 1) * n;
        for (let k = 1; k < sides - 1; k++) idx.push(last, last + k + 1, last + k);
      }
    };
    const pow = (c: number, e: number) => Math.sign(c) * Math.abs(c) ** e;
    const grip = this.grip;
    const top = grip[grip.length - 1][0];
    // Wide cuts are boxier than an ellipse.
    loft(grip, 14, (a, [y, hx, hz]) => {
      const e = hx > 1.3 * hz ? 0.8 : 1;
      const x = hx * pow(Math.cos(a), e);
      return [x, y, hz * pow(Math.sin(a), e), HANDLE.x + HANDLE.k * x, HANDLE.y + HANDLE.k * y];
    });
    const round = (a: number, [y, hx, hz]: Ring, _: number, f: number): [number, number, number, number, number] => [
      hx * Math.cos(a),
      y,
      hz * Math.sin(a),
      STRIP.x + STRIP.w * f,
      (y / SHAFT) * H,
    ];
    // An adjustable shaft is two tubes, the upper one thinner, with a clamp around the end of the lower one.
    const joint = make === 'alloy' ? CLAMP : null;
    const inner = joint ? R - 0.0015 : R;
    const tubes: Ring[][] = joint
      ? [
          [[top - 0.004, inner, inner], [joint, inner, inner]],
          [[joint - 0.001, inner, inner], [joint, R + 0.0045, R + 0.0045], [joint + 0.05, R + 0.0045, R + 0.0045], [joint + 0.056, R, R]],
          [[joint + 0.05, R, R], [SHAFT, R, R]],
        ]
      : [[[top - 0.004, R, R], [SHAFT, R, R]]];
    for (const t of tubes) loft(t, 12, round);
    if (joint) {
      // The lever of the clamp lies along the shaft.
      const box: Ring[] = [[joint + 0.004, 0.006, 0.003], [joint + 0.006, 0.0075, 0.0045], [joint + 0.045, 0.0065, 0.004], [joint + 0.062, 0.005, 0.0015]];
      loft(box, 6, (a, [y, hx, hz]) => [R + 0.007 + hz * Math.sin(a), y, -hx * Math.cos(a), STRIP.x + 20, ((joint + 0.02) / SHAFT) * H], true);
    }
    // The blade: round where it leaves the shaft, then flat with a spine down its back that runs out before the tip.
    const thin = make === 'wood' ? 0.0045 : 0.0032;
    const smooth = THREE.MathUtils.smoothstep;
    const blade: Ring[] = OUTLINE.map(([t]) => [SHAFT + t * BLADE_LENGTH, this.halfWidth(t), R]);
    loft(
      blade,
      16,
      (a, [y, hx], i) => {
        const t = OUTLINE[i][0];
        const flat = smooth(t, 0.08, 0.36);
        const c = Math.cos(a);
        const s = Math.sin(a);
        const x = hx * c;
        const edge = thin * (1 - 0.35 * smooth(t, 0.8, 1));
        const spine = (R - thin) * (1 - smooth(t, 0.2, 0.86)) * Math.exp(-((x / 0.017) ** 2)) * (s < 0 ? 1 : 0.35);
        const z = R * s * (1 - flat) + flat * (edge * pow(s, 0.6) + spine * pow(s, 0.6));
        const down = y - SHAFT;
        return [x, y, z - LEAN * Math.max(0, down - 0.03) * smooth(down, 0, 0.12), BLADE.x + BLADE.k * x, BLADE.y + BLADE.k * down];
      },
      true,
    );
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    smoothNormals(geo);
    return geo;
  }

  /** Paints the texture; `finish` (half the size) gets how rough (green) and how metallic (blue) it is. */
  paint(colour: HTMLCanvasElement, finish: HTMLCanvasElement, p: SurferPalette): void {
    const ctx = colour.getContext('2d')!;
    const fin = finish.getContext('2d')!;
    ctx.setTransform(colour.width / W, 0, 0, colour.height / H, 0, 0);
    fin.setTransform(finish.width / W, 0, 0, finish.height / H, 0, 0);
    const surface = (rough: number, metal: number, x = 0, y = 0, w = W, h = H) => {
      fin.fillStyle = `rgb(0,${Math.round(255 * rough)},${Math.round(255 * metal)})`;
      fin.fillRect(x, y, w, h);
    };
    const bladeEnd = BLADE.y + BLADE.k * BLADE_LENGTH;
    const row = (y: number) => (y / SHAFT) * H;
    let seed = 7;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const { make } = this.spec;
    if (make === 'wood') {
      // Strips of wood glued side by side, under varnish: pale ash, red cedar and walnut.
      const ash = tint('#d3a76c', p.paddle, 0.7);
      const cedar = tint('#a8683a', p.paddle, 0.7);
      const walnut = tint('#5f3a20', p.paddle, 0.7);
      surface(0.34, 0);
      const strips = (x: number, w: number, y: number, h: number, woods: [string, number][]) => {
        let at = x;
        const total = woods.reduce((s, [, k]) => s + k, 0);
        ctx.save();
        ctx.beginPath();
        ctx.rect(x, y, w, h);
        ctx.clip();
        for (const [wood, share] of woods) {
          const wide = (w * share) / total;
          ctx.fillStyle = wood;
          ctx.fillRect(at, y, wide + 0.5, h);
          // Grain: long, slightly wavy lines, darker and lighter.
          for (let i = 0; i < wide * 1.3; i++) {
            const gx = at + random() * wide;
            const gy = y + (random() * 1.3 - 0.3) * h;
            const long = 60 + 260 * random();
            const sway = 5 * (random() - 0.5);
            ctx.strokeStyle = random() < 0.68 ? `rgba(48,22,6,${0.1 + 0.2 * random()})` : `rgba(255,222,170,${0.08 + 0.14 * random()})`;
            ctx.lineWidth = 0.5 + 1.1 * random();
            ctx.beginPath();
            ctx.moveTo(gx, gy);
            ctx.bezierCurveTo(gx + sway, gy + long / 3, gx - sway, gy + (2 * long) / 3, gx + sway / 2, gy + long);
            ctx.stroke();
          }
          ctx.fillStyle = 'rgba(30,14,4,0.45)';
          if (at > x) ctx.fillRect(at - 0.5, y, 1, h);
          at += wide;
        }
        ctx.restore();
      };
      strips(0, 256, 0, bladeEnd + 12, [[cedar, 20], [ash, 18], [cedar, 34], [walnut, 7], [ash, 26], [walnut, 7], [ash, 32], [walnut, 7], [ash, 26], [walnut, 7], [cedar, 34], [ash, 18], [cedar, 20]]);
      // Around the shaft: x = 0 is the side, so both the front and the back show ash between two dark lines.
      strips(STRIP.x - 8, STRIP.w + 16, 0, H, [[cedar, 14], [walnut, 3], [ash, 22], [walnut, 3], [cedar, 12], [walnut, 3], [ash, 22], [walnut, 3], [cedar, 14]]);
      strips(HANDLE.x - 64, 136, 0, 120, [[cedar, 48], [walnut, 4], [ash, 32], [walnut, 4], [cedar, 48]]);
      // The tip is dipped in resin, against the stones.
      this.tip(ctx, p.blade, 0.9);
      ctx.fillStyle = p.blade;
      for (const y of [0.955, 0.968]) ctx.fillRect(STRIP.x - 8, row(SHAFT * y), STRIP.w + 16, 4);
    } else {
      const carbon = make === 'carbon';
      if (carbon) {
        // Woven carbon under clear varnish.
        surface(0.28, 0);
        const cloth = document.createElement('canvas');
        cloth.width = cloth.height = 8;
        const c = cloth.getContext('2d')!;
        c.fillStyle = tint('#1c1f22', p.paddle, 0.8);
        c.fillRect(0, 0, 8, 8);
        c.fillStyle = 'rgba(255,255,255,0.085)';
        for (let i = 0; i < 4; i++) c.fillRect(2 * i, 2 * i, 4, 2);
        c.fillRect(-2, 6, 4, 2);
        ctx.fillStyle = ctx.createPattern(cloth, 'repeat')!;
        ctx.fillRect(0, 0, W, H);
      } else {
        // Drawn aluminium: fine lines along the tube.
        ctx.fillStyle = tint('#c3c8cc', p.paddle, 0.85);
        ctx.fillRect(0, 0, W, H);
        surface(0.36, 0.85);
        for (let i = 0; i < 150; i++) {
          const x = STRIP.x - 8 + random() * (STRIP.w + 16);
          const y = random() * H - 200;
          ctx.fillStyle = random() < 0.5 ? 'rgba(255,255,255,0.12)' : 'rgba(20,28,36,0.10)';
          ctx.fillRect(x, y, 0.6 + random(), 200 + 500 * random());
        }
        // Marks to set the length by, and the clamp of black plastic.
        ctx.fillStyle = 'rgba(25,30,34,0.75)';
        for (let i = 0; i < 9; i++) ctx.fillRect(STRIP.x + 14, row(CLAMP - 0.03 - 0.025 * i), i % 2 ? 7 : 13, 1.6);
        ctx.fillStyle = '#1b1d1f';
        ctx.fillRect(STRIP.x - 8, row(CLAMP) - 1, STRIP.w + 16, row(0.057));
        surface(0.55, 0, STRIP.x - 8, row(CLAMP) - 1, STRIP.w + 16, row(0.057));
        // Moulded blade.
        ctx.fillStyle = p.blade;
        ctx.fillRect(0, 0, 264, bladeEnd + 12);
        surface(0.5, 0, 0, 0, 264, bladeEnd + 12);
        for (const s of [-1, 1]) {
          for (const [off, wide] of [[0.3, 4], [0.56, 3.4]]) {
            for (const [dx, c] of [[-1.5, 'rgba(0,0,0,0.20)'], [1.5, 'rgba(255,255,255,0.35)']] as const) {
              ctx.strokeStyle = c;
              ctx.lineWidth = wide;
              ctx.beginPath();
              for (let t = 0.3 + 0.2 * off; t <= 0.9; t += 0.05) ctx.lineTo(BLADE.x + dx + s * off * BLADE.k * this.halfWidth(t), BLADE.y + BLADE.k * BLADE_LENGTH * t);
              ctx.stroke();
            }
          }
        }
        // The socket the shaft goes into.
        ctx.fillStyle = 'rgba(0,0,0,0.12)';
        ctx.fillRect(0, 0, 264, BLADE.y + 26);
      }
      // Rubbery handle.
      ctx.fillStyle = '#202224';
      ctx.fillRect(HANDLE.x - 64, 0, 136, 120);
      surface(0.72, 0, HANDLE.x - 64, 0, 136, 120);
      ctx.fillStyle = 'rgba(255,255,255,0.10)';
      for (let x = -40; x <= 40; x += 8) ctx.fillRect(HANDLE.x + x - 1, HANDLE.y - 5, 2, 12);
      if (carbon) {
        // The blade's colour: slanted bars across one corner, a line around the edge and rings on the shaft.
        ctx.save();
        this.trace(ctx);
        ctx.clip();
        ctx.fillStyle = p.blade;
        ctx.translate(BLADE.x, BLADE.y + BLADE.k * BLADE_LENGTH * 0.8);
        ctx.rotate(-0.62);
        for (const [y, h] of [[-46, 7], [-32, 12], [-12, 90]]) ctx.fillRect(-250, y, 500, h);
        ctx.restore();
        this.trace(ctx, 0.24);
        ctx.strokeStyle = p.blade;
        ctx.lineWidth = 5;
        ctx.stroke();
        ctx.fillStyle = p.blade;
        for (const [y, h] of [[0.86, 5], [0.87, 9], [0.888, 40]]) ctx.fillRect(STRIP.x - 8, row(SHAFT * y), STRIP.w + 16, h);
      }
    }
    // Wear of the tip, and shade where the blade leaves the shaft.
    const g = ctx.createLinearGradient(0, BLADE.y, 0, BLADE.y + 190);
    g.addColorStop(0, 'rgba(0,0,0,0.25)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 264, BLADE.y + 190);
  }

  /** The outline of the blade as a path in the texture. */
  private trace(ctx: CanvasRenderingContext2D, from = 0): void {
    ctx.beginPath();
    for (const s of [1, -1]) {
      for (let i = 0; i <= 40; i++) {
        const t = from + (1 - from) * (s === 1 ? i / 40 : 1 - i / 40);
        ctx.lineTo(BLADE.x + s * BLADE.k * this.halfWidth(t), BLADE.y + BLADE.k * BLADE_LENGTH * t);
      }
    }
  }

  private tip(ctx: CanvasRenderingContext2D, colour: string, from: number): void {
    const y = BLADE.y + BLADE.k * BLADE_LENGTH * from;
    ctx.fillStyle = colour;
    ctx.beginPath();
    ctx.moveTo(-4, y - 26);
    ctx.quadraticCurveTo(BLADE.x, y + 26, 264, y - 26);
    ctx.lineTo(264, y + 90);
    ctx.lineTo(-4, y + 90);
    ctx.fill();
  }

  /** Picture for a tile, from the front, with most of the shaft left out. */
  draw(ctx: CanvasRenderingContext2D, p: SurferPalette, cx: number, top: number, height: number): void {
    const sheet = document.createElement('canvas');
    sheet.width = W;
    sheet.height = H;
    const finish = document.createElement('canvas');
    finish.width = finish.height = 1;
    this.paint(sheet, finish, p);
    const shown = 0.3;
    const k = height / (BLADE_LENGTH + shown + 0.015);
    const { shaftR: R } = this.spec;
    ctx.save();
    ctx.translate(cx, top + 0.015 * k);
    ctx.shadowColor = 'rgba(0,0,0,0.4)';
    ctx.shadowBlur = 6;
    ctx.shadowOffsetX = 3;
    ctx.shadowOffsetY = 4;
    ctx.imageSmoothingQuality = 'high';
    /** Fills an outline (half widths by height) with a part of the sheet. */
    const part = (outline: [number, number][], sx: number, sy: number, sw: number, sh: number, x: number, y: number, w: number, h: number) => {
      ctx.beginPath();
      for (const [v, half] of outline) ctx.lineTo(half * k, v * k);
      for (const [v, half] of [...outline].reverse()) ctx.lineTo(-half * k, v * k);
      ctx.closePath();
      ctx.fillStyle = '#777';
      ctx.fill();
      ctx.save();
      ctx.clip();
      ctx.shadowColor = 'transparent';
      ctx.drawImage(sheet, sx, sy, sw, sh, x * k, y * k, w * k, h * k);
      ctx.restore();
    };
    const strip = (from: number, to: number, at: number) =>
      part([[at, R], [at + to - from, R]], STRIP.x + 8, (from / SHAFT) * H, 24, ((to - from) / SHAFT) * H, -R, at, 2 * R, to - from);
    // Its lower end; on the adjustable one also the clamp.
    if (this.spec.make === 'alloy') {
      strip(CLAMP - 0.12, CLAMP + 0.06, 0.03);
      strip(SHAFT - shown + 0.19, SHAFT + 0.01, 0.2);
    } else strip(SHAFT - shown + 0.02, SHAFT + 0.01, 0.03);
    part(this.grip.map(([y, hx]) => [y, hx]), HANDLE.x - 60, HANDLE.y - 20, 120, 90, -0.06, -0.02, 0.12, 0.09);
    const blade: [number, number][] = Array.from({ length: 41 }, (_, i) => [shown + (i / 40) * BLADE_LENGTH, this.halfWidth(i / 40)]);
    part(blade, 0, BLADE.y, 256, BLADE.k * BLADE_LENGTH, -0.128, shown, 0.256, BLADE_LENGTH);
    ctx.restore();
  }
}
