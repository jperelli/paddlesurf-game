// Seeded random numbers for everything that shapes a session (conditions, wave sets), so the
// same spot + conditions + session code gives everyone the same waves.

let root = 1;
let state = 1;

function hashString(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

export function seedRng(code: string): void {
  root = hashString(code) || 1;
  state = root;
}

/** mulberry32: uniform in [0, 1). */
function draw(s: number): number {
  let t = s;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export function random(): number {
  state = (state + 0x6d2b79f5) | 0;
  return draw(state);
}

/** A generator of its own for one thing (a wave), so what it draws never shifts what the next one gets. */
export function fork(index: number): () => number {
  let s = Math.imul(root ^ Math.imul(index + 1, 0x9e3779b1), 0x85ebca6b) | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    return draw(s);
  };
}

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function newSessionCode(): string {
  let s = '';
  for (let i = 0; i < 6; i++) s += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
  return s;
}

export function normalizeCode(s: string): string {
  return s.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12);
}
