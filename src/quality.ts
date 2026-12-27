// How much detail the water and the rider are drawn with. A tier sets the grid, the foam and ripple layers, the spray
// and the pixels; the simulation never reads any of it, so a wave rides the same on every machine.
// Picked from ?q=, then the saved choice, else by device. See docs/physics/water-detail.md.

export type Quality = 'low' | 'medium' | 'high' | 'ultra';
export const QUALITIES: Quality[] = ['low', 'medium', 'high', 'ultra'];

export interface Detail {
  /** Columns of the sea grid: spacing (m) around the surfer, how fast it widens outwards, and rows. */
  fine: number;
  growth: number;
  rows: number;
  /** Most and fewest device pixels per CSS pixel. */
  pixelRatio: number;
  minPixelRatio: number;
  antialias: boolean;
  /** Layers of ripples (one more read for the glitter, and one for the ribs on a face from 3 up), and texture reads for the foam. */
  rippleLayers: 1 | 2 | 3 | 4;
  foamReads: 2 | 4 | 6 | 8;
  foamSize: number;
  /** Layers of lumps on the whitewater. */
  lumpOctaves: 1 | 2 | 3;
  drops: number;
  mist: number;
  puffs: number;
  lensDrops: number;
  skySize: number;
  /** Size of the rider's textures (1 is full), and whether the folds of the suit catch the light. */
  riderSize: number;
  folds: boolean;
}

export const DETAIL: Record<Quality, Detail> = {
  low: { fine: 1.1, growth: 0.05, rows: 96, pixelRatio: 1, minPixelRatio: 0.6, antialias: false, rippleLayers: 1, foamReads: 2, foamSize: 256, lumpOctaves: 1, drops: 900, mist: 600, puffs: 750, lensDrops: 0, skySize: 256, riderSize: 0.5, folds: false },
  medium: { fine: 0.65, growth: 0.035, rows: 150, pixelRatio: 1.5, minPixelRatio: 0.7, antialias: true, rippleLayers: 2, foamReads: 4, foamSize: 512, lumpOctaves: 2, drops: 2400, mist: 2000, puffs: 1700, lensDrops: 16, skySize: 512, riderSize: 1, folds: true },
  high: { fine: 0.42, growth: 0.026, rows: 200, pixelRatio: 2, minPixelRatio: 0.65, antialias: true, rippleLayers: 3, foamReads: 6, foamSize: 512, lumpOctaves: 2, drops: 4800, mist: 3900, puffs: 3300, lensDrops: 36, skySize: 512, riderSize: 1, folds: true },
  ultra: { fine: 0.25, growth: 0.02, rows: 300, pixelRatio: 2, minPixelRatio: 0.8, antialias: true, rippleLayers: 4, foamReads: 8, foamSize: 1024, lumpOctaves: 3, drops: 12000, mist: 11000, puffs: 9000, lensDrops: 36, skySize: 1024, riderSize: 1, folds: true },
};

const FOUND = 'paddlesurf.quality.found';
const KEY = 'paddlesurf.quality';

const known = (q: string | null): q is Quality => QUALITIES.includes(q as Quality);

export function loadQuality(): Quality {
  const q = new URLSearchParams(location.search).get('q');
  if (known(q)) return q;
  const saved = localStorage.getItem(KEY);
  if (known(saved)) return saved;
  // A level this device could not keep up with last time is not tried again.
  const found = localStorage.getItem(FOUND);
  return known(found) ? found : guess();
}

function guess(): Quality {
  const name = rendererName();
  if (/swiftshader|llvmpipe|software/i.test(name)) return 'low';
  if (!window.matchMedia('(pointer: coarse)').matches) return /intel(?!.*\barc\b)/i.test(name) ? 'medium' : 'high';
  const short = Math.min(window.innerWidth, window.innerHeight) * window.devicePixelRatio;
  return short < 720 || (navigator.hardwareConcurrency || 8) <= 4 ? 'low' : 'medium';
}

export function rendererName(): string {
  const gl = document.createElement('canvas').getContext('webgl2');
  if (!gl) return '';
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  const name = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  return name;
}

/** null goes back to picking by device. */
export function saveQuality(q: Quality | null): void {
  if (q) localStorage.setItem(KEY, q);
  else {
    localStorage.removeItem(KEY);
    localStorage.removeItem(FOUND);
  }
}

export function isSaved(): boolean {
  return known(localStorage.getItem(KEY));
}

/** This device is too slow for the level it was given: the next visit starts one lower. False if the player chose it. */
export function stepDown(q: Quality): boolean {
  const lower = QUALITIES[QUALITIES.indexOf(q) - 1];
  if (!lower || isSaved() || new URLSearchParams(location.search).has('q')) return false;
  localStorage.setItem(FOUND, lower);
  return true;
}
