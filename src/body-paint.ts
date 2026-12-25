import * as THREE from 'three';
import { EYE_DISC, FACE_TRI, SKIN_TONE } from './body-data';
import { faceAt, faceImage, fitOf } from './face';
import { FACES, type Look } from './looks';
import type { SurferPalette } from './palette';

// Paints a surfer's suit and skin in their own colours, once, into two textures: the pictures in public/body
// hold the shades (folds, seams, panels, pores), this puts in the colours, the brows, the beard, the eyes and
// a photo of a face where there is one. After that they are plain textures and cost next to nothing to draw.

const files = new Map<string, Promise<HTMLImageElement>>();

/** Loads a picture once; a phone on a bad connection gets three more tries. */
function picture(url: string): Promise<HTMLImageElement> {
  let p = files.get(url);
  if (!p) {
    p = new Promise((done, fail) => {
      let tries = 0;
      const load = () => {
        const img = new Image();
        img.onload = () => done(img);
        img.onerror = () => {
          if (++tries < 4 && !url.startsWith('data:')) setTimeout(load, 1000 * 3 ** (tries - 1));
          else {
            files.delete(url);
            fail(new Error('a picture of the surfer did not load'));
          }
        };
        img.src = url;
      };
      load();
    });
    files.set(url, p);
  }
  return p;
}

const baked = (name: string) => picture(`${import.meta.env.BASE_URL}body/${name}.webp`);

/** The last suit and skin painted: another board or paddle means a new rig, but the same surfer. */
const last = new Map<'suit' | 'skin', { key: string; canvas: HTMLCanvasElement }>();

function canvas(w: number, h: number): CanvasRenderingContext2D {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c.getContext('2d', { willReadFrequently: true })!;
}

function pixels(img: CanvasImageSource, w: number, h: number): Uint8ClampedArray {
  const ctx = canvas(w, h);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, w, h);
  return ctx.getImageData(0, 0, w, h).data;
}

const toLinear = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const toSrgb = (v: number) => (v <= 0.0031308 ? 12.92 * v : 1.055 * Math.min(1, v) ** (1 / 2.4) - 0.055);
/** Linear light to a byte of the picture. */
const BYTE = Uint8ClampedArray.from({ length: 8193 }, (_, i) => 255 * toSrgb(i / 8192));
const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

const smooth = THREE.MathUtils.smoothstep;

export class BodyPaint {
  readonly suit: THREE.CanvasTexture;
  readonly skin: THREE.CanvasTexture;
  readonly detail = new THREE.Texture();
  readonly strands = new THREE.Texture();
  private readonly suitCtx: CanvasRenderingContext2D;
  private readonly skinCtx: CanvasRenderingContext2D;
  private readonly look: Look;
  private readonly geometry: THREE.BufferGeometry;
  private palette: SurferPalette | null = null;
  private timer = 0;
  private gone = false;

  /** `scale` 1 is the full size of the textures; `geometry` says which bit of skin lies where on the face. */
  constructor(look: Look, geometry: THREE.BufferGeometry, scale: number) {
    this.look = look;
    this.geometry = geometry;
    this.suitCtx = canvas(512 * scale, 1024 * scale);
    this.skinCtx = canvas(1024 * scale, 1024 * scale);
    this.suit = new THREE.CanvasTexture(this.suitCtx.canvas);
    this.skin = new THREE.CanvasTexture(this.skinCtx.canvas);
    this.suit.colorSpace = this.skin.colorSpace = THREE.SRGBColorSpace;
    this.suit.anisotropy = this.skin.anisotropy = this.detail.anisotropy = 4;
    // Until they are in: a flat, matt suit and hair without strands.
    for (const [tex, c] of [
      [this.detail, 'rgb(128,128,150)'],
      [this.strands, 'rgb(107,255,107)'],
    ] as const) {
      const flat = canvas(1, 1);
      flat.fillStyle = c;
      flat.fillRect(0, 0, 1, 1);
      tex.image = flat.canvas;
      tex.needsUpdate = true;
    }
    this.fill(this.detail, 'suit-n');
    const hair = FACES[look.face]?.hair;
    if (hair != null) this.fill(this.strands, `hair${hair}`);
  }

  private fill(tex: THREE.Texture, name: string): void {
    baked(name).then(
      (img) => {
        if (this.gone) return;
        // Another size than the stand-in.
        tex.dispose();
        tex.image = img;
        tex.needsUpdate = true;
      },
      () => {},
    );
  }

  setPalette(p: SurferPalette): void {
    this.palette = { ...p };
    // Plain colours until the pictures are in.
    for (const [ctx, tex, c] of [
      [this.suitCtx, this.suit, p.wetsuit],
      [this.skinCtx, this.skin, p.skin],
    ] as const) {
      if (tex.userData.painted) continue;
      ctx.fillStyle = c;
      ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
      tex.needsUpdate = true;
    }
    // Painting takes a moment: while a colour is being dragged about, only where it stops counts.
    clearTimeout(this.timer);
    if (this.suit.userData.painted && this.skin.userData.painted) this.timer = window.setTimeout(() => this.paint(), 120);
    else this.paint();
  }

  private paint(): void {
    const photo = this.look.facePhoto;
    baked('suit').then(
      (img) => this.keep('suit', this.suitCtx, this.suit, (p) => p.wetsuit, (p) => this.paintSuit(img, p)),
      () => {},
    );
    // Without the photo or the brows there is still a face.
    const face = photo ? picture(photo).catch(() => null) : null;
    Promise.all([baked('skin'), face, baked('hairs').catch(() => null)]).then(
      ([img, photo, hairs]) =>
        this.keep(
          'skin',
          this.skinCtx,
          this.skin,
          (p) => [p.skin, photo ? photo.src : p.hair, !!hairs, this.look.face, this.look.body].join(),
          (p) => this.paintSkin(img, hairs, photo, p),
        ),
      () => {},
    );
  }

  /** Paints a texture, unless it already is what `key` says or the last surfer's was. */
  private keep(what: 'suit' | 'skin', ctx: CanvasRenderingContext2D, tex: THREE.Texture, key: (p: SurferPalette) => string, paint: (p: SurferPalette) => void): void {
    if (this.gone || !this.palette) return;
    const k = `${ctx.canvas.width} ${key(this.palette)}`;
    if (tex.userData.painted === k) return;
    const before = last.get(what);
    if (before?.key === k) ctx.drawImage(before.canvas, 0, 0);
    else paint(this.palette);
    last.set(what, { key: k, canvas: ctx.canvas });
    tex.userData.painted = k;
    tex.needsUpdate = true;
  }

  /** Red: how much of the suit's own colour; green: charcoal on top of it (see tools/bake-body.py). */
  private paintSuit(img: HTMLImageElement, p: SurferPalette): void {
    const { width: w, height: h } = this.suitCtx.canvas;
    const src = pixels(img, w, h);
    const out = this.suitCtx.createImageData(w, h);
    const own = rgb(p.wetsuit).map((v) => toLinear(v / 255));
    for (let i = 0; i < src.length; i += 4) {
      const k = (1.6 * src[i]) / 255;
      const g = 0.16 * (src[i + 1] / 255) ** 2;
      for (let c = 0; c < 3; c++) out.data[i + c] = BYTE[Math.min(8192, Math.round(8192 * (own[c] * k + g)))];
      out.data[i + 3] = 255;
    }
    this.suitCtx.putImageData(out, 0, 0);
  }

  private paintSkin(img: HTMLImageElement, hairs: HTMLImageElement | null, photo: HTMLImageElement | null, p: SurferPalette): void {
    const { width: w, height: h } = this.skinCtx.canvas;
    const src = pixels(img, w, h);
    const out = this.skinCtx.createImageData(w, h);
    const d = out.data;
    const skin = rgb(p.skin);
    const tone = SKIN_TONE.map((t, c) => {
      const gain = toLinear(skin[c] / 255) / toLinear(t / 255);
      return Uint8ClampedArray.from({ length: 256 }, (_, v) => 255 * toSrgb(gain * toLinear(v / 255)));
    });
    for (let i = 0; i < src.length; i += 4) {
      for (let c = 0; c < 3; c++) d[i + c] = tone[c][src[i + c]];
      d[i + 3] = 255;
    }
    const f = FACES[this.look.face] ?? FACES[0];
    if (photo) this.paintPhoto(d, w, h, photo, hairs);
    else {
      const mask = hairs ? pixels(hairs, w, h) : [];
      const hair = rgb(p.hair);
      for (let i = 0; i < mask.length; i += 4) {
        const a = Math.min(1, Math.max((mask[i + (f.brow > 0.5 ? 1 : 0)] / 255) * 1.15, (mask[i + 2] / 255) * f.beard));
        if (a > 0) for (let c = 0; c < 3; c++) d[i + c] += a * (0.8 * hair[c] - d[i + c]);
      }
      this.paintEyes(d, w, h, f.iris);
    }
    this.skinCtx.putImageData(out, 0, 0);
  }

  private paintEyes(d: Uint8ClampedArray, w: number, h: number, iris: string): void {
    const [ex, ey, er] = EYE_DISC;
    const col = rgb(iris);
    for (const side of [1, -1]) {
      const cx = ex * w;
      const cy = (side === 1 ? 1 - ey : ey) * h;
      const r = 1.15 * er * w;
      for (let y = Math.floor(cy - r); y <= cy + r; y++) {
        for (let x = Math.floor(cx - r); x <= cx + r; x++) {
          const u = (x + 0.5 - cx) / (er * w);
          const v = (y + 0.5 - cy) / (er * h);
          const q = Math.hypot(u, v);
          const i = 4 * (y * w + x);
          // Iris 12 mm across on an eye of 24, darker around its edge; the lid shades the top.
          const ring = Math.min(1, Math.max(0, (0.52 - q) / 0.06));
          const pupil = Math.min(1, Math.max(0, (0.21 - q) / 0.05));
          const shade = 0.62 + 0.38 * Math.min(1, Math.max(0, (side * v + 0.6) / 0.6));
          const spokes = 0.85 + 0.3 * Math.sin(23 * Math.atan2(v, u)) * Math.sin(9 * Math.atan2(v, u) + 1);
          for (let c = 0; c < 3; c++) {
            const white = [214, 202, 194][c] - 45 * Math.max(0, q - 0.55) * (c ? 1.6 : 0.6);
            const colour = col[c] * spokes * (0.65 + 1.1 * Math.min(0.5, q)) * (q > 0.44 ? 0.55 : 1);
            d[i + c] = (white + ring * (colour - white)) * (1 - 0.95 * pupil) * shade;
          }
        }
      }
    }
  }

  /** A photo of a face, on the front of the head; its beard goes on around the jaw. */
  private paintPhoto(d: Uint8ClampedArray, w: number, h: number, photo: HTMLImageElement, hairs: HTMLImageElement | null): void {
    const fit = fitOf(this.look.facePhoto!);
    const pos = this.geometry.attributes.position;
    const nor = this.geometry.attributes.normal;
    const uv = this.geometry.attributes.uv;
    // The skin the photo has to go with: that of the cheeks, as painted so far.
    const skin = [0, 0, 0];
    let cheeks = 0;
    for (let i = 0; i < pos.count; i++) {
      if (Math.abs(Math.abs(pos.getX(i)) - 0.052) > 0.012 || Math.abs(pos.getY(i) - 1.635) > 0.025 || pos.getZ(i) < 0.07) continue;
      const j = 4 * (Math.floor((1 - uv.getY(i)) * h) * w + Math.floor(uv.getX(i) * w));
      for (let c = 0; c < 3; c++) skin[c] += d[j + c];
      cheeks++;
    }
    const face = faceImage(photo, fit, skin.map((v) => v / cheeks));
    if (hairs && face.dense > 0) {
      const mask = pixels(hairs, w, h);
      for (let i = 0; i < mask.length; i += 4) {
        const a = Math.min(1, 0.35 + 0.9 * (mask[i + 2] / 255)) * smooth(mask[i + 2], 20, 170) * face.dense;
        const strand = 0.7 + 0.8 * (mask[i + 2] / 255);
        if (a > 0) for (let c = 0; c < 3; c++) d[i + c] += a * (strand * face.beard[c] - d[i + c]);
      }
    }
    const idx = this.geometry.index!;
    const px = [0, 0, 0, 0];
    for (let t = 6 * FACE_TRI; t < idx.count; t += 3) {
      const k = [idx.getX(t), idx.getX(t + 1), idx.getX(t + 2)];
      if (k.every((i) => pos.getZ(i) < 0.03)) continue;
      const X = k.map((i) => uv.getX(i) * w - 0.5);
      const Y = k.map((i) => (1 - uv.getY(i)) * h - 0.5);
      const det = (Y[1] - Y[2]) * (X[0] - X[2]) + (X[2] - X[1]) * (Y[0] - Y[2]);
      if (Math.abs(det) < 1e-9) continue;
      for (let y = Math.max(0, Math.ceil(Math.min(...Y) - 1)); y <= Math.min(h - 1, Math.max(...Y) + 1); y++) {
        for (let x = Math.max(0, Math.ceil(Math.min(...X) - 1)); x <= Math.min(w - 1, Math.max(...X) + 1); x++) {
          const a = ((Y[1] - Y[2]) * (x - X[2]) + (X[2] - X[1]) * (y - Y[2])) / det;
          const b = ((Y[2] - Y[0]) * (x - X[2]) + (X[0] - X[2]) * (y - Y[2])) / det;
          const c = 1 - a - b;
          if (a < -0.02 || b < -0.02 || c < -0.02) continue;
          const at = (get: (i: number) => number) => a * get(k[0]) + b * get(k[1]) + c * get(k[2]);
          const X3 = at((i) => pos.getX(i));
          const Y3 = at((i) => pos.getY(i));
          faceAt(face, X3, Y3, px);
          // Inside the lips it is dark.
          if (Math.abs(X3) < 0.034 && Math.abs(Y3 - 1.598) < 0.01) {
            const shade = 1 - 0.35 * smooth(at((i) => nor.getY(i)), 0.4, 0.7);
            for (let n = 0; n < 3; n++) px[n] *= shade;
          }
          // Where the head turns away the photo would smear; not so in the middle, where nose, lids and lips are small.
          const turned = Math.max(1 - smooth(Math.abs(X3), 0.045, 0.055), smooth(at((i) => nor.getZ(i)), 0.05, 0.35));
          const on = px[3] * turned * smooth(at((i) => pos.getZ(i)), 0.03, 0.06);
          const i = 4 * (y * w + x);
          for (let n = 0; n < 3; n++) d[i + n] += on * (px[n] - d[i + n]);
        }
      }
    }
  }

  dispose(): void {
    this.gone = true;
    clearTimeout(this.timer);
    for (const t of [this.suit, this.skin, this.detail, this.strands]) t.dispose();
  }
}
