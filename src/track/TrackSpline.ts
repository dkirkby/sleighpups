import { CHALLENGE, HEADING_KEYS, Key, MOGULS, RAMPS, SLALOMS, SLOPE_KEYS, TRACK } from '../config';
import { clamp, lerp, noise2, smoothstep } from '../utils';

const S_MIN = -90;
const S_MAX = 2990;

function keyed(keys: Key[], s: number) {
  if (s <= keys[0][0]) return keys[0][1];
  for (let i = 1; i < keys.length; i++) {
    if (s <= keys[i][0]) {
      return lerp(keys[i - 1][1], keys[i][1], smoothstep(keys[i - 1][0], keys[i][0], s));
    }
  }
  return keys[keys.length - 1][1];
}

export interface Arch { s: number; lat: number }
export interface Gate { s: number; lat: number; gap: number }
export interface Centre { x: number; y: number; z: number; heading: number; curv: number; slope: number }

/**
 * The downhill line, tabulated every metre of arc length by integrating heading and gradient.
 * Integrating (rather than fitting control points) keeps `s` a true distance and curvature exact.
 *
 * Track frame: `s` along the run, `lat` metres right of centre. Downhill is broadly -z.
 */
export class Track {
  readonly n = S_MAX - S_MIN + 1;
  private x = new Float64Array(this.n);
  private y = new Float64Array(this.n);
  private z = new Float64Array(this.n);
  private th = new Float64Array(this.n);
  private k = new Float64Array(this.n);
  private g = new Float64Array(this.n);
  private wide = new Float64Array(this.n);
  readonly arches: Arch[] = [];
  readonly gates: Gate[] = [];

  constructor() {
    const { x, y, z, th, k, g, wide, n } = this;
    const rad = Math.PI / 180;
    for (let i = 0; i < n; i++) {
      const s = S_MIN + i;
      th[i] = keyed(HEADING_KEYS, s) * rad;
      g[i] = keyed(SLOPE_KEYS, s);
      k[i] = (keyed(HEADING_KEYS, s + 0.5) - keyed(HEADING_KEYS, s - 0.5)) * rad;
      if (i) {
        const h = (th[i] + th[i - 1]) / 2;
        x[i] = x[i - 1] + Math.sin(h);
        z[i] = z[i - 1] - Math.cos(h);
        y[i] = y[i - 1] - (g[i] + g[i - 1]) / 2;
      }
    }
    const R = 50;
    for (let i = 0; i < n; i++) {
      let sum = 0;
      for (let j = -R; j <= R; j += 5) sum += y[clamp(i + j, 0, n - 1)];
      wide[i] = sum / (2 * R / 5 + 1);
    }

    for (let i = 0; i < TRACK.arches; i++) {
      let s = 40 + i * 48.4;
      // An arch beside a jump moves to the landing so you fly through it.
      for (const r of RAMPS) if (s > r.s - 9 && s < r.s + r.len + 13) s = r.s + r.len + 13;
      this.arches.push({ s, lat: this.idealLat(s) });
    }
    for (const sl of SLALOMS) {
      for (let s = sl.s0 + 8; s < sl.s1; s += 24.5) {
        if (this.arches.some((a) => Math.abs(a.s - s) < 6)) continue;
        this.gates.push({ s, lat: this.idealLat(s), gap: CHALLENGE.gateGap });
      }
    }
  }

  /** The racing line that arches, slalom gates and ramps are all laid out along. */
  idealLat(s: number) {
    let lat = CHALLENGE.weave * Math.sin(s / CHALLENGE.weavePeriod) * (0.8 + 0.2 * Math.sin(s / 137));
    for (const sl of SLALOMS) {
      const w = smoothstep(sl.s0 - 30, sl.s0, s) * (1 - smoothstep(sl.s1, sl.s1 + 30, s));
      lat = lerp(lat, sl.amp * Math.sin(((s - sl.s0) / sl.period) * Math.PI * 2), w);
    }
    for (const r of RAMPS) {
      const w = smoothstep(r.s - 45, r.s - 12, s) * (1 - smoothstep(r.s + 26, r.s + 55, s));
      lat = lerp(lat, r.lat, w);
    }
    return lerp(lat, 0, smoothstep(2090, 2150, s));
  }

  private at(a: Float64Array, s: number) {
    const f = clamp(s - S_MIN, 0, this.n - 1.001);
    const i = Math.floor(f);
    return a[i] + (a[i + 1] - a[i]) * (f - i);
  }
  heading(s: number) { return this.at(this.th, s); }
  curvature(s: number) { return this.at(this.k, s); }
  slope(s: number) { return this.at(this.g, s); }
  /** Cross-slope gradient; positive drops toward the right, supporting a right turn. */
  bank(s: number) { return clamp(this.at(this.k, s) * 20, -0.28, 0.28); }

  centre(s: number): Centre {
    return {
      x: this.at(this.x, s), y: this.at(this.y, s), z: this.at(this.z, s),
      heading: this.heading(s), curv: this.curvature(s), slope: this.slope(s),
    };
  }

  /** Snow height (no ramps) in the track frame, relative to the centre line at `s`. */
  private profile(s: number, lat: number) {
    const a = Math.abs(lat);
    let h = -this.bank(s) * clamp(lat, -9, 9);
    h += 1.0 * smoothstep(4.9, 8.6, a);
    for (const m of MOGULS) {
      if (s < m.s0 || s > m.s1) continue;
      const env = smoothstep(m.s0, m.s0 + 14, s) * (1 - smoothstep(m.s1 - 14, m.s1, s)) * (1 - smoothstep(5, 9, a));
      h += m.amp * env * (1 - Math.cos(((s - m.s0) / m.wl) * Math.PI * 2 + Math.sin(lat * 0.35) * 0.9));
    }
    h += 0.05 * noise2(s * 0.17, lat * 0.22 + 7) * (1 - smoothstep(9, 14, a));
    return h;
  }

  /** Extra height of a wooden ramp under this spot, with short snow-packed shoulders. */
  rampHeight(s: number, lat: number) {
    for (const r of RAMPS) {
      const t = (s - r.s) / r.len;
      if (t < 0 || t > 1) continue;
      const side = 1 - smoothstep(r.w / 2, r.w / 2 + 0.7, Math.abs(lat - r.lat));
      return r.h * t * (0.55 + 0.45 * t) * side;
    }
    return 0;
  }

  /** World height of everything the sled can ride on. */
  surface(s: number, lat: number) {
    return this.at(this.y, s) + this.profile(s, lat) + this.rampHeight(s, lat);
  }

  /** Track frame to world, at a given world height. */
  toWorld(s: number, lat: number, y = this.surface(s, lat)) {
    const th = this.heading(s);
    return { x: this.at(this.x, s) + Math.cos(th) * lat, y, z: this.at(this.z, s) + Math.sin(th) * lat };
  }

  /** Distance along the run whose centre line has this z. z is strictly decreasing in s. */
  sAtZ(z: number) {
    let lo = 0, hi = this.n - 1;
    while (hi - lo > 1) {
      const m = (lo + hi) >> 1;
      if (this.z[m] > z) lo = m; else hi = m;
    }
    return S_MIN + lo + clamp((this.z[lo] - z) / (this.z[lo] - this.z[hi]), 0, 1);
  }

  /** World to track frame. Only meaningful within ~50 m of the line. */
  project(x: number, z: number) {
    let s = this.sAtZ(z);
    let lat = 0;
    for (let i = 0; i < 5; i++) {
      const c = this.centre(s);
      const dx = x - c.x, dz = z - c.z;
      const along = dx * Math.sin(c.heading) - dz * Math.cos(c.heading);
      lat = dx * Math.cos(c.heading) + dz * Math.sin(c.heading);
      s = clamp(s + along / Math.max(0.35, 1 - c.curv * lat), S_MIN, S_MAX);
    }
    return { s, lat };
  }

  /** Snow height anywhere in the valley (no ramps). Also returns the track frame for shading. */
  terrain(x: number, z: number) {
    const s0 = this.sAtZ(z);
    const u = x - this.at(this.x, s0);
    const au = Math.abs(u);
    const n1 = noise2(x * 0.011 + 3, z * 0.011), n2 = noise2(x * 0.034, z * 0.034 + 9), n3 = noise2(x * 0.13, z * 0.13);
    const rise = 0.07 * Math.max(0, au - 12) + 0.24 * Math.max(0, au - 85) + (u < 0 ? 0.03 : 0) * Math.max(0, au - 12);
    const rough = smoothstep(9, 90, au);
    const base = this.at(this.wide, s0) + 1 + rise + n1 * (3 + 15 * smoothstep(60, 260, au)) * rough
      + n2 * 2.2 * rough + n3 * 0.35 * smoothstep(9, 16, au)
      + Math.max(0, s0 - 2385) * 0.13; // hillside behind the village
    if (au > 70) return { y: base, s: s0, lat: u };
    const p = this.project(x, z);
    const w = smoothstep(9.5, 42, Math.abs(p.lat));
    const near = this.at(this.y, p.s) + this.profile(p.s, p.lat) + n3 * 0.3 * smoothstep(9, 13, Math.abs(p.lat));
    return { y: lerp(near, base, w), s: p.s, lat: p.lat };
  }
}
