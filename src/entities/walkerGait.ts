/**
 * How the great walkers get about: pure sums from the clock, so the same second always finds them in the same place
 * and a foot that is down stays exactly where it was put.
 */
interface Ground { centre(s: number): { x: number; z: number }; terrain(x: number, z: number): { y: number } }

/** Each beat: metres down the course, metres to the right of it, half its length and breadth, and which way round. */
export const BEATS = [
  { s: 345, u: 96, long: 54, wide: 38, way: 1 },
  { s: 600, u: 102, long: 52, wide: 36, way: -1 },
  { s: 730, u: -205, long: 58, wide: 40, way: -1 },
  { s: 1150, u: 212, long: 48, wide: 34, way: 1 },
  { s: 1670, u: -178, long: 48, wide: 34, way: 1 },
  { s: 1960, u: 200, long: 54, wide: 38, way: -1 },
];
export const LEGS = 4;
/** In the model's own metres: how high the hips ride, hips out from the middle and fore and aft of it, thigh, shin, ankle above the sole, and how wide a path to keep clear. */
export const PLAN = { tall: 12.75, out: 2.25, along: 5.55, thigh: 6.24, shin: 5.76, ankle: 2.03, reach: 7.5 };
/** How many times bigger than the model they walk. */
export const GRAND = 1.35;
export const BUILD = Object.fromEntries(Object.entries(PLAN).map(([k, v]) => [k, v * GRAND])) as typeof PLAN;
export const PACE = 1.65;
/** How deep the feet press into the snow. */
export const SINK = 0.2;
const STRIDE = 6.4, DOWN = 0.76, LIFT = 3.2;
/** Legs are left front, left back, right front, right back, and lift one at a time in that order, so three feet are always down. */
const PHASE = [0.75, 0.5, 0.25, 0];
export const legSide = (i: number) => (i < 2 ? 1 : -1);
export const legAlong = (i: number) => (i % 2 ? -1 : 1) * BUILD.along;

/** Where the sole is, which way it faces, and `swing`, 0 to 1 through the air. `step` counts up by one each time it lands. */
export interface Foot { x: number; y: number; z: number; nx: number; nz: number; down: boolean; step: number; swing: number }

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
    const [x, z] = at(d), [xa, za] = at(d - 4), [xb, zb] = at(d + 4); return { x, z, yaw: Math.atan2(xb - xa, zb - za) };
  }
  private y(x: number, z: number) { return this.ground.terrain(x, z).y; }
  private rest(i: number, step: number) {
    const p = this.path(PACE * (step + DOWN / 2 - PHASE[i]) * STRIDE + this.start), sn = Math.sin(p.yaw), cs = Math.cos(p.yaw), l = legSide(i) * BUILD.out, f = legAlong(i);
    const x = p.x + cs * l + sn * f, z = p.z - sn * l + cs * f; return { x, z, y: this.y(x, z), nx: (this.y(x - 3, z) - this.y(x + 3, z)) / 6, nz: (this.y(x, z - 3) - this.y(x, z + 3)) / 6 };
  }
  foot(i: number, t: number): Foot {
    const u = t / STRIDE + PHASE[i], step = Math.floor(u), f = u - step, a = this.rest(i, step); if (f < DOWN) return { ...a, down: true, step, swing: 0 };
    const b = this.rest(i, step + 1), k = (f - DOWN) / (1 - DOWN), e = k * k * (3 - 2 * k), mix = (p: number, q: number) => p + (q - p) * e; // up, over, and down gently
    return { x: mix(a.x, b.x), z: mix(a.z, b.z), y: mix(a.y, b.y) + LIFT * Math.sin(Math.PI * k) ** 0.8, nx: mix(a.nx, b.nx), nz: mix(a.nz, b.nz), down: false, step, swing: k };
  }
  /** Where a foot bears on the ground, sliding from one hold to the next while it is in the air. */
  private hold(i: number, t: number) { const f = this.foot(i, t); return f.down ? f : { ...f, y: f.y - LIFT * Math.sin(Math.PI * f.swing) ** 0.8 }; }
  /**
   * The hull, measured from the middle of the four hips. It leans with the feet and rocks with each step, and where the
   * ground is rough it sinks until the leg with furthest to go can reach.
   */
  body(t: number) {
    const p = this.path(PACE * t + this.start), sn = Math.sin(p.yaw), cs = Math.cos(p.yaw), feet = [0, 1, 2, 3].map((i) => this.hold(i, t)), [fl, bl, fr, br] = feet.map((f) => f.y), { along: A, out: O } = BUILD, beat = (t / STRIDE) * Math.PI * 2;
    const pitch = -Math.atan2(fl + fr - bl - br, 4 * A) * 0.92 + 0.008 * Math.sin(beat * 2), roll = Math.atan2(fl + bl - fr - br, 4 * O) * 0.6 + 0.014 * Math.sin(beat), sp = Math.sin(pitch), cp = Math.cos(pitch), sr = Math.sin(roll), cr = Math.cos(roll);
    let y = (fl + bl + fr + br) / 4 + BUILD.tall + 0.14 * Math.sin(beat * 4);
    const most = feet.map((f, i) => {
      const o = legSide(i) * O, a = legAlong(i), fz = o * sr * sp + a * cp, up = o * sr * cp - a * sp, n = Math.hypot(f.nx, 1, f.nz), x = p.x + o * cr * cs + fz * sn - f.x - (f.nx / n) * BUILD.ankle, z = p.z - o * cr * sn + fz * cs - f.z - (f.nz / n) * BUILD.ankle;
      return f.y - SINK + BUILD.ankle / n + Math.sqrt(Math.max(1, (0.985 * (BUILD.thigh + BUILD.shin)) ** 2 - x * x - z * z)) - up;
    });
    y = -Math.log(Math.exp(-(y - most[0]) * 2.5) + most.reduce((s, m) => s + Math.exp(-(m - most[0]) * 2.5), 0)) / 2.5 + most[0]; // the lowest of them all, without a jerk as it changes
    return { ...p, y, pitch, roll };
  }
}
export const beats = (ground: Ground) => BEATS.map((b, i) => new Beat(ground, b, i * 47));

/** True where a walker's feet pass, so that nothing tall is planted there. */
export function trodden(ground: Ground, x: number, z: number) {
  return BEATS.some((b) => { const c = ground.centre(b.s), dx = x - c.x - b.u, dz = z - c.z, r = Math.hypot(dx / b.wide, dz / b.long); return !!r && Math.hypot(dx, dz) * Math.abs(1 - 1 / r) < BUILD.reach; });
}

type V = { x: number; y: number; z: number };
/** Knee of a leg from hip `h` to ankle `a`, bent toward `f`, the way the walker faces. */
export function knee(h: V, a: V, f: V, out: V) {
  const dx = a.x - h.x, dy = a.y - h.y, dz = a.z - h.z, D = Math.hypot(dx, dy, dz), { thigh: p, shin: q } = BUILD, d = Math.min(p + q - 0.01, Math.max(Math.abs(p - q) + 0.01, D));
  const along = (p * p + d * d - q * q) / (2 * d), bend = Math.sqrt(Math.max(0, p * p - along * along)), ux = dx / D, uy = dy / D, uz = dz / D, k = f.x * ux + f.y * uy + f.z * uz;
  const x = f.x - ux * k, y = f.y - uy * k, z = f.z - uz * k, n = Math.hypot(x, y, z); out.x = h.x + ux * along + (x / n) * bend; out.y = h.y + uy * along + (y / n) * bend; out.z = h.z + uz * along + (z / n) * bend; return out;
}
