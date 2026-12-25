/**
 * How the great walkers get about: pure sums from the clock, so the same second always finds them in the same place
 * and a foot that is down stays exactly where it was put.
 */
interface Ground { centre(s: number): { x: number; z: number }; terrain(x: number, z: number): { y: number } }

/** Each beat: metres down the course, metres to the right of it, half its length and breadth, and which way round. */
export const BEATS = [
  { s: 345, u: 92, long: 58, wide: 30, way: 1 },
  { s: 600, u: 100, long: 56, wide: 28, way: -1 },
  { s: 730, u: -205, long: 70, wide: 34, way: -1 },
  { s: 1160, u: 196, long: 64, wide: 32, way: 1 },
  { s: 1590, u: -186, long: 66, wide: 30, way: 1 },
  { s: 1960, u: 200, long: 60, wide: 32, way: -1 },
];
export const LEGS = 6;
/** Metres: hip height over the snow, hip out from the middle, foot out from the middle, thigh, shin. */
const PLAN = { tall: 13.6, hip: 3.3, foot: 8.8, thigh: 8.6, shin: 16, span: 4.1, reach: 13 };
/** How many times bigger than the drawings they were built. */
export const GRAND = 1.4;
export const BUILD = Object.fromEntries(Object.entries(PLAN).map(([k, v]) => [k, v * GRAND])) as typeof PLAN;
export { PLAN };
const PACE = 2.2, STRIDE = 5.6, DOWN = 0.64, LIFT = 3.4;
/** Three feet at a time, never quite together: when in the cycle each leg steps. Left front to back, then right. */
const PHASE = [0, 0.5, 0.06, 0.53, 0.03, 0.56];
export const legSide = (i: number) => (i < 3 ? 1 : -1);
export const legAlong = (i: number) => (1 - (i % 3)) * BUILD.span;

export interface Foot { x: number; y: number; z: number; down: boolean; /** Counts up by one each time this foot lands. */ step: number; swing: number }

const N = 180;
export class Beat {
  private px = new Float64Array(N + 1); private pz = new Float64Array(N + 1); readonly length: number;
  constructor(private ground: Ground, readonly spec: (typeof BEATS)[number], private start: number) {
    // An oval, cut into equal steps along its length.
    const M = 1440, c = ground.centre(spec.s), at = (k: number) => { const a = (k / M) * Math.PI * 2 * spec.way; return [c.x + spec.u + Math.cos(a) * spec.wide, c.z + Math.sin(a) * spec.long]; };
    const sum = [0]; for (let k = 1; k <= M; k++) { const [x, z] = at(k), [x0, z0] = at(k - 1); sum.push(sum[k - 1] + Math.hypot(x - x0, z - z0)); }
    this.length = sum[M]; for (let i = 0, k = 0; i <= N; i++) { const d = (i / N) * this.length; while (k < M - 1 && sum[k + 1] < d) k++; const f = (d - sum[k]) / (sum[k + 1] - sum[k]), [x0, z0] = at(k), [x1, z1] = at(k + 1); this.px[i] = x0 + (x1 - x0) * f; this.pz[i] = z0 + (z1 - z0) * f; }
  }
  /** Where the middle of the walker is after `d` metres, and which way it faces (0 is +z, turning toward +x). */
  path(d: number) {
    const at = (d: number) => { const f = ((((d / this.length) % 1) + 1) % 1) * N, i = Math.min(N - 1, Math.floor(f)), k = f - i; return [this.px[i] + (this.px[i + 1] - this.px[i]) * k, this.pz[i] + (this.pz[i + 1] - this.pz[i]) * k]; };
    const [x, z] = at(d), [xa, za] = at(d - 2), [xb, zb] = at(d + 2); return { x, z, yaw: Math.atan2(xb - xa, zb - za) };
  }
  private rest(i: number, step: number) {
    const p = this.path(PACE * (step + DOWN / 2 - PHASE[i]) * STRIDE + this.start), sn = Math.sin(p.yaw), cs = Math.cos(p.yaw), l = legSide(i) * BUILD.foot, f = legAlong(i) * 1.25;
    const x = p.x + cs * l + sn * f, z = p.z - sn * l + cs * f; return { x, z, y: this.ground.terrain(x, z).y };
  }
  foot(i: number, t: number): Foot {
    const u = t / STRIDE + PHASE[i], step = Math.floor(u), f = u - step, a = this.rest(i, step); if (f < DOWN) return { ...a, down: true, step, swing: 0 };
    const b = this.rest(i, step + 1), k = (f - DOWN) / (1 - DOWN), e = k * k * (3 - 2 * k); // up smartly, over, and down gently
    return { x: a.x + (b.x - a.x) * e, z: a.z + (b.z - a.z) * e, y: a.y + (b.y - a.y) * e + LIFT * Math.sin(Math.PI * k) ** 0.8, down: false, step, swing: k };
  }
  /** Carried level above the feet, dipping a little as each three take the weight. */
  body(t: number) {
    const d = PACE * t + this.start, p = this.path(d), g = (ahead: number, out: number) => this.ground.terrain(p.x + Math.sin(p.yaw) * ahead + Math.cos(p.yaw) * out, p.z + Math.cos(p.yaw) * ahead - Math.sin(p.yaw) * out).y;
    const f = g(7, 0), b = g(-7, 0), l = g(0, 11), r = g(0, -11), beat = (t / STRIDE) * Math.PI * 2;
    return { ...p, y: (f + b + l + r) / 4 + BUILD.tall + 0.3 * Math.sin(beat * 2 + 0.6), pitch: -Math.atan2(f - b, 14) * 0.35 + 0.012 * Math.sin(beat * 2), roll: Math.atan2(l - r, 22) * 0.25 + 0.022 * Math.sin(beat) };
  }
}
export const beats = (ground: Ground) => BEATS.map((b, i) => new Beat(ground, b, i * 47));

/** True where a walker's feet or belly pass, so that nothing tall is planted there. */
export function trodden(ground: Ground, x: number, z: number) {
  return BEATS.some((b) => { const c = ground.centre(b.s), dx = x - c.x - b.u, dz = z - c.z, r = Math.hypot(dx / b.wide, dz / b.long); if (!r) return false; const e = Math.hypot(dx, dz) * Math.abs(1 - 1 / r); return e < BUILD.reach; });
}

/** Knee of a leg from hip `h` to ankle `f`, bent up and out to the side given by (`ox`, `oz`). */
export function knee(h: number[], f: number[], ox: number, oz: number, out: number[]) {
  const dx = f[0] - h[0], dy = f[1] - h[1], dz = f[2] - h[2], D = Math.hypot(dx, dy, dz), { thigh: a, shin: b } = BUILD, d = Math.min(a + b - 0.05, Math.max(b - a + 0.05, D));
  const along = (a * a + d * d - b * b) / (2 * d), up = Math.sqrt(Math.max(0, a * a - along * along)), ux = dx / D, uy = dy / D, uz = dz / D;
  let px = ox - ux * (ox * ux + oz * uz), py = 0.25 * (1 - uy * uy) - uy * (ox * ux + oz * uz), pz = oz - uz * (ox * ux + oz * uz); const n = Math.hypot(px, py, pz); px /= n; py /= n; pz /= n;
  out[0] = h[0] + ux * along + px * up; out[1] = h[1] + uy * along + py * up; out[2] = h[2] + uz * along + pz * up; return out;
}
