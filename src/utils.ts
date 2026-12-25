export const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const smoothstep = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
/** Frame-rate independent exponential approach. */
export const damp = (a: number, b: number, rate: number, dt: number) => lerp(a, b, 1 - Math.exp(-rate * dt));

export function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hash2(x: number, y: number) {
  let h = Math.imul(x, 374761393) + Math.imul(y, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
/** Smooth value noise in [-1, 1]. */
export function noise2(x: number, y: number) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const fx = x - xi, fy = y - yi;
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  return 2 * lerp(lerp(hash2(xi, yi), hash2(xi + 1, yi), u), lerp(hash2(xi, yi + 1), hash2(xi + 1, yi + 1), u), v) - 1;
}

/** Damped second-order spring, semi-implicit Euler. */
export class Spring {
  x = 0;
  v = 0;
  constructor(public k: number, public zeta: number) {}
  step(target: number, dt: number, accel = 0) {
    const c = 2 * this.zeta * Math.sqrt(this.k);
    this.v += ((target - this.x) * this.k - c * this.v + accel) * dt;
    this.x += this.v * dt;
    return this.x;
  }
  clamp(lo: number, hi: number, restitution = 0) {
    if (this.x < lo) { this.x = lo; if (this.v < 0) this.v *= -restitution; }
    if (this.x > hi) { this.x = hi; if (this.v > 0) this.v *= -restitution; }
  }
  reset(x = 0) { this.x = x; this.v = 0; }
}
