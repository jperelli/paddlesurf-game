// The sea floor of a spot: still-water depth along z, the same everywhere along the beach. It decides
// where a wave of a given size breaks and how fast it runs; the drawn sand follows it.

export const SHORE_Z = 52;
export const BEACH_Z = 58;

/** Depth points (z, depth in m) from out at sea to the shoreline. */
export type Profile = [number, number][];

const STEP = 0.25;
const Z0 = -260;
const N = Math.round((BEACH_Z + 20 - Z0) / STEP) + 1;
/** Seaward of the first point the bottom keeps dropping at this slope. */
const OUTER_SLOPE = 0.03;
export const MIN_DEPTH = 0.12;

export class Bed {
  readonly profile: Profile;
  private readonly table = new Float64Array(N);

  constructor(profile: Profile) {
    this.profile = profile;
    const first = profile[0];
    const last = profile[profile.length - 1];
    for (let i = 0, k = 0; i < N; i++) {
      const z = Z0 + i * STEP;
      let h: number;
      if (z <= first[0]) h = first[1] + OUTER_SLOPE * (first[0] - z);
      else if (z >= last[0]) h = last[1] - 0.04 * (z - last[0]);
      else {
        while (z > profile[k + 1][0]) k++;
        const [za, ha] = profile[k];
        const [zb, hb] = profile[k + 1];
        h = ha + ((hb - ha) * (z - za)) / (zb - za);
      }
      this.table[i] = Math.max(MIN_DEPTH, h);
    }
  }

  depth(z: number): number {
    const u = (z - Z0) / STEP;
    if (u <= 0) return this.table[0];
    if (u >= N - 1) return this.table[N - 1];
    const i = Math.floor(u);
    return this.table[i] + (u - i) * (this.table[i + 1] - this.table[i]);
  }

  /** Coming in from the sea, the first z that is no deeper than h. */
  findDepth(h: number): number {
    let i = 0;
    while (i < N - 1 && this.table[i] > h) i++;
    return Z0 + i * STEP;
  }

  /** How steeply (m per m) the bottom rises around z. */
  slope(z: number): number {
    return (this.depth(z - 6) - this.depth(z + 6)) / 12;
  }
}
