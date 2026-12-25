import type { Moguls, Ramp } from '../config';
import { clamp, hash2, noise2, smoothstep } from '../utils';

export interface Arch { s: number; lat: number }
export interface Gate { s: number; lat: number; gap: number }
export interface Centre { x: number; y: number; z: number; heading: number; curv: number; slope: number }
/** Something solid standing in the way: a tree trunk, a boulder, or one leg of a lighted hoop. */
export interface Obstacle { s: number; lat: number; r: number; kind: 'pine' | 'rock' | 'hoop'; hit: boolean; /** Which hoop, and which of its legs, +1 right, or 0 for its top. */ hoop?: { arch: number; leg: number } }

/**
 * A way down the mountain, tabulated every metre of its own length. The groomed piste and the hidden
 * side routes are all lines, and the sled rides whichever one it is on in that line's own frame:
 * `s` along it, `lat` metres right of its centre. Downhill is broadly -z, and z always falls as s grows.
 */
export abstract class Line {
  protected x: Float64Array; protected y: Float64Array; protected z: Float64Array;
  protected th: Float64Array; protected k: Float64Array; protected g: Float64Array;
  readonly arches: Arch[] = []; readonly gates: Gate[] = []; readonly obstacles: Obstacle[] = [];
  readonly ramps: Ramp[] = []; readonly moguls: Moguls[] = [];
  /** Tells the lines' snow apart. */
  protected seed = 0;

  constructor(protected sMin: number, readonly n: number) {
    const a = () => new Float64Array(n);
    this.x = a(); this.y = a(); this.z = a(); this.th = a(); this.k = a(); this.g = a();
  }

  protected at(a: Float64Array, s: number) {
    const f = clamp(s - this.sMin, 0, this.n - 1.001), i = Math.floor(f);
    return a[i] + (a[i + 1] - a[i]) * (f - i);
  }
  heading(s: number) { return this.at(this.th, s); }
  curvature(s: number) { return this.at(this.k, s); }
  slope(s: number) { return this.at(this.g, s); }
  /** Cross-slope gradient; positive drops toward the right, supporting a right turn. */
  bank(s: number) { return clamp(this.at(this.k, s) * 20, -0.28, 0.28); }
  centre(s: number): Centre {
    return { x: this.at(this.x, s), y: this.at(this.y, s), z: this.at(this.z, s), heading: this.heading(s), curv: this.curvature(s), slope: this.slope(s) };
  }

  /** How far the sled's centre may stray from the middle. */
  abstract halfWidth(s: number): number;
  /** The best way to go. */
  abstract idealLat(s: number): number;
  /** World height of everything the sled can ride on. */
  abstract surface(s: number, lat: number): number;
  /** The same point of the descent measured along the piste. */
  abstract progress(s: number): number;
  rampHeight(_s: number, _lat: number) { return 0; }

  /**
   * Frozen lumps and patches of washboard, small enough to rattle the sled rather than launch it.
   * `size` scales the lumps' height.
   */
  bumps(s: number, lat: number, size = 1) {
    const L = 5.6, W = 2.5, a = Math.floor(s / L - 0.5), b = Math.floor(lat / W - 0.5);
    let h = 0;
    for (let i = a; i <= a + 1; i++) for (let j = b; j <= b + 1; j++) {
      const r = hash2(i + this.seed, j + 71); if (r > 0.42) continue;
      const q = hash2(i + 9, j + this.seed + 13), e = (s - (i + 0.3 + q * 0.4) * L) / 1.45, f = (lat - (j + 0.35 + r * 0.7) * W) / 0.95, d = e * e + f * f;
      if (d < 1) h += (0.07 + 0.15 * q * q) * (1 - d) ** 2;
    }
    const patch = smoothstep(0.22, 0.6, noise2(s * 0.016 + this.seed, lat * 0.09));
    if (patch > 0) h += patch * 0.026 * Math.sin(s * 2.25 + noise2(s * 0.2, lat * 0.5) * 2.2);
    return h * size;
  }

  /** Track frame to world, at a given world height. */
  toWorld(s: number, lat: number, y = this.surface(s, lat)) {
    const th = this.heading(s);
    return { x: this.at(this.x, s) + Math.cos(th) * lat, y, z: this.at(this.z, s) + Math.sin(th) * lat };
  }

  private zWas = NaN; private sWas = 0;
  /** Distance along the line whose centre has this z. */
  sAtZ(z: number) {
    if (z === this.zWas) return this.sWas; // the terrain is built a row at a time
    let lo = 0, hi = this.n - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (this.z[m] > z) lo = m; else hi = m; }
    this.zWas = z;
    return (this.sWas = this.sMin + lo + clamp((this.z[lo] - z) / (this.z[lo] - this.z[hi]), 0, 1));
  }
  /** World to track frame. Only meaningful within ~50 m of the line. */
  project(x: number, z: number) {
    let s = this.sAtZ(z), lat = 0;
    for (let i = 0; i < 5; i++) {
      const c = this.centre(s), dx = x - c.x, dz = z - c.z, along = dx * Math.sin(c.heading) - dz * Math.cos(c.heading);
      lat = dx * Math.cos(c.heading) + dz * Math.sin(c.heading);
      s = clamp(s + along / Math.max(0.35, 1 - c.curv * lat), this.sMin, this.sMin + this.n - 1);
    }
    return { s, lat };
  }
}
