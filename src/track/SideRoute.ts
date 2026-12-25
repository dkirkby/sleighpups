import type { SideSpec } from '../config';
import { clamp, hash2, lerp, noise2, smoothstep } from '../utils';
import { Line } from './Line';
import type { Track } from './TrackSpline';

const BEFORE = 70, AFTER = 100, WALL = 3.4;
/** A stretch of gully wall cut back at an angle so that the rock face there looks up the trail: its middle, which wall, and which carving it holds. */
export interface Nook { s: number; side: number; scene: number }
export const NOOK = { count: 12, long: 11, deep: 3.6, slack: 1.1 }; // slack is the room left behind the carved slab
/** How far above the turning the tracks begin to leave the racing line. */
export const LEAD = 115;

/**
 * An unmarked way down that slips off the piste through a gap in the fence and comes back to it just above
 * the village. Near the piste it rides whatever snow is already there; once clear, it carves its own bed.
 */
export class SideRoute extends Line {
  readonly length: number; readonly name: string; readonly kind: SideSpec['kind']; readonly side: number;
  /** 0 where the route lies on the piste's own snow, 1 where it has a bed of its own. */
  private own: Float64Array; private apart: Float64Array; private along: Float64Array; private zTop: number; private zEnd: number;
  private leadFrom: number;
  private rollers: { s: number; h: number }[] = [];
  readonly nooks: Nook[] = [];

  constructor(private main: Track, readonly spec: SideSpec, readonly index: number) {
    super(-BEFORE, 0);
    this.name = spec.name; this.kind = spec.kind; this.side = spec.side; this.seed = 300 + index * 137; this.leadFrom = clamp(main.idealLat(spec.from - LEAD), -4, 4);
    // Smooth out the piste's own bends, stand off to one side, and add bends of our own.
    const { from, to, side, out, wiggles } = spec, R = 130;
    const far = (m: number) => { let a = 0, w = 0; for (let d = -3 * R; d <= 3 * R; d += 13) { const e = Math.exp((-d * d) / 2 / R / R); a += e * main.centre(m + d).x; w += e; } return a / w + side * out + wiggles.reduce((q, [amp, wl], i) => q + amp * Math.sin((m / wl) * 6.283 + i * 2 + index), 0); };
    const px: number[] = [], pz: number[] = [], pm: number[] = [], len: number[] = [];
    for (let m = from - BEFORE - 5; m <= to + AFTER + 5; m += 1) {
      const c = main.centre(m), t = smoothstep(from, from + 270, m) * (1 - smoothstep(to - 270, to, m));
      const near = c.x + (side * (m < (from + to) / 2 ? 6.2 : 3.4)) / Math.cos(c.heading);
      px.push(t > 0 ? lerp(near, far(m), t) : near); pz.push(c.z); pm.push(m);
      const i = px.length - 1; len.push(i ? len[i - 1] + Math.hypot(px[i] - px[i - 1], pz[i] - pz[i - 1]) : 0);
    }
    const where = (a: number[], b: number[], v: number) => { let i = 1; while (i < a.length - 1 && a[i] < v) i++; return lerp(b[i - 1], b[i], (v - a[i - 1]) / (a[i] - a[i - 1])); };
    const l0 = where(pm, len, from); this.length = Math.floor(where(pm, len, to) - l0);
    const n = ((this as { n: number }).n = this.length + BEFORE + AFTER - 8), a = () => new Float64Array(n);
    this.x = a(); this.y = a(); this.z = a(); this.th = a(); this.k = a(); this.g = a(); this.along = a(); this.own = a(); this.apart = a();
    for (let i = 0, j = 1; i < n; i++) {
      const l = l0 - BEFORE + i; while (j < len.length - 1 && len[j] < l) j++;
      const f = (l - len[j - 1]) / (len[j] - len[j - 1]);
      this.x[i] = lerp(px[j - 1], px[j], f); this.z[i] = lerp(pz[j - 1], pz[j], f); this.along[i] = lerp(pm[j - 1], pm[j], f);
    }
    const slide = (src: Float64Array, r: number) => Float64Array.from(src, (_, i) => { let q = 0; for (let d = -r; d <= r; d++) q += src[clamp(i + d, 0, n - 1)]; return q / (2 * r + 1); });
    const diff = (src: Float64Array) => Float64Array.from(src, (_, i) => { const p = Math.max(0, i - 1), q = Math.min(n - 1, i + 1); return (src[q] - src[p]) / (q - p); });
    this.th = slide(Float64Array.from(diff(this.x), (dx, i) => Math.atan2(dx, -diffAt(this.z, i, n))), 3);
    this.k = slide(diff(this.th), 3);
    for (let i = 0; i < n; i++) {
      const u = this.x[i] - main.centre(this.along[i]).x;
      this.apart[i] = Math.abs(u) > 62 ? 62 : Math.abs(main.project(this.x[i], this.z[i]).lat);
      this.own[i] = smoothstep(20, 34, this.apart[i]);
      const lift = spec.lift * smoothstep(from, from + 230, this.along[i]) * (1 - smoothstep(to - 280, to, this.along[i]));
      this.y[i] = lerp(main.piste(this.x[i], this.z[i]).y, main.centre(this.along[i]).y + lift, this.own[i]);
    }
    this.g = slide(Float64Array.from(diff(this.y), (v) => -v), 6);
    this.zTop = this.z[BEFORE - 40]; this.zEnd = this.z[n - 1];

    // Trees or boulders to thread between, and a few rolls in the ground that throw the sled.
    const rnd = (i: number, j: number) => hash2(i + 5, j + this.seed);
    if (spec.kind === 'pines') {
      for (let s = 185, i = 0; s < this.length - 190; s += 50 + rnd(i, 1) * 24, i++) this.obstacles.push({ s, lat: (i % 2 ? 1 : -1) * (0.3 + rnd(i, 2) * 1.5), r: 0.36, kind: 'pine', hit: false });
      this.rollers.push({ s: 420, h: 0.8 }, { s: 900, h: 0.95 }, { s: 1290, h: 0.85 });
    } else {
      for (let s = 165, i = 0; s < this.length - 190; s += 21 + rnd(i, 1) * 15, i++) {
        if (this.narrow(s - 14) > 0.02 || this.narrow(s + 16) > 0.02) continue;
        this.obstacles.push({ s, lat: (rnd(i, 2) - 0.5) * 6.4, r: 0.6 + rnd(i, 3) * 0.5, kind: 'rock', hit: false });
      }
      this.rollers.push(...spec.slots.map(([a]) => ({ s: a - 6, h: 1.1 })));
      // Spread through the narrows, on the outside of a bend where there is one, as that wall comes into view first.
      const room = spec.slots.map(([a, b]) => b - a - 30), total = room.reduce((a, b) => a + b, 0);
      for (let i = 0; i < NOOK.count; i++) {
        let d = ((i + 0.5) / NOOK.count) * total, k = 0; while (d > room[k]) d -= room[k++];
        const s = spec.slots[k][0] + 15 + d, turn = this.heading(s + 6) - this.heading(s - 18); this.nooks.push({ s, side: Math.abs(turn) > 0.06 ? -Math.sign(turn) : i % 2 ? 1 : -1, scene: i });
      }
    }
  }

  private narrow(s: number) { let v = 0; for (const [a, b] of this.spec.slots) v = Math.max(v, smoothstep(a - 16, a + 10, s) * (1 - smoothstep(b - 10, b + 18, s))); return v; }
  halfWidth(s: number) {
    const wide = this.kind === 'pines' ? 4.3 + 0.5 * noise2(s * 0.021, this.seed) : lerp(5.2, 2.35, this.narrow(s));
    return lerp(wide, 3, smoothstep(this.length - 90, this.length - 30, s));
  }
  idealLat(s: number) { return clamp(this.curvature(s) * 55, -0.36, 0.36) * this.halfWidth(s); }
  progress(s: number) { return this.at(this.along, s); }
  /** How far it is, sideways, from the middle of the piste, up to 62 m. */
  fromPiste(s: number) { return this.at(this.apart, s); }

  /**
   * The only clue to the way in: tracks of sleds that went before. They leave the racing line `LEAD` metres above
   * the turning, drift to the edge of the piste and go out through the one gap in the fence. This is how far
   * their middle lies from the middle of the piste, `m` metres past the turning.
   */
  lead(m: number) { return lerp(this.leadFrom, this.side * this.fromPiste(Math.max(0, m)), smoothstep(-LEAD, 12, m)); }
  /** Whether the tracks can be made out at `m`: 0 to 1. */
  marked(m: number) { return smoothstep(-LEAD, -LEAD + 45, m) * (1 - smoothstep(150, 195, m)); }
  /** How far a point is to the side of the tracks, given where it is on the piste, and how plain they are there. */
  tracks(p: { s: number; lat: number }, x: number, z: number): [number, number] {
    const m = p.s - this.spec.from, plain = this.marked(m); if (!plain || p.lat * this.side < -8 || p.lat * this.side > 75) return [9, 0];
    return [clamp(m < 20 ? p.lat - this.lead(m) : this.project(x, z).lat, -9, 9), plain];
  }
  /** The gap in the fence that the tracks run through. */
  gap(s: number) { const m = s - this.spec.from; return m > 8 && this.fromPiste(m) < 13.8; }

  /** Whether a point lies in the clearing between the piste and the way in. */
  clearing(m: number, lat: number) { const a = lat * this.side; return m > this.spec.from - 8 && m < this.spec.from + 165 && a > 0 && a < this.fromPiste(m - this.spec.from) + 5.5; }

  /** How far the wall on one side is cut back at `s`, and how smoothly it has been dressed there, 0 to 1. */
  nook(s: number, side: number): [number, number] {
    for (const n of this.nooks) if (n.side === side) { const d = s - n.s + NOOK.long / 2; if (d > -5 && d < NOOK.long + 3) { const plain = smoothstep(-4.5, -1, d) * (1 - smoothstep(NOOK.long - 0.5, NOOK.long + 2.5, d)); return [plain * (NOOK.deep * clamp(1 - d / NOOK.long, 0, 1) + NOOK.slack), plain]; } }
    return NONE;
  }
  /** How high the rock stands on each side, above the bed. */
  private crag(s: number, side: number) {
    if (this.kind === 'pines') return 0;
    const H = lerp(2.6, 13, this.narrow(s)) * (0.8 + 0.42 * noise2(s * 0.045, side * 9 + this.seed)) * smoothstep(38, 52, this.at(this.apart, s));
    return H + Math.max(0, 9 - H) * this.nook(s, side)[1]; // always tall enough to hold a carving
  }
  private bed(s: number, lat: number) {
    const a = Math.abs(lat), w = this.halfWidth(s), u = a - w;
    const [back, plain] = u > -1 ? this.nook(s, Math.sign(lat)) : NONE;
    let h = -this.bank(s) * clamp(lat, -w - 2, w + 2) * (1 - 0.75 * plain * smoothstep(-0.4, 0.6, u)) + 0.16 * noise2(s * 0.075, lat * 0.12 + this.seed) + 0.07 * noise2(s * 0.24, lat * 0.35);
    for (const r of this.rollers) { const d = s - r.s; if (d > -11 && d < 6) h += r.h * (d < 0 ? smoothstep(-11, 0.5, d) : 1 - smoothstep(-0.5, 6, d)); }
    if (this.kind === 'pines') h += 0.75 * smoothstep(-1, 1.7, u) + 0.35 * smoothstep(1, 7, u) * (1 + noise2(s * 0.09, lat * 0.2));
    else {
      h += 0.5 * smoothstep(-0.55 * w, 0.2, u);
      const H = this.crag(s, Math.sign(lat)), v = u - back;
      // Steps and ledges, so the rock face is not one smooth ramp.
      if (H > 0 && v > 0) { const c = v + 0.45 * noise2(s * 0.32, H) * smoothstep(0, 0.8, v) * (1 - plain); h += H * (0.62 * smoothstep(0.1, 1.5, c) + 0.38 * smoothstep(1.7, WALL, c)) + noise2(s * 0.4, lat * 0.55) * 0.9 * smoothstep(1, 3, v) * Math.min(1, H / 6) * (1 - 0.7 * plain); }
    }
    return h + (u < 0.6 ? this.bumps(s, lat, 1.25) * smoothstep(0.6, -0.4, u) : 0);
  }

  /** Where to put the terrain's fine columns in the row at `z`, whose middle is at `cx`. */
  strip(z: number, cx: number) {
    const s = this.sAtZ(z), c = this.centre(s), inside = z < this.z[1] && z > this.zEnd;
    return { x: inside ? c.x : cx + c.x - this.main.centre(this.main.sAtZ(c.z)).x, half: this.halfWidth(clamp(s, 0, this.length)), cos: Math.cos(c.heading), back: [-1, 1].map((e) => { // a row runs straight across the valley, so on a slant it meets the wall further along
      const half = this.halfWidth(clamp(s, 0, this.length)); let b = 0; if (inside) for (let i = 0; i < 3; i++) b = this.nook(s + e * (half + b) * Math.tan(c.heading), e)[0]; return b; }) };
  }

  surface(s: number, lat: number) {
    if (this.at(this.own, s) === 1) return this.at(this.y, s) + this.bed(s, lat);
    const p = this.toWorld(s, lat, 0); return this.main.terrain(p.x, p.z).y;
  }

  /** This route's say in the shape of the valley at a world point, if it is close enough to have one. */
  shape(x: number, z: number) {
    if (z > this.zTop || z < this.zEnd || Math.abs(x - this.at(this.x, this.sAtZ(z))) > 70) return null;
    const { s, lat } = this.project(x, z); if (s < 0 || s > this.length) return null;
    const w = this.halfWidth(s), a = Math.abs(lat), rocky = this.kind === 'gully', back = rocky ? this.nook(s, Math.sign(lat))[0] : 0;
    const weight = this.at(this.own, s) * (1 - smoothstep(w + back + WALL + 0.6, w + (rocky ? 25 : 15), a));
    const H = rocky ? this.crag(s, Math.sign(lat)) : 0;
    return {
      s, lat, weight, y: weight > 0 ? this.at(this.y, s) + this.bed(s, lat) : 0,
      rock: rocky ? smoothstep(0.1, 0.9, a - w - back) * (1 - smoothstep(w + 16, w + 26, a)) * smoothstep(1, 3, H) : 0,
      /** Light lost between the walls, or under the trees. */
      shade: rocky ? this.narrow(s) * 0.5 * (1 - smoothstep(w, w + 3, a)) * smoothstep(3, 10, H) : 0.16 * this.at(this.own, s) * (1 - smoothstep(w + 6, w + 20, a)),
    };
  }
}
const NONE: [number, number] = [0, 0];
const diffAt = (z: Float64Array, i: number, n: number) => { const p = Math.max(0, i - 1), q = Math.min(n - 1, i + 1); return (z[q] - z[p]) / (q - p); };
