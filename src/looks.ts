// The look selector: three faces, body shapes, boards and paddles. Each surfer picks one of each;
// the face can also be a photo (stored as a small data URL) painted onto the front of the head.

export interface Look {
  face: number;
  body: number;
  board: number;
  paddle: number;
  facePhoto: string | null;
}

export function defaultLook(i: number): Look {
  const k = ((i % 3) + 3) % 3;
  return { face: k, body: k, board: k, paddle: k, facePhoto: null };
}

export const DEFAULT_LOOK: Look = defaultLook(0);

export function lookKey(l: Look): string {
  return `${l.face}/${l.body}/${l.board}/${l.paddle}/${l.facePhoto ?? ''}`;
}

export interface FaceSpec {
  name: string;
  desc: string;
  /** 0 fine brows, 1 thick ones. */
  brow: number;
  iris: string;
  /** How dense the beard is, 0 to 1. */
  beard: number;
  /** Which haircut (body-data.ts); null is shaved. */
  hair: number | null;
}

export const FACES: FaceSpec[] = [
  { name: 'Clean shaven', desc: 'short hair', brow: 0, iris: '#5a3a22', beard: 0, hair: 0 },
  { name: 'Stubble', desc: 'longer hair', brow: 0, iris: '#56664a', beard: 0.4, hair: 1 },
  { name: 'Full beard', desc: 'shaved head', brow: 1, iris: '#566779', beard: 0.95, hair: null },
];

/** The builds in body-data.ts, in its order. */
export const BODIES = [
  { name: 'Athletic', desc: 'the paddler in the photo' },
  { name: 'Slim', desc: 'narrow shoulders, thin limbs' },
  { name: 'Stocky', desc: 'broad, a bit of belly' },
];

export interface BoardSpec {
  name: string;
  desc: string;
  /** Where nose and tail are from the middle, and half the width (m). */
  nose: number;
  tail: number;
  halfW: number;
  /** Which of the shapes in hull.ts. */
  hull: number;
  fins: 1 | 3;
  deck: number;
}

export const BOARDS: BoardSpec[] = [
  { name: "All-round 10'6", desc: 'round nose, single fin, striped deck', nose: 1.6, tail: -1.6, halfW: 0.406, hull: 0, fins: 1, deck: 0 },
  { name: "Touring 12'6", desc: 'long pointed bow, square tail', nose: 1.98, tail: -1.83, halfW: 0.356, hull: 1, fins: 1, deck: 1 },
  { name: "Surf SUP 9'", desc: 'short, drawn-in nose, pin tail, thruster', nose: 1.4, tail: -1.34, halfW: 0.381, hull: 2, fins: 3, deck: 2 },
];

export interface PaddleSpec {
  name: string;
  desc: string;
  shaftR: number;
  bladeW: number;
  bladeLen: number;
  grip: 't' | 'palm';
  collar: boolean;
}

export const PADDLES: PaddleSpec[] = [
  { name: 'Carbon', desc: 'thin shaft, teardrop blade, T-grip', shaftR: 0.016, bladeW: 1, bladeLen: 0.46, grip: 't', collar: false },
  { name: 'Wood', desc: 'thick shaft, wide blade, palm grip', shaftR: 0.019, bladeW: 1.28, bladeLen: 0.5, grip: 'palm', collar: false },
  { name: 'Alloy', desc: 'adjustable shaft, narrow long blade', shaftR: 0.017, bladeW: 0.84, bladeLen: 0.54, grip: 't', collar: true },
];

/** Draws a photo of a face, mirrored and cropped to its middle, and takes the light out of it (tints, one bright cheek) so the face takes the light of the scene. */
export function relight(ctx: CanvasRenderingContext2D, skin: string, photo: HTMLImageElement): void {
  const W = ctx.canvas.width;
  const H = ctx.canvas.height;
  // Skin under the photo so a cut-out face (transparent around the oval) blends into the head.
  ctx.fillStyle = skin;
  ctx.fillRect(0, 0, W, H);
  const s = Math.min(photo.width, photo.height);
  ctx.save();
  ctx.translate(W, 0);
  ctx.scale(-1, 1);
  ctx.drawImage(photo, (photo.width - s) / 2, (photo.height - s) / 2, s, s, 0, 0, W, H);
  ctx.restore();
  const small = document.createElement('canvas');
  small.width = small.height = 10;
  const sc = small.getContext('2d')!;
  sc.imageSmoothingQuality = 'high';
  sc.drawImage(ctx.canvas, 0, 0, 10, 10);
  const big = document.createElement('canvas');
  big.width = W;
  big.height = H;
  const bc = big.getContext('2d', { willReadFrequently: true })!;
  bc.imageSmoothingQuality = 'high';
  bc.drawImage(small, 0, 0, W, H);
  bc.fillStyle = skin;
  const low = bc.getImageData(0, 0, W, H).data;
  bc.fillRect(0, 0, 1, 1);
  const tone = bc.getImageData(0, 0, 1, 1).data;
  const lum = (r: number, g: number, b: number) => 0.3 * r + 0.59 * g + 0.11 * b + 1;
  const toneL = lum(tone[0], tone[1], tone[2]);
  const img = ctx.getImageData(0, 0, W, H);
  const d = img.data;
  // Washed-out photos get their contrast back: the darkest bits around the eyes should be properly dark.
  const eyes: number[] = [];
  for (let y = Math.round(0.28 * H); y < 0.48 * H; y += 2) for (let x = Math.round(0.2 * W); x < 0.8 * W; x += 2) eyes.push(lum(d[(y * W + x) * 4], d[(y * W + x) * 4 + 1], d[(y * W + x) * 4 + 2]) / toneL);
  eyes.sort((a, b) => a - b);
  const contrast = Math.min(3, Math.max(1, Math.log(0.25) / Math.log(Math.min(0.95, eyes[Math.floor(0.04 * eyes.length)]))));
  for (let i = 0; i < d.length; i += 4) {
    const l = lum(low[i], low[i + 1], low[i + 2]);
    // Bright areas come down to the skin tone; dark ones (beard, brows) are left mostly alone.
    const gain = Math.pow(toneL / l, l > toneL ? 0.75 : 0.25);
    for (let c = 0; c < 3; c++) d[i + c] *= gain * Math.pow((tone[c] + 1) / toneL / ((low[i + c] + 6) / (l + 5)), 0.8);
    const own = lum(d[i], d[i + 1], d[i + 2]) / toneL;
    // Brows, eyes and beard keep their weight; above the brows it is plain skin, without the photo's own fringe.
    const u = Math.abs((i / 4) % W / W - 0.5);
    const v = i / 4 / W / H;
    const eye = Math.exp(-(((u - 0.2) / 0.1) ** 4) - ((v - 0.36) / 0.1) ** 4);
    const deep = (own < 0.8 ? Math.pow(own / 0.8, 0.45) : 1) * Math.pow(Math.min(1, own), (contrast - 1) * eye);
    const brow = Math.min(1, Math.max(0, (v - 0.13) / 0.14));
    for (let c = 0; c < 3; c++) d[i + c] = tone[c] + brow * (deep * (d[i + c] + 0.6 * (tone[c] * own - d[i + c])) - tone[c]);
  }
  ctx.putImageData(img, 0, 0);
}

/** Centre-crops an uploaded image to a small square JPEG data URL so it fits in localStorage. */
export function photoToDataUrl(img: HTMLImageElement, size = 256): string {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const s = Math.min(img.width, img.height);
  ctx.drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, size, size);
  return c.toDataURL('image/jpeg', 0.85);
}
