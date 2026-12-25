import { clamp, mulberry32 } from '../utils';

/** The three balls of a snowman: centre height and radius. */
export const BALLS = [{ y: 0.47, r: 0.56 }, { y: 1.2, r: 0.41 }, { y: 1.74, r: 0.29 }];
/** Things a snowman wears, thrown clear when it goes. */
export const EXTRAS = ['hat', 'nose', 'arm', 'arm', 'scarf'] as const;
export const COALS = 9;

/** The sled as seen by flying snow: a box with a ploughing prow, in its own right/up/back axes. */
export interface Ram {
  x: number; y: number; z: number;            // origin at the snow line, mid-sled
  right: [number, number, number]; up: [number, number, number]; back: [number, number, number];
  v: [number, number, number];
  /** Dogs: xyz and radius. They shoulder through the upper balls. */
  balls: { x: number; y: number; z: number; w: number }[];
}
const HALF = 0.56, PROW = -1.75, TAIL = 1.75, TOP = 0.8;
const GRAVITY = 10.5, BREAK_STRAIN = 0.09, MAX_SPEED = 27;

/**
 * Loosely packed snow as a few hundred lumps held together by weak bonds. Nothing here is scripted: the
 * prow shoves the lumps it meets, bonds stretch and snap, the upper balls lose their footing and come
 * down, and lumps that land hard crumble into smaller ones. Rubble stays where it stops.
 */
export class SnowBreak {
  readonly p: Float32Array; readonly v: Float32Array; readonly r: Float32Array;
  /** Orientation as a quaternion, and spin. */
  readonly q: Float32Array; readonly w: Float32Array;
  /** 0 unused, 1 moving, 2 at rest. */
  readonly state: Uint8Array;
  /** -1 for a lump of snow, else an index into the snowman's belongings (see `EXTRAS`, then coals). */
  readonly kind: Int8Array; readonly owner: Int16Array;
  bonds: { a: number; b: number; len: number }[] = [];
  /** Loose powder shaken out by breaking and landing. */
  onPowder: (x: number, y: number, z: number, vx: number, vy: number, vz: number, amount: number) => void = () => {};
  private was: Float32Array; private still: Float32Array; private floor: Float32Array; private bounce: Float32Array;
  private head = 0; private tick = 0; private rnd = mulberry32(3);

  constructor(readonly max: number, private ground: (x: number, z: number) => number) {
    this.p = new Float32Array(max * 3); this.v = new Float32Array(max * 3); this.w = new Float32Array(max * 3); this.was = new Float32Array(max * 3); this.q = new Float32Array(max * 4);
    this.r = new Float32Array(max); this.state = new Uint8Array(max); this.kind = new Int8Array(max).fill(-1); this.owner = new Int16Array(max);
    this.still = new Float32Array(max); this.floor = new Float32Array(max); this.bounce = new Float32Array(max);
  }
  clear() { this.state.fill(0); this.bonds = []; this.head = 0; }
  get moving() { let n = 0; for (const s of this.state) if (s === 1) n++; return n; }

  private spawn(x: number, y: number, z: number, r: number, kind: number, owner: number) {
    const i = this.head, rnd = this.rnd; this.head = (i + 1) % this.max;
    // The pool is a ring: a recycled lump must first let go of its old neighbours.
    if (this.state[i]) this.bonds = this.bonds.filter((b) => b.a !== i && b.b !== i);
    this.p.set([x, y, z], i * 3); this.v.fill(0, i * 3, i * 3 + 3); this.w.fill(0, i * 3, i * 3 + 3); this.r[i] = r; this.kind[i] = kind; this.owner[i] = owner;
    this.state[i] = 1; this.still[i] = 0; this.floor[i] = this.ground(x, z); this.bounce[i] = rnd();
    if (kind < 0) { let a = rnd() - 0.5, b = rnd() - 0.5, c = rnd() - 0.5, d = rnd() - 0.5; const l = Math.hypot(a, b, c, d) || 1; a /= l; b /= l; c /= l; d /= l; this.q.set([a, b, c, d], i * 4); } else this.q.set([0, 0, 0, 1], i * 4);
    return i;
  }

  /** Replace an intact snowman, standing at x,y,z and turned by `yaw`, with the lumps it is made of. */
  shatter(x: number, y: number, z: number, yaw: number, owner: number) {
    const rnd = this.rnd, c = Math.cos(yaw), s = Math.sin(yaw), first = this.head, ids: number[] = [];
    const put = (lx: number, ly: number, lz: number, r: number, kind = -1) => { const i = this.spawn(x + lx * c + lz * s, y + ly, z - lx * s + lz * c, r, kind, owner); ids.push(i); return i; };
    for (const [k, b] of BALLS.entries()) {
      const mine: number[] = [], shells = k === 2 ? [[0.8, 36], [0.38, 8]] : [[0.84, k ? 56 : 84], [0.5, k ? 20 : 34]];
      for (const [f, n] of shells) for (let i = 0; i < n; i++) {
        const u = 1 - (2 * (i + 0.5)) / n, a = i * 2.39996, h = Math.sqrt(1 - u * u), d = b.r * f * (0.96 + rnd() * 0.08);
        const ly = Math.max(0.06, b.y + u * d); mine.push(put(Math.cos(a) * h * d, ly, Math.sin(a) * h * d, b.r * (0.1 + rnd() ** 1.5 * 0.11)));
      }
      const reach = b.r * 0.5, p = this.p;
      for (let i = 0; i < mine.length; i++) for (let j = i + 1; j < mine.length; j++) {
        const A = mine[i] * 3, B = mine[j] * 3, len = Math.hypot(p[A] - p[B], p[A + 1] - p[B + 1], p[A + 2] - p[B + 2]);
        if (len < reach && rnd() < 0.8) this.bonds.push({ a: mine[i], b: mine[j], len });
      }
    }
    const [, torso, face] = BALLS;
    put(0, face.y + 0.42, 0, 0.13, 0); put(0, face.y - 0.01, face.r + 0.12, 0.045, 1);
    for (const sd of [-1, 1]) put(sd * (torso.r + 0.26), torso.y + 0.2, 0, 0.05, sd < 0 ? 2 : 3);
    put(0, face.y - 0.27, 0, 0.12, 4);
    for (let i = 0; i < COALS; i++) { const at = coalAt(i); put(at[0], at[1], at[2], 0.03, 5 + i); }
    for (const i of ids) if (this.kind[i] >= 0) { const h = yaw / 2; this.q.set([0, Math.sin(h), 0, Math.cos(h)], i * 4); }
    return first;
  }

  step(h: number, ram: Ram | null) {
    const { p, v, r, was, state } = this, live: number[] = []; this.tick++;
    for (let i = 0; i < this.max; i++) if (state[i] === 1) live.push(i);
    if (!live.length) return;
    for (const i of live) {
      const j = i * 3, sp = Math.hypot(v[j], v[j + 1], v[j + 2]), drag = 1 / (1 + (0.0011 / r[i]) * sp * h * (this.kind[i] === 0 ? 5 : 1));
      v[j] *= drag; v[j + 1] = v[j + 1] * drag - GRAVITY * h; v[j + 2] *= drag;
      for (let k = 0; k < 3; k++) { was[j + k] = p[j + k]; p[j + k] += v[j + k] * h; }
    }
    // Bonds: soft enough to give a little, then gone for good.
    for (let it = 0; it < 2; it++) {
      let keep = 0;
      for (const b of this.bonds) {
        const A = b.a * 3, B = b.b * 3; if (state[b.a] !== 1 || state[b.b] !== 1) continue;
        const dx = p[B] - p[A], dy = p[B + 1] - p[A + 1], dz = p[B + 2] - p[A + 2], d = Math.hypot(dx, dy, dz) || 1e-6, e = d - b.len;
        if (Math.abs(e) > b.len * BREAK_STRAIN + 0.004) {
          if (this.rnd() < 0.3) this.onPowder((p[A] + p[B]) / 2, (p[A + 1] + p[B + 1]) / 2, (p[A + 2] + p[B + 2]) / 2, (v[A] + v[B]) / 2, (v[A + 1] + v[B + 1]) / 2, (v[A + 2] + v[B + 2]) / 2, 1);
          continue;
        }
        const f = (e / d) * 0.3; p[A] += dx * f; p[A + 1] += dy * f; p[A + 2] += dz * f; p[B] -= dx * f; p[B + 1] -= dy * f; p[B + 2] -= dz * f;
        this.bonds[keep++] = b;
      }
      this.bonds.length = keep;
    }
    // Lumps cannot overlap. A coarse sort along z keeps this cheap.
    live.sort((a, b) => p[a * 3 + 2] - p[b * 3 + 2]);
    for (let m = 0; m < live.length; m++) for (let n = m + 1; n < live.length; n++) {
      const a = live[m], b = live[n], A = a * 3, B = b * 3, dz = p[B + 2] - p[A + 2]; if (dz > 0.3) break;
      const R = (r[a] + r[b]) * 0.92, dx = p[B] - p[A], dy = p[B + 1] - p[A + 1], d2 = dx * dx + dy * dy + dz * dz; if (d2 >= R * R || d2 < 1e-9) continue;
      const d = Math.sqrt(d2), f = Math.min(0.02, (R - d) * 0.32) / d; p[A] -= dx * f; p[A + 1] -= dy * f; p[A + 2] -= dz * f; p[B] += dx * f; p[B + 1] += dy * f; p[B + 2] += dz * f;
    }
    for (const i of live) {
      const j = i * 3; for (let k = 0; k < 3; k++) v[j + k] = (p[j + k] - was[j + k]) / h;
      if (ram) this.shove(i, ram);
      this.land(i, h);
      const sp = Math.hypot(v[j], v[j + 1], v[j + 2]); if (sp > MAX_SPEED) { const k = MAX_SPEED / sp; v[j] *= k; v[j + 1] *= k; v[j + 2] *= k; }
      this.turn(i, h);
    }
  }

  /** Push a lump out of a solid along n (unit), moving at u, with a dull inelastic knock. */
  private knock(i: number, nx: number, ny: number, nz: number, depth: number, u: [number, number, number], grip: number) {
    const { p, v, w } = this, j = i * 3, out = Math.min(depth, 0.1);
    p[j] += nx * out; p[j + 1] += ny * out; p[j + 2] += nz * out;
    const rx = v[j] - u[0], ry = v[j + 1] - u[1], rz = v[j + 2] - u[2], vn = rx * nx + ry * ny + rz * nz; if (vn >= 0) return;
    v[j] = u[0] + (rx - 1.12 * vn * nx) * (1 - grip); v[j + 1] = u[1] + (ry - 1.12 * vn * ny) * (1 - grip); v[j + 2] = u[2] + (rz - 1.12 * vn * nz) * (1 - grip);
    v[j + 1] = Math.min(v[j + 1], u[1] + 7.5); // loose snow soaks up the rest
    if (vn < -2) { const k = Math.min(14, -vn) * 0.9; for (let a = 0; a < 3; a++) w[j + a] = (this.rnd() - 0.5) * 2 * k; if (vn < -6 && this.rnd() < 0.3) this.onPowder(p[j], p[j + 1], p[j + 2], v[j], v[j + 1], v[j + 2], 2); }
  }
  private shove(i: number, m: Ram) {
    const { p, r } = this, j = i * 3, dx = p[j] - m.x, dy = p[j + 1] - m.y, dz = p[j + 2] - m.z, R = r[i];
    const at = (e: number[]) => dx * e[0] + dy * e[1] + dz * e[2], x = at(m.right), y = at(m.up), z = at(m.back);
    if (Math.abs(x) < HALF + R && y < TOP + R && y > -0.4 && z > PROW - R && z < TAIL + R) {
      let nx: number, ny: number, nz: number, depth: number;
      const side = HALF + R - Math.abs(x), top = TOP + R - y, front = z - (PROW - R);
      if (front < 0.75) {
        // The prow ploughs: snow peels off to the near side and up, each lump a little differently.
        const jx = this.bounce[i] - 0.5, jy = ((this.bounce[i] * 7.3) % 1);
        nx = (x / HALF) * 0.95 + jx * 0.7; ny = 0.12 + 0.46 * jy * clamp(0.35 + y, 0.3, 1.2); nz = -0.62; const l = Math.hypot(nx, ny, nz); nx /= l; ny /= l; nz /= l; depth = Math.min(front * 0.6, side + 0.05);
      } else if (side < top) { nx = Math.sign(x) || 1; ny = 0.1; nz = 0; depth = side; }
      else { nx = 0; ny = 1; nz = 0; depth = top; }
      const { right: a, up: b, back: c } = m;
      this.knock(i, a[0] * nx + b[0] * ny + c[0] * nz, a[1] * nx + b[1] * ny + c[1] * nz, a[2] * nx + b[2] * ny + c[2] * nz, depth, m.v, front < 0.75 ? 0.12 : 0.03);
    }
    for (const b of m.balls) {
      const ex = p[j] - b.x, ey = p[j + 1] - b.y, ez = p[j + 2] - b.z, S = b.w * 1.1 + R, d2 = ex * ex + ey * ey + ez * ez; if (d2 >= S * S || d2 < 1e-8) continue;
      const d = Math.sqrt(d2); this.knock(i, ex / d, ey / d, ez / d, S - d, m.v, 0.05);
    }
  }
  private land(i: number, h: number) {
    const { p, v, r, w } = this, j = i * 3; if ((i + this.tick) % 4 === 0) this.floor[i] = this.ground(p[j], p[j + 2]);
    const g = this.floor[i] + r[i] * 0.62; if (p[j + 1] > g) { this.still[i] = 0; return; }
    p[j + 1] = g; const hit = -v[j + 1], roll = Math.hypot(v[j], v[j + 2]);
    if (hit > 0) v[j + 1] = hit > 1.2 ? hit * (this.kind[i] < 0 ? 0.1 : 0.28) : 0;
    const slow = roll > 1e-5 ? Math.max(0, 1 - (0.45 * Math.max(0, hit) * 0.6 + 4.6 * h) / roll) : 0; v[j] *= slow; v[j + 2] *= slow;
    w[j] = v[j + 2] / r[i]; w[j + 1] *= 0.9; w[j + 2] = -v[j] / r[i]; // rolling
    if (this.kind[i] < 0 && hit > 2.4 && r[i] > 0.05 && this.rnd() < 0.55) {
      const R = r[i]; r[i] = R * 0.76; this.onPowder(p[j], p[j + 1], p[j + 2], v[j], 0.8, v[j + 2], 2);
      for (let k = R > 0.075 ? 2 : 1; k > 0; k--) { const c = this.spawn(p[j] + (this.rnd() - 0.5) * R, p[j + 1] + R * 0.5, p[j + 2] + (this.rnd() - 0.5) * R, R * (0.4 + this.rnd() * 0.22), -1, this.owner[i]) * 3; v[c] = v[j] * 0.8 + (this.rnd() - 0.5) * hit * 0.8; v[c + 1] = this.rnd() * hit * 0.35; v[c + 2] = v[j + 2] * 0.8 + (this.rnd() - 0.5) * hit * 0.8; }
    }
    if (Math.hypot(v[j], v[j + 1], v[j + 2]) < 0.3) { this.still[i] += h; if (this.still[i] > 0.25) { this.state[i] = 2; v.fill(0, j, j + 3); w.fill(0, j, j + 3); } } else this.still[i] = 0;
  }
  private turn(i: number, h: number) {
    const { q, w } = this, j = i * 3, k = i * 4, x = w[j] * h * 0.5, y = w[j + 1] * h * 0.5, z = w[j + 2] * h * 0.5, a = q[k], b = q[k + 1], c = q[k + 2], d = q[k + 3];
    q[k] = a + x * d + y * c - z * b; q[k + 1] = b + y * d + z * a - x * c; q[k + 2] = c + z * d + x * b - y * a; q[k + 3] = d - x * a - y * b - z * c;
    const l = Math.hypot(q[k], q[k + 1], q[k + 2], q[k + 3]); q[k] /= l; q[k + 1] /= l; q[k + 2] /= l; q[k + 3] /= l;
  }
}

/** Eyes, smile and buttons, on the +z face. */
export function coalAt(i: number): [number, number, number] {
  const [, torso, face] = BALLS;
  if (i < 2) return [(i ? 1 : -1) * 0.1, face.y + 0.08, 0.265];
  if (i < 6) { const a = (i - 3.5) * 0.36; return [Math.sin(a) * 0.2, face.y - 0.13 + Math.abs(a) * 0.05, 0.255 - Math.abs(a) * 0.05]; }
  const y = 0.18 - (i - 6) * 0.17; return [0, torso.y + y, Math.sqrt(torso.r ** 2 - y * y) + 0.005];
}
