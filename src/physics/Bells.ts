import { PHYS } from '../config';
import type { Line } from '../track/Line';
import { clamp, mulberry32 } from '../utils';
import type { SledPhysics } from './SledPhysics';

/** Where a bell hangs, in the sled's frame: x right, y up, z back. `limit` is how far it can swing [-x, +x, -z, +z]. */
export interface BellSpec { x: number; y: number; z: number; r: number; tone: number; strap: number; draught: number; limit: [number, number, number, number] }
/** Straps: 0 left rail, 1 right rail, 2 tailboard, 3 prow. */
export const STRAPS = 4;
/** Height of the straps above the snow, and how far out they sit. */
export const STRAP = { y: 0.49, x: 0.625, z0: 1.6, z1: -1.12, tail: 1.765, sag: 0.02 };

export const BELLS: BellSpec[] = [];
for (const side of [-1, 1]) for (let i = 0; i < 8; i++) {
  const mid = 1 - Math.abs(i - 3.5) / 3.5; // the biggest hang in the middle
  BELLS.push({ x: side * (STRAP.x + 0.014), y: STRAP.y - 0.02 - STRAP.sag * mid, z: STRAP.z0 + (STRAP.z1 - STRAP.z0) * (i + 0.5) / 8, r: 0.043 + 0.012 * mid, tone: [5, 4, 3, 2][Math.round(mid * 3)], strap: side < 0 ? 0 : 1, draught: 1, limit: side < 0 ? [1.3, 0.3, 1.2, 1.2] : [0.3, 1.3, 1.2, 1.2] });
}
for (let i = 0; i < 7; i++) {
  const mid = 1 - Math.abs(i - 3) / 3;
  BELLS.push({ x: (i - 3) * 0.152, y: STRAP.y - 0.02 - STRAP.sag * mid, z: STRAP.tail + 0.014, r: 0.05 + 0.016 * mid, tone: [4, 3, 2, 1][Math.round(mid * 3)], strap: 2, draught: 0.3, limit: [1.1, 1.1, 0.3, 1.3] });
}
for (const side of [-1, 1]) BELLS.push({ x: side * 0.61, y: 0.71, z: -1.5, r: 0.075, tone: 0, strap: 3, draught: 1.2, limit: side < 0 ? [1.3, 0.35, 1, 1] : [0.35, 1.3, 1, 1] });

/** One strike of a pellet against its bell: how fast it hit, and when, in seconds from the start of the frame. */
export interface Ring { bell: number; v: number; at: number }

const SUB = 2;
/** A jolt arrives through a wooden frame, so it is spread over about this long. */
const GIVE = 0.014, MOST = 95;
/** Shakes loose the total change of speed a jolt brings, without ever losing any of it. */
class Jolt {
  private left = 0; private was = 0;
  reset(v: number) { this.left = 0; this.was = v; }
  step(v: number, dt: number) {
    this.left = clamp(this.left + v - this.was, -5, 5); this.was = v;
    const a = clamp(this.left / GIVE, -MOST, MOST); this.left -= a * dt; return a;
  }
}

class Bell {
  /** Swing to the side and to the back, radians. */
  a = 0; b = 0; private va = 0; private vb = 0;
  /** The pellet, measured from the middle of the bell. */
  private x = 0; private y = 0; private z = 0; private vx = 0; private vy = 0; private vz = 0; private touching = true;
  readonly heave = new Jolt();
  constructor(readonly spec: BellSpec) { this.reset(); }
  reset() { this.a = this.b = this.va = this.vb = this.x = this.z = this.vx = this.vy = this.vz = 0; this.y = -this.room; this.touching = true; }
  private get room() { return this.spec.r * 0.56; }

  /** Move under the pull it feels, gravity included. Returns how hard the pellet struck, or 0. */
  step(gx: number, gy: number, gz: number, h: number) {
    const { spec } = this, arm = spec.r * 1.35, lim = spec.limit, va = this.va, vb = this.vb;
    this.va += ((gx * Math.cos(this.a) + gy * Math.sin(this.a)) / arm - 3.2 * this.va) * h; this.vb += ((gz * Math.cos(this.b) + gy * Math.sin(this.b)) / arm - 3.2 * this.vb) * h;
    this.a += this.va * h; this.b += this.vb * h;
    if (this.a < -lim[0]) { this.a = -lim[0]; this.va *= -0.35; } else if (this.a > lim[1]) { this.a = lim[1]; this.va *= -0.35; }
    if (this.b < -lim[2]) { this.b = -lim[2]; this.vb *= -0.35; } else if (this.b > lim[3]) { this.b = lim[3]; this.vb *= -0.35; }
    // The shell drags the pellet about as it swings. Being round, which way up it is makes no odds.
    this.vx += gx * h - (this.va - va) * arm; this.vz += gz * h - (this.vb - vb) * arm; this.vy += gy * h;
    this.x += this.vx * h; this.y += this.vy * h; this.z += this.vz * h;
    const d = Math.hypot(this.x, this.y, this.z), room = this.room; if (d < room) { if (d < room * 0.97) this.touching = false; return 0; }
    const nx = this.x / d, ny = this.y / d, nz = this.z / d, out = this.vx * nx + this.vy * ny + this.vz * nz;
    this.x = nx * room; this.y = ny * room; this.z = nz * room; if (out <= 0) return 0;
    const struck = !this.touching && out > 0.1, k = out * (struck ? 1.5 : 1); this.touching = true;
    this.vx = (this.vx - nx * k) * 0.985; this.vy = (this.vy - ny * k) * 0.985; this.vz = (this.vz - nz * k) * 0.985;
    return struck ? out : 0;
  }
}

/**
 * Sleigh bells. Each is a hollow ball swinging from a strap with a loose pellet inside, and rings when the
 * pellet strikes it. All that moves them is what the sled does at the spot where they hang: bumps, bends,
 * braking, knocks, the buzz of the runners. In mid-air they float and fall quiet, then crash on landing.
 */
export class BellRig {
  readonly bells = BELLS.map((b) => new Bell(b));
  /** Strikes since they were last collected. */
  rings: Ring[] = [];
  private side = new Jolt(); private ahead = new Jolt(); private line?: Line; private turn = 0;
  private rnd = mulberry32(2512);

  reset() { this.bells.forEach((b) => b.reset()); this.line = undefined; this.rings = []; }

  /** `fuss` is how much the dogs are bouncing about; `at` is when in the frame this step falls. */
  step(p: SledPhysics, fuss = 0, at = 0) {
    const dt = PHYS.dt, h = dt / SUB, fresh = p.line !== this.line; this.line = p.line;
    if (fresh) { this.side.reset(p.latV); this.ahead.reset(p.v); this.turn = p.yaw; }
    const spin = fresh ? 0 : clamp((p.yaw - this.turn) / dt, -6, 6); this.turn = p.yaw;
    // What the sled does to its bells, they feel the other way round. Following a bend counts too.
    const ax = this.side.step(p.latV, dt) + p.line.curvature(p.s) * p.v * p.v, az = this.ahead.step(p.v, dt);
    const buzz = (p.grounded ? 3.3 * Math.sqrt(p.v) + p.v * Math.abs(p.lean) * 0.25 : 0) + fuss * 4.5, wind = 0.006 * p.v * p.v;
    const cp = Math.cos(p.pitch.x), sp = Math.sin(p.pitch.x), sr = Math.sin(p.roll.x), g = PHYS.gravity;
    this.bells.forEach((b, i) => {
      const { x, z, draught } = b.spec, v = p.vy + p.squash.v - p.pitch.v * z + p.roll.v * x; if (fresh) b.heave.reset(v);
      const up = b.heave.step(v, dt), shake = () => (this.rnd() + this.rnd() + this.rnd() - 1.5) * 2 * buzz;
      const gy = -(g + up) + shake(), gx = -ax + spin * spin * x * 0.5 - g * sr + shake() * 0.6, gz = az + g * sp * cp + wind * draught * (0.7 + 0.6 * this.rnd()) + shake() * 0.4;
      for (let k = 0; k < SUB; k++) { const hit = b.step(gx, gy, gz, h); if (hit) this.rings.push({ bell: i, v: hit, at: at + k * h }); }
    });
    if (this.rings.length > 400) this.rings.splice(0, this.rings.length - 400);
  }
  collect() { const r = this.rings; this.rings = []; return r; }
}
