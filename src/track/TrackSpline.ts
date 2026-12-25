import { CHALLENGE, HEADING_KEYS, Key, MOGULS, RAMPS, SIDE_ROUTES, SLALOMS, SLOPE_KEYS, TRACK } from '../config';
import { clamp, lerp, noise2, smoothstep } from '../utils';
import { Line } from './Line';
import { SideRoute } from './SideRoute';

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

/**
 * The groomed piste, tabulated every metre of arc length by integrating heading and gradient.
 * Integrating (rather than fitting control points) keeps `s` a true distance and curvature exact.
 * It also knows the shape of the whole valley, hidden side routes included.
 */
export class Track extends Line {
  private wide = new Float64Array(this.n);
  readonly ramps = RAMPS; readonly moguls = MOGULS;
  readonly sides: SideRoute[] = [];

  constructor() {
    super(S_MIN, S_MAX - S_MIN + 1);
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
      // An arch beside a jump moves on to the landing. Bigger jumps carry further, and its top is solid.
      for (const r of RAMPS) { const land = r.s + r.len + r.h * 20; if (s > r.s - 9 && s < land) s = land; }
      const lat = this.idealLat(s); this.arches.push({ s, lat });
      for (const leg of [-1, 1]) this.obstacles.push({ s, lat: lat + leg * CHALLENGE.hoop.r, r: CHALLENGE.hoop.thick, kind: 'hoop', hit: false, hoop: { arch: i, leg } });
    }
    for (const sl of SLALOMS) {
      for (let s = sl.s0 + 8; s < sl.s1; s += 24.5) {
        if (this.arches.some((a) => Math.abs(a.s - s) < 6)) continue;
        this.gates.push({ s, lat: this.idealLat(s), gap: CHALLENGE.gateGap });
      }
    }
    SIDE_ROUTES.forEach((spec, i) => this.sides.push(new SideRoute(this, spec, i)));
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

  halfWidth() { return TRACK.halfWidth; }
  progress(s: number) { return s; }

  /** Snow height (no ramps) in the track frame, relative to the centre line at `s`. */
  private profile(s: number, lat: number) {
    const a = Math.abs(lat);
    // The piled-up edge is worn down where old tracks go over it.
    let gap = 0; for (const r of this.sides) { const m = s - r.spec.from; if (m > -40 && m < 75 && lat * r.side > 3) { const to = r.lead(m); gap = 0.85 * (1 - smoothstep(1.6, 3.4, Math.abs(lat - to))) * (1 - smoothstep(9.5, 14, Math.abs(to))); } }
    let h = -this.bank(s) * clamp(lat, -9, 9);
    // Snow thrown to the sides by the groomer, never quite evenly.
    const side = Math.sign(lat) * 6, heap = noise2(s * 0.052, side) + 0.6 * noise2(s * 0.19, side + 2);
    h += (1 + 0.13 * heap) * (1 - gap) * smoothstep(4.9 + 0.35 * heap, 8.6, a);
    for (const m of MOGULS) {
      if (s < m.s0 || s > m.s1) continue;
      const env = smoothstep(m.s0, m.s0 + 14, s) * (1 - smoothstep(m.s1 - 14, m.s1, s)) * (1 - smoothstep(5, 9, a));
      h += m.amp * env * (1 - Math.cos(((s - m.s0) / m.wl) * Math.PI * 2 + Math.sin(lat * 0.35) * 0.9));
    }
    // Rolls and hollows worn by the traffic, then lumps underfoot.
    const worn = 1 - smoothstep(9, 14, a), calm = smoothstep(18, 45, s) * (1 - smoothstep(TRACK.length - 60, TRACK.length - 10, s));
    h += (0.13 * noise2(s * 0.082, lat * 0.15 + 7) + 0.05 * noise2(s * 0.23, lat * 0.34 + 7)) * worn;
    if (a < 8.5 && calm > 0) {
      let clear = calm * (1 - smoothstep(6.5, 8.5, a)); for (const r of RAMPS) clear *= 1 - smoothstep(r.s - 9, r.s - 4, s) * (1 - smoothstep(r.s + r.len + 2, r.s + r.len + 6, s));
      if (clear > 0) h += clear * this.bumps(s, lat, CHALLENGE.bumps);
    }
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

  /** Snow height anywhere in the valley (no ramps), with the piste's own frame and what the ground is like. */
  terrain(x: number, z: number) {
    const t = this.piste(x, z);
    for (const side of this.sides) {
      const q = side.shape(x, z); if (!q?.weight) continue;
      const w = q.weight * smoothstep(9, 15, Math.abs(t.lat)); // the piste keeps its own shape
      return { ...t, y: lerp(t.y, q.y, w), rock: q.rock * w, shade: q.shade * w, side, sideS: q.s, sideLat: q.lat };
    }
    return { ...t, rock: 0, shade: 0, side: undefined as SideRoute | undefined, sideS: 0, sideLat: 0 };
  }

  /** The valley as it would be with only the piste in it. */
  piste(x: number, z: number) {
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
