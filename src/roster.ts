import {
  CASTELLDEFELS_WATER,
  CHICAMA_WATER,
  DEFAULT_SURFER,
  NAZARE_WATER,
  PRAIA_DO_ROSA_WATER,
  SAN_CLEMENTE_WATER,
  type SurferPalette,
  type WaterPalette,
} from './palette';
import type { SpotConfig } from './wave';
import { defaultLook, type Look } from './looks';
import { t } from './i18n';

export interface Surfer {
  name: string;
  palette: SurferPalette;
  look: Look;
}

export interface Spot extends SpotConfig {
  water: WaterPalette;
  /** Photo for the start screen tile (under public/spots). */
  photo?: string;
}

export interface Roster {
  surfers: Surfer[];
  spots: Spot[];
  surferIndex: number;
  spotIndex: number;
  /** Saved since the photos fit the head: see `refit`. */
  fitted?: boolean;
}

const KEY = 'paddlesurf.roster.v9';

export function defaultRoster(): Roster {
  return {
    surfers: [
      // Face photos are cut out along the face oval; face.ts knows where the features are on each one.
      { name: 'Alfredo', palette: { ...DEFAULT_SURFER, skin: '#a87660', hair: '#2a211c', board: '#2f7fb8', boardNose: '#f4f4f4', boardTail: '#f4f4f4' }, look: { ...defaultLook(1), face: 0, facePhoto: 'faces/alfredo.png' } },
      { name: 'Julian', palette: { ...DEFAULT_SURFER, skin: '#a07860', hair: '#3f3028' }, look: { ...defaultLook(0), facePhoto: 'faces/julian.png' } },
      { name: 'Ferchu', palette: { ...DEFAULT_SURFER, skin: '#b98566', hair: '#2b2420', board: '#f0f0ea', boardNose: '#2aa4b5', boardTail: '#2aa4b5' }, look: { ...defaultLook(2), face: 0, facePhoto: 'faces/ferchu.png' } },
      { name: 'el Tano', palette: { ...DEFAULT_SURFER, skin: '#cfa88e', hair: '#1f1a18', board: '#2e8b57', boardNose: '#f2c84b', boardTail: '#f2c84b', wetsuit: '#1d2a3a' }, look: { ...defaultLook(0), face: 1, body: 2, facePhoto: 'faces/tano.png' } },
    ],
    spots: [
      {
        name: 'San Clemente del Tuyú',
        minHeight: 0.9,
        maxHeight: 1.3,
        profile: [[-96, 3.2], [-50, 1.95], [-24, 1.0], [10, 0.8], [52, 0.15]],
        period: 9,
        peelAngle: 57,
        sectionChance: 0.35,
        peakRange: 22,
        rightOnly: 0.2,
        leftOnly: 0.2,
        lullMin: 3,
        lullMax: 7,
        setMin: 4,
        setMax: 5,
        water: { ...SAN_CLEMENTE_WATER },
        photo: 'spots/sanclemente.jpg',
      },
      {
        name: 'Chicama, Peru',
        minHeight: 1.8,
        maxHeight: 2.6,
        profile: [[-160, 5.5], [-115, 3.7], [-80, 2.2], [52, 0.3]],
        period: 16,
        peelAngle: 61,
        sectionChance: 0.15,
        peakRange: 25,
        rightOnly: 1,
        leftOnly: 0,
        lullMin: 1,
        lullMax: 2,
        setMin: 8,
        setMax: 10,
        water: { ...CHICAMA_WATER },
        photo: 'spots/chicama.jpg',
      },
      {
        // Beach break, lefts and rights, 0.5–2.5 m, fast and powerful with sections and
        // barrels; the lefts at Rosa Norte are the longer, hollower ones. Very consistent.
        name: 'Praia do Rosa, Brazil',
        minHeight: 1.2,
        maxHeight: 2.0,
        profile: [[-110, 4.4], [-62, 2.9], [-40, 1.5], [8, 1.0], [52, 0.15]],
        period: 11,
        peelAngle: 55,
        sectionChance: 0.45,
        peakRange: 30,
        rightOnly: 0.3,
        leftOnly: 0.4,
        lullMin: 3,
        lullMax: 6,
        setMin: 4,
        setMax: 7,
        water: { ...PRAIA_DO_ROSA_WATER },
        photo: 'spots/rosa.jpg',
      },
      {
        // Praia do Norte: the submarine canyon focuses the swell into huge A-frame peaks, mostly ridden
        // as rights; fast, thick and heavy, with sets that stack up with little rest between them.
        name: 'Nazaré, Portugal',
        minHeight: 5,
        maxHeight: 8,
        profile: [[-190, 17], [-140, 11], [-112, 6], [52, 0.4]],
        period: 16,
        peelAngle: 59,
        sectionChance: 0.3,
        peakRange: 35,
        rightOnly: 0.5,
        leftOnly: 0.15,
        lullMin: 2,
        lullMax: 4,
        setMin: 3,
        setMax: 5,
        tow: true,
        water: { ...NAZARE_WATER },
        photo: 'spots/nazare.jpg',
      },
      {
        // Mediterranean beach break: waist-high windswell, slow and crumbly, closes out a lot.
        name: 'Castelldefels, Spain',
        minHeight: 0.7,
        maxHeight: 1,
        profile: [[-96, 2.4], [-50, 1.5], [-28, 0.75], [-8, 0.8], [52, 0.12]],
        period: 6,
        peelAngle: 57,
        sectionChance: 0.5,
        peakRange: 18,
        rightOnly: 0.3,
        leftOnly: 0.3,
        lullMin: 4,
        lullMax: 8,
        setMin: 3,
        setMax: 4,
        water: { ...CASTELLDEFELS_WATER },
        photo: 'spots/castelldefels.jpg',
      },
    ],
    surferIndex: 1,
    spotIndex: 0,
    fitted: true,
  };
}

/** One-line description of a spot for the level picker. */
export function describeSpot(s: Spot): string {
  const dir = t(s.rightOnly >= 1 ? 'rights only' : s.leftOnly >= 1 ? 'lefts only' : 'lefts & rights');
  return t('{min}–{max} m · sets of {a}–{b} · {dir}', { min: s.minHeight.toFixed(1), max: s.maxHeight.toFixed(1), a: s.setMin, b: s.setMax, dir });
}

/** Display name of a spot: the built-in ones have a translation, custom names pass through. */
export function spotLabel(s: { name: string }): string {
  return t(s.name);
}

/** The skin and hair the photos came with before they fitted the head, unless they were changed by hand. */
function refit(r: Roster): void {
  if (r.fitted) return;
  const old: Record<string, string> = { 'faces/alfredo.png': '#aa706b', 'faces/julian.png': '#9f7165', 'faces/ferchu.png': '#c98d7c', 'faces/tano.png': '#dcbfa8' };
  const now = defaultRoster().surfers;
  for (const s of r.surfers) {
    const photo = s.look.facePhoto;
    const d = now.find((n) => n.look.facePhoto === photo);
    if (!photo || !d || s.palette.skin !== old[photo]) continue;
    s.palette.skin = d.palette.skin;
    if (photo === 'faces/julian.png' && s.look.face === 1) s.look.face = d.look.face;
  }
  r.fitted = true;
}

export function loadRoster(): Roster {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return defaultRoster();
    const parsed = JSON.parse(raw) as Roster;
    if (!parsed.surfers?.length || !parsed.spots?.length) return defaultRoster();
    parsed.surfers.forEach((s, i) => {
      if (!s.look) s.look = defaultLook(i);
    });
    refit(parsed);
    // Saved before there was a jet ski.
    for (const s of parsed.spots) if (s.photo === 'spots/nazare.jpg') s.tow ??= true;
    return parsed;
  } catch {
    return defaultRoster();
  }
}

export function saveRoster(r: Roster): void {
  localStorage.setItem(KEY, JSON.stringify(r));
}

export function resetRoster(): Roster {
  localStorage.removeItem(KEY);
  return defaultRoster();
}
